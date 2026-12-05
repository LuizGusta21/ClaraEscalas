import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { seedData } from "../domain/seed";
import { getLiveWeek } from "../domain/engine";
import { publishWeek } from "../domain/publication";
import { applyAbsence, previewAbsence } from "../domain/mutations";
import { applySwap, previewSwap } from "../domain/optimizer";
import {
  ClaraDatabase,
  db,
  exportBackup,
  getPublishedReport,
  listRecoveryBackups,
  loadData,
  parseBackup,
  resetData,
  restoreData,
  saveData,
  savePublishedReport,
} from "../data/db";
import { validateData } from "../data/schema";
import { ReportSheet } from "../features/report/ReportSheet";
import { reportText } from "../features/report/reportText";

beforeEach(async () => {
  await db.state.clear();
  await db.recoveryBackups.clear();
  await db.reports.clear();
});

describe("Backup e persistência local", () => {
  it("carrega demonstração uma vez e mantém alterações após nova leitura", async () => {
    const first = await loadData(seedData);
    first.settings.companyName = "Minha lotérica";
    const saved = await saveData(first);
    const reopened = await loadData(seedData);
    expect(reopened.settings.companyName).toBe("Minha lotérica");
    expect(saved.revision).toBe(1);
    expect(reopened).toEqual(saved);
  });

  it("U20 rejeita JSON inválido sem tocar na base atual", async () => {
    const initial = await loadData(seedData);
    expect(() => parseBackup("{ inválido")).toThrow("Arquivo inválido");
    expect(() => parseBackup('{"schemaVersion":999}')).toThrow(
      "não é um backup compatível",
    );
    expect(() =>
      parseBackup(
        JSON.stringify({
          format: "clara-backup",
          schemaVersion: 1,
          createdAt: new Date().toISOString(),
          data: {},
        }),
      ),
    ).toThrow("Dados inválidos");
    expect(await loadData(seedData)).toEqual(initial);
  });

  it("rejeita horários, datas e referências de colaborador corrompidas antes de restaurar", async () => {
    const current = await loadData(seedData);
    const invalidHours = structuredClone(current);
    invalidHours.modelVersions[0].saturdayShift.end = "07:00";
    await expect(restoreData(invalidHours)).rejects.toThrow("Dados inválidos");
    const invalidDate = structuredClone(current);
    invalidDate.modelVersions[0].anchorMonday = "2026-02-31";
    expect(() => validateData(invalidDate)).toThrow("Dados inválidos");
    const invalidEmployee = structuredClone(current);
    invalidEmployee.employees[1].id = invalidEmployee.employees[0].id;
    expect(() => validateData(invalidEmployee)).toThrow("Dados inválidos");
    expect(await loadData(seedData)).toEqual(current);
    expect(await listRecoveryBackups()).toHaveLength(0);
  });

  it("exporta e importa o estado completo com metadados e resumo recalculado", () => {
    const data = seedData();
    data.settings.publicNote = "Atenção ao horário de sábado.";
    data.dismissedHolidays = ["national-2027-01-01"];
    const parsed = parseBackup(exportBackup(data));
    expect(parsed.data).toEqual(data);
    expect(parsed.counts.employees).toBe(5);
    expect(parsed.counts.holidays).toBe(data.holidays.length);
    expect(parsed.format).toBe("clara-backup");
  });

  it("restauração preserva backup anterior e registra auditoria na mesma transação", async () => {
    const before = await loadData(seedData);
    const imported = seedData();
    imported.settings.companyName = "Dados restaurados";
    const restored = await restoreData(imported, before.revision);
    const copies = await listRecoveryBackups();
    expect(restored.settings.companyName).toBe("Dados restaurados");
    expect(restored.revision).toBe(1);
    expect(restored.audit.at(-1)?.type).toBe("restore");
    expect(copies).toHaveLength(1);
    expect(copies[0].backup.data).toEqual(before);
    expect(copies[0].reason).toBe("restore");
  });

  it("reiniciar demonstração guarda cópia recuperável da base anterior", async () => {
    const data = await loadData(seedData);
    data.employees[0].name = "Nome real";
    const saved = await saveData(data);
    const reset = await resetData(seedData, saved.revision);
    expect(reset.employees[0].name).toBe("Ana");
    expect((await listRecoveryBackups())[0].backup.data.employees[0].name).toBe(
      "Nome real",
    );
  });

  it("bloqueia gravação concorrente de uma aba desatualizada", async () => {
    const tabA = await loadData(seedData);
    const tabB = await loadData(seedData);
    tabA.employees[0].name = "Ana A";
    await saveData(tabA);
    tabB.employees[0].name = "Ana B";
    await expect(saveData(tabB)).rejects.toThrow("outra aba");
    expect((await loadData(seedData)).employees[0].name).toBe("Ana A");
  });

  it("migra IndexedDB v1 para v3 preservando o estado e uma cópia anterior", async () => {
    const name = `clara-migration-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(1).stores({ state: "&id", recoveryBackups: "&id,createdAt" });
    const original = { ...seedData(), schemaVersion: 1 as const };
    original.settings.companyName = "Base antiga preservada";
    await old.table("state").add({ id: "main", data: original });
    old.close();
    const upgraded = new ClaraDatabase(name);
    expect((await upgraded.state.get("main"))?.data).toEqual(original);
    expect(upgraded.verno).toBe(3);
    expect(await upgraded.reports.count()).toBe(0);
    const copies = await upgraded.recoveryBackups.toArray();
    expect(copies).toHaveLength(1);
    expect(copies[0].reason).toBe("upgrade");
    expect(copies[0].backup.data).toEqual(original);
    expect(copies[0].backup.schemaVersion).toBe(1);
    expect(validateData(copies[0].backup.data).schemaVersion).toBe(2);
    upgraded.close();
    await Dexie.delete(name);
  });

  it("retém a primeira imagem da publicação sem substituição silenciosa", async () => {
    await savePublishedReport(
      "pub-1",
      new Blob(["primeiro relatório"], { type: "image/png" }),
    );
    await savePublishedReport(
      "pub-1",
      new Blob(["tentativa de substituir"], { type: "image/png" }),
    );
    expect(await (await getPublishedReport("pub-1"))?.text()).toBe(
      "primeiro relatório",
    );
  });

  it("valida ida e volta de uma publicação com metadados e imagem regenerável", () => {
    const ready = seedData();
    ready.holidays = ready.holidays.map((holiday) => ({
      ...holiday,
      operation: "open",
    }));
    const published = publishWeek(ready, "2026-11-16", "2026-11-16T11:00:00Z");
    expect(parseBackup(exportBackup(published)).data).toEqual(published);
    expect(
      parseBackup(exportBackup(published)).data.publications[0]
        .reportGeneratedAt,
    ).toBe("2026-11-16T11:00:00Z");
    const changedNames = structuredClone(published);
    changedNames.employees[0].name = "Ana atualizada";
    expect(
      validateData(changedNames).publications[0].snapshot.employees[0].name,
    ).toBe("Ana");
  });

  it("rejeita publicação adulterada, incompleta ou com horas inconsistentes", () => {
    const ready = seedData();
    ready.holidays = ready.holidays.map((holiday) => ({
      ...holiday,
      operation: "open",
    }));
    const published = publishWeek(ready, "2026-11-16");
    const changedName = structuredClone(published);
    changedName.publications[0].snapshot.employees[0].name = "Outra pessoa";
    expect(() => validateData(changedName)).toThrow("conteúdo da publicação");
    const missingDay = structuredClone(published);
    missingDay.publications[0].snapshot.days.pop();
    expect(() => validateData(missingDay)).toThrow("Dados inválidos");
    const wrongHours = structuredClone(published);
    wrongHours.publications[0].snapshot.minutes.F1 += 60;
    expect(() => validateData(wrongHours)).toThrow(
      "Horas planejadas inconsistentes",
    );
    const missingPerson = structuredClone(published);
    missingPerson.publications[0].snapshot.days[0].working.pop();
    expect(() => validateData(missingPerson)).toThrow(
      "pessoas em serviço não correspondem",
    );
  });

  it("exige autorização registrada para déficit em publicação e preserva uma autorização legítima", () => {
    const ready = seedData();
    ready.holidays = ready.holidays.map((holiday) => ({
      ...holiday,
      operation: "open",
    }));
    const preview = previewAbsence(ready, {
      employeeId: "F2",
      start: "2026-11-17",
      end: "2026-11-17",
      category: "Falta",
    });
    const authorized = applyAbsence(
      ready,
      preview,
      "O gestor prestará apoio à operação.",
    );
    const published = publishWeek(authorized, "2026-11-16");
    expect(parseBackup(exportBackup(published)).data).toEqual(published);
    const corrupted = structuredClone(published);
    corrupted.overrides = [];
    expect(() => validateData(corrupted)).toThrow(
      "sem autorização correspondente",
    );
  });

  it("rejeita revisões órfãs, vigências duplicadas e cobertura de domingo", () => {
    const orphan = seedData();
    orphan.revisions = ["2026-11-16"];
    expect(() => validateData(orphan)).toThrow("Revisão sem publicação");
    const duplicate = seedData();
    duplicate.modelVersions.push({
      ...duplicate.modelVersions[0],
      id: "another-rule",
    });
    expect(() => validateData(duplicate)).toThrow(
      "Vigências de modelos duplicadas",
    );
    const sunday = seedData();
    sunday.modelVersions[0].coverage[6] = 1;
    expect(() => validateData(sunday)).toThrow(
      "Confira a cobertura da equipe e dos dias fechados",
    );
  });

  it("rejeita identificadores de protótipo e URLs de código executável", () => {
    const reserved = seedData();
    reserved.employees[0].id = "__proto__";
    expect(() => validateData(reserved)).toThrow("Identificador reservado");
    const scriptUrl = seedData();
    scriptUrl.holidays[0].sourceUrl = "javascript:alert(1)";
    expect(() => validateData(scriptUrl)).toThrow("http ou https");
  });

  it("preserva uma troca compensada e rejeita uma cadeia sem equilíbrio declarada como equilibrada", () => {
    const ready = seedData();
    ready.modelVersions[0].mode = "M1";
    ready.modelVersions[0].coverage = [5, 4, 5, 4, 5, 2, 0];
    ready.holidays = ready.holidays.map((holiday) => ({
      ...holiday,
      operation: "open",
    }));
    const preview = previewSwap(ready, {
      monday: "2026-11-16",
      employeeA: "F1",
      employeeB: "F4",
    });
    const adjusted = applySwap(ready, preview, {
      compensate: true,
      acceptPending: false,
    });
    const published = publishWeek(adjusted, "2026-11-16");
    expect(parseBackup(exportBackup(published)).data).toEqual(published);
    const corrupted = structuredClone(adjusted);
    const swap = corrupted.events[0];
    if (swap.kind !== "swap")
      throw new Error("O cenário deveria registrar uma troca.");
    swap.steps = swap.steps.slice(0, 1);
    expect(() => validateData(corrupted)).toThrow(
      "sem recompor os dias de folga",
    );
  });
});

describe("Relatório público", () => {
  it("U19 trata caracteres especiais e HTML em nomes como texto, sem executar código", () => {
    const data = seedData();
    data.employees[0].name = '<img src=x onerror="alert(1)"> & Ana';
    const week = getLiveWeek(data, "2026-11-16");
    const html = renderToStaticMarkup(
      <ReportSheet
        snapshot={week}
        version={1}
        generatedAt="2026-11-16T11:00:00Z"
      />,
    );
    expect(html).toContain("&lt;img");
    expect(html).toContain("&amp; Ana");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script");
  });

  it("não expõe observações privadas, categoria de ausência ou motivos clínicos", () => {
    const data = seedData();
    data.events.push({
      id: "absence-test",
      kind: "absence",
      employeeId: "F1",
      start: "2026-11-16",
      end: "2026-11-16",
      category: "Afastamento",
      privateNote: "PRIVADO: diagnóstico de teste",
      reason: "PRIVADO: motivo interno",
      createdAt: "2026-11-16T11:00:00Z",
    });
    const week = getLiveWeek(data, "2026-11-16");
    const html = renderToStaticMarkup(
      <ReportSheet
        snapshot={week}
        version={2}
        generatedAt="2026-11-16T11:00:00Z"
      />,
    );
    const summary = reportText(week, 2);
    expect(html).toContain("INDISPONÍVEL");
    expect(html).toContain("ESCALA ATUALIZADA");
    expect(html).not.toContain("PRIVADO");
    expect(html).not.toContain("Afastamento");
    expect(summary).not.toContain("PRIVADO");
    expect(summary).toContain("versão 2");
  });
});
