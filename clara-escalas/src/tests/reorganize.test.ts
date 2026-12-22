import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getLiveWeek } from "../domain/engine";
import { legacyDayShifts, modelForWeek } from "../domain/rotation";
import { changeModel } from "../domain/mutations";
import { diagnoseCapacity } from "../domain/capacity";
import {
  acceptedMinimums,
  adviseCoverageFor,
  moreDaysRuleChange,
} from "../domain/coveragePlan";
import { adviseCoverage } from "../domain/coverageAdvisor";
import {
  checkArrangement,
  distributeRest,
  restQuotas,
  slotRestDays,
  type RestAvoid,
} from "../domain/restPlan";
import type { AppData, Model, RestRhythm } from "../domain/types";

/**
 * CLARA 2.14 · reorganizing rests (audit point 5). Someone who cannot work a
 * weekday rests there first, only the rests a minimum needs change day, and
 * the advice, the capacity diagnosis and the saved rule read the same plan.
 */
const START = "2027-01-04";
const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };
const ALL = [0, 1, 2, 3, 4, 5, 6];

function workspace(options: {
  names: string[];
  need: number | number[];
  rhythm?: RestRhythm;
  workDays?: number;
  openDays?: number[];
  everyWeeks?: number;
}): AppData {
  const openDays = options.openDays ?? ALL;
  const rhythm = options.rhythm ?? "fixed";
  const workDays = options.workDays ?? 5;
  const mode: Model =
    workDays === 6 ? "6X1" : workDays === 5 ? "5X2" : workDays === 4 ? "4X3" : "CUSTOM";
  const input: SetupInput = {
    companyName: "Unidade",
    names: options.names,
    mode,
    startDate: START,
    slotEmployees: options.names.map((_, index) => index),
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays,
    holidayScope: "national",
    rest: {
      rhythm,
      everyWeeks:
        rhythm === "fixed" ? 1 : (options.everyWeeks ?? (rhythm === "hybrid" ? 3 : 1)),
      workDays,
      ...(rhythm === "hybrid" ? { weekendDays: [6] } : {}),
    },
    coverage: ALL.map((day) =>
      openDays.includes(day)
        ? Array.isArray(options.need)
          ? options.need[day]
          : Math.min(options.names.length, options.need)
        : 0,
    ),
    contractWeeklyHours: 44,
  };
  const data = createWorkspace(input);
  // Holidays would change single weeks; these checks read regular weeks.
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

function unavailable(data: AppData, rows: Record<string, number[]>): AppData {
  data.settings.availabilityVersions = [
    {
      effectiveFrom: START,
      preferences: Object.entries(rows).map(([name, days]) => ({
        employeeId: data.employees.find((person) => person.name === name)!.id,
        unavailableDays: days,
      })),
    },
  ];
  return data;
}

const below = (data: AppData, from: string, weeks = 6) => {
  let count = 0;
  for (let week = 0; week < weeks; week++)
    for (const day of getLiveWeek(data, addDays(from, week * 7)).days)
      if (!day.closed && day.working.length < day.minimum) count++;
  return count;
};

/** Deterministic pseudo-random numbers for the property checks. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
function subsets(days: readonly number[], size: number): number[][] {
  if (size === 0) return [[]];
  return days.flatMap((day, index) =>
    subsets(days.slice(index + 1), size - 1).map((rest) => [day, ...rest]),
  );
}

describe("Reorganizar as folgas (CLARA 2.14)", () => {
  it("a folga vai para o dia em que a pessoa não pode trabalhar: a mesma equipe cobre sem custo", () => {
    // A cannot work Monday or Tuesday; 3 people in 5×2 cover 2 a day only
    // when A rests exactly on those days (found by brute force in the audit).
    const advice = adviseCoverage({
      people: [
        { id: "a", name: "A", unavailable: [0, 1], keepRest: [5, 6] },
        { id: "b", name: "B", keepRest: [2, 3] },
        { id: "c", name: "C", keepRest: [4, 5] },
      ],
      openDays: ALL,
      workDays: 5,
      need: [2, 2, 2, 2, 2, 2, 2],
      shiftMinutes: Array(7).fill(480),
      restWeeks: [[[5, 6], [2, 3], [4, 5]]],
      costs: {
        monthlyDivisor: 220,
        overtimePercent: 50,
        sundayHolidayPercent: 100,
        defaultMonthlySalary: 2000,
      },
      restRule: { rhythm: "fixed", everyWeeks: 1 },
    });
    expect(advice.status).toBe("fixable");
    expect(advice.structuralMissing).toBe(0);
    expect(advice.recommended).toBe("redistribute");
    const redistribute = advice.strategies.find((s) => s.kind === "redistribute")!;
    expect(redistribute.covers).toBe(true);
    expect(redistribute.restChanges?.find((change) => change.name === "A")?.to).toEqual([0, 1]);
  });

  it("a ação salva o plano do conselho: Ana trabalha os 5 dias e nenhum dia fica abaixo do mínimo", () => {
    const data = unavailable(workspace({ names: ["Ana", "Bia", "Caio"], need: 2 }), {
      Ana: [0, 1],
    });
    const advice = adviseCoverageFor(data, START);
    expect(advice.status).not.toBe("short");
    const from = addDays(START, 14);
    const next = changeModel(data, moreDaysRuleChange(data, START, 5, from));
    expect(below(next, from)).toBe(0);
    const ana = next.employees.find((person) => person.name === "Ana")!.id;
    const week = getLiveWeek(next, from);
    expect(week.days.filter((day) => day.working.includes(ana))).toHaveLength(5);
    expect(week.days.filter((day) => day.off.includes(ana)).map((day) => day.weekday)).toEqual([0, 1]);
    // The diagnosis and the advice agree: nobody needs to be hired.
    expect(diagnoseCapacity(data, START).extraPeople).toBe(0);
  });

  it("só as folgas necessárias mudam: quem já cobre o mínimo continua igual", () => {
    const data = workspace({ names: ["Ana", "Bia", "Caio", "Davi", "Eva"], need: 3 });
    const version = modelForWeek(data, START);
    const before = slotRestDays(version.restPlan!);
    const from = addDays(START, 14);
    const after = slotRestDays(moreDaysRuleChange(data, START, 5, from).restPlan!);
    expect(after).toEqual(before);
    // With someone who cannot work Saturday, only that person's rests move.
    unavailable(data, { Caio: [5] });
    const moved = slotRestDays(moreDaysRuleChange(data, START, 5, from).restPlan!);
    const changed = moved.filter((row, position) => row.join() !== before[position].join());
    expect(changed.length).toBeLessThanOrEqual(1);
  });

  it("é ótimo: nunca falta mais gente que no melhor arranjo possível, e muda o mínimo de folgas", () => {
    // Brute force over every rest choice of 2–3 people: the distribution has
    // the fewest people missing; among those, the most rests on days the
    // person cannot work, then the fewest rest days that change, then the
    // most preferred days.
    const next = random(2026);
    let cases = 0;
    let aligned = 0;
    for (let round = 0; round < 260; round++) {
      const count = 2 + Math.floor(next() * 2);
      const openDays = next() < 0.7 ? ALL : [0, 1, 2, 3, 4, 5];
      const rest = 1 + Math.floor(next() * (count === 3 ? 2 : 3));
      const minimums = ALL.map(() => Math.floor(next() * (count + 1)));
      const avoid: RestAvoid[] = Array.from({ length: count }, () => {
        const pick = (chance: number) => openDays.filter(() => next() < chance);
        const keep = subsets(openDays, rest)[Math.floor(next() * subsets(openDays, rest).length)];
        return {
          unavailableDays: pick(0.18),
          preferredOffDays: pick(0.12),
          ...(next() < 0.8 ? { keepRestDays: keep } : {}),
        };
      });
      const rows = distributeRest(openDays, rest, count, minimums, [], [], avoid);
      const score = (choice: readonly (readonly number[])[]) => {
        let missing = 0;
        for (const day of openDays) {
          const working = choice.filter(
            (row, person) => !row.includes(day) && !avoid[person].unavailableDays.includes(day),
          ).length;
          missing += Math.max(0, minimums[day] - working);
        }
        let misaligned = 0;
        let changed = 0;
        let notPreferred = 0;
        choice.forEach((row, person) => {
          const cannot = avoid[person].unavailableDays;
          const keep = avoid[person].keepRestDays;
          const preferred = avoid[person].preferredOffDays;
          if (cannot.length) misaligned += row.filter((day) => !cannot.includes(day)).length;
          if (keep) changed += row.filter((day) => !keep.includes(day)).length;
          if (preferred.length) notPreferred += row.filter((day) => !preferred.includes(day)).length;
        });
        return [missing, misaligned, changed, notPreferred];
      };
      const options = subsets(openDays, rest);
      let best = [Infinity, Infinity, Infinity, Infinity];
      const walk = (chosen: number[][]) => {
        if (chosen.length === count) {
          const value = score(chosen);
          for (let i = 0; i < 4; i++) {
            if (value[i] < best[i]) {
              best = value;
              return;
            }
            if (value[i] > best[i]) return;
          }
          return;
        }
        for (const option of options) walk([...chosen, option]);
      };
      walk([]);
      expect(rows.every((row) => row.length === rest && new Set(row).size === rest)).toBe(true);
      expect(score(rows), `caso ${round}`).toEqual(best);
      // Never worse than the plain count, where whoever cannot work holds a place.
      const blocked = ALL.map((day) =>
        avoid.filter((row) => row.unavailableDays.includes(day)).length,
      );
      const plain = restQuotas(
        openDays,
        rest,
        count,
        minimums.map((value, day) => value + blocked[day]),
      );
      const plainMissing = openDays.reduce(
        (sum, day) =>
          sum + Math.max(0, minimums[day] - (count - (plain.get(day) ?? 0) - blocked[day])),
        0,
      );
      expect(best[0]).toBeLessThanOrEqual(plainMissing);
      if (best[0] < plainMissing) aligned++;
      cases++;
    }
    expect(cases).toBe(260);
    // The alignment really changes the answer in a good share of the cases.
    expect(aligned).toBeGreaterThan(10);
  }, 120_000);

  it("rodízio continua conservador: quem não pode trabalhar ocupa lugar em todas as semanas", () => {
    const check = checkArrangement(
      { openDays: ALL, workDays: 5, rhythm: "rotating", everyWeeks: 1 },
      3,
      [2, 2, 2, 2, 2, 2, 2],
      [],
      [{ unavailableDays: [0, 1], preferredOffDays: [] }],
    );
    expect(check.plan).toBeNull();
    expect(check.missing[0].reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
  });

  it("cada opção com indisponibilidade, aplicada pela ação real, cumpre o prometido", () => {
    let checked = 0;
    let fixable = 0;
    for (const rhythm of ["fixed", "hybrid", "rotating"] as RestRhythm[])
      for (const count of [3, 4, 5, 7])
        for (const workDays of [5, 6])
          for (const need of [Math.ceil(count / 2), count - 1])
            for (const blockedDays of [[0], [6], [0, 2], [5]]) {
              if (need < 1) continue;
              const names = Array.from({ length: count }, (_, index) => `P${index + 1}`);
              const data = unavailable(workspace({ names, need, rhythm, workDays }), {
                P1: blockedDays,
                ...(count > 3 ? { P3: [3] } : {}),
              });
              const advice = adviseCoverageFor(data, START);
              if (advice.status === "fixable") fixable++;
              const from = addDays(START, 14);
              for (const strategy of advice.strategies) {
                if (!["redistribute", "more-days", "fewer"].includes(strategy.kind)) continue;
                const days = strategy.kind === "more-days" ? strategy.workDays! : workDays;
                const coverage =
                  strategy.kind === "fewer"
                    ? acceptedMinimums(data, START, strategy.shortDays!)
                    : undefined;
                const next = changeModel(
                  data,
                  moreDaysRuleChange(data, START, days, from, coverage),
                );
                expect(
                  below(next, from),
                  `${rhythm} ${count}p ${workDays}d mínimo ${need} indisponível ${blockedDays.join("")}: ${strategy.kind}`,
                ).toBe(0);
                checked++;
              }
              // The diagnosis "+N" is the advice's "hire N".
              const diagnosis = diagnoseCapacity(data, START);
              const hire = advice.strategies.find((s) => s.kind === "hire");
              if (diagnosis.noPlanWithin === undefined)
                expect(diagnosis.extraPeople).toBe(hire?.newPeople ?? 0);
            }
    expect(checked).toBeGreaterThan(40);
    expect(fixable).toBeGreaterThan(5);
  }, 120_000);
});
