import { describe, expect, it } from "vitest";
import {
  composeSchedule,
  reportComposition,
  type ComposerInput,
  type ComposerPerson,
  type CompositionReport,
} from "../domain/composer";
import { turnOnWeekday } from "../domain/rotation";

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
const people = (
  count: number,
  days: number,
  extra: Partial<ComposerPerson> = {},
): ComposerPerson[] =>
  Array.from({ length: count }, () => ({ days, ...extra }));
const every = (value: number, days: readonly number[] = ALL_WEEK) =>
  ALL_WEEK.map((day) => (days.includes(day) ? value : 0));
const compose = (values: Partial<ComposerInput>) => {
  const data: ComposerInput = {
    openDays: [0, 1, 2, 3, 4, 5],
    need: [every(3, [0, 1, 2, 3, 4, 5])],
    people: people(5, 5),
    surplus: "exact",
    rhythm: "rotating",
    everyWeeks: 1,
    ...values,
  };
  const composition = composeSchedule(data);
  return { data, composition, report: reportComposition(data, composition) };
};
const totals = (report: CompositionReport) => ({
  missing: report.missing.flat().reduce((sum, value) => sum + value, 0),
  extra: report.extra.flat().reduce((sum, value) => sum + value, 0),
});

/** Deterministic random numbers (mulberry32), so a failure can be replayed. */
const generator = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let value = seed;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
};

/**
 * Independent bound of the coverage: a plain augmenting-path matching between
 * people (weekly ceiling) and day slots, written apart from the composer.
 */
function mostPossible(data: ComposerInput): number {
  const can = data.people.map((person) =>
    data.openDays.filter(
      (day) =>
        !person.blockedDays?.includes(day) && !person.restDays?.includes(day),
    ),
  );
  const cap = data.people.map((person, index) =>
    Math.min(6, person.days, can[index].length),
  );
  const works = data.people.map(() => new Set<number>());
  const place = (day: number, tried: Set<number>): boolean => {
    for (let person = 0; person < data.people.length; person++) {
      if (tried.has(person) || works[person].has(day)) continue;
      if (!can[person].includes(day)) continue;
      tried.add(person);
      if (works[person].size < cap[person]) {
        works[person].add(day);
        return true;
      }
      for (const other of [...works[person]]) {
        works[person].delete(other);
        works[person].add(day);
        if (place(other, tried)) return true;
        works[person].delete(day);
        works[person].add(other);
      }
    }
    return false;
  };
  let filled = 0;
  for (const day of data.openDays)
    for (let slot = 0; slot < data.need[0][day]; slot++)
      if (place(day, new Set())) filled++;
  return filled;
}

describe("the need of each day is the rule", () => {
  it("5 people on 5×2 with 3 needed a day: 3 work every day, never more", () => {
    const { report } = compose({});
    for (const week of report.working)
      expect(week).toEqual([3, 3, 3, 3, 3, 3, 0]);
    // 18 work days shared by 5 people: 3.6 a week each, exactly the same.
    for (const person of report.people) {
      expect(person.averageDays).toBeCloseTo(3.6);
      expect(person.maxDays).toBeLessThanOrEqual(5);
    }
  });

  it("asking for fewer people a day takes work away from the team", () => {
    const worked = [4, 3, 2, 1].map(
      (wanted) =>
        compose({ need: [every(wanted, [0, 1, 2, 3, 4, 5])] }).report
          .workedPerWeek,
    );
    expect(worked).toEqual([24, 18, 12, 6]);
  });

  it("keeps a different number for each day of the week", () => {
    const wanted = [2, 2, 2, 3, 4, 5, 1];
    const { report } = compose({
      openDays: ALL_WEEK,
      need: [wanted],
      sundayWeeks: 3,
    });
    for (const week of report.working) expect(week).toEqual(wanted);
  });

  it("3 work days per person: never more than the 3 needed", () => {
    const { report } = compose({ people: people(6, 3) });
    for (const week of report.working)
      expect(week).toEqual([3, 3, 3, 3, 3, 3, 0]);
    expect(report.people.every((person) => person.maxDays === 3)).toBe(true);
  });

  it("shows the gap instead of overworking anyone when people are missing", () => {
    const { report } = compose({ people: people(4, 3) });
    // 4 people × 3 days = 12 of the 18 needed.
    expect(report.missingPerWeek).toBe(6);
    expect(report.people.every((person) => person.maxDays === 3)).toBe(true);
    // The gap is spread: one person a day, not a whole day uncovered.
    for (const week of report.missing)
      expect(Math.max(...week)).toBeLessThanOrEqual(1);
  });

  it("reinforce: everyone works the regime and the busy days get the extra", () => {
    const { report } = compose({
      surplus: "reinforce",
      priority: [-1, -1, 0, 0, 1, 1, 0],
    });
    expect(report.workedPerWeek).toBe(25);
    expect(report.people.every((person) => person.minDays === 5)).toBe(true);
    for (const week of report.working) {
      expect(Math.min(...week.slice(0, 6))).toBeGreaterThanOrEqual(3);
      expect(week[4]).toBeGreaterThanOrEqual(week[0]);
      expect(week[5]).toBeGreaterThanOrEqual(week[0]);
    }
  });
});

describe("each week is as even as the cycle", () => {
  const week = (weekday: number, saturday: number, sunday: number) => [
    ...Array<number>(5).fill(weekday),
    saturday,
    sunday,
  ];
  it.each([
    ["bakery, two turns", { need: [week(3, 4, 4), week(3, 4, 0)], count: 9 }],
    ["one more person", { need: [week(3, 4, 4), week(3, 4, 0)], count: 11 }],
    ["restaurant", { need: [week(2, 4, 4), week(2, 4, 4)], count: 12 }],
    ["shop", { need: [week(3, 3, 0)], count: 5 }],
  ])("%s: nobody goes from 5 days to 3 when 4 and 5 are enough", (_, team) => {
    for (const variant of [0, 1, 2]) {
      const { composition, report } = compose({
        openDays: ALL_WEEK.filter((day) => team.need.some((row) => row[day])),
        need: team.need,
        people: people(team.count, 5),
        commonDays: team.need.length > 1 && !team.need[1][6] ? [6] : [],
        sundayWeeks: 3,
        priority: [0, 0, 0, 0, 0, 1, 1],
        variant,
      });
      expect(totals(report)).toEqual({ missing: 0, extra: 0 });
      let outside = 0;
      report.people.forEach(({ averageDays }, person) => {
        for (const row of composition.table) {
          const worked = ALL_WEEK.filter(
            (day) => !(row[person] & (1 << day)),
          ).length;
          if (
            worked < Math.floor(averageDays) ||
            worked > Math.ceil(averageDays)
          )
            outside++;
        }
      });
      // One week in a hundred may still ask for it, to keep the Sundays free.
      expect(outside).toBeLessThanOrEqual(1);
    }
  });
});

describe("each person has their own rules", () => {
  it("mixes 5×2, 4×3 and 3 days in the same team, in proportion", () => {
    const { report } = compose({
      need: [every(3, [0, 1, 2, 3, 4, 5])],
      people: [...people(2, 5), { days: 4 }, { days: 4 }, { days: 3 }],
    });
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    const [first, second, third, fourth, fifth] = report.people.map(
      (person) => person.averageDays,
    );
    // 18 of the 21 days of ceiling: each one works about 86% of their own.
    expect(first).toBeCloseTo(5 * (18 / 21), 0);
    expect(first).toBeCloseTo(second, 0);
    expect(third).toBeCloseTo(fourth, 0);
    expect(third).toBeLessThan(first);
    expect(fifth).toBeLessThan(third);
    expect(report.people[4].maxDays).toBeLessThanOrEqual(3);
  });

  it("respects agreed rests and days a person cannot work", () => {
    const { composition, report } = compose({
      people: [
        { days: 5, restDays: [5] },
        { days: 5, blockedDays: [0, 2] },
        ...people(3, 5),
      ],
    });
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    for (const week of composition.table) {
      expect(week[0] & (1 << 5)).toBeTruthy();
      expect(week[1] & 1).toBeTruthy();
      expect(week[1] & (1 << 2)).toBeTruthy();
    }
  });

  it("the relief person only covers what the others leave open", () => {
    const enough = compose({
      people: [...people(5, 5), { days: 3, relief: true }],
    });
    expect(enough.report.people[5].averageDays).toBe(0);
    const short = compose({
      need: [every(3, ALL_WEEK)],
      openDays: ALL_WEEK,
      people: [...people(4, 5), { days: 3, relief: true }],
    });
    // 21 needed, 20 from the team: one day a week for the relief person.
    expect(totals(short.report)).toEqual({ missing: 0, extra: 0 });
    expect(short.report.people[4].averageDays).toBeCloseTo(1, 1);
  });

  it("fits the days to the weekly hours, counting the short Saturday", () => {
    // 9 h from Monday to Friday, 5 h on Saturday, at most 42 h a week.
    const minutes = [[540, 540, 540, 540, 540, 300, 0]];
    const { report } = compose({
      people: people(4, 5, { weeklyMinutes: 42 * 60 }),
      minutes,
    });
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    for (const person of report.people)
      expect(person.peakMinutes).toBeLessThanOrEqual(42 * 60);
    // Half the hours, fewer days: the load falls with the limit.
    const half = compose({
      people: [
        ...people(4, 5, { weeklyMinutes: 42 * 60 }),
        { days: 5, weeklyMinutes: 20 * 60 },
      ],
      minutes,
    });
    expect(half.report.people[4].peakMinutes).toBeLessThanOrEqual(20 * 60);
    expect(totals(half.report)).toEqual({ missing: 0, extra: 0 });
  });
});

describe("the law and the comfort", () => {
  it("frees one Sunday in every three and never passes six days in a row", () => {
    const { report } = compose({
      openDays: ALL_WEEK,
      need: [every(3)],
      sundayWeeks: 3,
    });
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    for (const person of report.people) {
      expect(person.sundayStreak).toBeLessThanOrEqual(2);
      expect(person.longestRun).toBeLessThanOrEqual(6);
      // Rests side by side every week.
      expect(person.pairedWeeks).toBe(report.blocks);
    }
  });

  it("shows the Sunday gap when the rule leaves too few people", () => {
    // 3 people cannot be 3 on every Sunday with one free in every three.
    const { report } = compose({
      openDays: ALL_WEEK,
      need: [every(3)],
      people: people(3, 6),
      sundayWeeks: 3,
    });
    const sundays = report.missing.map((week) => week[6]);
    expect(sundays.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
    for (const person of report.people) {
      expect(person.sundayStreak).toBeLessThanOrEqual(2);
      expect(person.longestRun).toBeLessThanOrEqual(6);
    }
  });

  it("a rotating 6×1 open every day still rests at least every seventh day", () => {
    const { report } = compose({
      openDays: ALL_WEEK,
      need: [every(5)],
      people: people(7, 6),
    });
    expect(report.missingPerWeek).toBeCloseTo(0);
    for (const person of report.people)
      expect(person.longestRun).toBeLessThanOrEqual(6);
  });

  it("fixed keeps the same week; hybrid frees the weekend in turns", () => {
    const fixed = compose({ rhythm: "fixed" });
    expect(fixed.composition.table).toHaveLength(1);
    const hybrid = compose({
      openDays: ALL_WEEK,
      need: [every(3)],
      rhythm: "hybrid",
      everyWeeks: 3,
      weekendDays: [6],
      sundayWeeks: 3,
    });
    hybrid.composition.table.forEach((week, block) =>
      week.forEach((mask, person) => {
        if ((block - person) % 3 === 0) expect(mask & (1 << 6)).toBeTruthy();
      }),
    );
    expect(hybrid.composition.table.length % 3).toBe(0);
  });
});

describe("turns", () => {
  const twoTurns: Partial<ComposerInput> = {
    need: [
      [2, 2, 2, 2, 2, 2, 0],
      [2, 2, 2, 2, 2, 0, 0],
    ],
    people: people(6, 5),
    commonDays: [5],
    minutes: [
      [360, 360, 360, 360, 360, 300, 0],
      [360, 360, 360, 360, 360, 300, 0],
    ],
  };
  it("covers each turn, and the short Saturday is shared by everyone", () => {
    const { report, composition } = compose(twoTurns);
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    // Each person keeps one turn during the whole cycle.
    const saturdays = report.people.map(
      (_, person) =>
        composition.table.filter((week) => !(week[person] & (1 << 5))).length,
    );
    expect(Math.max(...saturdays) - Math.min(...saturdays)).toBeLessThanOrEqual(
      1,
    );
    report.people.forEach((_, person) => {
      const turns = new Set<number>();
      composition.table.forEach((week, block) => {
        for (const day of [0, 1, 2, 3, 4])
          if (!(week[person] & (1 << day)))
            turns.add(
              turnOnWeekday(composition.turnTable![block][person], day),
            );
      });
      expect(turns.size).toBe(1);
    });
  });

  it("keeps people pinned to a turn in it", () => {
    const { report, composition } = compose({
      ...twoTurns,
      people: [
        { days: 5, turns: [0] },
        { days: 5, turns: [1] },
        ...people(4, 5),
      ],
    });
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    composition.table.forEach((week, block) => {
      for (const day of [0, 1, 2, 3, 4]) {
        if (!(week[0] & (1 << day)))
          expect(turnOnWeekday(composition.turnTable![block][0], day)).toBe(0);
        if (!(week[1] & (1 << day)))
          expect(turnOnWeekday(composition.turnTable![block][1], day)).toBe(1);
      }
    });
  });

  it("reduced hours: everyone works 5 days and 3 are there at any time", () => {
    // 5 × 5 = 25 people-days for 18 needed: whole days, mornings, afternoons.
    const count = [4, 4, 4, 4, 4, 5, 0];
    const { report } = compose({
      need: [
        count.map((value) => (value ? 6 - value : 0)),
        count.map((value) => (value ? value - 3 : 0)),
        count.map((value) => (value ? value - 3 : 0)),
      ],
      turnsRotate: true,
      minutes: [every(540), every(270), every(270)],
    });
    expect(totals(report)).toEqual({ missing: 0, extra: 0 });
    for (const block of report.byTurn)
      for (const day of [0, 1, 2, 3, 4, 5]) {
        expect(block[0][day] + block[1][day]).toBe(3);
        expect(block[0][day] + block[2][day]).toBe(3);
      }
    for (const person of report.people) {
      expect(person.minDays).toBe(5);
      expect(person.maxDays).toBe(5);
      expect(person.averageMinutes).toBeCloseTo((18 * 540) / 5);
    }
  });
});

describe("other suggestions", () => {
  it("are deterministic, different from each other and equally valid", () => {
    const seen = new Set<string>();
    for (const variant of [0, 1, 2, 3, 4, 5]) {
      const first = compose({
        openDays: ALL_WEEK,
        need: [every(3)],
        sundayWeeks: 3,
        variant,
      });
      const again = compose({
        openDays: ALL_WEEK,
        need: [every(3)],
        sundayWeeks: 3,
        variant,
      });
      expect(again.composition).toEqual(first.composition);
      expect(totals(first.report)).toEqual({ missing: 0, extra: 0 });
      for (const person of first.report.people) {
        expect(person.sundayStreak).toBeLessThanOrEqual(2);
        expect(person.longestRun).toBeLessThanOrEqual(6);
      }
      seen.add(JSON.stringify(first.composition.table));
    }
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });
});

describe("property check with random teams", () => {
  it("never breaks a limit, never passes the need and covers the most possible", () => {
    const random = generator(2026);
    const int = (from: number, to: number) =>
      from + Math.floor(random() * (to - from + 1));
    const pick = <T>(list: readonly T[]): T => list[int(0, list.length - 1)];
    for (let round = 0; round < 700; round++) {
      const count = int(1, 10);
      const openDays = pick([
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4, 5],
        ALL_WEEK,
        [1, 2, 3, 4, 5, 6],
      ]);
      const mixed = random() < 0.6;
      const base = pick([3, 4, 5, 5, 6]);
      const team = Array.from({ length: count }, (): ComposerPerson =>
        mixed
          ? {
              days: pick([2, 3, 4, 5, 5, 6]),
              ...(random() < 0.2 ? { blockedDays: [int(0, 6)] } : {}),
              ...(random() < 0.15 ? { restDays: [int(0, 6)] } : {}),
              ...(random() < 0.1 ? { relief: true } : {}),
            }
          : { days: base },
      );
      const need = every(0);
      const supply = team.reduce((sum, person) => sum + person.days, 0);
      for (
        let left = Math.round(supply * pick([0.5, 0.8, 1, 1.1]));
        left > 0;
        left--
      ) {
        const day = pick(openDays);
        if (need[day] < count) need[day]++;
      }
      const rhythm = pick(["rotating", "rotating", "hybrid", "fixed"] as const);
      const sundayWeeks = pick([0, 3, 7]);
      const data: ComposerInput = {
        openDays,
        need: [need],
        people: team,
        surplus: random() < 0.85 ? "exact" : "reinforce",
        rhythm,
        everyWeeks: rhythm === "hybrid" ? pick([2, 3]) : pick([1, 1, 2]),
        weekendDays: [6],
        sundayWeeks,
      };
      const composition = composeSchedule(data);
      const report = reportComposition(data, composition);
      const label = `round ${round}: ${JSON.stringify(data)}`;
      report.people.forEach((person, index) => {
        expect(person.longestRun, label).toBeLessThanOrEqual(6);
        expect(person.maxDays, label).toBeLessThanOrEqual(team[index].days);
        if (sundayWeeks && openDays.includes(6) && rhythm !== "fixed")
          expect(person.sundayStreak, label).toBeLessThan(sundayWeeks);
        for (const week of composition.table)
          for (const day of [
            ...(team[index].blockedDays ?? []),
            ...(team[index].restDays ?? []),
          ])
            expect(week[index] & (1 << day), label).toBeTruthy();
      });
      if (data.surplus === "exact") expect(report.extraPerWeek, label).toBe(0);
      // Without Sundays in the way, no arrangement covers more.
      if (!openDays.includes(6)) {
        const covered = report.neededPerWeek - report.missingPerWeek;
        expect(covered, label).toBeCloseTo(
          Math.min(report.neededPerWeek, mostPossible(data)),
        );
      }
    }
  }, 60_000);
});
