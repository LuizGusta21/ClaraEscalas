import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  db,
  exportBackup,
  getPublishedReport,
  listRecoveryBackups,
  loadSavedData,
  parseBackup,
  restoreData,
  saveData,
  savePublishedReport,
  startWorkspace,
} from "../data/db";
import { validateData } from "../data/schema";
import { addDays, mondayOf, todayCivil } from "../domain/dates";
import { getHolidays, getLiveWeek } from "../domain/engine";
import { holidayCatalog } from "../domain/holidays";
import {
  changeModel,
  earliestRuleChangeDate,
  updateSettings,
} from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import { SEQUENCES } from "../domain/rotation";
import { seedData } from "../domain/seed";
import { createWorkspace, type SetupInput } from "../domain/setup";

function input(overrides: Partial<SetupInput> = {}): SetupInput {
  return {
    companyName: "Unidade Central",
    names: ["Lívia", "Rafael", "Marta", "Pedro", "Sofia"],
    mode: "M2",
    startDate: "2026-11-16",
    slotEmployees: [3, 0, 4, 1, 2],
    weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    saturdayShift: { start: "08:00", end: "13:15", breakMinutes: 15 },
    holidayScope: "national",
    ...overrides,
  };
}

beforeEach(async () => {
  await db.state.clear();
  await db.recoveryBackups.clear();
  await db.reports.clear();
});

describe("Configuração inicial", () => {
  it.each<"M1" | "M2">(["M1", "M2"])(
    "%s respeita a primeira semana escolhida e equilibra o ciclo de cinco semanas",
    (mode) => {
      const setup = input({ mode });
      const data = createWorkspace(setup);
      const first = getLiveWeek(data, setup.startDate);
      for (const [slot, employeeIndex] of setup.slotEmployees.entries()) {
        expect(first.assignments[`F${employeeIndex + 1}`]).toBe(
          SEQUENCES[mode][slot],
        );
      }
      expect(first.days.map((day) => day.working.length)).toEqual(
        data.modelVersions[0].coverage,
      );
      const cycle = Array.from({ length: 5 }, (_, week) =>
        getLiveWeek(data, addDays(setup.startDate, week * 7)),
      );
      for (const employee of data.employees) {
        expect(
          cycle.map((week) => week.assignments[employee.id]).sort(),
        ).toEqual([...SEQUENCES[mode]].sort());
        expect(
          cycle.reduce((sum, week) => sum + week.minutes[employee.id], 0),
        ).toBe((mode === "M1" ? 194 : 191) * 60);
      }
      expect(
        getLiveWeek(data, addDays(setup.startDate, 35)).assignments,
      ).toEqual(first.assignments);
      expect(validateData(data)).toEqual(data);
    },
  );

  it("alterar horários preserva a ordem inicial e a fase atual do rodízio", () => {
    const startDate = mondayOf(todayCivil());
    const original = createWorkspace(input({ startDate }));
    const effectiveFrom = addDays(startDate, 7);
    const changed = changeModel(original, {
      mode: "M2",
      effectiveFrom,
      anchorMonday: startDate,
      weekdayShift: { start: "08:00", end: "16:00", breakMinutes: 60 },
    });
    expect(getLiveWeek(changed, startDate)).toEqual(
      getLiveWeek(original, startDate),
    );
    for (let week = 0; week < 5; week++) {
      const date = addDays(effectiveFrom, week * 7);
      expect(getLiveWeek(changed, date).assignments).toEqual(
        getLiveWeek(original, date).assignments,
      );
    }
    expect(getLiveWeek(changed, effectiveFrom).days[0].shift.end).toBe("16:00");
    expect(validateData(changed)).toEqual(changed);
  });

  it.each<"M1" | "M2">(["M1", "M2"])(
    "trocar explicitamente para %s mantém as pessoas nos slots escolhidos",
    (mode) => {
      const startDate = mondayOf(todayCivil());
      const setup = input({ startDate, mode: mode === "M1" ? "M2" : "M1" });
      const original = createWorkspace(setup);
      const effectiveFrom = addDays(startDate, 7);
      const changed = changeModel(original, { mode, effectiveFrom });
      const first = getLiveWeek(changed, effectiveFrom);
      expect(changed.modelVersions.at(-1)?.anchorMonday).toBe(effectiveFrom);
      expect(first.model).toBe(mode);
      for (const [slot, employeeIndex] of setup.slotEmployees.entries())
        expect(first.assignments[`F${employeeIndex + 1}`]).toBe(
          SEQUENCES[mode][slot],
        );
      expect(
        getLiveWeek(changed, addDays(effectiveFrom, 35)).assignments,
      ).toEqual(first.assignments);
      expect(validateData(changed)).toEqual(changed);
    },
  );

  it("impede uma mudança antes do início futuro e mantém a primeira semana", () => {
    const current = mondayOf(todayCivil());
    const startDate = addDays(current, 42);
    const data = createWorkspace(input({ startDate }));
    expect(() =>
      changeModel(data, {
        mode: "M2",
        effectiveFrom: addDays(current, 7),
        weekdayShift: { start: "08:00", end: "16:00", breakMinutes: 60 },
      }),
    ).toThrow("antes da escala inicial");
    expect(data.modelVersions).toHaveLength(1);
    const effectiveFrom = earliestRuleChangeDate(data);
    expect(effectiveFrom).toBe(addDays(startDate, 7));
    const changed = changeModel(data, {
      mode: "M2",
      effectiveFrom,
      anchorMonday: startDate,
      weekdayShift: { start: "08:00", end: "16:00", breakMinutes: 60 },
    });
    expect(getLiveWeek(changed, startDate)).toEqual(
      getLiveWeek(data, startDate),
    );
    expect(getLiveWeek(changed, effectiveFrom).days[0].shift.end).toBe("16:00");
    expect(validateData(changed)).toEqual(changed);
  });

  it("sugere a próxima segunda quando a operação já começou", () => {
    const data = createWorkspace(input({ startDate: "2026-01-05" }));
    expect(earliestRuleChangeDate(data, "2026-11-18")).toBe("2026-11-23");
  });

  it("encontra o início correto em backups com versões fora de ordem", () => {
    const data = createWorkspace(input({ startDate: "2027-01-04" }));
    data.modelVersions.unshift({
      ...data.modelVersions[0],
      id: "later-rule",
      effectiveFrom: "2027-02-01",
    });
    expect(earliestRuleChangeDate(data, "2026-11-18")).toBe("2027-01-11");
  });

  it("permite editar dados que foram cadastrados nos limites aceitos", () => {
    const data = createWorkspace(
      input({
        companyName: "U".repeat(200),
        names: ["N".repeat(100), "Rafael", "Marta", "Pedro", "Sofia"],
        contractWeeklyHours: 168,
      }),
    );
    const names = Object.fromEntries(
      data.employees.map((employee) => [employee.id, employee.name]),
    );
    const changed = updateSettings(
      data,
      { publicNote: "Nova mensagem pública." },
      names,
    );
    expect(changed.settings.companyName).toBe(data.settings.companyName);
    expect(changed.settings.contractWeeklyHours).toBe(168);
    expect(changed.employees[0].name).toHaveLength(100);
    expect(changed.settings.publicNote).toBe("Nova mensagem pública.");
    expect(validateData(changed)).toEqual(changed);
    expect(() =>
      updateSettings(data, { companyName: "U".repeat(201) }),
    ).toThrow("200 caracteres");
    expect(() =>
      updateSettings(data, {}, { ...names, F1: "N".repeat(101) }),
    ).toThrow("100 caracteres");
    expect(() => updateSettings(data, { contractWeeklyHours: 169 })).toThrow(
      "168 horas",
    );
  });

  it("normaliza nomes, separa os modelos e começa com histórico limpo", () => {
    const setup = input({
      companyName: "  Minha   Unidade  ",
      names: ["  Lívia  Santos ", "Rafael", "Marta", "Pedro", "Sofia"],
      contractWeeklyHours: 40,
    });
    const first = createWorkspace(setup);
    const other = createWorkspace(setup);
    expect(first.settings.companyName).toBe("Minha Unidade");
    expect(first.employees.map((employee) => employee.name)).toEqual([
      "Lívia Santos",
      "Rafael",
      "Marta",
      "Pedro",
      "Sofia",
    ]);
    expect(first.settings.demo).toBe(false);
    expect(first.settings.setupCompletedAt).toBeTruthy();
    expect(first.settings.contractWeeklyHours).toBe(40);
    expect(first.modelVersions[0].id).not.toBe(other.modelVersions[0].id);
    for (const collection of [
      first.events,
      first.publications,
      first.revisions,
      first.overrides,
      first.audit,
    ])
      expect(collection).toEqual([]);
    setup.weekdayShift.start = "09:00";
    expect(first.modelVersions[0].weekdayShift.start).toBe("08:00");
    expect(
      new Set(
        first.holidays.map((holiday) => Number(holiday.date.slice(0, 4))),
      ),
    ).toEqual(new Set([2026, 2027]));
    expect(
      first.holidays.every((holiday) => holiday.operation === "needs_review"),
    ).toBe(true);
  });

  it.each<Partial<SetupInput>>([
    { companyName: " " },
    { names: ["A", "B", "C", "D"] },
    { names: ["A", "B", "C", "D", " "] },
    { names: ["João Silva", "  JOAO   SILVA ", "C", "D", "E"] },
    { names: ["A".repeat(101), "B", "C", "D", "E"] },
    { startDate: "2026-11-17" },
    { startDate: "2026-02-30" },
    { startDate: "1999-12-27" },
    { startDate: "2100-01-04" },
    { slotEmployees: [0, 1, 2, 3, 3] },
    { slotEmployees: [0, 1, 2, 3, 5] },
    { slotEmployees: [0, 1, 2, 3, 3.5] },
    { slotEmployees: [0, 1, 2, 3] },
    { weekdayShift: { start: "17:00", end: "17:00", breakMinutes: 60 } },
    { saturdayShift: { start: "08:00", end: "13:00", breakMinutes: 300 } },
    { contractWeeklyHours: 0 },
    { contractWeeklyHours: Number.NaN },
    { contractWeeklyHours: 169 },
  ])("rejeita configuração inválida: %j", (invalid) => {
    expect(() => createWorkspace(input(invalid))).toThrow();
  });

  it.each([
    ["national", ["national"]],
    ["bahia", ["national", "state"]],
    ["vitoria-da-conquista", ["national", "state", "municipal", "optional"]],
  ] as const)("carrega apenas o catálogo automático de %s", (scope, levels) => {
    const data = createWorkspace(input({ holidayScope: scope }));
    for (const year of [2026, 2027, 2030]) {
      const holidays = getHolidays(data, year);
      expect(new Set(holidays.map((holiday) => holiday.level))).toEqual(
        new Set(levels),
      );
    }
  });

  it("preserva feriados manuais, alterações armazenadas e exclusões", () => {
    const data = createWorkspace(input());
    const local = holidayCatalog(2026).find(
      (holiday) => holiday.level === "municipal",
    )!;
    data.holidays.push({
      ...local,
      operation: "closed",
      validatedBy: "Gestor",
    });
    data.holidays.push({
      id: "custom-unit",
      date: "2026-11-18",
      title: "Evento da unidade",
      level: "custom",
      operation: "closed",
      verification: "confirmed",
    });
    const national = data.holidays.find(
      (holiday) => holiday.level === "national",
    )!;
    data.dismissedHolidays.push(national.id);
    const holidays = getHolidays(data, 2026);
    expect(holidays.find((holiday) => holiday.id === local.id)?.operation).toBe(
      "closed",
    );
    expect(
      holidays.find((holiday) => holiday.id === "custom-unit"),
    ).toBeTruthy();
    expect(
      holidays.find((holiday) => holiday.id === national.id),
    ).toBeUndefined();
    const legacy = seedData();
    legacy.holidays = [];
    expect(getHolidays(legacy, 2026)).toEqual(
      holidayCatalog(2026).sort(
        (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
      ),
    );
  });

  it("mantém os metadados novos no backup e aceita backups antigos", () => {
    const data = createWorkspace(input());
    expect(parseBackup(exportBackup(data)).data).toEqual(data);
    const legacy = seedData();
    expect(validateData(legacy)).toEqual(legacy);
  });
});

describe("Inicialização e reinício no dispositivo", () => {
  it("abre vazio sem gerar dados e persiste a primeira configuração", async () => {
    expect(await loadSavedData()).toBeNull();
    expect(await db.state.count()).toBe(0);
    const first = await startWorkspace(createWorkspace(input()), null);
    expect(first.revision).toBe(1);
    expect(first.audit.at(-1)?.type).toBe("setup");
    expect(await loadSavedData()).toEqual(first);
    expect(await listRecoveryBackups()).toEqual([]);
  });

  it("reinicia com recuperação completa e mantém os relatórios anteriores", async () => {
    const ready = createWorkspace(input());
    ready.holidays = ready.holidays.map((holiday) => ({
      ...holiday,
      operation: "open",
      verification: "confirmed",
    }));
    const initial = await startWorkspace(ready, null);
    const original = await saveData(publishWeek(initial, "2026-11-16"));
    const publication = original.publications[0];
    await savePublishedReport(publication.id, new Blob(["imagem original"]));
    const restarted = await startWorkspace(
      createWorkspace(input({ companyName: "Outra unidade" })),
      original.revision,
    );
    expect(restarted.revision).toBe(original.revision + 1);
    expect(restarted.publications).toEqual([]);
    expect(restarted.audit.at(-1)?.type).toBe("reset");
    const backups = await listRecoveryBackups();
    expect(backups).toHaveLength(1);
    expect(backups[0].reason).toBe("reset");
    expect(backups[0].backup.data).toEqual(original);
    expect(await (await getPublishedReport(publication.id))?.text()).toBe(
      "imagem original",
    );
    const recovered = await restoreData(
      backups[0].backup.data,
      restarted.revision,
    );
    expect(recovered.publications).toEqual(original.publications);
    expect(recovered.settings.companyName).toBe(original.settings.companyName);
  });

  it("impede primeira configuração concorrente sem sobrescrever a vencedora", async () => {
    const attempts = await Promise.allSettled([
      startWorkspace(
        createWorkspace(input({ companyName: "Unidade A" })),
        null,
      ),
      startWorkspace(
        createWorkspace(input({ companyName: "Unidade B" })),
        null,
      ),
    ]);
    expect(
      attempts.filter((attempt) => attempt.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      attempts.filter((attempt) => attempt.status === "rejected"),
    ).toHaveLength(1);
    const winner = attempts.find((attempt) => attempt.status === "fulfilled");
    if (winner?.status !== "fulfilled")
      throw new Error("Nenhuma configuração salva.");
    expect(await loadSavedData()).toEqual(winner.value);
    expect(await listRecoveryBackups()).toEqual([]);
  });

  it("aceita só um reinício concorrente e guarda a versão revisada", async () => {
    const original = await startWorkspace(createWorkspace(input()), null);
    const attempts = await Promise.allSettled([
      startWorkspace(
        createWorkspace(input({ companyName: "Nova A" })),
        original.revision,
      ),
      startWorkspace(
        createWorkspace(input({ companyName: "Nova B" })),
        original.revision,
      ),
    ]);
    expect(
      attempts.filter((attempt) => attempt.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      attempts.filter((attempt) => attempt.status === "rejected"),
    ).toHaveLength(1);
    const backups = await listRecoveryBackups();
    expect(backups).toHaveLength(1);
    expect(backups[0].backup.data).toEqual(original);
  });

  it("rejeita revisão inexistente, dados inválidos e estado alterado sem criar backups", async () => {
    await expect(startWorkspace(createWorkspace(input()), 1)).rejects.toThrow(
      "outra aba",
    );
    expect(await loadSavedData()).toBeNull();
    const original = await startWorkspace(createWorkspace(input()), null);
    const invalid = createWorkspace(input());
    invalid.employees[0].name = "";
    await expect(startWorkspace(invalid, original.revision)).rejects.toThrow(
      "Dados inválidos",
    );
    await expect(
      startWorkspace(createWorkspace(input()), null),
    ).rejects.toThrow("outra aba");
    await expect(
      startWorkspace(createWorkspace(input()), original.revision - 1),
    ).rejects.toThrow("outra aba");
    expect(await loadSavedData()).toEqual(original);
    expect(await listRecoveryBackups()).toEqual([]);
  });

  it("marca importação legada confirmada sem modificar versões e publicações", async () => {
    const legacy = seedData();
    legacy.holidays = legacy.holidays.map((holiday) => ({
      ...holiday,
      operation: "open",
    }));
    const published = publishWeek(legacy, "2026-11-16");
    const restored = await restoreData(published);
    expect(restored.settings.setupCompletedAt).toBeTruthy();
    expect(restored.modelVersions).toEqual(published.modelVersions);
    expect(restored.publications).toEqual(published.publications);
    expect((await loadSavedData())?.settings.setupCompletedAt).toBeTruthy();
  });
});
