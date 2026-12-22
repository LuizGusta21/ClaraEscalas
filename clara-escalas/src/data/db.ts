import Dexie, { type Table } from "dexie";
import type { AppData } from "../domain/types";
import { createBackup, validateData, type BackupEnvelope } from "./schema";
import { downloadBlob } from "../features/report/download";
import { mondayOf, todayCivil } from "../domain/dates";
import { employeesForWeek } from "../domain/rotation";

export { parseBackup, backupCounts } from "./schema";
export type { BackupEnvelope } from "./schema";

interface StateRecord {
  /** "main" is the first team; later teams are "ws:<uuid>". */
  id: string;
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

// Several teams (2.10): each team is its own saved workspace in the same
// browser. The engine never knows about it: it only ever sees one AppData.
const ACTIVE_TEAM_KEY = "clara.workspace";
const BACK_TEAM_KEY = "clara.workspace.back";
export const MAX_TEAMS = 5;
const TEAM_ID = /^(main|ws:[0-9a-f-]{8,40})$/;
let tabTeam: string | undefined;
/**
 * The team this tab works on. It is read once: another tab that switches team
 * only changes which team opens next, never where this tab saves.
 */
export function activeWorkspaceId(): string {
  if (tabTeam) return tabTeam;
  try {
    const value = localStorage.getItem(ACTIVE_TEAM_KEY);
    tabTeam = value && TEAM_ID.test(value) ? value : "main";
  } catch {
    tabTeam = "main";
  }
  return tabTeam;
}
/** The team to return to if a new team's signup is abandoned. */
export function backWorkspaceId(): string | null {
  try {
    const value = localStorage.getItem(BACK_TEAM_KEY);
    return value && TEAM_ID.test(value) && value !== activeWorkspaceId()
      ? value
      : null;
  } catch {
    return null;
  }
}
/** Changes the team on screen; the caller reloads the page afterwards. */
export function setActiveWorkspace(id: string, back?: string | null): void {
  if (!TEAM_ID.test(id)) throw new Error("Equipe inválida.");
  try {
    localStorage.setItem(ACTIVE_TEAM_KEY, id);
    tabTeam = id;
    if (back) localStorage.setItem(BACK_TEAM_KEY, back);
    else localStorage.removeItem(BACK_TEAM_KEY);
  } catch {
    throw new Error(
      "Este navegador não deixou trocar de equipe. Libere o armazenamento e tente de novo.",
    );
  }
}
export function newWorkspaceId(): string {
  return `ws:${crypto.randomUUID()}`;
}
export interface TeamSummary {
  id: string;
  name: string;
  people: number;
  active: boolean;
}
async function savedTeams(): Promise<
  { id: string; data: AppData; createdAt: string }[]
> {
  const rows = await db.state.toArray();
  return rows
    .filter(
      (row) =>
        TEAM_ID.test(row.id) &&
        row.data?.settings &&
        (row.id === activeWorkspaceId() ||
          (row.data.settings.setupCompletedAt && !row.data.settings.demo)),
    )
    .map((row) => ({
      id: row.id,
      data: row.data,
      createdAt: row.data.settings.setupCompletedAt ?? "",
    }))
    .sort((a, b) =>
      a.id === "main"
        ? -1
        : b.id === "main"
          ? 1
          : a.createdAt < b.createdAt
            ? -1
            : 1,
    );
}
/** Teams already set up, first team first. Demonstration data only counts while it is the team on screen. */
export async function listTeams(): Promise<TeamSummary[]> {
  const current = activeWorkspaceId();
  const thisWeek = mondayOf(todayCivil());
  return (await savedTeams()).map(({ id, data }) => {
    let people = 0;
    try {
      people = employeesForWeek(data, thisWeek).length;
    } catch {
      people = Array.isArray(data.employees)
        ? data.employees.filter((person) => person?.active).length
        : 0;
    }
    return {
      id,
      name: data.settings.companyName || "Equipe sem nome",
      people,
      active: id === current,
    };
  });
}
/** Every set-up team, validated, for read-only comparison (Visão geral). */
export async function loadAllTeams(): Promise<
  { id: string; name: string; active: boolean; data: AppData }[]
> {
  const current = activeWorkspaceId();
  const teams = await savedTeams();
  return teams.flatMap(({ id, data }) => {
    try {
      const valid = validateData(data);
      return [
        {
          id,
          name: valid.settings.companyName,
          active: id === current,
          data: valid,
        },
      ];
    } catch {
      return [];
    }
  });
}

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
      const saved = await db.state.get(activeWorkspaceId());
      if (saved) return validateData(saved.data);
      const initial = validateData(seed());
      await db.state.add({ id: activeWorkspaceId(), data: initial });
      return initial;
    });
  } catch (error) {
    throw storageError(error);
  }
}

/** Reading an unconfigured device must never create a demonstration workspace. */
export async function loadSavedData(): Promise<AppData | null> {
  try {
    const saved = await db.state.get(activeWorkspaceId());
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

const MAX_RECOVERY_BACKUPS = 10;

async function pruneStorage(): Promise<void> {
  const allBackups = await db.recoveryBackups
    .orderBy("createdAt")
    .reverse()
    .toArray();
  const keptBackups = allBackups.slice(0, MAX_RECOVERY_BACKUPS);
  if (allBackups.length > MAX_RECOVERY_BACKUPS)
    await db.recoveryBackups.bulkDelete(
      allBackups.slice(MAX_RECOVERY_BACKUPS).map((entry) => entry.id),
    );
  const allWorkspaces = await db.state.toArray();
  const referenced = new Set<string>();
  for (const row of allWorkspaces)
    for (const pub of row.data?.publications ?? [])
      if (pub?.id) referenced.add(pub.id);
  for (const entry of keptBackups)
    for (const pub of entry.backup?.data?.publications ?? [])
      if (pub?.id) referenced.add(pub.id);
  const allReports = await db.reports.toArray();
  const orphaned = allReports
    .filter((entry) => !referenced.has(entry.publicationId))
    .map((entry) => entry.publicationId);
  if (orphaned.length) await db.reports.bulkDelete(orphaned);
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
      db.reports,
      async () => {
        const saved = await db.state.get(activeWorkspaceId());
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
        await db.state.put({ id: activeWorkspaceId(), data: next });
        await pruneStorage();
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
      const saved = await db.state.get(activeWorkspaceId());
      if (saved && saved.data.revision !== expectedRevision)
        throw new Error(
          "Os dados mudaram em outra aba. Recarregue a página e revise sua alteração antes de salvar.",
        );
      const next = {
        ...validated,
        revision: (saved?.data.revision ?? expectedRevision) + 1,
      };
      await db.state.put({ id: activeWorkspaceId(), data: next });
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
    `clara_backup_${data.settings.companyName
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30)}_${date}.json`.replace("backup__", "backup_"),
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
      db.reports,
      async () => {
        const saved = await db.state.get(activeWorkspaceId());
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
        await db.state.put({ id: activeWorkspaceId(), data: next });
        await pruneStorage();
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
