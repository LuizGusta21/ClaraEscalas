import { describe, expect, it } from "vitest";
import {
  buildRestPlan,
  keptLoadReport,
  maskOf,
  planLongestRun,
  planRestMask,
  validateRestPlan,
  weekdayGains,
  withKeptLoad,
} from "../domain/restPlan";
import { createWorkspace } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getWeek } from "../domain/engine";
import { changeModel } from "../domain/mutations";
import { changeTeam } from "../domain/ruleChanges";
import { publishWeek } from "../domain/publication";
import { getLiveWeek } from "../domain/engine";
import { diagnoseCapacity } from "../domain/capacity";
import { adviseCoverageFor, moreDaysRuleChange, acceptedMinimums } from "../domain/coveragePlan";
import { weekOvertime } from "../domain/overtime";
import { analyzeFit } from "../domain/profileFit";
import { fitInputFor } from "../domain/profileInsights";
import { startingProfile } from "../domain/demandProfile";
import type { Model } from "../domain/types";
import { planSundayRun } from "../domain/sundayRules";
import { restAvoidAt } from "../domain/profileInsights";
import { draftFromVersion, ruleChangeFor } from "../features/rules/rulesDraft";
import { sameRestChoice } from "../components/restChoice";
import { validateData } from "../data/schema";
import type { RestPlan } from "../domain/types";

const week = [0, 1, 2, 3, 4, 5, 6];
const plan = (slots: number[][], extra: Partial<RestPlan> = {}): RestPlan => ({
  openDays: week,
  workDays: 5,
  rhythm: "hybrid",
  everyWeeks: 3,
  weekendDays: [6],
  slots: slots.map(maskOf),
  ...extra,
});
const ana = () =>
  plan([
    [0, 3],
    [1, 4],
  ]);
const avoid = (unavailableDays: number[], preferredOffDays: number[] = []) => [
  { unavailableDays, preferredOffDays },
];

function combos(days: number[], size: number): number[][] {
  if (size === 0) return [[]];
  return days.flatMap((day, index) =>
    combos(days.slice(index + 1), size - 1).map((rest) => [day, ...rest]),
  );
}

/** Every fixed weekday rest of a regime, two people sharing it. */
function everyPlan(workDays: number, weekendDays: number[], openDays = week) {
  const rest = openDays.length - workDays;
  const weekdays = openDays.filter((day) => !weekendDays.includes(day));
  const closed = week.filter((day) => !openDays.includes(day));
  return [2, 3, 4].flatMap((everyWeeks) =>
    combos(weekdays, rest).map((days) =>
      plan(
        [
          [...closed, ...days],
          [...closed, ...days],
        ],
        { openDays, workDays, weekendDays, everyWeeks },
      ),
    ),
  );
}

describe("Manter carga cheia: núcleo", () => {
  it("troca a folga de quinta pelo domingo e mantém segunda", () => {
    const kept = withKeptLoad(ana());
    expect(kept.turnSlots![0]).toBe(maskOf([0, 6]));
    expect(planRestMask(kept, 0, 0)).toBe(maskOf([0, 6]));
    expect(planRestMask(kept, 0, 1)).toBe(maskOf([0, 3]));
    expect(planLongestRun(kept)).toBeLessThanOrEqual(6);
  });

  it("não devolve dia de indisponibilidade", () => {
    expect(withKeptLoad(ana(), avoid([3])).turnSlots![0]).toBe(maskOf([3, 6]));
  });

  it("evita dia de preferência quando há outra troca que cabe", () => {
    expect(withKeptLoad(ana(), avoid([], [3])).turnSlots![0]).toBe(
      maskOf([3, 6]),
    );
  });

  it("mantém a folga extra quando só sobra dia indisponível", () => {
    expect(withKeptLoad(ana(), avoid([0, 3])).turnSlots![0]).toBe(
      maskOf([0, 3, 6]),
    );
    expect(keptLoadReport(ana(), avoid([0, 3]))[0]).toMatchObject({
      swapped: false,
      reason: "unavailable",
    });
  });

  it.each([
    ["5×2 domingo", 5, [6]],
    ["4×3 domingo", 4, [6]],
    ["4×3 fim de semana", 4, [5, 6]],
  ])("%s: toda folga fixa troca em até 6 dias seguidos", (_, work, weekend) => {
    for (const base of everyPlan(work, weekend)) {
      expect(keptLoadReport(base).every((row) => row.swapped)).toBe(true);
      expect(planLongestRun(withKeptLoad(base))).toBeLessThanOrEqual(6);
    }
  });

  it.each([
    ["5×2 fim de semana", 5, [5, 6]],
    ["6×1 domingo", 6, [6]],
  ])("%s: não cabe e mantém a folga extra", (_, work, weekend) => {
    for (const base of everyPlan(work, weekend)) {
      const kept = withKeptLoad(base);
      expect(keptLoadReport(base).map((row) => row.reason)).toEqual([
        "run",
        "run",
      ]);
      for (let w = 0; w < base.everyWeeks; w++)
        expect(planRestMask(kept, 0, w)).toBe(planRestMask(base, 0, w));
    }
  });

  it("dia fechado continua folga na semana da vez", () => {
    for (const base of everyPlan(5, [6], [1, 2, 3, 4, 5, 6])) {
      const kept = withKeptLoad(base);
      expect(kept.turnSlots!.every((mask) => (mask & 1) === 1)).toBe(true);
    }
  });

  it("é idempotente e some fora do ritmo híbrido", () => {
    const kept = withKeptLoad(ana());
    expect(withKeptLoad(kept)).toEqual(kept);
    for (const rhythm of ["fixed", "rotating"] as const) {
      const other = { ...kept, rhythm, everyWeeks: 1 };
      delete other.weekendDays;
      expect(withKeptLoad(other).turnSlots).toBeUndefined();
    }
  });

  it("conta quem volta a trabalhar em cada dia", () => {
    expect(weekdayGains(withKeptLoad(ana()), 0)).toEqual([
      0, 0, 0, 1, 0, 0, 0,
    ]);
    expect(weekdayGains(ana(), 0)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("buildRestPlan só troca quando o rascunho pede", () => {
    const draft = {
      openDays: week,
      workDays: 5,
      rhythm: "hybrid" as const,
      everyWeeks: 3,
      weekendDays: [6],
    };
    expect(buildRestPlan(draft, 5).turnSlots).toBeUndefined();
    expect(buildRestPlan({ ...draft, keepLoad: true }, 5).turnSlots).toHaveLength(
      5,
    );
  });
});

const invalid: [string, (p: RestPlan) => void][] = [
  ["tamanho diferente", (p) => p.turnSlots!.pop()],
  ["sem o fim de semana", (p) => (p.turnSlots![0] = maskOf([0, 3]))],
  ["folga fora do previsto", (p) => (p.turnSlots![0] = maskOf([2, 6]))],
  ["menos folgas que a semana normal", (p) => (p.turnSlots![0] = maskOf([6]))],
  [
    "plano não híbrido",
    (p) => {
      p.rhythm = "fixed";
      p.everyWeeks = 1;
      delete p.weekendDays;
    },
  ],
];

describe("Manter carga cheia: validação", () => {
  it.each(invalid)("recusa turnSlots: %s", (_, break_) => {
    const bad = structuredClone(withKeptLoad(ana()));
    break_(bad);
    expect(() => validateRestPlan(bad, 2)).toThrow();
  });

  it("recusa turnSlots sem o dia fechado", () => {
    const bad = structuredClone(
      withKeptLoad(everyPlan(5, [6], [1, 2, 3, 4, 5, 6])[0]),
    );
    bad.turnSlots![0] &= ~1;
    expect(() => validateRestPlan(bad, 2)).toThrow();
  });

  it("backup aceita o campo válido e recusa o adulterado", () => {
    const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
    const data = createWorkspace({
      companyName: "Loja",
      names: ["A", "B"],
      slotEmployees: [0, 1],
      mode: "5X2",
      startDate: "2027-01-04",
      weekdayShift: shift,
      saturdayShift: shift,
      dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
      openDays: week,
      rest: {
        rhythm: "hybrid",
        everyWeeks: 3,
        weekendDays: [6],
        workDays: 5,
      },
      holidayScope: "vitoria-da-conquista",
    });
    const version = data.modelVersions[0];
    version.restPlan = withKeptLoad(version.restPlan!);
    const copy = JSON.parse(JSON.stringify(data));
    expect(validateData(copy).modelVersions[0].restPlan!.turnSlots).toEqual(
      version.restPlan.turnSlots,
    );
    copy.modelVersions[0].restPlan.turnSlots = [0, 0];
    expect(() => validateData(copy)).toThrow();
  });
});

const start = "2027-01-04";
const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
function team(keepLoad: boolean, count = 5) {
  const data = createWorkspace({
    companyName: "Loja",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode: "5X2",
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    openDays: week,
    rest: {
      rhythm: "hybrid",
      everyWeeks: 3,
      weekendDays: [6],
      workDays: 5,
      keepLoad,
    },
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
const minutesOf = (data: ReturnType<typeof team>, monday: string) =>
  Object.values(getWeek(data, monday).minutes);
const positionZero = (data: ReturnType<typeof team>) =>
  Object.entries(data.modelVersions[0].startingPositions).find(
    ([, position]) => position === 0,
  )![0];

describe("Manter carga cheia: cadastro, regras e equipe", () => {
  it("5 pessoas, 5×2, domingo a cada 3 semanas: 40 h em todas as semanas", () => {
    const data = team(true);
    for (let w = 0; w < 6; w++)
      expect(minutesOf(data, addDays(start, w * 7))).toEqual(
        Array(5).fill(2400),
      );
  });

  it("sem a opção, a primeira semana tem 2 pessoas com 32 h", () => {
    expect(
      minutesOf(team(false), start).filter((m) => m === 1920),
    ).toHaveLength(2);
  });

  it("não muda os domingos", () => {
    expect(planSundayRun(team(true).modelVersions[0].restPlan!)).toBe(
      planSundayRun(team(false).modelVersions[0].restPlan!),
    );
  });

  it("mudar o tamanho da equipe recalcula a opção", () => {
    const data = team(true);
    const people = [
      ...data.employees.map(({ id, name }) => ({ id, name })),
      { id: "nova", name: "Pessoa nova" },
    ];
    const next = changeTeam(data, people, "2027-02-01");
    const rest = next.modelVersions.at(-1)!.restPlan!;
    expect(rest.turnSlots).toHaveLength(6);
    expect(rest.turnSlots).toEqual(withKeptLoad(rest).turnSlots);
  });

  it("indisponibilidade posterior no dia devolvido nunca é escalada", () => {
    const data = team(true);
    const id = positionZero(data);
    const plan = data.modelVersions[0].restPlan!;
    const day = keptLoadReport(plan)[0].gainedDays[0];
    data.settings.availabilityVersions = [
      {
        effectiveFrom: start,
        preferences: [{ employeeId: id, unavailableDays: [day] }],
      },
    ];
    const result = getWeek(data, start);
    expect(result.days[day].working).not.toContain(id);
    expect(result.minutes[id]).toBe(1920);
  });

  it("restAvoidAt lê indisponibilidade e preferência pela posição", () => {
    const data = team(false);
    const id = positionZero(data);
    data.settings.availabilityVersions = [
      {
        effectiveFrom: start,
        preferences: [{ employeeId: id, unavailableDays: [1] }],
      },
    ];
    data.settings.planning = {
      preferences: [
        { employeeId: id, unavailableDays: [], preferredOffDays: [2] },
      ],
    } as unknown as typeof data.settings.planning;
    const avoid_ = restAvoidAt(
      data,
      start,
      data.modelVersions[0].startingPositions,
    );
    expect(avoid_[0]).toEqual({ unavailableDays: [1], preferredOffDays: [2] });
    expect(avoid_[1]).toBeUndefined();
  });

  it("ativar numa data futura preserva a semana publicada", () => {
    const published = publishWeek(team(false), start);
    const version = published.modelVersions[0];
    const draft = draftFromVersion(version, published.employees);
    expect(draft.rest.keepLoad).toBe(false);
    draft.rest = { ...draft.rest, keepLoad: true };
    const next = changeModel(
      published,
      ruleChangeFor(
        draft,
        version,
        "2027-01-18",
        "2027-01-18",
        published.employees,
      ),
    );
    expect(next.modelVersions.at(-1)!.restPlan!.turnSlots).toHaveLength(5);
    expect(next.publications).toEqual(published.publications);
    expect(getWeek(next, start)).toEqual(getWeek(published, start));
    expect(minutesOf(next, "2027-01-18")).toEqual(Array(5).fill(2400));
  });

  it("rascunho sem mudanças preserva turnSlots; ligar a chave é mudança", () => {
    const data = team(true);
    const version = data.modelVersions[0];
    const draft = draftFromVersion(version, data.employees);
    const same = changeModel(
      data,
      ruleChangeFor(draft, version, "2027-01-18", "2027-01-18", data.employees),
    );
    expect(same.modelVersions.at(-1)!.restPlan!.turnSlots).toEqual(
      version.restPlan!.turnSlots,
    );
    expect(
      sameRestChoice(draft.rest, { ...draft.rest, keepLoad: false }),
    ).toBe(false);
  });

  it("virada de regra que emenda mais de 6 dias mostra o alerta", () => {
    const data = team(false);
    const next = changeModel(data, {
      mode: "5X2",
      effectiveFrom: "2027-01-18",
      anchorMonday: "2027-01-18",
      coverage: Array(7).fill(1),
      restPlan: {
        openDays: week,
        workDays: 5,
        rhythm: "hybrid",
        everyWeeks: 3,
        weekendDays: [6],
        slots: Array(5).fill(maskOf([3, 4])),
        turnSlots: Array(5).fill(maskOf([4, 6])),
      },
    });
    expect(
      getWeek(next, "2027-01-18").issues.map((issue) => issue.code),
    ).toContain("consecutive_days");
  });
});

function kept(
  count: number,
  workDays: 4 | 5,
  need: number,
  options: { openDays?: number[]; everyWeeks?: number; weekendDays?: number[]; blocked?: number } = {},
) {
  const openDays = options.openDays ?? week;
  const data = createWorkspace({
    companyName: "Loja",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode: (workDays === 5 ? "5X2" : "4X3") as Model,
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    openDays,
    rest: {
      rhythm: "hybrid",
      everyWeeks: options.everyWeeks ?? 3,
      weekendDays: options.weekendDays ?? [6],
      workDays,
      keepLoad: true,
    },
    coverage: Array.from({ length: 7 }, (_, day) =>
      openDays.includes(day) ? Math.min(count, need) : 0,
    ),
    contractWeeklyHours: 40,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  if (options.blocked !== undefined)
    data.settings.availabilityVersions = [
      {
        effectiveFrom: start,
        preferences: [{ employeeId: positionZero(data), unavailableDays: [options.blocked] }],
      },
    ];
  return data;
}
const below = (data: ReturnType<typeof team>, from: string) => {
  let count = 0;
  for (let w = 0; w < 12; w++)
    for (const day of getLiveWeek(data, addDays(from, w * 7)).days)
      if (!day.closed && day.working.length < day.minimum) count++;
  return count;
};

describe("Manter carga cheia: conselho, cartão e sugestões", () => {
  it("cartão e conselho nunca discordam", () => {
    let compared = 0;
    for (const count of [2, 3, 4, 5, 7, 9])
      for (const workDays of [4, 5] as const)
        for (const openDays of [week, [1, 2, 3, 4, 5, 6]])
          for (const everyWeeks of [2, 3])
            for (const need of [1, Math.ceil(count / 2), count - 1, count])
              for (const blocked of [undefined, 3, 6]) {
                if (need < 1) continue;
                const data = kept(count, workDays, need, { openDays, everyWeeks, blocked });
                const diagnosis = diagnoseCapacity(data, start);
                const advice = adviseCoverageFor(data, start);
                const hire = advice.strategies.find((s) => s.kind === "hire");
                const label = `${count} ${workDays} ${openDays.join("")} ${everyWeeks} ${need} ${blocked}`;
                compared++;
                if (diagnosis.noPlanWithin !== undefined) {
                  expect(hire?.covers ?? false, label).toBe(false);
                  continue;
                }
                expect(diagnosis.extraPeople, label).toBe(hire?.newPeople ?? 0);
                if (hire) expect(hire.covers, label).toBe(true);
              }
    expect(compared).toBeGreaterThan(400);
  }, 120_000);

  it("cada opção aplicada pela ação real cumpre e mantém a carga cheia", () => {
    let applied = 0;
    for (const count of [2, 3, 5, 7])
      for (const workDays of [4, 5] as const)
        for (const need of [1, Math.ceil(count / 2), count - 1, count]) {
          if (need < 1) continue;
          const data = kept(count, workDays, need);
          const from = addDays(start, 14);
          for (const strategy of adviseCoverageFor(data, start).strategies) {
            if (strategy.kind === "hire") {
              expect(below(kept(count + strategy.newPeople, workDays, need), start)).toBe(0);
              continue;
            }
            if (!["redistribute", "more-days", "fewer"].includes(strategy.kind)) continue;
            const days = strategy.kind === "more-days" ? strategy.workDays! : workDays;
            const coverage =
              strategy.kind === "fewer"
                ? acceptedMinimums(data, start, strategy.shortDays!)
                : undefined;
            const next = changeModel(data, moreDaysRuleChange(data, start, days, from, coverage));
            const plan = next.modelVersions.at(-1)!.restPlan!;
            if (plan.rhythm === "hybrid") expect(plan.turnSlots).toBeDefined();
            expect(below(next, from), `${count} ${workDays} ${need} ${strategy.kind}`).toBe(0);
            applied++;
          }
        }
    expect(applied).toBeGreaterThan(10);
  }, 120_000);

  it("hora extra de “mais dias” bate com a escala aplicada", () => {
    let compared = 0;
    for (const count of [3, 4, 5, 6, 7])
      for (let need = 2; need <= count; need++) {
        const data = kept(count, 4, need);
        const strategy = adviseCoverageFor(data, start).strategies.find((s) => s.kind === "more-days");
        if (!strategy) continue;
        const from = addDays(start, 21);
        const next = changeModel(data, moreDaysRuleChange(data, start, strategy.workDays!, from));
        const average = (source: ReturnType<typeof team>, monday: string) => {
          const total: Record<string, number> = {};
          for (let w = 0; w < 3; w++) {
            const result = weekOvertime(getWeek(source, addDays(monday, w * 7)), source.settings);
            for (const [id, row] of Object.entries(result))
              total[id] = (total[id] ?? 0) + row.overtimeMinutes / 3;
          }
          return total;
        };
        const before = average(data, start);
        const after = average(next, from);
        const hours = Object.keys(after).reduce(
          (sum, id) => sum + Math.max(0, after[id] - before[id]) / 60,
          0,
        );
        expect(strategy.overtimeHoursPerWeek, `${count} ${need}`).toBeCloseTo(hours, 1);
        compared++;
      }
    expect(compared).toBeGreaterThan(0);
  });

  it("sugestão de folgas e contratação simulada mantêm turnSlots válido", () => {
    let rebalanced = 0;
    for (const count of [3, 4, 5, 6])
      for (const levels of [
        [4, 1, 1, 1, 3, 4, 1],
        [1, 1, 1, 4, 4, 4, 1],
        [1, 4, 4, 1, 1, 3, 3],
      ]) {
        const data = kept(count, 5, 2);
        data.settings.demandProfile = startingProfile(levels, week, "2026-12-05T12:00:00.000Z");
        const input = fitInputFor(data, "2026-12-05")!;
        const analysis = analyzeFit(input);
        if (!analysis.rebalance) continue;
        rebalanced++;
        const plan = validateRestPlan(analysis.rebalance.plan, count);
        expect(plan.turnSlots).toEqual(withKeptLoad(plan).turnSlots);
      }
    expect(rebalanced).toBeGreaterThan(0);
  }, 120_000);
});

describe("Achados da revisão final", () => {
  it("o cartão nunca conta mais gente num dia do que a equipe tem", () => {
    for (const count of [3, 4, 5, 6, 7, 9])
      for (const workDays of [4, 5])
        for (const levels of [
          [4, 1, 1, 1, 3, 4, 1],
          [1, 1, 1, 4, 4, 4, 1],
          [1, 4, 4, 1, 1, 3, 3],
        ]) {
          const names = Array.from({ length: count }, (_, i) => `P${i + 1}`);
          const data = createWorkspace({
            companyName: "Loja",
            names,
            slotEmployees: names.map((_, i) => i),
            mode: (workDays === 5 ? "5X2" : "4X3") as Model,
            startDate: "2027-01-04",
            weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
            saturdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
            openDays: week,
            rest: {
              rhythm: "hybrid",
              everyWeeks: 3,
              weekendDays: [6],
              workDays,
              keepLoad: true,
            },
            coverage: week.map(() => 1),
            contractWeeklyHours: 40,
            holidayScope: "national",
          });
          data.settings.demandProfile = startingProfile(
            levels,
            week,
            "2026-12-05T12:00:00.000Z",
          );
          for (let offset = 0; offset < 3; offset++)
            for (const day of diagnoseCapacity(
              data,
              addDays("2027-01-04", offset * 7),
            ).days)
              expect(day.bestPossible).toBeLessThanOrEqual(count);
        }
  });

  it("sem folga útil para trocar, o motivo não fala em 6 dias seguidos", () => {
    const six = plan([[2]], { workDays: 4, weekendDays: [5, 6] });
    expect(keptLoadReport(six)[0]).toMatchObject({
      swapped: false,
      reason: "no-weekday-rest",
    });
  });
});
