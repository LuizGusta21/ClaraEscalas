import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getWeek } from "../domain/engine";
import {
  applyAbsence,
  previewAbsence,
  updateSettings,
} from "../domain/mutations";
import { buildRestPlan } from "../domain/restPlan";
import {
  DEFAULT_SUNDAY_REST_WEEKS,
  planSundayRun,
  sundayEveryLabel,
  sundayOverview,
  sundayRuleWeeks,
  sundayRunAllowed,
} from "../domain/sundays";
import {
  DEFAULT_REST_CHOICE,
  evaluateRestChoice,
  recommendRestChoice,
} from "../components/restChoice";
import { validateData } from "../data/schema";
import {
  analysisCsv,
  analyzeSchedule,
  type AnalysisPeriod,
} from "../domain/analytics";
import type { Model } from "../domain/types";

const start = "2027-01-04";
const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const ALL = [0, 1, 2, 3, 4, 5, 6];
function team(
  mode: Model,
  count: number,
  rest?: SetupInput["rest"],
  openDays = ALL,
) {
  const data = createWorkspace({
    companyName: "Padaria",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode,
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    openDays,
    rest,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
/** Worked Sundays per person over `weeks` weeks from the start. */
function sundayRows(data: ReturnType<typeof team>, weeks: number) {
  const rows = new Map<string, boolean[]>();
  for (let w = 0; w < weeks; w++) {
    const week = getWeek(data, addDays(start, w * 7));
    for (const person of week.employees) {
      const list = rows.get(person.id) ?? [];
      list.push(week.days[6].working.includes(person.id));
      rows.set(person.id, list);
    }
  }
  return rows;
}
const longestTrue = (values: boolean[]) =>
  values.reduce(
    (state, value) => {
      const run = value ? state.run + 1 : 0;
      return { run, max: Math.max(state.max, run) };
    },
    { run: 0, max: 0 },
  ).max;

describe("domingos: frequência do plano de folgas", () => {
  it("domingo fechado não conta como domingo trabalhado", () => {
    const plan = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5],
        workDays: 5,
        rhythm: "rotating",
        everyWeeks: 1,
      },
      5,
    );
    expect(planSundayRun(plan)).toBe(0);
  });
  it("folga fixa sem domingo: alguém nunca folga no domingo", () => {
    const plan = buildRestPlan(
      { openDays: ALL, workDays: 6, rhythm: "fixed", everyWeeks: 1 },
      7,
      [1, 1, 1, 1, 1, 1, 6],
    );
    expect(planSundayRun(plan)).toBe(Infinity);
    expect(sundayEveryLabel(Infinity)).toBe("alguém nunca folga no domingo");
  });
  it("híbrida a cada 3 semanas: no máximo 2 domingos seguidos", () => {
    for (const count of [3, 5, 7, 10, 30]) {
      const plan = buildRestPlan(
        {
          openDays: ALL,
          workDays: 6,
          rhythm: "hybrid",
          everyWeeks: 3,
          weekendDays: [6],
        },
        count,
      );
      expect(planSundayRun(plan)).toBe(2);
      expect(sundayEveryLabel(planSundayRun(plan))).toBe(
        "1 domingo livre a cada 3 semanas",
      );
    }
  });
  it("o cálculo do plano confere com as semanas geradas", () => {
    for (const [mode, count, rest] of [
      ["6X1", 7, { rhythm: "rotating", everyWeeks: 1 }],
      ["5X2", 6, { rhythm: "rotating", everyWeeks: 1 }],
      ["6X1", 9, { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6] }],
      ["5X2", 4, { rhythm: "hybrid", everyWeeks: 2, weekendDays: [6] }],
    ] as const) {
      const data = team(mode, count, rest as SetupInput["rest"]);
      const plan = data.modelVersions[0].restPlan!;
      const cycle = count * 2 * 3;
      const worst = Math.max(
        ...[...sundayRows(data, cycle).values()].map(longestTrue),
      );
      expect(worst).toBe(planSundayRun(plan));
    }
  });
});

describe("domingos: sugestão do jeito de folgar", () => {
  it("6×1 aberto todo dia com 7 pessoas: sugere folga fixa + domingo a cada 3 semanas", () => {
    const rotating = evaluateRestChoice(ALL, 6, 7, {
      rhythm: "rotating",
      everyWeeks: 1,
      weekendDays: [6], keepLoad: false,
    })!;
    expect(sundayRunAllowed(rotating.sundayRun, 3)).toBe(false);
    const suggestion = recommendRestChoice({
      openDays: ALL,
      workDays: 6,
      teamSize: 7,
      sundayRule: 3,
    })!;
    expect(suggestion.choice).toMatchObject({
      rhythm: "hybrid",
      everyWeeks: 3,
    });
    expect(suggestion.sundayRun).toBeLessThan(3);
    expect(suggestion.longestRun).toBeLessThanOrEqual(6);
  });
  it("regra quinzenal sugere o domingo livre a cada 2 semanas", () => {
    const suggestion = recommendRestChoice({
      openDays: ALL,
      workDays: 6,
      teamSize: 8,
      sundayRule: 2,
    })!;
    expect(suggestion.sundayRun).toBeLessThan(2);
  });
  it("mantém as folgas que giram quando já cumprem a regra", () => {
    let kept = 0;
    for (const workDays of [4, 5, 6])
      for (let count = 2; count <= 14; count++)
        for (const sundayMinimum of [1, 2, 3]) {
          const minimums = [
            ...Array(6).fill(Math.max(1, count - 2)),
            sundayMinimum,
          ];
          const rotating = evaluateRestChoice(
            ALL,
            workDays,
            count,
            DEFAULT_REST_CHOICE,
            minimums,
          );
          if (
            !rotating ||
            !sundayRunAllowed(rotating.sundayRun, 3) ||
            rotating.longestRun > 6 ||
            !rotating.meetsMinimums
          )
            continue;
          kept++;
          const suggestion = recommendRestChoice({
            openDays: ALL,
            workDays,
            teamSize: count,
            minimums,
            sundayRule: 3,
          })!;
          expect(suggestion.choice).toEqual(DEFAULT_REST_CHOICE);
        }
    // The usual default is kept in a good share of these teams.
    expect(kept).toBeGreaterThan(0);
  });
  it("com mínimos iguais em todos os dias, as folgas que giram deixam o domingo sem folga", () => {
    // Ties go to the earliest days, so Sunday gets no rest slot: the reason for the suggestion.
    const rotating = evaluateRestChoice(ALL, 5, 2, DEFAULT_REST_CHOICE)!;
    expect(rotating.sundayRun).toBe(Infinity);
    const suggestion = recommendRestChoice({
      openDays: ALL,
      workDays: 5,
      teamSize: 2,
      sundayRule: 3,
    })!;
    expect(suggestion.choice.rhythm).toBe("hybrid");
    expect(suggestion.sundayRun).toBeLessThan(3);
  });
  it("não sugere nada quando a empresa fecha no domingo", () => {
    expect(
      recommendRestChoice({
        openDays: [0, 1, 2, 3, 4, 5],
        workDays: 5,
        teamSize: 5,
        sundayRule: 3,
      }),
    ).toBeNull();
  });
  it("toda sugestão para equipes de 2 a 30 pessoas cumpre a regra do comércio", () => {
    for (const workDays of [4, 5, 6])
      for (let count = 2; count <= 30; count++) {
        const suggestion = recommendRestChoice({
          openDays: ALL,
          workDays,
          teamSize: count,
          sundayRule: 3,
        });
        expect(suggestion, `${workDays} dias, ${count} pessoas`).not.toBeNull();
        expect(
          suggestion!.sundayRun,
          `${workDays} dias, ${count} pessoas`,
        ).toBeLessThan(3);
        expect(
          suggestion!.longestRun,
          `${workDays} dias, ${count} pessoas`,
        ).toBeLessThanOrEqual(6);
      }
    // 87 teams: about 0.6 s alone, slower when the whole suite runs at once.
  }, 30_000);
});

describe("domingos: acompanhamento por pessoa", () => {
  it("conta domingos seguidos, último e próximo domingo livre e o primeiro estouro", () => {
    // Fixed rest on weekdays: nobody rests on Sunday, so everyone works every Sunday.
    const data = team("6X1", 7, { rhythm: "fixed", everyWeeks: 1 });
    const third = addDays(start, 14);
    const overview = sundayOverview(data, third);
    expect(overview.open).toBe(true);
    expect(overview.rule).toBe(DEFAULT_SUNDAY_REST_WEEKS);
    const sundayWorkers = overview.people.filter((person) => person.works);
    expect(sundayWorkers.length).toBeGreaterThan(0);
    for (const person of sundayWorkers) {
      expect(person.streak).toBe(3);
      expect(person.streakFromStart).toBe(true);
      expect(person.breach).toBe(addDays(third, 6));
      expect(person.breachRun).toBe(3);
      expect(person.nextFree).toBeUndefined();
    }
    const first = sundayOverview(data, start);
    for (const person of first.people.filter((p) => p.works)) {
      expect(person.streak).toBe(1);
      // The rule is reached on the third Sunday.
      expect(person.breach).toBe(addDays(start, 20));
    }
  });
  it("folga fixa + domingo livre a cada 3 semanas nunca estoura a regra", () => {
    const data = team("6X1", 9, {
      rhythm: "hybrid",
      everyWeeks: 3,
      weekendDays: [6],
    });
    for (let w = 0; w < 9; w++) {
      const overview = sundayOverview(data, addDays(start, w * 7));
      for (const person of overview.people) {
        expect(person.breach).toBeUndefined();
        if (person.works) expect(person.nextFree).toBeDefined();
      }
    }
  });
  it("falta ou férias no domingo interrompem a sequência", () => {
    const data = team("6X1", 7, { rhythm: "fixed", everyWeeks: 1 });
    const worker = getWeek(data, start).days[6].working[0];
    const input = {
      employeeId: worker,
      start: addDays(start, 13),
      end: addDays(start, 13),
      category: "Férias" as const,
    };
    const away = applyAbsence(
      data,
      previewAbsence(data, input),
      "Cobertura reduzida autorizada no teste",
    );
    const overview = sundayOverview(away, addDays(start, 14));
    const person = overview.people.find((p) => p.employee.id === worker)!;
    expect(person.works).toBe(true);
    expect(person.streak).toBe(1);
    expect(person.lastFree).toBe(addDays(start, 13));
  });
  it("regra desligada não gera estouro", () => {
    const data = updateSettings(
      team("6X1", 7, { rhythm: "fixed", everyWeeks: 1 }),
      {
        sundayRestWeeks: 0,
      },
    );
    expect(sundayRuleWeeks(data.settings)).toBe(0);
    const overview = sundayOverview(data, addDays(start, 21));
    expect(overview.people.every((person) => !person.breach)).toBe(true);
  });
  it("domingo fechado: ninguém trabalha e não há aviso", () => {
    const data = team(
      "5X2",
      5,
      { rhythm: "rotating", everyWeeks: 1 },
      [0, 1, 2, 3, 4, 5],
    );
    const overview = sundayOverview(data, start);
    expect(overview.open).toBe(false);
    expect(
      overview.people.every((person) => !person.works && !person.breach),
    ).toBe(true);
  });
});

describe("domingos: regra salva nas preferências", () => {
  it("aceita 0, 2, 3 e 7 semanas e recusa outros valores", () => {
    const data = team("6X1", 5, { rhythm: "rotating", everyWeeks: 1 });
    for (const weeks of [0, 2, 3, 7]) {
      const next = updateSettings(data, { sundayRestWeeks: weeks });
      expect(validateData(next).settings.sundayRestWeeks).toBe(weeks);
    }
    expect(() => updateSettings(data, { sundayRestWeeks: 5 })).toThrow(
      "regra de domingo livre",
    );
    const invalid = structuredClone(data);
    invalid.settings.sundayRestWeeks = 5;
    expect(() => validateData(invalid)).toThrow();
    // Older data without the field keep working with the default rule.
    expect(validateData(data).settings.sundayRestWeeks).toBeUndefined();
    expect(sundayRuleWeeks(data.settings)).toBe(3);
  });
});

describe("domingos: análise gerencial do período", () => {
  it("conta domingos trabalhados e a maior sequência por pessoa", () => {
    const fixed = team("6X1", 7, { rhythm: "fixed", everyWeeks: 1 });
    const period = { start: start, end: addDays(start, 6 * 7 - 1) };
    const analysis = analyzeSchedule(fixed, period as AnalysisPeriod);
    const sundayWorkers = analysis.people.filter((p) => p.sundaysWorked > 0);
    expect(sundayWorkers.length).toBe(6);
    for (const person of sundayWorkers) {
      expect(person.sundaysWorked).toBe(6);
      expect(person.sundayStreak).toBe(6);
    }
    expect(analysisCsv(analysis)).toContain("Domingos seguidos (máx.)");
    const hybrid = team("6X1", 9, {
      rhythm: "hybrid",
      everyWeeks: 3,
      weekendDays: [6],
    });
    const balanced = analyzeSchedule(hybrid, period as AnalysisPeriod);
    expect(Math.max(...balanced.people.map((p) => p.sundayStreak))).toBe(2);
    expect(balanced.people.every((p) => p.sundaysWorked === 4)).toBe(true);
  });
  it("domingo fechado não entra na contagem", () => {
    const closed = team(
      "5X2",
      5,
      { rhythm: "rotating", everyWeeks: 1 },
      [0, 1, 2, 3, 4, 5],
    );
    const analysis = analyzeSchedule(closed, {
      start,
      end: addDays(start, 27),
    } as AnalysisPeriod);
    expect(analysis.people.every((p) => p.sundaysWorked === 0)).toBe(true);
  });
});
