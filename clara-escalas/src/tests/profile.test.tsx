import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getWeek } from "../domain/engine";
import {
  applyAbsence,
  changeModel,
  previewAbsence,
  updateSettings,
} from "../domain/mutations";
import { applyExtraDuties, previewExtraDuties } from "../domain/adjustments";
import { publishWeek } from "../domain/publication";
import { createBackup, parseBackup, validateData } from "../data/schema";
import { seedData } from "../domain/seed";
import { defaultPlanningSettings } from "../domain/planning";
import { maskOf, planLongestRun, planRestMask } from "../domain/restPlan";
import { planSundayRun, sundayRunAllowed } from "../domain/sundayRules";
import {
  modelForWeek,
  restAssignmentFor,
  rotationSequence,
} from "../domain/rotation";
import {
  dayKind,
  dayScore,
  holidayEveDates,
  monthPartOf,
  needOn,
  peakPeople,
  profileFacts,
  profileHasShape,
  startingProfile,
  validateDemandProfile,
  weekdayKind,
  weekdayNeed,
  type DayKind,
  type DemandProfile,
  type ProfileLevel,
} from "../domain/demandProfile";
import {
  analyzeFit,
  ANALYSIS_WEEKS,
  horizonOf,
  MOVE_THRESHOLD,
  referenceSalary,
  rotationAsPlan,
} from "../domain/profileFit";
import {
  fitInputFor,
  holidayDays,
  rebalanceRuleChange,
  suggestionStart,
  upcomingNeeds,
  vacationAdvice,
  weekNeeds,
} from "../domain/profileInsights";
import { recordsAgainstProfile } from "../domain/profileRecords";
import { chooseWeekInsight } from "../features/weekInsightChoice";
import { ReportSheet } from "../features/report/ReportSheet";
import { reportText } from "../features/report/reportText";
import type { AppData, CostSettings, Holiday, Model } from "../domain/types";

const start = "2027-01-04";
/** "Today" for the analysis: the first Monday a change can start is `from`. */
const today = "2027-01-04";
const from = "2027-01-11";
const STAMP = "2027-01-04T12:00:00.000Z";
const ALL = [0, 1, 2, 3, 4, 5, 6];
const EIGHT_HOURS = { start: "08:00", end: "17:00", breakMinutes: 60 };
const SALARY: CostSettings = {
  monthlyDivisor: 220,
  overtimePercent: 50,
  sundayHolidayPercent: 100,
  defaultMonthlySalary: 1800,
  salaries: {},
};

function team(
  mode: Model,
  count: number,
  options: {
    rest?: SetupInput["rest"];
    contract?: number;
    shift?: typeof EIGHT_HOURS;
  } = {},
): AppData {
  const weekly = mode !== "M1" && mode !== "M2";
  const shift = options.shift ?? EIGHT_HOURS;
  const data = createWorkspace({
    companyName: "Padaria",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode,
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    ...(weekly
      ? {
          openDays: ALL,
          rest: options.rest ?? { rhythm: "rotating", everyWeeks: 1 },
        }
      : {}),
    contractWeeklyHours: options.contract ?? 44,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
const months = (busy: number[] = [], calm: number[] = []): ProfileLevel[] =>
  Array.from({ length: 12 }, (_, month) =>
    busy.includes(month) ? 1 : calm.includes(month) ? -1 : 0,
  );
const flat = (calm: number, normal: number, busy: number): DemandProfile => ({
  weekdays: [0, 0, 0, 0, 0, 0, 0],
  monthParts: [0, 0, 0],
  months: months(),
  holidayEves: false,
  calmPeople: calm,
  normalPeople: normal,
  busyPeople: busy,
  updatedAt: STAMP,
});
/** Calm Monday and Tuesday, busy Friday and Saturday, end of month and December. */
const busyWeekEnd = (calm = 3, normal = 4, busy = 5): DemandProfile => ({
  ...flat(calm, normal, busy),
  weekdays: [-1, -1, 0, 0, 1, 1, 0],
  monthParts: [0, 0, 1],
  months: months([11]),
});
const withProfile = (data: AppData, profile: DemandProfile, salary = true) =>
  updateSettings(data, {
    demandProfile: profile,
    ...(salary ? { costs: SALARY } : {}),
  });
function analysisOf(data: AppData) {
  const input = fitInputFor(data, today)!;
  return { input, analysis: analyzeFit(input) };
}
const bits = (mask: number) =>
  ALL.filter((day) => (mask & (1 << day)) !== 0).length;
const warnings = (data: AppData, monday: string) =>
  getWeek(data, monday)
    .issues.map((issue) => `${issue.code}:${issue.employeeId ?? ""}`)
    .sort();

describe("movimento: respostas e tipos de dia", () => {
  it("valida as respostas e recusa combinações impossíveis", () => {
    const good = busyWeekEnd();
    expect(() => validateDemandProfile(undefined)).not.toThrow();
    expect(() => validateDemandProfile(good)).not.toThrow();
    const bad: Partial<DemandProfile>[] = [
      { weekdays: [0, 0, 0, 0, 0, 0] },
      { monthParts: [0, 2 as never, 0] },
      { months: months().slice(1) },
      { calmPeople: 5 },
      { busyPeople: 3 },
      { calmPeople: 0 },
      { busyPeople: 31 },
      { normalPeople: 4.5 },
      { note: "x".repeat(501) },
      { updatedAt: "ontem" },
      { holidayEves: "sim" as never },
    ];
    for (const change of bad)
      expect(() => validateDemandProfile({ ...good, ...change })).toThrow();
  });

  it("começa pelos mínimos salvos, sem inventar falta", () => {
    // Saturday is the lightest day; Monday and Friday the heaviest.
    const profile = startingProfile(
      [5, 4, 4, 4, 5, 3, 0],
      [0, 1, 2, 3, 4, 5],
      STAMP,
    );
    expect(profile).toMatchObject({
      calmPeople: 3,
      normalPeople: 4,
      busyPeople: 5,
      weekdays: [1, 0, 0, 0, 1, -1, 0],
      monthParts: [0, 0, 0],
      months: months(),
      holidayEves: false,
    });
    expect([0, 1, 2, 3, 4, 5].map((day) => weekdayNeed(profile, day))).toEqual([
      5, 4, 4, 4, 5, 3,
    ]);
    expect(() => validateDemandProfile(profile)).not.toThrow();
    const even = startingProfile([3, 3, 3, 3, 3, 3, 3], ALL, STAMP);
    expect(even).toMatchObject({
      calmPeople: 3,
      normalPeople: 3,
      busyPeople: 4,
      weekdays: [0, 0, 0, 0, 0, 0, 0],
    });
    expect(profileHasShape(even)).toBe(false);
    expect(profileHasShape({ ...even, holidayEves: true })).toBe(true);
    // An open day never asks for fewer than one person.
    expect(
      startingProfile([0, 2, 2, 2, 2, 2, 0], [0, 1, 2, 3, 4, 5], STAMP)
        .calmPeople,
    ).toBe(1);
  });

  it("separa as épocas do mês, as vésperas de feriado e o tipo de cada data", () => {
    expect(
      [
        "2027-01-01",
        "2027-01-10",
        "2027-01-11",
        "2027-01-20",
        "2027-01-21",
        "2027-02-28",
      ].map(monthPartOf),
    ).toEqual([0, 0, 1, 1, 2, 2]);
    const holidays = ["2027-04-20", "2027-04-21", "2027-12-25"].map(
      (date, index): Holiday => ({
        id: `h${index}`,
        date,
        title: "Feriado",
        level: "custom",
        verification: "confirmed",
        operation: "closed",
      }),
    );
    // Two holidays in a row: only the day before the first one is an eve.
    expect([...holidayEveDates(holidays)].sort()).toEqual([
      "2027-04-19",
      "2027-12-24",
    ]);

    const profile: DemandProfile = {
      ...busyWeekEnd(2, 3, 5),
      months: months([11], [1]),
      holidayEves: true,
    };
    expect(peakPeople(profile)).toBe(7);
    const cases: [string, boolean, DayKind, number][] = [
      ["2027-01-06", false, "normal", 3], // usual Wednesday
      ["2027-01-04", false, "calm", 2], // calm Monday
      ["2027-01-08", false, "busy", 5], // busy Friday
      ["2027-01-29", false, "peak", 7], // busy Friday at the end of the month
      ["2027-12-31", false, "peak", 7], // and in December: still a peak
      ["2027-02-01", false, "calm", 2], // calm Monday in a calm month
      ["2027-01-06", true, "busy", 5], // the day before a holiday
    ];
    for (const [date, eve, kind, need] of cases) {
      expect(dayKind(profile, date, eve)).toBe(kind);
      expect(needOn(profile, date, eve)).toBe(need);
    }
    expect(dayScore(profile, "2027-12-31")).toBe(3);
    expect(
      dayKind({ ...profile, holidayEves: false }, "2027-01-06", true),
    ).toBe("normal");
    expect(weekdayKind(profile, 4)).toBe("busy");
    expect(weekdayNeed(profile, 0)).toBe(2);
    expect(peakPeople({ ...profile, busyPeople: 3 })).toBe(3);
  });

  it("descreve o perfil em frases simples, sem os dias fechados", () => {
    const profile: DemandProfile = {
      ...busyWeekEnd(),
      months: months([11], [1]),
      holidayEves: true,
    };
    expect(profileFacts(profile, ALL)).toEqual([
      "Sexta e sábado são os dias mais cheios da semana.",
      "Segunda e terça são os dias mais calmos.",
      "Fim do mês é mais cheio.",
      "Dezembro: mês mais cheio.",
      "Fevereiro: mês mais calmo.",
      "Véspera de feriado costuma ser mais cheia.",
    ]);
    expect(profileFacts(profile, [0, 2, 3, 4, 6]).slice(0, 2)).toEqual([
      "Sexta é o dia mais cheio da semana.",
      "Segunda é o dia mais calmo.",
    ]);
    expect(profileFacts(flat(2, 3, 4), ALL)).toEqual([
      "O movimento é parecido em todos os dias, meses e épocas.",
    ]);
  });
});

const CONFIGS: [string, () => AppData, [number, number, number]][] = [
  ["5×2 em rodízio", () => team("5X2", 6), [3, 4, 5]],
  [
    "5×2 com folga fixa",
    () => team("5X2", 6, { rest: { rhythm: "fixed", everyWeeks: 1 } }),
    [3, 4, 5],
  ],
  [
    "6×1 híbrida",
    () =>
      team("6X1", 5, {
        rest: { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6] },
      }),
    [3, 4, 5],
  ],
  ["4×3 em rodízio", () => team("4X3", 7), [3, 4, 5]],
  ["rodízio 02", () => team("M2", 5), [2, 3, 4]],
  ["rodízio 01", () => team("M1", 6), [4, 5, 6]],
];

describe("movimento: folgas nos dias certos", () => {
  it.each(CONFIGS)(
    "%s: a sugestão só melhora e respeita as regras",
    (_, make, people) => {
      const data = withProfile(make(), busyWeekEnd(...people));
      const { input, analysis } = analysisOf(data);
      expect(analysis.start).toBe(from);
      expect(analysis.weeks).toBe(ANALYSIS_WEEKS);
      const rebalance = analysis.rebalance!;
      expect(rebalance).not.toBeNull();
      expect(rebalance.before).toEqual(analysis.current);
      expect(rebalance.after.shortDays).toBeLessThan(
        rebalance.before.shortDays,
      );
      expect(rebalance.after.dates).toBe(rebalance.before.dates);
      const before = input.plan;
      const after = rebalance.plan;
      // Same people, same rest days each, closed days still closed.
      const closed = maskOf(
        ALL.filter((day) => !before.openDays.includes(day)),
      );
      expect(after.slots).toHaveLength(before.slots.length);
      after.slots.forEach((mask, position) => {
        expect(bits(mask)).toBe(bits(before.slots[position]));
        expect(mask & closed).toBe(closed);
      });
      if (before.rhythm === "hybrid") {
        const weekend = maskOf(before.weekendDays ?? []);
        after.slots.forEach((mask, position) =>
          expect(mask & weekend).toBe(before.slots[position] & weekend),
        );
      }
      expect(rebalance.restDelta.reduce((sum, value) => sum + value, 0)).toBe(
        0,
      );
      expect(planLongestRun(after)).toBeLessThanOrEqual(
        Math.max(6, planLongestRun(before)),
      );
      const run = planSundayRun(after);
      expect(
        sundayRunAllowed(run, input.sundayRule) || run <= planSundayRun(before),
      ).toBe(true);
      // Minimums only come down, where rest days arrived.
      rebalance.coverage.forEach((value, day) => {
        expect(value).toBeLessThanOrEqual(input.coverage[day]);
        if (value < input.coverage[day])
          expect(rebalance.restDelta[day]).toBeGreaterThan(0);
      });
      expect(rebalance.converted).toBe(
        input.mode === "M1" || input.mode === "M2",
      );
      expect(rebalance.mode).toBe(rebalance.converted ? "5X2" : input.mode);
      // Every listed move changes someone's rest days.
      expect(rebalance.moves.length).toBeGreaterThan(0);
      for (const move of rebalance.moves)
        expect(move.from).not.toEqual(move.to);
    },
  );

  it.each(CONFIGS)(
    "%s: aplicar a sugestão preserva o passado e não cria alertas",
    (_, make, people) => {
      let data = withProfile(make(), busyWeekEnd(...people));
      data = publishWeek(data, start);
      const { analysis } = analysisOf(data);
      const rebalance = analysis.rebalance!;
      // Any of the Mondays the screen offers.
      for (let offset = 0; offset < 8; offset++) {
        const effective = addDays(from, offset * 7);
        const next = changeModel(
          data,
          rebalanceRuleChange(data, rebalance, effective),
        );
        expect(next.publications).toEqual(data.publications);
        expect(getWeek(next, start)).toEqual(getWeek(data, start));
        expect(getWeek(next, addDays(effective, -7))).toEqual(
          getWeek(data, addDays(effective, -7)),
        );
        const version = modelForWeek(next, effective);
        expect(version.restPlan).toEqual(rebalance.plan);
        expect(version.coverage).toEqual(rebalance.coverage);
        expect(version.mode).toBe(rebalance.mode);
        for (let week = 0; week < 4; week++) {
          const monday = addDays(effective, week * 7);
          const after = warnings(next, monday);
          expect(after).toEqual(
            warnings(data, monday).filter((code) => after.includes(code)),
          );
        }
        // The analysis of the new rule finds nothing else to move.
        if (offset === 0)
          expect(analyzeFit(fitInputFor(next, today)!).rebalance).toBeNull();
      }
    },
  );

  it("perfil sem diferenças entre os dias: nada muda", () => {
    for (const [, make] of CONFIGS) {
      const data = make();
      const version = data.modelVersions[0];
      const open = ALL.filter((day) => version.coverage[day] > 0);
      const profile = startingProfile(version.coverage, open, STAMP);
      const { analysis } = analysisOf(withProfile(data, profile));
      expect(analysis.rebalance).toBeNull();
    }
  });

  it("respeita a indisponibilidade de cada pessoa", () => {
    const data = withProfile(
      team("5X2", 6, { rest: { rhythm: "fixed", everyWeeks: 1 } }),
      busyWeekEnd(),
    );
    const ids = data.employees.map((employee) => employee.id);
    // Everyone who rests on Friday or Saturday cannot work there anyway.
    const plan = modelForWeek(data, start).restPlan!;
    const blocked = new Map<string, number[]>();
    plan.slots.forEach((mask, position) => {
      const days = [4, 5].filter((day) => (mask & (1 << day)) !== 0);
      if (days.length) blocked.set(ids[position], days);
    });
    data.settings.planning = {
      ...defaultPlanningSettings(),
      operatingDays: ALL,
      preferences: [...blocked].map(([employeeId, days]) => ({
        employeeId,
        preferredOffDays: [],
        unavailableDays: days,
      })),
    };
    const { input, analysis } = analysisOf(data);
    for (const [id, days] of blocked)
      expect(
        input.people.find((person) => person.id === id)!.unavailable,
      ).toEqual(days);
    const after = analysis.rebalance?.plan.slots ?? input.plan.slots;
    after.forEach((mask, position) => {
      const removed = input.plan.slots[position] & ~mask;
      for (const day of ALL)
        if (removed & (1 << day))
          expect(input.people[position].unavailable).not.toContain(day);
    });
  });

  it("é determinística e não muda a entrada", () => {
    const data = withProfile(team("5X2", 6), busyWeekEnd());
    const input = fitInputFor(data, today)!;
    const copy = structuredClone(input);
    const first = analyzeFit(input);
    expect(analyzeFit(copy)).toEqual(first);
    expect(input).toEqual(copy);
    expect(horizonOf(input)).toHaveLength(52 * 7);
    expect(MOVE_THRESHOLD).toBe(2);
  });

  it("rodízios 01 e 02 viram o mesmo rodízio semanal, folga por folga", () => {
    for (const [mode, count] of [
      ["M1", 5],
      ["M2", 5],
      ["M1", 8],
      ["M2", 12],
    ] as const) {
      const data = team(mode, count);
      const version = modelForWeek(data, start);
      const plan = rotationAsPlan(rotationSequence(mode, count));
      for (let week = 0; week < count * 2; week++)
        for (let position = 0; position < count; position++)
          expect(planRestMask(plan, position, week)).toBe(
            (1 << restAssignmentFor(version, position, week)) | (1 << 6),
          );
    }
  });
});

describe("movimento: hora extra, contratar ou temporário", () => {
  it("sem falta: a equipe dá conta", () => {
    const data = withProfile(team("5X2", 6), flat(3, 4, 5));
    const { advice } = analysisOf(data).analysis;
    expect(advice.verdict).toBe("enough");
    expect(advice.hire).toBeNull();
    expect(advice.overtime.shortPerMonth).toBe(0);
    expect(advice.peakMonths).toEqual([]);
    expect(advice.temporary).toBeNull();
  });

  it("falta pouca: hora extra sai mais em conta, somada no mês", () => {
    const profile = {
      ...flat(3, 4, 5),
      monthParts: [0, 0, 1] as ProfileLevel[],
    };
    const { advice } = analysisOf(
      withProfile(team("5X2", 6), profile),
    ).analysis;
    expect(advice.verdict).toBe("overtime");
    expect(advice.costKnown).toBe(true);
    expect(advice.overtime.uncoveredPerMonth).toBe(0);
    expect(advice.overtime.callDaysPerMonth).toBeGreaterThan(0);
    expect(advice.overtime.overtimeCostPerMonth!).toBeGreaterThan(0);
    expect(advice.overtime.totalCostPerMonth!).toBeLessThan(
      advice.hire!.totalCostPerMonth!,
    );
    expect(advice.hire!.hireCostPerMonth).toBe(1800);
    // 220 / 1.5: about 147 overtime hours cost one monthly salary.
    expect(advice.breakEvenHours).toBeCloseTo(146.67, 1);
    expect(advice.limitsKnown).toBe(true);
  });

  it("sem salário: compara pelas horas e não inventa valores", () => {
    const profile = {
      ...flat(3, 4, 5),
      monthParts: [0, 0, 1] as ProfileLevel[],
    };
    const { advice } = analysisOf(
      withProfile(team("5X2", 6), profile, false),
    ).analysis;
    expect(advice.costKnown).toBe(false);
    expect(advice.hire!.hireCostPerMonth).toBeNull();
    expect(advice.hire!.totalCostPerMonth).toBeNull();
    expect(advice.verdict).toBe("overtime");
    expect(advice.overtime.overtimeMinutesPerMonth / 60).toBeLessThan(
      advice.breakEvenHours,
    );
    expect(
      referenceSalary({ ...SALARY, defaultMonthlySalary: undefined }),
    ).toBe(undefined);
    expect(
      referenceSalary({
        ...SALARY,
        defaultMonthlySalary: undefined,
        salaries: { F1: 2000, F2: 3000 },
      }),
    ).toBe(2500);
  });

  it("hora extra demais: contratar sai mais em conta", () => {
    const data = withProfile(team("5X2", 10, { contract: 40 }), flat(7, 8, 9));
    const { advice } = analysisOf(data).analysis;
    expect(advice.verdict).toBe("hire");
    expect(advice.hire!.totalCostPerMonth!).toBeLessThan(
      advice.overtime.totalCostPerMonth!,
    );
    expect(advice.overtime.overtimeMinutesPerMonth / 60).toBeGreaterThan(
      advice.breakEvenHours,
    );
  });

  it("sem como cobrir a folga semanal: um folguista nos dias que faltam", () => {
    const data = withProfile(
      team("6X1", 3, { rest: { rhythm: "fixed", everyWeeks: 1 } }),
      flat(3, 3, 3),
    );
    const { advice } = analysisOf(data).analysis;
    // Calls cannot cover: more people are needed. A part-time person on the
    // three days with one rest each costs less than one more salary.
    expect(advice.verdict).toBe("part-time");
    expect(advice.partTime!.days).toHaveLength(3);
    expect(advice.partTime!.weeklyHours).toBe(24);
    expect(advice.partTime!.uncoveredPerMonth).toBe(0);
    expect(advice.partTime!.totalCostPerMonth!).toBeCloseTo((24 / 44) * 1800, 6);
    expect(advice.partTime!.totalCostPerMonth!).toBeLessThan(
      advice.hire!.totalCostPerMonth!,
    );
    // Nobody can be called without losing the only rest day of the week.
    expect(advice.overtime.callDaysPerMonth).toBe(0);
    expect(advice.overtime.uncoveredPerMonth).toBeCloseTo(
      advice.overtime.shortPerMonth,
    );
    expect(advice.hire!.uncoveredPerMonth).toBeLessThan(
      advice.overtime.uncoveredPerMonth,
    );
    // 6 × 8 h = 48 h against 44 h: overtime the arrangement already has.
    expect(advice.baseOvertimeMinutesPerMonth).toBeGreaterThan(0);
  });

  it("falta só numa época do ano: reforço temporário nesses meses", () => {
    const data = withProfile(
      team("5X2", 6, { rest: { rhythm: "fixed", everyWeeks: 1 } }),
      busyWeekEnd(),
    );
    const { advice } = analysisOf(data).analysis;
    expect(advice.verdict).toBe("temporary");
    expect(advice.peakMonths).toEqual([11]);
    expect(advice.temporary).toMatchObject({ reason: "gap", months: [11] });
    expect(advice.seasonUncovered).toBeGreaterThanOrEqual(1);
    expect(advice.temporary!.costPerMonth!).toBeLessThan(
      advice.hire!.totalCostPerMonth!,
    );
  });

  it("hora extra acima de um salário só em poucos meses: temporário", () => {
    const data = withProfile(
      team("5X2", 20, {
        contract: 40,
        shift: { start: "07:00", end: "20:00", breakMinutes: 60 },
      }),
      { ...flat(12, 14, 17), months: months([0, 10, 11]) },
    );
    const { advice } = analysisOf(data).analysis;
    expect(advice.verdict).toBe("temporary");
    expect(advice.temporary).toMatchObject({
      reason: "cost",
      months: [0, 10, 11],
    });
    expect(advice.temporary!.costPerMonth!).toBeLessThan(
      Math.min(
        advice.overtime.totalCostPerMonth!,
        advice.hire!.totalCostPerMonth!,
      ),
    );
  });

  it("falta espalhada pelo ano: folguista o ano todo, não temporário", () => {
    const data = withProfile(team("5X2", 6), busyWeekEnd());
    const { advice } = analysisOf(data).analysis;
    expect(advice.verdict).toBe("part-time");
    expect(advice.temporary).toBeNull();
    expect(advice.partTime!.weeklyHours).toBeLessThanOrEqual(30);
    expect(advice.partTime!.uncoveredPerMonth).toBeLessThan(0.5);
    expect(advice.partTime!.uncoveredPerMonth).toBeLessThan(
      advice.overtime.uncoveredPerMonth,
    );
    expect(advice.partTime!.totalCostPerMonth!).toBeLessThan(
      advice.hire!.totalCostPerMonth!,
    );
  });

  it("sem meio período possível (equipe de 30), o folguista não aparece", () => {
    const data = withProfile(team("5X2", 30), busyWeekEnd(20, 25, 30));
    expect(analysisOf(data).analysis.advice.partTime).toBeNull();
  });

  it("equipe de 30: sem cenário de contratação, mas a falta aparece", () => {
    const data = withProfile(team("5X2", 30), busyWeekEnd(20, 25, 30));
    const { advice } = analysisOf(data).analysis;
    expect(advice.hire).toBeNull();
    expect(advice.verdict).toBe("hire-needed");
    expect(advice.overtime.uncoveredPerMonth).toBeGreaterThan(0.5);
  });

  it("só a hora extra acrescentada entra na conta", () => {
    // 5 × 8 h = 40 h against a 30 h limit: every call is overtime, and the
    // 10 h a week the schedule already has stay apart.
    const profile = {
      ...flat(3, 4, 5),
      monthParts: [0, 0, 1] as ProfileLevel[],
    };
    const data = withProfile(team("5X2", 6, { contract: 30 }), profile);
    const { advice } = analysisOf(data).analysis;
    expect(advice.overtime.overtimeMinutesPerMonth).toBeCloseTo(
      advice.overtime.callMinutesPerMonth,
    );
    expect(advice.baseOvertimeMinutesPerMonth / 60).toBeCloseTo(
      ((6 * 10 * 52) / 12) * (52 / 52),
      0,
    );
    const contract44 = analysisOf(withProfile(team("5X2", 6), profile)).analysis
      .advice;
    expect(contract44.overtime.overtimeMinutesPerMonth).toBeLessThan(
      contract44.overtime.callMinutesPerMonth,
    );
    expect(contract44.baseOvertimeMinutesPerMonth).toBe(0);
  });

  it("sem carga semanal: reforço além da escala conta como hora extra", () => {
    const profile = {
      ...flat(3, 4, 5),
      monthParts: [0, 0, 1] as ProfileLevel[],
    };
    const base = team("5X2", 6);
    delete base.settings.contractWeeklyHours;
    const { advice } = analysisOf(withProfile(base, profile)).analysis;
    expect(advice.limitsKnown).toBe(false);
    expect(advice.overtime.callMinutesPerMonth).toBeGreaterThan(0);
    expect(advice.overtime.overtimeMinutesPerMonth).toBeCloseTo(
      advice.overtime.callMinutesPerMonth,
    );
    expect(advice.baseOvertimeMinutesPerMonth).toBe(0);
  });

  it("o que já passou não entra: chamadas antigas não mudam a conta", () => {
    const data = withProfile(team("5X2", 6), busyWeekEnd());
    const week = getWeek(data, start);
    const day = week.days.find((item) => item.off.length > 0)!;
    const called = applyExtraDuties(
      data,
      previewExtraDuties(data, [{ date: day.date, employeeId: day.off[0] }]),
      { acknowledgeWarnings: true },
    );
    expect(getWeek(called, start).days[day.weekday].working).toContain(
      day.off[0],
    );
    expect(analysisOf(called).analysis).toEqual(analysisOf(data).analysis);
  });
});

describe("movimento: dados, semanas e privacidade", () => {
  it("salva no perfil, valida no esquema e atravessa o backup", () => {
    const profile = {
      ...busyWeekEnd(),
      note: "Dia 5 é pagamento da prefeitura",
    };
    const data = withProfile(team("5X2", 6), profile);
    expect(data.settings.demandProfile).toEqual(profile);
    expect(data.audit.at(-1)?.type).toBe("settings");
    expect(validateData(data).settings.demandProfile).toEqual(profile);
    const restored = parseBackup(JSON.stringify(createBackup(data)));
    expect(restored.data.settings.demandProfile).toEqual(profile);
    // Earlier data without a profile stays valid.
    expect(validateData(seedData()).settings.demandProfile).toBeUndefined();
    const broken = structuredClone(data);
    broken.settings.demandProfile!.calmPeople = 9;
    expect(() => validateData(broken)).toThrow();
    const short = structuredClone(data);
    short.settings.demandProfile!.weekdays = [0, 0, 0];
    expect(() => validateData(short)).toThrow();
    expect(() =>
      updateSettings(data, {
        demandProfile: { ...profile, busyPeople: 2 },
      }),
    ).toThrow(/dia calmo/);
  });

  it("começa a sugestão depois da última regra agendada", () => {
    const data = withProfile(team("5X2", 6), busyWeekEnd());
    expect(suggestionStart(data, today)).toEqual({
      lastRule: start,
      start: from,
    });
    const later = changeModel(data, {
      mode: "5X2",
      effectiveFrom: "2027-02-01",
    });
    expect(suggestionStart(later, today)).toEqual({
      lastRule: "2027-02-01",
      start: "2027-02-08",
    });
    expect(fitInputFor(later, today)!.start).toBe("2027-02-08");
    expect(fitInputFor(team("5X2", 6), today)).toBeNull();
  });

  it("lê as semanas reais contra o movimento e mostra o reforço", () => {
    const profile = busyWeekEnd();
    const data = withProfile(team("5X2", 6), profile);
    const week = getWeek(data, from);
    const needs = weekNeeds(week, profile, new Set());
    expect(needs).toHaveLength(7);
    for (const day of needs) {
      expect(day.need).toBe(needOn(profile, day.date));
      expect(day.working).toBe(week.days[day.weekday].working.length);
    }
    const upcoming = upcomingNeeds(data, profile, from, 4, undefined, today);
    expect(upcoming.map((item) => item.monday)).toEqual([
      "2027-01-11",
      "2027-01-18",
      "2027-01-25",
      "2027-02-01",
    ]);
    const target = upcoming.find((item) => item.gaps.length)!;
    expect(target.missing).toBe(
      target.gaps.reduce((sum, day) => sum + day.need - day.working, 0),
    );
    const gap = target.gaps[0];
    const resting = getWeek(data, target.monday).days[gap.weekday].off[0];
    const reinforced = applyExtraDuties(
      data,
      previewExtraDuties(data, [{ date: gap.date, employeeId: resting }]),
      { acknowledgeWarnings: true },
    );
    const after = upcomingNeeds(
      reinforced,
      profile,
      target.monday,
      1,
      undefined,
      today,
    )[0];
    expect(after.missing).toBe(target.missing - 1);
    // Days before today are not counted as gaps any more.
    const later = upcomingNeeds(
      data,
      profile,
      from,
      1,
      undefined,
      "2027-01-14",
    );
    expect(later[0].gaps.every((day) => day.date >= "2027-01-14")).toBe(true);
    expect(later[0].days).toHaveLength(7);
  });

  it("feriados: fechados, abertos e véspera", () => {
    const data = team("5X2", 6);
    data.dismissedHolidays = [];
    const days = holidayDays(data, "2027-01-04", "2027-12-31");
    const all = [...days.closed, ...days.open];
    expect(all).toContain("2027-12-25");
    expect(days.eves.has("2027-12-24")).toBe(true);
    expect(new Set(days.closed).size + new Set(days.open).size).toBe(
      new Set(all).size,
    );
  });

  it("férias: meses calmos são melhores, meses cheios aparecem", () => {
    let data = withProfile(team("5X2", 6), {
      ...busyWeekEnd(),
      months: months([11], [1, 2]),
    });
    const input = {
      employeeId: data.employees[0].id,
      start: "2027-12-06",
      end: "2027-12-17",
      category: "Férias" as const,
    };
    data = applyAbsence(data, previewAbsence(data, input), "Férias combinadas");
    const advice = vacationAdvice(data, data.settings.demandProfile!, today);
    expect(advice.calmMonths).toEqual([1, 2]);
    expect(advice.busyMonths).toEqual([11]);
    expect(advice.conflicts).toEqual([
      {
        name: "Pessoa 1",
        start: "2027-12-06",
        end: "2027-12-17",
        months: [11],
      },
    ]);
    // Past vacations no longer show up.
    expect(
      vacationAdvice(data, data.settings.demandProfile!, "2028-01-10")
        .conflicts,
    ).toEqual([]);
  });

  it("compara com o movimento registrado só com registros suficientes", () => {
    const data = withProfile(team("5X2", 6), busyWeekEnd());
    expect(recordsAgainstProfile(data, busyWeekEnd())).toBeNull();
    const observations = Array.from({ length: 14 }, (_, index) => {
      const date = addDays("2026-11-02", index);
      const weekday = index % 7;
      return { date, volume: weekday === 4 ? 300 : 100 + weekday };
    });
    data.settings.planning = {
      ...defaultPlanningSettings(),
      operatingDays: ALL,
      observations,
    };
    expect(recordsAgainstProfile(data, busyWeekEnd())).toEqual({
      records: 14,
      busiest: [4],
      matches: true,
    });
    expect(recordsAgainstProfile(data, flat(3, 4, 5))).toMatchObject({
      matches: false,
    });
  });

  it("a sugestão da semana: perfil, reforço e rodízio, nessa ordem", () => {
    expect(chooseWeekInsight(false, [], null, today)?.action.kind).toBe(
      "profile",
    );
    const profile = busyWeekEnd();
    const data = withProfile(team("5X2", 6), profile);
    const { analysis } = analysisOf(data);
    const needs = weekNeeds(getWeek(data, from), profile, new Set());
    const gap = needs.find(
      (day) => day.working >= day.minimum && day.working < day.need,
    );
    const choice = chooseWeekInsight(true, needs, analysis, today)!;
    if (gap) {
      expect(choice.action).toMatchObject({ kind: "call" });
      expect(choice.title).toMatch(/dia (cheio|pico|normal|calmo)/);
    } else expect(choice.action.kind).toBe("suggestions");
    const covered = needs.map((day) => ({ ...day, working: day.need }));
    const rebalance = chooseWeekInsight(true, covered, analysis, today)!;
    expect(rebalance.action.kind).toBe("suggestions");
    expect(rebalance.detail).not.toMatch(/\b0 dias? a mais|-\d/);
    expect(chooseWeekInsight(true, covered, null, today)).toBeNull();
    // A gap that already passed is not suggested.
    if (gap)
      expect(
        chooseWeekInsight(true, needs, analysis, addDays(from, 7))?.action.kind,
      ).toBe("suggestions");
  });

  it("o movimento e a anotação nunca vão para o relatório da equipe", () => {
    let data = withProfile(team("5X2", 6), {
      ...busyWeekEnd(),
      note: "ANOTACAO-SECRETA pagamento do INSS",
    });
    data = publishWeek(data, start);
    const snapshot = data.publications[0].snapshot;
    const outputs = [
      JSON.stringify(snapshot),
      reportText(snapshot, 1),
      renderToStaticMarkup(
        <ReportSheet
          snapshot={snapshot}
          version={1}
          generatedAt="2027-01-04T12:00:00Z"
        />,
      ),
    ];
    for (const output of outputs)
      for (const forbidden of [
        "ANOTACAO-SECRETA",
        "demandProfile",
        "busyPeople",
        "pelo que você contou",
        "Dia cheio",
        "dia cheio",
        "pico",
      ])
        expect(output).not.toContain(forbidden);
  });
});
