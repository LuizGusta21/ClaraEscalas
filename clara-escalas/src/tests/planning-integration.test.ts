import { describe, expect, it } from "vitest";
import { createBackup, parseBackup, validateData } from "../data/schema";
import { addDays } from "../domain/dates";
import { getLiveWeek, getWeek, isAbsent } from "../domain/engine";
import { startRevision, earliestRuleChangeDate } from "../domain/mutations";
import {
  defaultPlanningSettings,
  type PlanningSettings,
} from "../domain/planning";
import {
  parseDemandRows,
  preparePlanning,
  prepareDemandCoverage,
} from "../domain/planningInput";
import { publishWeek } from "../domain/publication";
import { seedData } from "../domain/seed";
import type { AppData } from "../domain/types";
import { reportText } from "../features/report/reportText";

const MONDAY = "2026-11-16";
const NEXT = "2026-11-23";
const LATER = "2026-11-30";

describe("estimativa aplicada à cobertura", () => {
  it("aplica só dias observados, preservando dias sem dados e regras anteriores", () => {
    const data = seedData();
    const original = structuredClone(data);
    const next = prepareDemandCoverage(
      data,
      {
        ...defaultPlanningSettings(),
        observations: [{ date: MONDAY, volume: 200 }],
      },
      earliestRuleChangeDate(data),
    );
    expect(next.modelVersions.at(-1)?.coverage).toEqual([
      3,
      ...data.modelVersions[0].coverage.slice(1),
    ]);
    expect(next.modelVersions[0]).toEqual(data.modelVersions[0]);
    expect(getLiveWeek(next, earliestRuleChangeDate(data)).assignments).toEqual(
      getLiveWeek(data, earliestRuleChangeDate(data)).assignments,
    );
    expect(data).toEqual(original);
  });
  it("recusa capacidade diária maior que o sábado realmente oferece", () => {
    const data = seedData();
    const planning = {
      ...defaultPlanningSettings(),
      observations: [{ date: "2026-11-21", volume: 200 }],
    };
    expect(() => prepareDemandCoverage(data, planning, NEXT)).toThrow(
      /Sábado.*horas/,
    );
    expect(
      prepareDemandCoverage(
        data,
        { ...planning, productiveHoursPerDay: 5 },
        earliestRuleChangeDate(data),
      ).modelVersions.at(-1)?.coverage[5],
    ).toBe(5);
  });
  it("recusa dias de funcionamento incompatíveis, falta de dados e estimativa acima de 30", () => {
    const data = seedData();
    expect(() =>
      prepareDemandCoverage(data, defaultPlanningSettings(), NEXT),
    ).toThrow(/Registre movimento/);
    expect(() =>
      prepareDemandCoverage(
        data,
        { ...defaultPlanningSettings(), operatingDays: [0, 1, 2, 3, 4, 5, 6] },
        NEXT,
      ),
    ).toThrow(/diferem/);
    expect(() =>
      prepareDemandCoverage(
        data,
        {
          ...defaultPlanningSettings(),
          observations: [{ date: MONDAY, volume: 10000 }],
        },
        NEXT,
      ),
    ).toThrow(/30 pessoas/);
  });
});

function cleanData(): AppData {
  const data = seedData();
  data.holidays = data.holidays.map((holiday) => ({
    ...holiday,
    operation: "open",
    verification: "confirmed",
  }));
  return data;
}

function plan(
  unavailableDays: number[] = [],
  preferredOffDays: number[] = [],
): PlanningSettings {
  return {
    ...defaultPlanningSettings(),
    preferences: [{ employeeId: "F1", unavailableDays, preferredOffDays }],
  };
}

it("recusa disponibilidade anterior ao início da escala", () => {
  expect(() => preparePlanning(seedData(), plan([0]), "2026-11-09")).toThrow(
    /antes da escala inicial/,
  );
});

describe("entrada de movimento", () => {
  it("aceita datas brasileiras e ISO, tabulação e decimal brasileiro, sem alterar registros existentes", () => {
    const existing = [{ date: "2026-11-18", volume: 3 }];
    const actual = parseDemandRows(
      " 17/11/2026;10,5\r\n\r\n2026-11-16\t0 ",
      existing,
    );
    expect(actual).toEqual([
      { date: "2026-11-16", volume: 0 },
      { date: "2026-11-17", volume: 10.5 },
      { date: "2026-11-18", volume: 3 },
    ]);
    expect(existing).toEqual([{ date: "2026-11-18", volume: 3 }]);
  });

  it.each([
    "",
    "data;quantidade",
    "2026-02-30;10",
    "31/11/2026;10",
    "2026-11-16;-1",
    "2026-11-16;NaN",
    "2026-11-16;Infinity",
    "2026-11-16;1e3",
    "2026-11-16;",
    "2026-11-16;10.000.000",
    "2026-11-16;10000001",
    "2026-11-16;1;2",
    "2026-11-16,1",
  ])("recusa linha ambígua ou inválida: %j", (text) => {
    expect(() => parseDemandRows(text, [])).toThrow();
  });

  it("recusa data duplicada no lote ou já registrada, sem somar silenciosamente", () => {
    expect(() => parseDemandRows("2026-11-16;10\n16/11/2026;20", [])).toThrow(
      "já tem um registro",
    );
    expect(() =>
      parseDemandRows("2026-11-16;10", [{ date: MONDAY, volume: 20 }]),
    ).toThrow("já tem um registro");
  });

  it("aceita o limite e rejeita o registro 3.661", () => {
    const rows = Array.from({ length: 3660 }, (_, index) => ({
      date: addDays("2010-01-01", index),
      volume: index,
    }));
    expect(
      parseDemandRows(`${rows[3659].date};10000000`, rows.slice(0, -1)),
    ).toHaveLength(3660);
    expect(() => parseDemandRows("2026-11-16;1", rows)).toThrow("3.660");
  });
});

describe("planejamento e histórico de indisponibilidade", () => {
  it("salva uma cópia validada e auditada sem modificar a entrada", () => {
    const data = cleanData();
    const previous = structuredClone(data);
    const settings = plan([3], [1]);
    const next = preparePlanning(data, settings, NEXT);
    expect(data).toEqual(previous);
    expect(next.settings.planning).toEqual(settings);
    expect(next.audit.at(-1)?.type).toBe("settings");
    settings.preferences[0].unavailableDays.push(4);
    expect(next.settings.planning?.preferences[0].unavailableDays).toEqual([3]);
    expect(validateData(next).settings.availabilityVersions).toEqual([
      {
        effectiveFrom: NEXT,
        preferences: [{ employeeId: "F1", unavailableDays: [3] }],
      },
    ]);
  });

  it.each(["2026-11-24", "2026-02-30", "texto"])(
    "recusa vigência inválida %s",
    (effectiveFrom) => {
      expect(() =>
        preparePlanning(cleanData(), plan([3]), effectiveFrom),
      ).toThrow();
    },
  );

  it("vigência futura preserva a semana anterior e a troca posterior mantém o histórico", () => {
    const first = preparePlanning(cleanData(), plan([3]), NEXT);
    const second = preparePlanning(first, plan([1]), LATER);
    expect(isAbsent(second, "F1", "2026-11-19")).toBe(false);
    expect(isAbsent(second, "F1", "2026-11-26")).toBe(true);
    expect(isAbsent(second, "F1", "2026-11-24")).toBe(false);
    expect(isAbsent(second, "F1", "2026-12-01")).toBe(true);
    expect(isAbsent(second, "F1", "2026-12-03")).toBe(false);
    expect(getWeek(second, MONDAY)).toEqual(getWeek(cleanData(), MONDAY));
    expect(second.settings.availabilityVersions).toHaveLength(2);
  });

  it("remover uma indisponibilidade libera o futuro e preserva o passado", () => {
    const first = preparePlanning(cleanData(), plan([3]), NEXT);
    const second = preparePlanning(first, plan(), LATER);
    expect(isAbsent(second, "F1", "2026-11-26")).toBe(true);
    expect(isAbsent(second, "F1", "2026-12-03")).toBe(false);
    expect(second.settings.availabilityVersions?.at(-1)?.preferences).toEqual(
      [],
    );
  });

  it("mesma vigência pode ser corrigida, mas uma alteração anterior à última é recusada", () => {
    const first = preparePlanning(cleanData(), plan([3]), LATER);
    const correction = preparePlanning(first, plan([4]), LATER);
    expect(correction.settings.availabilityVersions).toHaveLength(1);
    expect(isAbsent(correction, "F1", "2026-12-03")).toBe(false);
    expect(isAbsent(correction, "F1", "2026-12-04")).toBe(true);
    expect(() => preparePlanning(first, plan([4]), NEXT)).toThrow(
      "última disponibilidade agendada",
    );
  });

  it("uma preferência suave ou reordenação não cria nova vigência de indisponibilidade", () => {
    const first = preparePlanning(cleanData(), plan([3, 1]), NEXT);
    const second = preparePlanning(first, plan([1, 3], [4]), LATER);
    expect(second.settings.availabilityVersions).toEqual(
      first.settings.availabilityVersions,
    );
    expect(second.settings.planningEffectiveFrom).toBe(NEXT);
    expect(second.settings.planning?.preferences[0].preferredOffDays).toEqual([
      4,
    ]);
  });

  it("preferência suave não retira ninguém de serviço nem muda a escala automaticamente", () => {
    const original = cleanData();
    const before = getWeek(original, MONDAY);
    expect(before.days[3].working).toContain("F1");
    const next = preparePlanning(original, plan([], [3]), MONDAY);
    expect(getWeek(next, MONDAY)).toEqual(before);
    expect(isAbsent(next, "F1", "2026-11-19")).toBe(false);
    expect(next.settings.availabilityVersions).toEqual([]);
  });

  it("indisponível não trabalha e o déficit permanece visível e bloqueia publicação", () => {
    const original = cleanData();
    const before = getWeek(original, NEXT);
    expect(before.days[3].working).toContain("F1");
    original.modelVersions[0].coverage[3] = before.days[3].working.length;
    const next = preparePlanning(original, plan([3]), NEXT);
    const week = getWeek(next, NEXT);
    expect(week.days[3].working).not.toContain("F1");
    expect(week.days[3].unavailable).toContain("F1");
    expect(week.minutes.F1).toBe(before.minutes.F1 - 8 * 60);
    expect(week.days[3].issues).toContainEqual(
      expect.objectContaining({ code: "coverage", severity: "error" }),
    );
    expect(() => publishWeek(next, NEXT)).toThrow("Revise a escala");
  });

  it("ausência pontual e indisponibilidade recorrente se acumulam sem uma cancelar a outra", () => {
    const data = cleanData();
    data.events.push({
      id: "absence-once",
      kind: "absence",
      employeeId: "F1",
      start: "2026-11-18",
      end: "2026-11-18",
      category: "Outro",
      privateNote: "Detalhe particular que não pertence ao relatório",
      createdAt: "2026-11-16T11:00:00Z",
      reason: "Ausência registrada",
    });
    const next = preparePlanning(data, plan([3]), MONDAY);
    expect(isAbsent(next, "F1", "2026-11-18")).toBe(true);
    expect(isAbsent(next, "F1", "2026-11-19")).toBe(true);
    const week = getWeek(next, MONDAY);
    expect(week.days[2].working).not.toContain("F1");
    expect(week.days[3].working).not.toContain("F1");
    expect(reportText(week, 1)).not.toContain("Detalhe particular");
    expect(JSON.stringify(week)).not.toContain("preferredOffDays");
    expect(JSON.stringify(week)).not.toContain("planning");
  });

  it("migra indisponibilidade de planejamento sem versões sem perder a vigência original", () => {
    const data = cleanData();
    data.settings.planning = plan([3]);
    data.settings.planningEffectiveFrom = NEXT;
    expect(isAbsent(data, "F1", "2026-11-19")).toBe(false);
    expect(isAbsent(data, "F1", "2026-11-26")).toBe(true);
    const next = preparePlanning(data, plan([1]), LATER);
    expect(
      next.settings.availabilityVersions?.map((row) => row.effectiveFrom),
    ).toEqual([NEXT, LATER]);
    expect(isAbsent(next, "F1", "2026-11-26")).toBe(true);
    expect(isAbsent(next, "F1", "2026-12-01")).toBe(true);
  });
});

describe("publicações e backup do planejamento", () => {
  it("publicação conserva snapshot; revisão revela a nova disponibilidade sem editar o original", () => {
    const published = publishWeek(cleanData(), MONDAY);
    const snapshot = structuredClone(published.publications[0].snapshot);
    const next = preparePlanning(published, plan([3], [1]), MONDAY);
    expect(getWeek(next, MONDAY)).toEqual(snapshot);
    expect(getLiveWeek(next, MONDAY).days[3].working).not.toContain("F1");
    const revised = startRevision(next, MONDAY);
    expect(getWeek(revised, MONDAY).days[3].working).not.toContain("F1");
    expect(revised.publications[0].snapshot).toEqual(snapshot);
    expect(
      parseBackup(JSON.stringify(createBackup(next))).data.publications[0]
        .snapshot,
    ).toEqual(snapshot);
    expect(JSON.stringify(snapshot)).not.toContain("preferences");
  });

  it("novos campos e histórico sobrevivem ao backup completo", () => {
    let data = preparePlanning(cleanData(), plan([3], [1]), NEXT);
    const settings = plan([1], [4]);
    settings.observations = parseDemandRows(
      "2026-11-16;100\n2026-11-17;150",
      [],
    );
    settings.sector = "dairy";
    settings.continuous = {
      posts: 2,
      hoursPerDay: 24,
      daysPerWeek: 7,
      weeklyHoursPerPerson: 40,
      reserveFraction: 0.2,
    };
    data = preparePlanning(data, settings, LATER);
    data.settings.experienceLevel = "complete";
    data.settings.showInsights = false;
    expect(parseBackup(JSON.stringify(createBackup(data))).data).toEqual(data);
  });

  it("backup legado sem campos novos continua válido sem inventar preferências", () => {
    const legacy = cleanData();
    const restored = parseBackup(JSON.stringify(createBackup(legacy))).data;
    expect(restored).toEqual(legacy);
    expect(restored.settings.planning).toBeUndefined();
    expect(restored.settings.availabilityVersions).toBeUndefined();
    expect(getWeek(restored, MONDAY)).toEqual(getWeek(legacy, MONDAY));
  });

  it.each(["F999", "__proto__", "constructor", ""])(
    "recusa referência de pessoa inválida %j no planejamento e no backup",
    (employeeId) => {
      const settings = plan([3]);
      settings.preferences[0].employeeId = employeeId;
      expect(() => preparePlanning(cleanData(), settings, NEXT)).toThrow();
      const data = cleanData();
      data.settings.planning = settings;
      expect(() => validateData(data)).toThrow();
    },
  );

  it("recusa backup com referência inválida, pessoa duplicada ou vigência repetida no histórico", () => {
    const valid = preparePlanning(cleanData(), plan([3]), NEXT);
    const unknown = structuredClone(valid);
    unknown.settings.availabilityVersions![0].preferences[0].employeeId =
      "F999";
    expect(() => validateData(unknown)).toThrow("Indisponibilidade vinculada");
    const duplicatePerson = structuredClone(valid);
    duplicatePerson.settings.availabilityVersions![0].preferences.push({
      employeeId: "F1",
      unavailableDays: [4],
    });
    expect(() => validateData(duplicatePerson)).toThrow(
      "Indisponibilidade duplicada",
    );
    const duplicateDate = structuredClone(valid);
    duplicateDate.settings.availabilityVersions!.push(
      structuredClone(duplicateDate.settings.availabilityVersions![0]),
    );
    expect(() => validateData(duplicateDate)).toThrow("Vigência repetida");
  });
});
