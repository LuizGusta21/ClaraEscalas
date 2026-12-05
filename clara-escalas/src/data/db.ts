import Dexie, { type Table } from "dexie";
import type { AppData } from "../domain/types";
import { createBackup, validateData, type BackupEnvelope } from "./schema";
import { downloadBlob } from "../features/report/download";
import { todayCivil } from "../domain/dates";

export { parseBackup, backupCounts } from "./schema";
export type { BackupEnvelope } from "./schema";

interface StateRecord {
  id: "main";
  data: AppData;
}
export interface RecoveryBackup {
  id: string;
  createdAt: string;
  /** upgrade: copy kept automatically before the 2.1 data structure. */
  reason: "restore" | "reset" | "upgrade";
  backup: BackupEnvelope;
}
export interface RetainedReport {
  publicationId: string;
  createdAt: string;
  blob: Blob;
}

export class ClaraDatabase extends Dexie {
  state!: Table<StateRecord, string>;
  recoveryBackups!: Table<RecoveryBackup, string>;
  reports!: Table<RetainedReport, string>;
  constructor(name = "clara-escalas") {
    super(name);
    this.version(1).stores({ state: "&id", recoveryBackups: "&id,createdAt" });
    // Version 2 adds retained report images without replacing any existing data.
    this.version(2).stores({
      state: "&id",
      recoveryBackups: "&id,createdAt",
      reports: "&publicationId,createdAt",
    });
    // Version 3 (CLARA 2.1: per-day hours, rest rhythms, costs). Stores are
    // unchanged; the saved workspace is copied, untouched, to the recovery list
    // before the new app can write the version-2 data structure. Older tabs are
    // closed by Dexie on the version change, so they cannot overwrite it.
    this.version(3)
      .stores({
        state: "&id",
        recoveryBackups: "&id,createdAt",
        reports: "&publicationId,createdAt",
      })
      .upgrade(async (transaction) => {
        const saved = (await transaction.table("state").get("main")) as
          StateRecord | undefined;
        if (!saved?.data) return;
        const data = saved.data;
        const createdAt = new Date().toISOString();
        await transaction.table("recoveryBackups").add({
          id: crypto.randomUUID(),
          createdAt,
          reason: "upgrade",
          backup: {
            format: "clara-backup",
            schemaVersion: data.schemaVersion === 2 ? 2 : 1,
            createdAt,
            counts: {
              employees: Array.isArray(data.employees)
                ? data.employees.filter((person) => person?.active).length
                : 0,
              adjustments: Array.isArray(data.events) ? data.events.length : 0,
              publications: Array.isArray(data.publications)
                ? data.publications.length
                : 0,
              holidays: Array.isArray(data.holidays) ? data.holidays.length : 0,
            },
            data: structuredClone(data),
          },
        } satisfies RecoveryBackup);
      });
  }
}

export const db = new ClaraDatabase();

function storageError(error: unknown): Error {
  if (error instanceof Error && error.name === "QuotaExceededError")
    return new Error(
      "O armazenamento deste navegador está cheio. Exporte um backup antes de liberar espaço.",
    );
  return error instanceof Error
    ? error
    : new Error("Não foi possível salvar neste navegador. Tente novamente.");
}

export async function loadData(seed: () => AppData): Promise<AppData> {
  try {
    return await db.transaction("rw", db.state, async () => {
      const saved = await db.state.get("main");
      if (saved) return validateData(saved.data);
      const initial = validateData(seed());
      await db.state.add({ id: "main", data: initial });
      return initial;
    });
  } catch (error) {
    throw storageError(error);
  }
}

/** Reading an unconfigured device must never create a demonstration workspace. */
export async function loadSavedData(): Promise<AppData | null> {
  try {
    const saved = await db.state.get("main");
    return saved ? validateData(saved.data) : null;
  } catch (error) {
    throw storageError(error);
  }
}

let earlyRead: Promise<AppData | null> | undefined;
/**
 * Starts reading the saved workspace while the interface is still booting, so
 * the browser's storage work overlaps the first render instead of following it.
 */
export function preloadSavedData(): void {
  earlyRead ??= loadSavedData();
  // Errors are reported to whoever takes the result.
  earlyRead.catch(() => {});
}
/** The early read, used once; later calls read again. */
export function takeSavedData(): Promise<AppData | null> {
  const read = earlyRead ?? loadSavedData();
  earlyRead = undefined;
  return read;
}

/** null starts an empty device; a revision restarts the reviewed workspace. */
export async function startWorkspace(
  data: AppData,
  expectedRevision: number | null,
): Promise<AppData> {
  const validated = validateData(data);
  try {
    return await db.transaction(
      "rw",
      db.state,
      db.recoveryBackups,
      async () => {
        const saved = await db.state.get("main");
        if (
          (expectedRevision === null && saved) ||
          (expectedRevision !== null &&
            (!saved || saved.data.revision !== expectedRevision))
        )
          throw new Error(
            "Os dados mudaram em outra aba. Recarregue a página e revise a configuração antes de começar.",
          );
        const createdAt = new Date().toISOString();
        if (saved)
          await db.recoveryBackups.add({
            id: crypto.randomUUID(),
            createdAt,
            reason: "reset",
            backup: createBackup(saved.data),
          });
        const next: AppData = {
          ...validated,
          revision: (saved?.data.revision ?? 0) + 1,
          settings: {
            ...validated.settings,
            setupCompletedAt: validated.settings.setupCompletedAt ?? createdAt,
          },
          audit: [
            ...validated.audit,
            {
              id: crypto.randomUUID(),
              at: createdAt,
              actor: "Gestor",
              type: saved ? "reset" : "setup",
              description: saved
                ? "Configuração reiniciada. Uma cópia anterior foi preservada neste navegador."
                : "Unidade, equipe e escala inicial cadastradas neste navegador.",
            },
          ],
        };
        await db.state.put({ id: "main", data: next });
        return next;
      },
    );
  } catch (error) {
    throw storageError(error);
  }
}

export async function saveData(
  data: AppData,
  expectedRevision = data.revision,
): Promise<AppData> {
  const validated = validateData(data);
  try {
    return await db.transaction("rw", db.state, async () => {
      const saved = await db.state.get("main");
      if (saved && saved.data.revision !== expectedRevision)
        throw new Error(
          "Os dados mudaram em outra aba. Recarregue a página e revise sua alteração antes de salvar.",
        );
      const next = {
        ...validated,
        revision: (saved?.data.revision ?? expectedRevision) + 1,
      };
      await db.state.put({ id: "main", data: next });
      return next;
    });
  } catch (error) {
    throw storageError(error);
  }
}

export function exportBackup(data: AppData): string {
  return JSON.stringify(createBackup(data), null, 2);
}

export function downloadBackup(data: AppData): void {
  // The local date: after 21:00 in Brazil the UTC date is already tomorrow.
  const date = todayCivil();
  downloadBlob(
    new Blob([exportBackup(data)], { type: "application/json;charset=utf-8" }),
    `clara_backup_${date}.json`,
  );
}

async function replaceData(
  data: AppData,
  reason: RecoveryBackup["reason"],
  expectedRevision?: number,
): Promise<AppData> {
  const validated = validateData(data);
  try {
    return await db.transaction(
      "rw",
      db.state,
      db.recoveryBackups,
      async () => {
        const saved = await db.state.get("main");
        if (
          saved &&
          expectedRevision !== undefined &&
          saved.data.revision !== expectedRevision
        )
          throw new Error(
            "Os dados mudaram em outra aba. Recarregue antes de restaurar.",
          );
        const createdAt = new Date().toISOString();
        if (saved) {
          await db.recoveryBackups.add({
            id: crypto.randomUUID(),
            createdAt,
            reason,
            backup: createBackup(saved.data),
          });
        }
        const next: AppData = {
          ...validated,
          revision: (saved?.data.revision ?? 0) + 1,
          settings: {
            ...validated.settings,
            ...(reason === "restore" && {
              setupCompletedAt:
                validated.settings.setupCompletedAt ?? createdAt,
            }),
          },
          audit: [
            ...validated.audit,
            {
              id: crypto.randomUUID(),
              at: createdAt,
              actor: "Gestor",
              type: reason,
              description:
                reason === "restore"
                  ? "Backup restaurado. Uma cópia anterior foi preservada neste navegador."
                  : "Configuração reiniciada. Uma cópia anterior foi preservada neste navegador.",
            },
          ],
        };
        await db.state.put({ id: "main", data: next });
        return next;
      },
    );
  } catch (error) {
    throw storageError(error);
  }
}

/** Call only after the manager reviews the parsed backup and confirms replacement. */
export async function restoreData(
  data: AppData,
  expectedRevision?: number,
): Promise<AppData> {
  return replaceData(data, "restore", expectedRevision);
}

/** Call only after explicit reset confirmation; the current database is backed up atomically. */
export async function resetData(
  seed: () => AppData,
  expectedRevision?: number,
): Promise<AppData> {
  return replaceData(seed(), "reset", expectedRevision);
}

export async function listRecoveryBackups(): Promise<RecoveryBackup[]> {
  return db.recoveryBackups.orderBy("createdAt").reverse().toArray();
}

/** The exact PNG reviewed/exported can be retained alongside the immutable snapshot. */
export async function savePublishedReport(
  publicationId: string,
  blob: Blob,
): Promise<void> {
  await db.transaction("rw", db.reports, async () => {
    if (await db.reports.get(publicationId)) return;
    await db.reports.add({
      publicationId,
      createdAt: new Date().toISOString(),
      blob,
    });
  });
}

export async function getPublishedReport(
  publicationId: string,
): Promise<Blob | undefined> {
  return (await db.reports.get(publicationId))?.blob;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
