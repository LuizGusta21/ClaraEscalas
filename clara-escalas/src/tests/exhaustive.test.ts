import { describe, expect, it } from "vitest";
import {
  buildRestPlan,
  closedMaskOf,
  daysOfMask,
  planLongestRun,
  planRestMask,
  restQuotas,
  transitionRun,
} from "../domain/restPlan";
import {
  adviseCoverage,
  assignCalls,
  type CoverageCase,
  type CoverageStrategy,
} from "../domain/coverageAdvisor";
import { DEFAULT_COSTS } from "../domain/overtime";
import type { RestRhythm } from "../domain/types";

/**
 * Exhaustive and randomized sweeps over the scheduling math (CLARA 2.5).
 * Every check recomputes the answer by an independent route: counting the
 * people who work, brute force for small teams, or the closed formula.
 */

// Deterministic PRNG (mulberry32), so failures are reproducible.
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ALL_SUBSETS = Array.from({ length: 127 }, (_, index) =>
  daysOfMask(index + 1),
);
const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

/** Shortfall the best arrangement must reach, by the closed formula. */
function bestShortfall(
  openDays: readonly number[],
  need: readonly number[],
  count: number,
  workDays: number,
): number {
  const rest = openDays.length - workDays;
  const over = sum(openDays.map((day) => Math.max(0, need[day] - count)));
  const slack = sum(openDays.map((day) => count - Math.min(need[day], count)));
  return over + Math.max(0, count * rest - slack);
}

describe("Distribuição de folgas: todas as combinações", () => {
  it("cumpre os mínimos sempre que a conta permite (Gale–Ryser), com folgas exatas", () => {
    const next = random(25);
    let checked = 0;
    for (const count of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30])
      for (const openDays of ALL_SUBSETS)
        for (let workDays = 1; workDays <= Math.min(6, openDays.length); workDays++) {
          const rest = openDays.length - workDays;
          const average = (count * workDays) / openDays.length;
          const patterns = [
            Math.floor(average),
            Math.ceil(average),
            Math.min(count, Math.round(average) + 1),
          ].map((value) =>
            Array.from({ length: 7 }, (_, day) =>
              openDays.includes(day) ? Math.max(1, Math.min(count, value)) : 0,
            ),
          );
          patterns.push(
            Array.from({ length: 7 }, (_, day) =>
              openDays.includes(day) ? 1 + Math.floor(next() * count) : 0,
            ),
          );
          for (const need of patterns) {
            const priority = Array.from({ length: 7 }, () =>
              Math.floor(next() * 3) - 1,
            );
            for (const rhythm of ["fixed", "rotating"] as RestRhythm[]) {
              const plan = buildRestPlan(
                { openDays, workDays, rhythm, everyWeeks: 1 },
                count,
                need,
                [],
                priority,
              );
              const closed = closedMaskOf(openDays);
              for (const slot of plan.slots) {
                expect(slot & closed).toBe(closed);
                expect(daysOfMask(slot & ~closed).length).toBe(rest);
              }
              const working = openDays.map(
                (day) =>
                  count -
                  plan.slots.filter((slot) => (slot & (1 << day)) !== 0).length,
              );
              const shortfall = sum(
                openDays.map((day, index) =>
                  Math.max(0, need[day] - working[index]),
                ),
              );
              // The arrangement reaches the best possible shortfall: zero
              // whenever Σ minimums ≤ people × work days and no day asks for
              // more than the team.
              expect(shortfall).toBe(
                bestShortfall(openDays, need, count, workDays),
              );
              checked++;
            }
          }
        }
    expect(checked).toBeGreaterThan(50_000);
  }, 120_000);

  it("a ordem das folgas que giram nunca emenda mais de 6 dias quando existe ordem possível", () => {
    // Brute force over every cyclic order for small teams.
    const cyclicBest = (slots: number[]): number => {
      const [first, ...others] = slots.map((_, index) => index);
      let best = Infinity;
      const permute = (order: number[], left: number[]) => {
        if (!left.length) {
          const worst = Math.max(
            ...order.map((index, at) =>
              transitionRun(slots[index], slots[order[(at + 1) % order.length]]),
            ),
          );
          best = Math.min(best, worst);
          return;
        }
        for (const item of left)
          permute(
            [...order, item],
            left.filter((other) => other !== item),
          );
      };
      permute([first], others);
      return best;
    };
    let checked = 0;
    for (const count of [2, 3, 4, 5, 6])
      for (const openDays of ALL_SUBSETS)
        for (let workDays = 1; workDays < openDays.length && workDays <= 6; workDays++) {
          if (openDays.length < 7) continue; // closed days already break runs
          const plan = buildRestPlan(
            { openDays, workDays, rhythm: "rotating", everyWeeks: 1 },
            count,
          );
          const possible = cyclicBest(plan.slots);
          const longest = planLongestRun(plan);
          if (possible <= 6) expect(longest).toBeLessThanOrEqual(6);
          checked++;
        }
    expect(checked).toBeGreaterThan(20);
  });

  it("dias fechados sempre quebram a sequência: nunca mais de 6 dias seguidos", () => {
    for (const count of [2, 3, 5, 8])
      for (const openDays of ALL_SUBSETS.filter((days) => days.length < 7))
        for (let workDays = 1; workDays <= Math.min(6, openDays.length); workDays++)
          for (const rhythm of ["fixed", "rotating"] as RestRhythm[]) {
            const plan = buildRestPlan(
              { openDays, workDays, rhythm, everyWeeks: rhythm === "rotating" ? 2 : 1 },
              count,
            );
            expect(planLongestRun(plan)).toBeLessThanOrEqual(6);
          }
  });

  it("prioridade dos dias calmos: a falta de gente vai primeiro para o dia mais calmo", () => {
    // 2 people, 6×1, open every day, 2 needed: two days must have only one.
    const need = [2, 2, 2, 2, 2, 2, 2];
    const calm = [0, 0, -1, 0, 0, 0, -1]; // Wednesday and Sunday are calmer
    const quotas = restQuotas([0, 1, 2, 3, 4, 5, 6], 1, 2, need, calm);
    expect(quotas.get(2)).toBe(1);
    expect(quotas.get(6)).toBe(1);
    // Without a priority the old tie-break (earliest days) stays.
    const plain = restQuotas([0, 1, 2, 3, 4, 5, 6], 1, 2, need);
    expect(plain.get(0)).toBe(1);
    expect(plain.get(1)).toBe(1);
  });
});

// ---------------------------------------------------------------------------

function caseFor(
  count: number,
  openDays: number[],
  workDays: number,
  need: number[],
  options: Partial<CoverageCase> & { rhythm?: RestRhythm; minutes?: number } = {},
): CoverageCase {
  const plan = buildRestPlan(
    {
      openDays,
      workDays,
      rhythm: options.rhythm ?? "rotating",
      everyWeeks: 1,
    },
    count,
    need,
  );
  const weeks = plan.rhythm === "rotating" ? Math.min(count, 12) : 1;
  const minutes = options.minutes ?? 480;
  return {
    people: Array.from({ length: count }, (_, index) => ({
      id: `F${index + 1}`,
      name: `Pessoa ${index + 1}`,
      weeklyLimitMinutes: 44 * 60,
    })),
    openDays,
    workDays,
    need,
    shiftMinutes: Array.from({ length: 7 }, (_, day) =>
      openDays.includes(day) ? minutes : 0,
    ),
    restWeeks: Array.from({ length: weeks }, (_, week) =>
      plan.slots.map((_, position) =>
        daysOfMask(planRestMask(plan, position, week)).filter((day) =>
          openDays.includes(day),
        ),
      ),
    ),
    costs: { ...DEFAULT_COSTS, salaries: {}, defaultMonthlySalary: 2000 },
    ...options,
  };
}

function finite(strategy: CoverageStrategy) {
  for (const value of [
    strategy.coveredDays,
    strategy.missingPerWeek,
    strategy.overtimeHoursPerWeek,
    strategy.overtimeHoursPerMonth,
    strategy.maxPersonOvertimeHoursPerWeek,
    strategy.salaryShare,
    strategy.newPeople,
  ]) {
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(0);
  }
  if (strategy.costPerMonth !== null) {
    expect(Number.isFinite(strategy.costPerMonth)).toBe(true);
    expect(strategy.costPerMonth).toBeGreaterThanOrEqual(0);
  }
}

describe("Conselheiro de cobertura: todas as combinações", () => {
  it("nunca diz que dá conta quando falta gente, e cada caminho que diz cobrir cobre de fato", () => {
    const next = random(7);
    let advised = 0;
    for (const count of [2, 3, 4, 5, 6, 8, 10, 13, 20, 30])
      for (const openDays of ALL_SUBSETS.filter((_, index) => index % 3 === 0 || count <= 4))
        for (let workDays = 1; workDays <= Math.min(6, openDays.length); workDays++) {
          const average = (count * workDays) / openDays.length;
          const needs = [
            Math.round(average),
            Math.ceil(average),
            count,
          ].map((value) =>
            Array.from({ length: 7 }, (_, day) =>
              openDays.includes(day) ? Math.max(1, Math.min(count, value)) : 0,
            ),
          );
          needs.push(
            Array.from({ length: 7 }, (_, day) =>
              openDays.includes(day) ? 1 + Math.floor(next() * count) : 0,
            ),
          );
          for (const need of needs) {
            const input = caseFor(count, openDays, workDays, need);
            const advice = adviseCoverage(input);
            advised++;
            // Status agrees with a direct count of who works.
            const missingNow =
              sum(
                input.restWeeks.map((rests) =>
                  sum(
                    openDays.map((day) =>
                      Math.max(
                        0,
                        need[day] -
                          (count - rests.filter((days) => days.includes(day)).length),
                      ),
                    ),
                  ),
                ),
              ) / input.restWeeks.length;
            expect(advice.missingNow).toBeCloseTo(missingNow, 9);
            // The detail adds up to the headline: needed − worked + surplus.
            expect(
              advice.neededPersonDays -
                advice.workedPersonDays +
                advice.surplusPersonDays,
            ).toBeCloseTo(advice.missingNow, 9);
            expect(advice.status === "enough").toBe(missingNow === 0);
            expect(advice.recommended === "keep").toBe(missingNow === 0);
            expect(advice.structuralMissing).toBe(
              bestShortfall(openDays, need, count, workDays),
            );
            expect(advice.structuralMissing).toBeLessThanOrEqual(
              advice.missingNow + 1e-9,
            );
            expect(advice.mathMinimum).toBe(
              Math.max(...need, Math.ceil(sum(need) / workDays), 1),
            );
            for (const strategy of advice.strategies) finite(strategy);
            if (advice.status === "short") {
              const covering = advice.strategies.filter((s) => s.covers);
              expect(covering.length).toBeGreaterThan(0);
              const chosen = advice.strategies.find(
                (s) => s.kind === advice.recommended,
              )!;
              expect(chosen).toBeDefined();
              expect(chosen.covers).toBe(true);
              // Cheapest among those within the manager's choices.
              const eligible = covering.filter((s) => s.withinPolicy);
              if (eligible.length)
                for (const other of eligible)
                  expect(chosen.salaryShare).toBeLessThanOrEqual(
                    other.salaryShare + 1e-9,
                  );
              // Hiring: the newcomers close every gap.
              const hire = advice.strategies.find((s) => s.kind === "hire");
              if (hire?.covers) {
                const team = count + hire.newPeople;
                expect(team * workDays).toBeGreaterThanOrEqual(sum(need));
                expect(team).toBeGreaterThanOrEqual(Math.max(...need));
                expect(
                  bestShortfall(openDays, need, team, workDays),
                ).toBe(0);
                // …and one person fewer would not.
                if (hire.newPeople > 1)
                  expect(
                    bestShortfall(openDays, need, team - 1, workDays),
                  ).toBeGreaterThan(0);
              }
              // Part-time: each missing day has a part-timer working it.
              const part = advice.strategies.find((s) => s.kind === "part-time");
              if (part) {
                for (const hours of part.newPersonHours!)
                  expect(hours).toBeLessThanOrEqual(30);
                for (const days of part.newPersonDays!)
                  expect(days.length).toBeLessThan(7);
                // Every person-day missing (week by week on the current
                // rests, or on the reorganized ones) has a part-timer.
                const rest = openDays.length - workDays;
                const quotas = restQuotas(openDays, rest, count, need);
                const missingWeeks =
                  part.partTimeBasis === "current"
                    ? input.restWeeks.map((rests) =>
                        Array.from({ length: 7 }, (_, day) =>
                          openDays.includes(day)
                            ? Math.max(
                                0,
                                need[day] -
                                  (count -
                                    rests.filter((days) => days.includes(day)).length),
                              )
                            : 0,
                        ),
                      )
                    : [
                        Array.from({ length: 7 }, (_, day) =>
                          openDays.includes(day)
                            ? Math.max(0, need[day] - (count - (quotas.get(day) ?? 0)))
                            : 0,
                        ),
                      ];
                for (const missing of missingWeeks)
                  for (const day of openDays)
                    for (let level = 1; level <= missing[day]; level++)
                      expect(part.newPersonDays![level - 1]).toContain(day);
                expect(part.newPeople).toBe(Math.max(...missingWeeks.flat()));
              }
              // More days per person: the new arrangement covers every day.
              const more = advice.strategies.find((s) => s.kind === "more-days");
              if (more) {
                expect(more.workDays!).toBeGreaterThan(workDays);
                expect(more.workDays!).toBeLessThanOrEqual(6);
                expect(
                  bestShortfall(openDays, need, count, more.workDays!),
                ).toBe(0);
              }
            }
            if (advice.status === "fixable")
              expect(advice.recommended).toBe("redistribute");
          }
        }
    expect(advised).toBeGreaterThan(2_000);
  }, 120_000);

  it("chamadas em dia de folga: cobertura máxima igual à força bruta e folga semanal preservada", () => {
    const next = random(11);
    for (let trial = 0; trial < 1500; trial++) {
      const count = 2 + Math.floor(next() * 3); // 2–4 people
      const openDays = ALL_SUBSETS[Math.floor(next() * 127)];
      if (openDays.length < 2) continue;
      const rests = Array.from({ length: count }, () =>
        openDays.filter(() => next() < 0.4),
      );
      const need = Array.from({ length: 7 }, (_, day) =>
        openDays.includes(day) ? Math.floor(next() * (count + 1)) : 0,
      );
      const people = Array.from({ length: count }, (_, index) => ({
        name: `P${index}`,
        unavailable: next() < 0.2 ? [openDays[Math.floor(next() * openDays.length)]] : [],
      }));
      const input = {
        people,
        openDays,
        need,
        shiftMinutes: Array(7).fill(480),
      };
      const result = assignCalls(input, rests, Array(count).fill(44 * 60));
      const closedExists = openDays.length < 7;
      // Only rest days the person can work; one day off stays every week.
      result.calls.forEach((days, person) => {
        for (const day of days) {
          expect(rests[person]).toContain(day);
          expect(people[person].unavailable).not.toContain(day);
        }
        const offDays = openDays.filter(
          (day) =>
            (rests[person].includes(day) && !days.includes(day)) ||
            people[person].unavailable.includes(day),
        );
        if (!closedExists && rests[person].length)
          expect(offDays.length).toBeGreaterThanOrEqual(1);
      });
      // Brute force: the most person-days any choice of calls can cover.
      const options = people.map((person, index) => {
        const callable = rests[index].filter(
          (day) => !person.unavailable.includes(day),
        );
        const keep = closedExists || person.unavailable.some((d) => openDays.includes(d)) ? 0 : 1;
        const max = Math.max(0, callable.length - keep);
        const subsets: number[][] = [];
        for (let mask = 0; mask < 1 << callable.length; mask++) {
          const subset = callable.filter((_, bit) => mask & (1 << bit));
          if (subset.length <= max) subsets.push(subset);
        }
        return subsets;
      });
      const working = (day: number) =>
        people.filter(
          (person, index) =>
            !rests[index].includes(day) && !person.unavailable.includes(day),
        ).length;
      const missing = openDays.map((day) => Math.max(0, need[day] - working(day)));
      const total = sum(missing);
      let best = 0;
      const explore = (person: number, extra: number[]) => {
        if (person === count) {
          best = Math.max(
            best,
            sum(openDays.map((day, index) => Math.min(missing[index], extra[day]))),
          );
          return;
        }
        for (const subset of options[person]) {
          const nextExtra = [...extra];
          for (const day of subset) nextExtra[day]++;
          explore(person + 1, nextExtra);
        }
      };
      explore(0, Array(7).fill(0));
      expect(total - result.uncovered).toBe(best);
    }
  });

  it("aumentar o mínimo nunca diminui a falta; contratar nunca aumenta a falta", () => {
    const next = random(3);
    for (let trial = 0; trial < 400; trial++) {
      const count = 2 + Math.floor(next() * 10);
      const openDays = ALL_SUBSETS[Math.floor(next() * 127)];
      const workDays = 1 + Math.floor(next() * Math.min(6, openDays.length));
      const need = Array.from({ length: 7 }, (_, day) =>
        openDays.includes(day) ? 1 + Math.floor(next() * count) : 0,
      );
      const before = adviseCoverage(caseFor(count, openDays, workDays, need));
      const day = openDays[Math.floor(next() * openDays.length)];
      const more = [...need];
      more[day] = Math.min(count, more[day] + 1);
      const after = adviseCoverage(caseFor(count, openDays, workDays, more));
      expect(after.structuralMissing).toBeGreaterThanOrEqual(before.structuralMissing);
      const bigger = adviseCoverage(caseFor(count + 1, openDays, workDays, need));
      expect(bigger.structuralMissing).toBeLessThanOrEqual(before.structuralMissing);
    }
  });

  it("é determinístico: as mesmas respostas dão o mesmo conselho", () => {
    const input = caseFor(5, [0, 1, 2, 3, 4, 5, 6], 5, [4, 4, 4, 4, 4, 4, 4]);
    expect(JSON.stringify(adviseCoverage(input))).toBe(
      JSON.stringify(adviseCoverage(structuredClone(input))),
    );
  });

  it("sem salário, decide pelo custo em salários; com salário, mostra reais coerentes", () => {
    const input = caseFor(5, [0, 1, 2, 3, 4, 5, 6], 5, [4, 4, 4, 4, 4, 4, 4]);
    const withSalary = adviseCoverage(input);
    const without = adviseCoverage({
      ...input,
      costs: { ...DEFAULT_COSTS, salaries: {} },
    });
    expect(without.recommended).toBe(withSalary.recommended);
    expect(without.salaryKnown).toBe(false);
    for (const strategy of without.strategies)
      if (strategy.salaryShare > 0) expect(strategy.costPerMonth).toBeNull();
    for (const strategy of withSalary.strategies)
      if (strategy.costPerMonth !== null)
        expect(strategy.costPerMonth).toBeCloseTo(strategy.salaryShare * 2000, 6);
  });
});
