import { MinCostFlow, type FlowEdge } from "./minCostFlow";
import { styleOfVariant, type SuggestionStyle } from "./planShape";
import { turnOnWeekday } from "./rotation";
import { MAX_TURNS } from "./teamBrief";
import type { RestRhythm } from "./types";

/**
 * Schedule composer (CLARA 2.15): builds who works on each day from the need,
 * not from the regime. Until 2.14 everyone worked exactly the days of the
 * regime and the people asked for each day were only checked afterwards; here
 * the need of each day is the rule and the regime is each person's ceiling.
 *
 * What the composition guarantees, in this order:
 *
 * 1. hard limits of each person: work days and hours a week, days they cannot
 *    work, agreed rests, the free weekend turn of the hybrid rhythm, at most
 *    six work days in a row (also from one week to the next) and the Sunday
 *    rule (one free Sunday every N weeks);
 * 2. coverage: every week puts the largest possible part of the need to work
 *    (a min-cost max-flow over people × days, so no other arrangement of that
 *    week covers more); with `surplus: "exact"` never more than the need;
 * 3. balance: the days, the weekends and then the weekdays are shared in
 *    proportion to each person's ceiling over the cycle; relief people only
 *    work where the others leave a gap;
 * 4. comfort: rests side by side, no lone work day between rests, no run
 *    longer than the regime, preferred days off, the same weekdays in the
 *    fixed and hybrid rhythms.
 *
 * People with the same rules walk through the same sequence of weeks, one step
 * apart, so over the cycle everybody gets exactly the same schedule. Mixed
 * teams are built week by week, each week knowing the ones before, and then a
 * local search exchanges rests between two people (which never changes the
 * people of a day) while the balance or the comfort improves.
 *
 * Deterministic: the same input always gives the same table; `variant` asks
 * for another equally valid suggestion. This module never reads the clock.
 */

export interface ComposerPerson {
  /** Most work days a week (1–6): the regime of the person. */
  days: number;
  /** Most net minutes a week; the number of days adapts to it. */
  weeklyMinutes?: number;
  /** Weekdays the person cannot work. */
  blockedDays?: readonly number[];
  /** Agreed rests: weekdays the person always rests. */
  restDays?: readonly number[];
  preferredOff?: readonly number[];
  /** "Folguista": works only where the others leave a gap. */
  relief?: boolean;
  /** Turns the person may work; absent: any turn. */
  turns?: readonly number[];
  /** Own net minutes per turn and weekday (e.g. own lunch duration). */
  minutes?: readonly (readonly number[])[];
}

export interface ComposerInput {
  /** Open weekdays (0 = Monday … 6 = Sunday). */
  openDays: readonly number[];
  /** People needed: need[turn][weekday]. One turn when the day is not split. */
  need: readonly (readonly number[])[];
  people: readonly ComposerPerson[];
  /**
   * exact: never more people than the need. reinforce: everyone works the days
   * of the regime and the extra people go to the busiest days first.
   */
  surplus: "exact" | "reinforce";
  rhythm: RestRhythm;
  /** Weeks each arrangement lasts (rotating) or between free weekends (hybrid). */
  everyWeeks: number;
  /** hybrid: weekend days free on the person's turn. */
  weekendDays?: readonly number[];
  /** Weekday demand level (−1 calmer … 1 busier). */
  priority?: readonly number[];
  /** Sunday rule: one free Sunday at least every N weeks (0: not followed). */
  sundayWeeks?: number;
  /** Weekdays with one shift for everyone (turn 0), whatever their turn. */
  commonDays?: readonly number[];
  /** clash[weekday][a][b]: turn b on the next day after turn a leaves < 11 h. */
  clash?: readonly (readonly (readonly boolean[])[])[];
  /** Net minutes of each turn on each weekday: limits and shares the hours. */
  minutes?: readonly (readonly number[])[];
  /** Everyone passes through every turn; absent: each one keeps a usual turn. */
  turnsRotate?: boolean;
  /** 0: the main suggestion; 1, 2, 3…: other valid ones. */
  variant?: number;
  /** Only the coverage matters (quick checks): skips the refinement. */
  draft?: boolean;
}

export interface Composition {
  /** Rest bitmask of each person in each block of the cycle. */
  table: number[][];
  /**
   * Turn of each person on each weekday, two bits per weekday, block by
   * block; rest days hold the person's usual turn. Absent with a single turn.
   */
  turnTable?: number[][];
}

/** Longest cycle of a mixed team, in arrangements. */
const MAX_MIXED_CYCLE = 12;
/** Attempts kept to even out the weeks after the search. */
const EVEN_ATTEMPTS = 4000;

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const ALL = 127;
const MONDAY = 1;
const SUNDAY = 1 << 6;

// Facts about each of the 128 weekly rest bitmasks, read millions of times.
const COUNT = new Uint8Array(128);
const FIRST = new Uint8Array(128);
const LAST = new Int8Array(128);
const PAIR = new Uint8Array(128);
const LONE = new Uint8Array(128);
/** Longest run of work days between two rests of the same week. */
const INNER = new Uint8Array(128);
for (let mask = 0; mask < 128; mask++) {
  const on = (day: number) => (mask & (1 << day)) !== 0;
  const days = WEEK.filter(on);
  COUNT[mask] = days.length;
  FIRST[mask] = days.length ? days[0] : 7;
  LAST[mask] = days.length ? days[days.length - 1] : -1;
  PAIR[mask] = WEEK.some((day) => day < 6 && on(day) && on(day + 1)) ? 1 : 0;
  LONE[mask] = WEEK.filter(
    (day) => day > 0 && day < 6 && !on(day) && on(day - 1) && on(day + 1),
  ).length;
  INNER[mask] = Math.max(
    0,
    ...days.slice(1).map((day, index) => day - days[index] - 1),
  );
}
const maskFor = (days: readonly number[]) =>
  days.reduce((mask, day) => mask | (1 << day), 0);
const withTurn = (code: number, weekday: number, turn: number) =>
  (code & ~(3 << (2 * weekday))) | (turn << (2 * weekday));

/** Small deterministic generator (mulberry32) for the other suggestions. */
function randomFrom(seed: number): () => number {
  let state = (seed * 0x9e3779b1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

interface Weights {
  run: number;
  sunday: number;
  clash: number;
  load: number;
  hours: number;
  overHours: number;
  evenHours: number;
  week: number;
  /** A week beyond the two sizes that share the days evenly (4 and 5, never 3). */
  uneven: number;
  weekend: number;
  weekday: number;
  apart: number;
  lone: number;
  tired: number;
  freeWeekend: number;
  preferred: number;
  stable: number;
  turnWeek: number;
  turnCycle: number;
}
/**
 * The legal limits weigh more than a missing person (`GAP`), which weighs more
 * than any balance; the rest only decides between schedules that cover alike.
 */
const GAP = 1e7;
const BALANCED: Weights = {
  run: 1e11,
  sunday: 1e9,
  clash: 5e8,
  load: 1e4,
  hours: 1200,
  overHours: 3000,
  evenHours: 22,
  week: 420,
  uneven: 1600,
  weekend: 1500,
  weekday: 24,
  apart: 190,
  lone: 70,
  tired: 60,
  freeWeekend: 0,
  preferred: 520,
  stable: 900,
  turnWeek: 160,
  turnCycle: 45,
};
const weightsFor = (style: SuggestionStyle): Weights =>
  style === "together"
    ? { ...BALANCED, apart: 760, lone: 260, week: 260, weekday: 6 }
    : style === "weekends"
      ? { ...BALANCED, freeWeekend: 620, apart: 120, weekday: 6 }
      : BALANCED;

/** What one person can work in a week, from the days and from the hours. */
interface Limits {
  /** Most work days. */
  cap: number;
  /** With days of different length: at most `longCap` of the `longDays`. */
  longDays: number;
  longCap: number;
  /** Whether each combination of work days fits the days and the hours. */
  fits: Uint8Array;
}

function limitsFor(
  person: ComposerPerson,
  can: number,
  minutes: readonly number[],
): Limits {
  const days = WEEK.filter((day) => can & (1 << day));
  const weekly = person.weeklyMinutes ?? 0;
  const feasible = weekly
    ? days.filter((day) => minutes[day] <= weekly)
    : days;
  const feasibleMask = maskFor(feasible);
  const most = Math.min(6, Math.max(0, person.days), feasible.length);
  const sum = (list: readonly number[]) =>
    list.reduce((total, day) => total + minutes[day], 0);
  const fits = new Uint8Array(128);
  for (let mask = 0; mask < 128; mask++)
    fits[mask] =
      (mask & ~feasibleMask) === 0 &&
      COUNT[mask] <= most &&
      (!weekly || sum(WEEK.filter((day) => mask & (1 << day))) <= weekly)
        ? 1
        : 0;
  const free: Limits = { cap: most, longDays: 0, longCap: 7, fits };
  if (!weekly) return free;
  // Longer days first: a short Saturday may still fit where a full day would
  // pass the weekly hours, so the ceiling is "5 days, at most 4 long ones".
  // Never pick longCap === 0 for a feasible long day: that would forbid
  // everyone from working it in the weekly flow (e.g. a 9h Friday under 40h).
  const ordered = [...feasible].sort(
    (a, b) => minutes[b] - minutes[a] || a - b,
  );
  for (let cap = most; cap > 0; cap--) {
    let best: Limits | null = null;
    let widest = -1;
    for (let size = 0; size <= ordered.length; size++) {
      const long = ordered.slice(0, size);
      const others = ordered.slice(size);
      const minLongCap = size > 0 ? 1 : 0;
      for (let longCap = Math.min(size, cap); longCap >= minLongCap; longCap--) {
        if (cap - longCap > others.length) break;
        if (
          sum(long.slice(0, longCap)) + sum(others.slice(0, cap - longCap)) >
          weekly
        )
          continue;
        const longDays = maskFor(long);
        let count = 0;
        for (let mask = 0; mask < 128; mask++)
          if (
            (mask & ~feasibleMask) === 0 &&
            COUNT[mask] <= cap &&
            COUNT[mask & longDays] <= longCap
          )
            count++;
        if (count > widest) {
          widest = count;
          best = { cap, longDays, longCap: size ? longCap : 7, fits };
        }
        break;
      }
    }
    if (best) return best;
  }
  return { ...free, cap: 0 };
}

interface Context {
  input: ComposerInput;
  n: number;
  turns: number;
  openMask: number;
  commonMask: number;
  need: number[][];
  limits: Limits[];
  /** Weekdays each person can work, before the weekend turn. */
  can: number[];
  prefer: number[];
  relief: boolean[];
  /** Turns each person may work on each weekday. */
  allowed: number[][][];
  /** Work blocks in a row allowed on Sundays (Infinity: rule not followed). */
  sundayRun: number;
  /** Weeks each arrangement lasts. */
  repeat: number;
  /** Weekdays that keep the same rest in the fixed and hybrid rhythms. */
  stableMask: number;
  weights: Weights;
  minutes: number[][];
  /** Per-person net minutes[person][turn][weekday] (own lunch overrides team). */
  personMinutes: number[][][];
}

function contextFor(input: ComposerInput, weights: Weights): Context {
  const openMask = maskFor(input.openDays);
  const turns = input.need.length;
  if (turns < 1 || turns > MAX_TURNS)
    throw new Error("Divida o dia em até 4 turnos.");
  const commonMask = turns > 1 ? maskFor(input.commonDays ?? []) : 0;
  const need = input.need.map((row, turn) =>
    WEEK.map((day) =>
      openMask & (1 << day) && !(turn > 0 && commonMask & (1 << day))
        ? Math.max(0, Math.round(row[day] ?? 0))
        : 0,
    ),
  );
  const can = input.people.map(
    (person) =>
      openMask &
      ~maskFor(person.blockedDays ?? []) &
      ~maskFor(person.restDays ?? []) &
      ALL,
  );
  const everyTurn = need.map((_, turn) => turn);
  const minutes = need.map((_, turn) =>
    WEEK.map((day) => input.minutes?.[turn]?.[day] ?? 0),
  );
  const personMinutes = input.people.map((person) =>
    person.minutes
      ? need.map((_, turn) =>
          WEEK.map(
            (day) => person.minutes?.[turn]?.[day] ?? minutes[turn][day],
          ),
        )
      : minutes,
  );
  const allowed = input.people.map((person) => {
    const own = (person.turns ?? everyTurn).filter((turn) => turn < turns);
    return WEEK.map((day) =>
      commonMask & (1 << day) ? [0] : own.length ? [...own] : everyTurn,
    );
  });
  // When turns have different lengths and yield different weekly day ceilings
  // (e.g. 6h morning fits 5 days while 9h afternoon fits 4), partitioning
  // unpinned regular people by turn avoids capping everyone at the longest turn.
  if (turns > 1 && !input.turnsRotate) {
    const activeTurns = everyTurn.filter((turn) =>
      WEEK.some((day) => !(commonMask & (1 << day)) && need[turn][day] > 0),
    );
    const unpinned = input.people
      .map((_, index) => index)
      .filter((index) => {
        const person = input.people[index];
        return (
          !person.relief &&
          (!person.turns || person.turns.length > 1) &&
          activeTurns.every((turn) =>
            WEEK.some(
              (day) =>
                !(commonMask & (1 << day)) &&
                allowed[index][day].includes(turn),
            ),
          )
        );
      });
    const capForTurn = (index: number, turn: number) =>
      limitsFor(
        input.people[index],
        can[index],
        WEEK.map((day) =>
          commonMask & (1 << day)
            ? personMinutes[index][0][day]
            : personMinutes[index][turn][day],
        ),
      ).cap;
    const asymmetric =
      unpinned.length >= activeTurns.length &&
      activeTurns.length > 1 &&
      unpinned.some(
        (index) =>
          new Set(activeTurns.map((turn) => capForTurn(index, turn))).size > 1,
      );
    if (asymmetric) {
      const rem = activeTurns.map((turn) =>
        WEEK.reduce(
          (sum, day) =>
            sum + (commonMask & (1 << day) ? 0 : need[turn][day]),
          0,
        ),
      );
      const peak = activeTurns.map((turn) =>
        Math.max(
          0,
          ...WEEK.map((day) => (commonMask & (1 << day) ? 0 : need[turn][day])),
        ),
      );
      const assigned = activeTurns.map(() => 0);
      input.people.forEach((person, index) => {
        if (person.turns?.length !== 1) return;
        const pos = activeTurns.indexOf(person.turns[0]);
        if (pos < 0) return;
        rem[pos] -= capForTurn(index, activeTurns[pos]);
        assigned[pos]++;
      });
      for (const index of unpinned) {
        let bestPos = 0;
        let bestScore = -Infinity;
        activeTurns.forEach((turn, pos) => {
          const cap = Math.max(1, capForTurn(index, turn));
          const score = Math.max(rem[pos] / cap, peak[pos] - assigned[pos]);
          if (score > bestScore + 1e-9) {
            bestScore = score;
            bestPos = pos;
          }
        });
        const chosenTurn = activeTurns[bestPos];
        rem[bestPos] -= capForTurn(index, chosenTurn);
        assigned[bestPos]++;
        allowed[index] = WEEK.map((day) =>
          commonMask & (1 << day)
            ? [0]
            : allowed[index][day].includes(chosenTurn)
              ? [chosenTurn]
              : allowed[index][day],
        );
      }
    }
  }
  const repeat =
    input.rhythm === "rotating" ? Math.max(1, input.everyWeeks) : 1;
  const sundayWeeks =
    openMask & SUNDAY ? Math.max(0, Math.round(input.sundayWeeks ?? 0)) : 0;
  return {
    input,
    n: input.people.length,
    turns,
    openMask,
    commonMask,
    need,
    limits: input.people.map((person, index) =>
      limitsFor(
        person,
        can[index],
        WEEK.map((day) => {
          const list = allowed[index][day].map(
            (turn) => personMinutes[index][turn][day],
          );
          // Turns of different length passed around: the search shares them.
          return input.turnsRotate ? Math.min(...list) : Math.max(...list);
        }),
      ),
    ),
    can,
    prefer: input.people.map((person) => maskFor(person.preferredOff ?? [])),
    relief: input.people.map((person) => Boolean(person.relief)),
    allowed,
    sundayRun: sundayWeeks
      ? Math.floor((sundayWeeks - 1) / repeat)
      : Number.POSITIVE_INFINITY,
    repeat,
    stableMask:
      input.rhythm === "rotating"
        ? 0
        : input.rhythm === "hybrid"
          ? openMask & ~maskFor(input.weekendDays ?? [6])
          : openMask,
    weights,
    minutes,
    personMinutes,
  };
}

/** Net minutes worked by `person` in one week with `restMask` and `codeValue`. */
function weekMinutesOf(
  context: Context,
  person: number,
  restMask: number,
  codeValue: number,
): number {
  let total = 0;
  for (const day of WEEK)
    if (!(restMask & (1 << day)))
      total +=
        context.personMinutes[person][
          context.turns === 1 ? 0 : turnOnWeekday(codeValue, day)
        ][day];
  return total;
}

/** Whether a week respects both day limits and actual turn-based weekly hours. */
function fitsWeek(
  context: Context,
  person: number,
  restMask: number,
  codeValue: number,
): boolean {
  const works = ~restMask & ALL;
  if (!context.limits[person].fits[works]) return false;
  const weekly = context.input.people[person].weeklyMinutes ?? 0;
  if (!weekly || context.turns === 1) return true;
  return weekMinutesOf(context, person, restMask, codeValue) <= weekly;
}

/** The free weekend of the hybrid rhythm falls on this person this week. */
const onWeekendTurn = (input: ComposerInput, person: number, week: number) =>
  input.rhythm === "hybrid" &&
  (((week - person) % input.everyWeeks) + input.everyWeeks) %
    input.everyWeeks ===
    0;

// Cost tiers of one week, compared in this order. A path of the flow adds a
// handful of them, so every sum stays an exact integer.
const SHORT = 2 ** 44;
const SPREAD = 2 ** 26;
const IDLE = 2 ** 19;
const USE_RELIEF = 2 ** 18;
const LOAD_SCALE = 64;
const MAX_LOAD = 2 ** 10;

interface WeekState {
  can: number[];
  /**
   * Last rest of the week before (0–6): at least one rest is needed on or
   * before that weekday, or the run of work days would pass six.
   */
  restBy: number[];
  worked: number[];
  dayCount: number[][];
  /** Rests to keep on the stable weekdays (fixed and hybrid rhythms). */
  base: number[] | null;
  /** Usual turn of each person so far. */
  mainTurn: (number | null)[];
  /** Turn worked on Sunday of the previous block (-1 if rested). */
  lastSundayTurn?: number[];
  jitter: () => number;
}
interface WeekPlan {
  rest: number[];
  code: number[];
}

/** Whether putting `person` on `(day, turn)` clashes (< 11 h) with adjacent work days. */
function dayClashesInWeek(
  context: Context,
  restMask: number,
  codeValue: number,
  day: number,
  turn: number,
  lastSundayTurn = -1,
): boolean {
  const { turns, input } = context;
  if (turns === 1 || !input.clash) return false;
  if (day === 0) {
    if (lastSundayTurn >= 0 && input.clash[6]?.[lastSundayTurn]?.[turn])
      return true;
  } else if (!(restMask & (1 << (day - 1)))) {
    const prevTurn = turnOnWeekday(codeValue, day - 1);
    if (input.clash[day - 1]?.[prevTurn]?.[turn]) return true;
  }
  if (day < 6 && !(restMask & (1 << (day + 1)))) {
    const nextTurn = turnOnWeekday(codeValue, day + 1);
    if (input.clash[day]?.[turn]?.[nextTurn]) return true;
  }
  return false;
}

/** One week: the largest coverage, then the fairest way to reach it. */
function solveWeek(context: Context, state: WeekState): WeekPlan {
  const { n, turns, need, limits, input, relief, allowed } = context;
  const exact = input.surplus === "exact";
  const priority = input.priority ?? [];
  const cap = limits.map((row) => row.cap);
  const personNode = (person: number) => 1 + person;
  const workNode = (person: number) => 1 + n + person;
  const earlyNode = (person: number) => 1 + 2 * n + person;
  const longNode = (person: number) => 1 + 3 * n + person;
  const choiceNode = (person: number, day: number) =>
    1 + 4 * n + person * 7 + day;
  const slotBase = 1 + 4 * n + (turns > 1 ? n * 7 : 0);
  const slotNode = (day: number, turn: number) => slotBase + day * turns + turn;
  const sink = slotBase + 7 * turns;
  const flow = new MinCostFlow(sink + 1);
  const loads = state.worked.map((days, person) =>
    cap[person] ? days / cap[person] : 0,
  );
  const lowest = (who: boolean) => {
    const own = loads.filter(
      (_, person) => cap[person] > 0 && relief[person] === who,
    );
    return own.length ? Math.min(...own) : 0;
  };
  const floor = [lowest(false), lowest(true)];
  const fewest = WEEK.map((day) =>
    Math.min(...state.dayCount.map((counts) => counts[day])),
  );
  const dayWeight = (day: number) => (day === 6 ? 24 : day === 5 ? 16 : 4);
  const used: { person: number; day: number; turn: number; edge: FlowEdge }[] =
    [];
  for (let person = 0; person < n; person++) {
    if (!cap[person]) continue;
    const can = state.can[person];
    flow.add(0, personNode(person), cap[person], 0);
    for (let unit = 1; unit <= cap[person]; unit++) {
      const share =
        (state.worked[person] + unit - 0.5) / cap[person] -
        floor[relief[person] ? 1 : 0];
      flow.add(
        personNode(person),
        workNode(person),
        1,
        Math.min(MAX_LOAD, Math.max(0, Math.round(share * LOAD_SCALE))) +
          (relief[person] ? USE_RELIEF : 0),
      );
    }
    // Days left over: free in the exact schedule; a last resort when the
    // regime is to be worked in full.
    flow.add(
      personNode(person),
      sink,
      cap[person],
      exact || relief[person] ? 0 : IDLE,
    );
    // Runs of work days: a rest by the weekday of the previous last rest. The
    // long days have a ceiling of their own; the two sets must be nested or
    // apart, so a crossing pair asks for the rest outside the long days.
    const until = state.restBy[person];
    const before = until < 6 ? (1 << (until + 1)) - 1 : 0;
    const long = limits[person].longDays & can;
    let early = before && (before & ~can) === 0 ? before : 0;
    if (early & long && early & ~long && long & ~early)
      early =
        COUNT[early & long] > COUNT[early & ~long]
          ? early & long
          : early & ~long;
    const nested = early !== 0 && (early & ~long) === 0;
    const around =
      !nested && early !== 0 && long !== 0 && (long & ~early) === 0;
    if (early)
      flow.add(
        nested ? longNode(person) : workNode(person),
        earlyNode(person),
        COUNT[early] - 1,
        0,
      );
    if (long)
      flow.add(
        around ? earlyNode(person) : workNode(person),
        longNode(person),
        limits[person].longCap,
        0,
      );
    for (const day of WEEK) {
      const bit = 1 << day;
      if (!(can & bit)) continue;
      const from =
        around && long & bit
          ? longNode(person)
          : early & bit
            ? earlyNode(person)
            : long & bit
              ? longNode(person)
              : workNode(person);
      let tie =
        dayWeight(day) *
        16 *
        Math.min(60, state.dayCount[person][day] - fewest[day]);
      if (context.prefer[person] & bit) tie += 600;
      if (state.base && context.stableMask & bit)
        tie += state.base[person] & bit ? 4000 : -4000;
      tie += Math.floor(state.jitter() * 16);
      const rawOptions = allowed[person][day];
      const sunTurn = state.lastSundayTurn?.[person] ?? -1;
      const options =
        day === 0 && turns > 1 && input.clash && sunTurn >= 0
          ? rawOptions.filter((turn) => !input.clash?.[6]?.[sunTurn]?.[turn])
          : rawOptions;
      if (!options.length) continue;
      if (options.length === 1) {
        used.push({
          person,
          day,
          turn: options[0],
          edge: flow.add(from, slotNode(day, options[0]), 1, 0, tie),
        });
        continue;
      }
      flow.add(from, choiceNode(person, day), 1, 0, tie);
      const preferredTurn =
        state.mainTurn[person] ?? (input.turnsRotate ? null : person % turns);
      for (const turn of options)
        used.push({
          person,
          day,
          turn,
          edge: flow.add(
            choiceNode(person, day),
            slotNode(day, turn),
            1,
            0,
            preferredTurn === null || preferredTurn === turn
              ? 0
              : state.mainTurn[person] !== null
                ? 900
                : 120,
          ),
        });
    }
  }
  for (const day of WEEK) {
    if (!(context.openMask & (1 << day))) continue;
    const level = priority[day] ?? 0;
    for (let turn = 0; turn < turns; turn++) {
      const wanted = need[turn][day];
      // The first people of a day matter most: gaps spread instead of piling
      // up, and the busier day keeps its people.
      for (let unit = 1; unit <= wanted; unit++)
        flow.add(
          slotNode(day, turn),
          sink,
          1,
          -SHORT - SPREAD * Math.min(60, (wanted - unit) * 2 + (level + 1)),
        );
      if (exact || (turn > 0 && context.commonMask & (1 << day))) continue;
      for (let unit = 1; unit <= n; unit++)
        flow.add(
          slotNode(day, turn),
          sink,
          1,
          (unit * 10 - level * 5 + 5) * 16,
          day,
        );
    }
  }
  flow.run(0, sink);
  const rest = Array<number>(n).fill(ALL);
  const code = Array<number>(n).fill(0);
  for (const { person, day, turn, edge } of used)
    if (edge.cap === 0) {
      rest[person] &= ~(1 << day);
      code[person] = withTurn(code[person], day, turn);
    }
  // When days differ in length (e.g. 9h Friday + 8h other days under 40h),
  // someone who did not work the long day may still legally take an extra
  // short day to close any remaining coverage gap.
  for (const day of WEEK) {
    const bit = 1 << day;
    if (!(context.openMask & bit)) continue;
    for (let turn = 0; turn < turns; turn++) {
      let present = 0;
      for (let person = 0; person < n; person++)
        if (
          !(rest[person] & bit) &&
          (turns === 1 || turnOnWeekday(code[person], day) === turn)
        )
          present++;
      for (; present < need[turn][day]; present++) {
        let chosen = -1;
        let chosenLoad = Infinity;
        for (let person = 0; person < n; person++) {
          if (
            !(rest[person] & bit) ||
            !(state.can[person] & bit) ||
            !allowed[person][day].includes(turn)
          )
            continue;
          const nextRest = rest[person] & ~bit;
          const until = state.restBy[person];
          if (until < 6 && (nextRest & ((1 << (until + 1)) - 1)) === 0)
            continue;
          const nextCode = withTurn(code[person], day, turn);
          if (
            dayClashesInWeek(
              context,
              nextRest,
              nextCode,
              day,
              turn,
              state.lastSundayTurn?.[person] ?? -1,
            )
          )
            continue;
          if (!fitsWeek(context, person, nextRest, nextCode)) continue;
          const load =
            (state.worked[person] + 7 - COUNT[rest[person]]) /
              Math.max(1, cap[person]) +
            (relief[person] ? 1e6 : 0);
          if (load < chosenLoad) {
            chosenLoad = load;
            chosen = person;
          }
        }
        if (chosen >= 0) {
          rest[chosen] &= ~bit;
          code[chosen] = withTurn(code[chosen], day, turn);
          continue;
        }
        // 1-hop augmentation: let a worker who still fits an extra day (e.g.
        // a 5th short day without working the long Friday) take `other` from a
        // coworker who then moves from `other` into `day`.
        let augmented = false;
        for (let mover = 0; mover < n && !augmented; mover++) {
          if (
            !(rest[mover] & bit) ||
            !(state.can[mover] & bit) ||
            !allowed[mover][day].includes(turn)
          )
            continue;
          for (const other of WEEK) {
            if (other === day || augmented) continue;
            const otherBit = 1 << other;
            if (rest[mover] & otherBit) continue;
            const otherTurn =
              turns === 1 ? 0 : turnOnWeekday(code[mover], other);
            const moverRest = (rest[mover] | otherBit) & ~bit;
            const moverUntil = state.restBy[mover];
            if (
              moverUntil < 6 &&
              (moverRest & ((1 << (moverUntil + 1)) - 1)) === 0
            )
              continue;
            const moverCode = withTurn(code[mover], day, turn);
            if (
              dayClashesInWeek(
                context,
                moverRest,
                moverCode,
                day,
                turn,
                state.lastSundayTurn?.[mover] ?? -1,
              )
            )
              continue;
            if (!fitsWeek(context, mover, moverRest, moverCode)) continue;
            for (let helper = 0; helper < n; helper++) {
              if (
                helper === mover ||
                !(rest[helper] & otherBit) ||
                !(state.can[helper] & otherBit) ||
                !allowed[helper][other].includes(otherTurn)
              )
                continue;
              const helperRest = rest[helper] & ~otherBit;
              const helperUntil = state.restBy[helper];
              if (
                helperUntil < 6 &&
                (helperRest & ((1 << (helperUntil + 1)) - 1)) === 0
              )
                continue;
              const helperCode = withTurn(code[helper], other, otherTurn);
              if (
                dayClashesInWeek(
                  context,
                  helperRest,
                  helperCode,
                  other,
                  otherTurn,
                  state.lastSundayTurn?.[helper] ?? -1,
                )
              )
                continue;
              if (!fitsWeek(context, helper, helperRest, helperCode)) continue;
              rest[mover] = moverRest;
              code[mover] = moverCode;
              rest[helper] = helperRest;
              code[helper] = helperCode;
              augmented = true;
              break;
            }
          }
        }
        if (!augmented) break;
      }
    }
  }
  return {
    rest,
    code: code.map((value, person) =>
      withUsualTurn(
        context,
        person,
        rest[person],
        value,
        state.mainTurn[person],
      ),
    ),
  };
}

/** Rest days hold the usual turn, for whoever is called on a rest. */
function withUsualTurn(
  context: Context,
  person: number,
  rest: number,
  code: number,
  fallback: number | null,
): number {
  const { turns, commonMask, input } = context;
  if (turns === 1) return 0;
  const days = [0, 0, 0, 0];
  for (const day of WEEK)
    if (!((rest | commonMask) & (1 << day))) days[turnOnWeekday(code, day)]++;
  const own = (input.people[person].turns ?? [0, 1, 2, 3]).filter(
    (turn) => turn < turns,
  );
  let usual = fallback ?? own[0] ?? 0;
  for (const turn of own) if (days[turn] > days[usual]) usual = turn;
  let result = code;
  for (const day of WEEK)
    if (rest & (1 << day))
      result = withTurn(result, day, commonMask & (1 << day) ? 0 : usual);
  return result;
}

/** Share of the cycle each person should get, for the balance of the search. */
interface Target {
  load: number;
  hours: number;
  days: number[];
}

/** How far one person's cycle is from the ideal; lower is better. */
function personScore(
  context: Context,
  person: number,
  rest: ArrayLike<number>,
  code: ArrayLike<number>,
  target: Target | null,
): number {
  const {
    weights: w,
    turns,
    stableMask,
    sundayRun,
    input,
    commonMask,
  } = context;
  const prefer = context.prefer[person];
  const comfort = Math.min(6, input.people[person].days);
  const weekly = (input.people[person].weeklyMinutes ?? 0) / 60;
  const blocks = rest.length;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const weeksOf = [0, 0, 0, 0, 0, 0, 0, 0];
  const cycleTurns = [0, 0, 0, 0];
  let score = 0;
  let total = 0;
  let turned = 0;
  let squares = 0;
  let minutes = 0;
  let hourSquares = 0;
  for (let block = 0; block < blocks; block++) {
    const mask = rest[block];
    const next = rest[block + 1 === blocks ? 0 : block + 1];
    const before = rest[block === 0 ? blocks - 1 : block - 1];
    const worked = 7 - COUNT[mask];
    total += worked;
    squares += worked * worked;
    weeksOf[worked]++;
    const run = 6 - LAST[mask] + FIRST[next];
    if (run > 6) score += w.run * (run - 6);
    if (run > comfort) score += w.tired * (run - comfort);
    if (context.repeat > 1 && blocks > 1) {
      const selfRun = 6 - LAST[mask] + FIRST[mask];
      if (selfRun > 6) score += w.run * (selfRun - 6);
      if (selfRun > comfort) score += w.tired * (selfRun - comfort);
    }
    if (INNER[mask] > comfort) score += w.tired * (INNER[mask] - comfort);
    if (
      COUNT[mask] >= 2 &&
      !PAIR[mask] &&
      !(mask & SUNDAY && next & MONDAY) &&
      !(mask & MONDAY && before & SUNDAY)
    )
      score += w.apart;
    score += w.lone * LONE[mask];
    if (w.freeWeekend && (mask & 96) !== 96) score += w.freeWeekend;
    if (prefer) score += w.preferred * COUNT[~mask & prefer & ALL];
    const codes = code[block];
    const weekTurns = [0, 0, 0, 0];
    let weekMinutes = 0;
    for (let day = 0; day < 7; day++) {
      const bit = 1 << day;
      if (mask & bit) continue;
      counts[day]++;
      if (turns === 1) {
        weekMinutes += context.personMinutes[person][0][day];
        continue;
      }
      const turn = (codes >> (2 * day)) & 3;
      weekMinutes += context.personMinutes[person][turn][day];
      if (!(commonMask & bit)) {
        weekTurns[turn]++;
        cycleTurns[turn]++;
        turned++;
      }
      if (!input.clash) continue;
      const following =
        day < 6
          ? mask & (1 << (day + 1))
            ? -1
            : (codes >> (2 * day + 2)) & 3
          : next & MONDAY
            ? -1
            : code[block + 1 === blocks ? 0 : block + 1] & 3;
      if (following >= 0 && input.clash[day]?.[turn]?.[following])
        score += w.clash;
      if (
        day === 6 &&
        context.repeat > 1 &&
        blocks > 1 &&
        !(mask & MONDAY) &&
        input.clash[6]?.[turn]?.[codes & 3]
      )
        score += w.clash;
    }
    minutes += weekMinutes;
    hourSquares += (weekMinutes / 60) ** 2;
    if (weekly && weekMinutes / 60 > weekly)
      score +=
        (input.turnsRotate ? GAP * 2 : w.overHours) *
        (weekMinutes / 60 - weekly);
    if (turns > 1 && !input.turnsRotate)
      score +=
        w.turnWeek *
        (weekTurns[0] +
          weekTurns[1] +
          weekTurns[2] +
          weekTurns[3] -
          Math.max(...weekTurns));
  }
  score += w.week * (squares - (total * total) / blocks);
  const fewest = Math.floor(total / blocks);
  const most = Math.ceil(total / blocks);
  for (let days = 0; days < 8; days++)
    if (weeksOf[days] && (days < fewest || days > most))
      score +=
        w.uneven *
        weeksOf[days] *
        (days < fewest ? fewest - days : days - most);
  if (turns > 1)
    score += input.turnsRotate
      ? // Turns of different length: each week adds up to similar hours.
        w.evenHours * (hourSquares - (minutes / 60) ** 2 / blocks)
      : w.turnCycle * (turned - Math.max(...cycleTurns));
  if (target) {
    score += w.load * (total - target.load) ** 2;
    if (target.hours) score += w.hours * (minutes / 60 - target.hours) ** 2;
    for (let day = 0; day < 7; day++)
      if (!(stableMask & (1 << day)))
        score +=
          (day > 4 ? w.weekend : w.weekday) *
          (counts[day] - target.days[day]) ** 2;
  }
  if (stableMask)
    for (let day = 0; day < 7; day++)
      if (stableMask & (1 << day))
        score += w.stable * Math.min(counts[day], blocks - counts[day]);
  // Sundays worked in a row, around the cycle.
  if (Number.isFinite(sundayRun) && sundayRun > 0) {
    if (counts[6] === blocks) score += w.sunday * (blocks + 1);
    else if (counts[6] > sundayRun) {
      let start = 0;
      while (!(rest[start] & SUNDAY)) start++;
      let streak = 0;
      for (let step = 1; step <= blocks; step++) {
        if (rest[(start + step) % blocks] & SUNDAY) {
          if (streak > sundayRun) score += w.sunday * (streak - sundayRun);
          streak = 0;
        } else streak++;
      }
    }
  }
  return score;
}

/**
 * How far one person's cycle goes beyond the legal limits: days past six in a
 * row and weeks past the Sunday rule, around the cycle. Zero is legal.
 */
function legalExcess(
  context: Context,
  rest: ArrayLike<number>,
  person = 0,
  code?: ArrayLike<number>,
): number {
  const blocks = rest.length;
  let excess = 0;
  let sundays = 0;
  let free = -1;
  const weekly = context.input.people[person]?.weeklyMinutes ?? 0;
  for (let block = 0; block < blocks; block++) {
    const mask = rest[block];
    const nextMask = rest[block + 1 === blocks ? 0 : block + 1];
    const run = 6 - LAST[mask] + FIRST[nextMask];
    excess += Math.max(0, run - 6);
    if (context.repeat > 1 && blocks > 1) {
      const selfRun = 6 - LAST[mask] + FIRST[mask];
      excess += Math.max(0, selfRun - 6);
    }
    if (mask & SUNDAY) free = block;
    else sundays++;
    if (code && weekly > 0 && context.turns > 1) {
      const over = weekMinutesOf(context, person, mask, code[block]) - weekly;
      if (over > 0) excess += Math.ceil(over / 60);
    }
    if (code && context.turns > 1 && context.input.clash) {
      const codes = code[block];
      const nextCodes = code[block + 1 === blocks ? 0 : block + 1];
      for (let day = 0; day < 7; day++) {
        if (mask & (1 << day)) continue;
        const turn = (codes >> (2 * day)) & 3;
        if (day < 6) {
          if (!(mask & (1 << (day + 1)))) {
            const following = (codes >> (2 * day + 2)) & 3;
            if (context.input.clash[day]?.[turn]?.[following]) excess++;
          }
        } else {
          if (!(nextMask & MONDAY)) {
            const following = nextCodes & 3;
            if (context.input.clash[6]?.[turn]?.[following]) excess++;
          }
          if (context.repeat > 1 && blocks > 1 && !(mask & MONDAY)) {
            const selfFollowing = codes & 3;
            if (context.input.clash[6]?.[turn]?.[selfFollowing]) excess++;
          }
        }
      }
    }
  }
  const { sundayRun } = context;
  // A week that repeats forever (or a rotating block >= sundayWeeks) has no
  // legal Sunday slot in the cycle; keep coverage and let `sundayLate` warn.
  if (blocks === 1 || sundayRun === 0 || sundays <= sundayRun) return excess;
  if (free < 0) return excess + blocks;
  let streak = 0;
  for (let step = 1; step <= blocks; step++)
    if (rest[(free + step) % blocks] & SUNDAY) {
      excess += Math.max(0, streak - sundayRun);
      streak = 0;
    } else streak++;
  return excess;
}

/** People with exactly the same rules may walk through the same weeks. */
function interchangeable(input: ComposerInput): boolean {
  const key = (person: ComposerPerson) =>
    JSON.stringify([
      person.days,
      person.weeklyMinutes ?? 0,
      person.blockedDays ?? [],
      person.restDays ?? [],
      person.preferredOff ?? [],
      person.relief ?? false,
      person.turns ?? null,
      person.minutes ?? null,
    ]);
  const first = input.people[0];
  return (
    Boolean(first) &&
    !first.relief &&
    input.people.every((person) => key(person) === key(first))
  );
}

const emptyState = (context: Context, jitter: () => number): WeekState => ({
  can: [...context.can],
  restBy: Array<number>(context.n).fill(6),
  worked: Array<number>(context.n).fill(0),
  dayCount: Array.from({ length: context.n }, () => Array<number>(7).fill(0)),
  base: null,
  mainTurn: Array<number | null>(context.n).fill(null),
  lastSundayTurn: Array<number>(context.n).fill(-1),
  jitter,
});

/** Attempts left for the search; it also stops when no exchange helps. */
interface Budget {
  left: number;
}
interface Candidate {
  /** Block × person. */
  table: number[][];
  codes: number[][];
  score: number;
  /** People missing over the cycle. */
  gaps: number;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * A good order to start from. Whoever rests on Sunday may be followed by any
 * week, so those weeks open each stretch, one stretch per free Sunday; inside
 * it the first rest comes earlier and earlier, never later.
 */
function walkOrder(rest: readonly number[], sundayRun: number): number[] {
  const byRest = (a: number, b: number) =>
    FIRST[rest[b]] - FIRST[rest[a]] || LAST[rest[b]] - LAST[rest[a]] || a - b;
  const all = rest.map((_, index) => index);
  const free = all.filter((index) => rest[index] & SUNDAY).sort(byRest);
  const busy = all.filter((index) => !(rest[index] & SUNDAY)).sort(byRest);
  if (!Number.isFinite(sundayRun) || !free.length) return all.sort(byRest);
  const groups = free.map((index) => [index]);
  busy.forEach((index, position) =>
    groups[position % groups.length].push(index),
  );
  return groups.flatMap(([first, ...others]) => [
    first,
    ...others.sort(byRest),
  ]);
}

/**
 * Everyone walks through the same `n` weeks, one step apart: the balance is
 * perfect by construction, so the search only looks for the best set of weeks
 * and the best order (runs, Sundays, rests side by side). Null when no order
 * respects the limits: with a single rest a week, for instance, going back
 * from a Tuesday to a Saturday rest is ten days in a row.
 */
function composeWalk(
  context: Context,
  jitter: () => number,
  budget: Budget,
): Candidate | null {
  const { n, turns, openMask, commonMask } = context;
  const { fits } = context.limits[0];
  const plan = solveWeek(context, emptyState(context, jitter));
  const order = walkOrder(plan.rest, context.sundayRun);
  const rest = order.map((index) => plan.rest[index]);
  const code = order.map((index) => plan.code[index]);
  const score = () => personScore(context, 0, rest, code, null);
  let best = score();
  const attempt = (change: () => void, undo: () => void) => {
    change();
    budget.left--;
    const next = score();
    if (next < best - 1e-9) {
      best = next;
      return true;
    }
    undo();
    return false;
  };
  /** `a` works and `b` rests that day; afterwards the other way round. */
  const hand = (a: number, b: number, day: number) => {
    const turnA = turnOnWeekday(code[a], day);
    const turnB = turnOnWeekday(code[b], day);
    rest[a] ^= 1 << day;
    rest[b] ^= 1 << day;
    code[a] = withTurn(code[a], day, turnB);
    code[b] = withTurn(code[b], day, turnA);
  };
  const exact = context.input.surplus === "exact";
  const works = (row: number) => ~rest[row] & ALL;
  let improved = true;
  while (improved && budget.left > 0) {
    improved = false;
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n && budget.left > 0; b++) {
        // The two weeks trade places in the order.
        if (rest[a] !== rest[b] || code[a] !== code[b]) {
          const trade = () => {
            [rest[a], rest[b]] = [rest[b], rest[a]];
            [code[a], code[b]] = [code[b], code[a]];
          };
          if (attempt(trade, trade)) improved = true;
        }
        // One day of each changes hands: the same number of days for both.
        for (let first = 0; first < 7; first++) {
          const one = 1 << first;
          if (!(openMask & one)) continue;
          for (let second = 0; second < 7; second++) {
            const two = 1 << second;
            if (!(works(a) & one) || works(b) & one) break;
            if (!(works(b) & two) || works(a) & two) continue;
            if (!fits[works(a) ^ one ^ two] || !fits[works(b) ^ one ^ two])
              continue;
            const change = () => {
              hand(a, b, first);
              hand(b, a, second);
            };
            const undo = () => {
              hand(a, b, second);
              hand(b, a, first);
            };
            if (attempt(change, undo)) improved = true;
          }
        }
        // One day changes hands: evens out the days of the two weeks.
        if (exact)
          for (let day = 0; day < 7; day++) {
            const bit = 1 << day;
            if (!(openMask & bit) || !((works(a) ^ works(b)) & bit)) continue;
            const giver = works(a) & bit ? a : b;
            const taker = giver === a ? b : a;
            if (!fits[works(taker) | bit]) continue;
            if (
              attempt(
                () => hand(giver, taker, day),
                () => hand(taker, giver, day),
              )
            )
              improved = true;
          }
        if (turns > 1)
          for (let day = 0; day < 7; day++) {
            const bit = 1 << day;
            if (!(works(a) & works(b) & bit) || commonMask & bit) continue;
            const turnA = turnOnWeekday(code[a], day);
            const turnB = turnOnWeekday(code[b], day);
            if (turnA === turnB) continue;
            const change = () => {
              code[a] = withTurn(code[a], day, turnB);
              code[b] = withTurn(code[b], day, turnA);
            };
            const undo = () => {
              code[a] = withTurn(code[a], day, turnA);
              code[b] = withTurn(code[b], day, turnB);
            };
            if (attempt(change, undo)) improved = true;
          }
      }
  }
  if (legalExcess(context, rest, 0, code)) return null;
  const codes = rest.map((mask, row) =>
    withUsualTurn(context, 0, mask, code[row], null),
  );
  const step = (list: number[]) =>
    Array.from({ length: n }, (_, block) =>
      Array.from({ length: n }, (_, person) => list[(person + block) % n]),
    );
  const table = step(rest);
  const turnTable = step(codes);
  return {
    table,
    codes: turnTable,
    score: best,
    gaps: gapsOf(context, table, turnTable, 0, n),
  };
}

interface Simulation {
  rest: number[][];
  code: number[][];
  state: WeekState;
}

/**
 * Who gets which free Sunday: the people split into as many groups as the
 * weeks of the rule, one group free at a time. Waiting for each person to be
 * due instead would free half the team on the same Sunday, and leave the next
 * ones with people to spare. The first week says who starts free; the others
 * are spread turn by turn, so no turn loses two people at once if it can help.
 */
function sundayGroups(context: Context, first: WeekPlan): number[] {
  const { n, sundayRun, turns } = context;
  const group = Array<number>(n).fill(-1);
  const size = Array<number>(sundayRun + 1).fill(0);
  const inTurn = new Map<string, number>();
  for (let person = 0; person < n; person++)
    if (context.can[person] & SUNDAY && first.rest[person] & SUNDAY)
      group[person] = 0;
  const working = Array.from({ length: n }, (_, person) => person).filter(
    (person) => !(first.rest[person] & SUNDAY),
  );
  const turnOf = (person: number) =>
    turns === 1 ? 0 : turnOnWeekday(first.code[person], 6);
  for (const person of working.sort((a, b) => turnOf(a) - turnOf(b) || a - b)) {
    const count = (of: number) => inTurn.get(`${turnOf(person)}-${of}`) ?? 0;
    let chosen = 1;
    for (let of = 2; of <= sundayRun; of++)
      if (
        count(of) < count(chosen) ||
        (count(of) === count(chosen) && size[of] < size[chosen])
      )
        chosen = of;
    group[person] = chosen;
    size[chosen]++;
    inTurn.set(`${turnOf(person)}-${chosen}`, count(chosen) + 1);
  }
  return group;
}

/**
 * Week by week, each one knowing the weeks before (mixed teams). With
 * `inTurns` the free Sundays follow the groups above; without it, each person
 * gets one when it is due, which suits teams with people to spare.
 */
function simulate(
  context: Context,
  blocks: number,
  jitter: () => number,
  inTurns: boolean,
): Simulation {
  const { n, input, sundayRun } = context;
  const state = emptyState(context, jitter);
  const weekend = maskFor(input.weekendDays ?? [6]);
  const streak = Array<number>(n).fill(0);
  const turnDays = Array.from({ length: n }, () => [0, 0, 0, 0]);
  const rest: number[][] = [];
  const code: number[][] = [];
  let groups: number[] | null = null;
  for (let block = 0; block < blocks; block++) {
    state.can = context.can.map((mask, person) => {
      const free = onWeekendTurn(input, person, block) ? mask & ~weekend : mask;
      // The Sunday rule is a limit, not a wish: a free Sunday is due now.
      return sundayRun > 0 &&
        (streak[person] >= sundayRun ||
          groups?.[person] === block % (sundayRun + 1))
        ? free & ~SUNDAY
        : free;
    });
    const plan = solveWeek(context, state);
    if (inTurns && block === 0) groups = sundayGroups(context, plan);
    rest.push(plan.rest);
    code.push(plan.code);
    if (context.stableMask && !state.base) state.base = [...plan.rest];
    for (let person = 0; person < n; person++) {
      const mask = plan.rest[person];
      state.worked[person] += 7 - COUNT[mask];
      state.restBy[person] = LAST[mask];
      if (state.lastSundayTurn)
        state.lastSundayTurn[person] =
          mask & SUNDAY
            ? -1
            : context.turns === 1
              ? 0
              : turnOnWeekday(plan.code[person], 6);
      for (const day of WEEK)
        if (!(mask & (1 << day))) {
          state.dayCount[person][day]++;
          if (!(context.commonMask & (1 << day)))
            turnDays[person][turnOnWeekday(plan.code[person], day)]++;
        }
      streak[person] = mask & SUNDAY ? 0 : streak[person] + 1;
      if (context.turns > 1 && !input.turnsRotate) {
        const most = Math.max(...turnDays[person]);
        state.mainTurn[person] = most ? turnDays[person].indexOf(most) : null;
      }
    }
  }
  return { rest, code, state };
}

/** Same rules, same share: the averages of a class are shared by its people. */
function targetsFrom(context: Context, simulated: Simulation): Target[] {
  const { n, input } = context;
  const blocks = simulated.rest.length;
  const weekly = Array.from({ length: n }, (_, person): Target => {
    let minutes = 0;
    simulated.rest.forEach((masks, block) => {
      for (const day of WEEK)
        if (!(masks[person] & (1 << day)))
          minutes +=
            context.personMinutes[person][
              turnOnWeekday(simulated.code[block][person], day)
            ][day];
    });
    return {
      load: simulated.state.worked[person] / blocks,
      hours: minutes / 60 / blocks,
      days: simulated.state.dayCount[person].map((value) => value / blocks),
    };
  });
  const classes = new Map<string, number[]>();
  input.people.forEach((person, index) => {
    const key = JSON.stringify([
      context.limits[index].cap,
      context.limits[index].longCap,
      context.can[index],
      person.relief ?? false,
      person.turns ?? null,
      person.minutes ?? null,
    ]);
    classes.set(key, [...(classes.get(key) ?? []), index]);
  });
  const result: Target[] = Array.from({ length: n });
  for (const members of classes.values()) {
    const mean = (read: (row: Target) => number) =>
      members.reduce((sum, index) => sum + read(weekly[index]), 0) /
      members.length;
    const shared: Target = {
      load: mean((row) => row.load),
      hours: mean((row) => row.hours),
      days: WEEK.map((day) => mean((row) => row.days[day])),
    };
    for (const index of members) result[index] = shared;
  }
  return result;
}

const scaled = (target: Target, blocks: number): Target => ({
  load: target.load * blocks,
  hours: target.hours * blocks,
  days: target.days.map((value) => value * blocks),
});

/** Exchanges between two people of the same week; the day keeps its people. */
function improveTable(
  context: Context,
  rest: number[][],
  code: number[][],
  targets: Target[],
  budget: Budget,
) {
  const { n, turns, can, limits, allowed, input, commonMask } = context;
  const blocks = rest[0].length;
  const weekend = maskFor(input.weekendDays ?? [6]);
  const open = (person: number, block: number) =>
    onWeekendTurn(input, person, block) ? can[person] & ~weekend : can[person];
  const value = (person: number) =>
    personScore(context, person, rest[person], code[person], targets[person]);
  const scores = rest.map((_, person) => value(person));
  const exact = input.surplus === "exact";
  const attempt = (
    a: number,
    b: number,
    change: () => void,
    undo: () => void,
  ) => {
    change();
    budget.left--;
    const nextA = value(a);
    const nextB = value(b);
    if (nextA + nextB < scores[a] + scores[b] - 1e-6) {
      scores[a] = nextA;
      scores[b] = nextB;
      return true;
    }
    undo();
    return false;
  };
  const works = (person: number, block: number) => ~rest[person][block] & ALL;
  const mayTake = (person: number, block: number, day: number, turn: number) =>
    (open(person, block) & (1 << day)) !== 0 &&
    allowed[person][day].includes(turn);
  /** `from` works and `to` rests that day; afterwards the other way round. */
  const hand = (from: number, to: number, block: number, day: number) => {
    const bit = 1 << day;
    const turn = turnOnWeekday(code[from][block], day);
    const back = turnOnWeekday(code[to][block], day);
    rest[from][block] |= bit;
    rest[to][block] &= ~bit;
    code[to][block] = withTurn(code[to][block], day, turn);
    code[from][block] = withTurn(
      code[from][block],
      day,
      allowed[from][day].includes(back) ? back : turn,
    );
  };
  const mayHand = (from: number, to: number, block: number, day: number) =>
    (works(from, block) & (1 << day)) !== 0 &&
    !(works(to, block) & (1 << day)) &&
    mayTake(to, block, day, turnOnWeekday(code[from][block], day)) &&
    limits[to].fits[works(to, block) | (1 << day)] === 1;
  /**
   * What one exchange cannot even out, two can: a day into the week that is too
   * light (or out of the one that is too full) and another one back in a
   * different week, so both people keep their totals.
   */
  const evenOut = (person: number): boolean => {
    const worked = rest[person].map((mask) => 7 - COUNT[mask]);
    const mean = worked.reduce((sum, days) => sum + days, 0) / blocks;
    const [fewest, most] = [Math.floor(mean), Math.ceil(mean)];
    for (let block = 0; block < blocks; block++) {
      const light = worked[block] < fewest;
      if (!light && worked[block] <= most) continue;
      for (let other = 0; other < n; other++) {
        if (
          other === person ||
          context.relief[other] !== context.relief[person]
        )
          continue;
        const [from, to] = light ? [other, person] : [person, other];
        for (let first = 0; first < 7; first++) {
          if (!mayHand(from, to, block, first)) continue;
          for (let back = 0; back < blocks; back++) {
            if (
              back === block ||
              (light ? worked[back] <= fewest : worked[back] >= most)
            )
              continue;
            for (let second = 0; second < 7; second++) {
              if (!mayHand(to, from, back, second)) continue;
              if (budget.left <= 0) return false;
              const keep = [from, to].map((who) => [
                rest[who][block],
                code[who][block],
                rest[who][back],
                code[who][back],
              ]);
              if (
                attempt(
                  from,
                  to,
                  () => {
                    hand(from, to, block, first);
                    hand(to, from, back, second);
                  },
                  () =>
                    [from, to].forEach((who, index) => {
                      [
                        rest[who][block],
                        code[who][block],
                        rest[who][back],
                        code[who][back],
                      ] = keep[index];
                    }),
                )
              )
                return true;
            }
          }
        }
      }
    }
    return false;
  };
  const exchange = (onlyWhileIllegal = false) => {
    let improved = true;
    while (improved && budget.left > 0) {
      if (
        onlyWhileIllegal &&
        rest.every(
          (row, person) => legalExcess(context, row, person, code[person]) === 0,
        )
      )
        return;
      improved = false;
      for (let block = 0; block < blocks; block++)
        for (let a = 0; a < n; a++)
          for (let b = a + 1; b < n; b++) {
            if (budget.left <= 0) return;
            for (const [from, to] of [
              [a, b],
              [b, a],
            ])
              for (let first = 0; first < 7; first++) {
                const one = 1 << first;
                if (!(works(from, block) & one) || works(to, block) & one)
                  continue;
                const turn = turnOnWeekday(code[from][block], first);
                if (!mayTake(to, block, first, turn)) continue;
                const keep = [
                  rest[from][block],
                  rest[to][block],
                  code[from][block],
                  code[to][block],
                ];
                const undo = () => {
                  [
                    rest[from][block],
                    rest[to][block],
                    code[from][block],
                    code[to][block],
                  ] = keep;
                };
                // One day changes hands: the load moves with it. A relief
                // person never takes a day from the regular team.
                if (
                  exact &&
                  (context.relief[from] || !context.relief[to]) &&
                  limits[to].fits[works(to, block) | one] &&
                  attempt(from, to, () => hand(from, to, block, first), undo)
                ) {
                  improved = true;
                  continue;
                }
                if (from > to) continue;
                for (let second = 0; second < 7; second++) {
                  const two = 1 << second;
                  if (!(works(to, block) & two) || works(from, block) & two)
                    continue;
                  const other = turnOnWeekday(code[to][block], second);
                  if (
                    !mayTake(from, block, second, other) ||
                    !limits[from].fits[works(from, block) ^ one ^ two] ||
                    !limits[to].fits[works(to, block) ^ one ^ two]
                  )
                    continue;
                  if (
                    attempt(
                      from,
                      to,
                      () => {
                        hand(from, to, block, first);
                        hand(to, from, block, second);
                      },
                      undo,
                    )
                  ) {
                    improved = true;
                    break;
                  }
                }
              }
            if (turns > 1)
              for (let day = 0; day < 7; day++) {
                const bit = 1 << day;
                if (
                  !(works(a, block) & works(b, block) & bit) ||
                  commonMask & bit
                )
                  continue;
                const turnA = turnOnWeekday(code[a][block], day);
                const turnB = turnOnWeekday(code[b][block], day);
                if (
                  turnA === turnB ||
                  !allowed[a][day].includes(turnB) ||
                  !allowed[b][day].includes(turnA)
                )
                  continue;
                const change = () => {
                  code[a][block] = withTurn(code[a][block], day, turnB);
                  code[b][block] = withTurn(code[b][block], day, turnA);
                };
                const undo = () => {
                  code[a][block] = withTurn(code[a][block], day, turnA);
                  code[b][block] = withTurn(code[b][block], day, turnB);
                };
                if (attempt(a, b, change, undo)) improved = true;
              }
          }
    }
  };
  exchange(Boolean(input.draft));
  // A quick check never searches beyond legal repair; the others get a few more attempts here.
  if (!exact || input.draft) return;
  budget.left = Math.max(budget.left, EVEN_ATTEMPTS);
  for (let round = 0; round < 3 && budget.left > 0; round++) {
    let evened = false;
    for (let person = 0; person < n; person++)
      while (evenOut(person)) evened = true;
    if (!evened) return;
    exchange();
  }
}

/**
 * The weeks are legal one after the other, but the last one also meets the
 * first. What still breaks a limit there gets one more rest, on the day that
 * costs the coverage least; `fillGaps` then looks for someone to take it.
 */
function enforceLimits(context: Context, rest: number[][], code: number[][]) {
  const { n, turns, need } = context;
  const blocks = rest[0].length;
  const spare = (person: number, block: number, day: number) => {
    const turn = turns === 1 ? 0 : turnOnWeekday(code[person][block], day);
    let present = 0;
    for (let other = 0; other < n; other++)
      if (
        !(rest[other][block] & (1 << day)) &&
        (turns === 1 || turnOnWeekday(code[other][block], day) === turn)
      )
        present++;
    return present - need[turn][day];
  };
  for (let person = 0; person < n; person++) {
    let excess = legalExcess(context, rest[person], person, code[person]);
    while (excess > 0) {
      let chosen: {
        block: number;
        day: number;
        left: number;
        spare: number;
      } | null = null;
      for (let block = 0; block < blocks; block++)
        for (const day of WEEK) {
          if (rest[person][block] & (1 << day)) continue;
          rest[person][block] |= 1 << day;
          const left = legalExcess(context, rest[person], person, code[person]);
          rest[person][block] &= ~(1 << day);
          if (left >= excess) continue;
          const room = spare(person, block, day);
          if (
            !chosen ||
            left < chosen.left ||
            (left === chosen.left && room > chosen.spare)
          )
            chosen = { block, day, left, spare: room };
        }
      if (!chosen) break;
      rest[person][chosen.block] |= 1 << chosen.day;
      excess = chosen.left;
    }
  }
}

/**
 * Last look at the gaps: whoever still has days left takes them, when neither
 * the runs nor the Sunday rule object.
 */
function fillGaps(context: Context, rest: number[][], code: number[][]) {
  const { n, turns, can, limits, allowed, input, need } = context;
  const blocks = rest[0].length;
  const weekend = maskFor(input.weekendDays ?? [6]);
  const load = (person: number) =>
    rest[person].reduce((sum, mask) => sum + 7 - COUNT[mask], 0) /
      Math.max(1, limits[person].cap) +
    (context.relief[person] ? 1e6 : 0);
  const mayFill = (
    person: number,
    block: number,
    day: number,
    turn: number,
  ): boolean => {
    const bit = 1 << day;
    const mask = rest[person][block];
    const open = onWeekendTurn(input, person, block)
      ? can[person] & ~weekend
      : can[person];
    if (
      !(mask & bit) ||
      !(open & bit) ||
      !allowed[person][day].includes(turn) ||
      !fitsWeek(context, person, mask & ~bit, withTurn(code[person][block], day, turn))
    )
      return false;
    const nextRest = rest[person].map((value, index) =>
      index === block ? mask & ~bit : value,
    );
    const nextCode = code[person].map((value, index) =>
      index === block ? withTurn(value, day, turn) : value,
    );
    if (
      legalExcess(context, nextRest, person, nextCode) >
      legalExcess(context, rest[person], person, code[person])
    )
      return false;
    const before = personScore(
      context,
      person,
      rest[person],
      code[person],
      null,
    );
    const after = personScore(context, person, nextRest, nextCode, null);
    return after - before < GAP;
  };
  for (let block = 0; block < blocks; block++)
    for (const day of WEEK)
      for (let turn = 0; turn < turns; turn++) {
        const bit = 1 << day;
        let present = 0;
        for (let person = 0; person < n; person++)
          if (
            !(rest[person][block] & bit) &&
            (turns === 1 || turnOnWeekday(code[person][block], day) === turn)
          )
            present++;
        for (; present < need[turn][day]; present++) {
          let chosen = -1;
          for (let person = 0; person < n; person++)
            if (
              mayFill(person, block, day, turn) &&
              (chosen < 0 || load(person) < load(chosen))
            )
              chosen = person;
          if (chosen < 0) break;
          rest[chosen][block] &= ~bit;
          code[chosen][block] = withTurn(code[chosen][block], day, turn);
        }
      }
}

/** People missing, block by block, in a stretch of the cycle. */
function gapsOf(
  context: Context,
  rest: readonly (readonly number[])[],
  code: readonly (readonly number[])[],
  start: number,
  length: number,
): number {
  const { need, turns } = context;
  let missing = 0;
  for (let block = start; block < start + length; block++)
    for (const day of WEEK) {
      const present = [0, 0, 0, 0];
      rest[block].forEach((mask, person) => {
        if (!(mask & (1 << day)))
          present[turns === 1 ? 0 : turnOnWeekday(code[block][person], day)]++;
      });
      for (let turn = 0; turn < turns; turn++)
        missing += Math.max(0, need[turn][day] - present[turn]);
    }
  return missing;
}
function composeMixed(
  context: Context,
  jitter: () => number,
  budget: Budget,
  inTurns: boolean,
): Candidate {
  const { n, input } = context;
  const every = input.rhythm === "hybrid" ? Math.max(1, input.everyWeeks) : 1;
  // The cycle closes better when it holds whole turns of the free Sunday.
  const sunday = Number.isFinite(context.sundayRun) ? context.sundayRun + 1 : 1;
  const both = (every * sunday) / gcd(every, sunday);
  const fit = (blocks: number, step: number) => Math.ceil(blocks / step) * step;
  // A quick check asks about the coverage, which a shorter cycle answers.
  const wanted = input.draft
    ? [Math.min(n, MAX_MIXED_CYCLE / 2)]
    : n <= 4
      ? [n, 2 * n, 3 * n, MAX_MIXED_CYCLE]
      : n < MAX_MIXED_CYCLE
        ? [n, MAX_MIXED_CYCLE]
        : [MAX_MIXED_CYCLE];
  const lengths =
    input.rhythm === "fixed"
      ? [1]
      : [
          ...new Set([
            ...wanted.map((blocks) => fit(blocks, every)),
            ...wanted
              .map((blocks) => fit(blocks, both))
              .filter((blocks) => blocks <= 2 * MAX_MIXED_CYCLE),
          ]),
        ];
  const longest = Math.max(...lengths);
  const blocks =
    input.rhythm === "fixed"
      ? 1
      : longest * (n > 14 || input.draft ? 2 : 3) + 1;
  const simulated = simulate(context, blocks, jitter, inTurns);
  const weekly = targetsFrom(context, simulated);
  const column = (
    person: number,
    start: number,
    length: number,
    of: number[][],
  ) => Array.from({ length }, (_, block) => of[start + block][person]);
  let chosen = { start: 0, length: lengths[0], score: Infinity };
  for (const length of lengths) {
    const targets = weekly.map((target) => scaled(target, length));
    // The hybrid turn depends on the week number, so windows start on it.
    for (let start = 0; start + length <= blocks; start += every) {
      let score =
        gapsOf(context, simulated.rest, simulated.code, start, length) * GAP;
      for (let person = 0; person < n; person++)
        score += personScore(
          context,
          person,
          column(person, start, length, simulated.rest),
          column(person, start, length, simulated.code),
          targets[person],
        );
      // Per week, with a small preference for the shorter cycle.
      const perWeek = (score / length) * (1 + length / 200);
      if (perWeek < chosen.score - 1e-9)
        chosen = { start, length, score: perWeek };
    }
  }
  const { start, length } = chosen;
  const rest = Array.from({ length: n }, (_, person) =>
    column(person, start, length, simulated.rest),
  );
  const code = Array.from({ length: n }, (_, person) =>
    column(person, start, length, simulated.code),
  );
  const targets = weekly.map((target) => scaled(target, length));
  improveTable(context, rest, code, targets, budget);
  enforceLimits(context, rest, code);
  fillGaps(context, rest, code);
  const byWeek = (of: number[][]) =>
    Array.from({ length }, (_, block) => of.map((row) => row[block]));
  const table = byWeek(rest);
  const codes = byWeek(
    code.map((row, person) =>
      row.map((value, block) =>
        withUsualTurn(
          context,
          person,
          rest[person][block],
          value,
          input.turnsRotate ? null : simulated.state.mainTurn[person],
        ),
      ),
    ),
  );
  const gaps = gapsOf(context, table, codes, 0, length);
  const score = rest.reduce(
    (sum, row, person) =>
      sum + personScore(context, person, row, code[person], targets[person]),
    gaps * GAP,
  );
  return { table, codes, score: (score / length) * (1 + length / 200), gaps };
}

/**
 * Most work days a week each person can give, from the days and the hours of
 * the rule (nine-hour days under a 42-hour limit are four, whatever the regime).
 */
export function weeklyCeilings(input: ComposerInput): number[] {
  return contextFor(input, BALANCED).limits.map((limits) => {
    let best = limits.cap;
    for (let mask = 0; mask < 128; mask++)
      if (limits.fits[mask] && COUNT[mask] > best) best = COUNT[mask];
    return best;
  });
}

/** Builds the cycle. Throws only on impossible input (no people, no day). */
export function composeSchedule(input: ComposerInput): Composition {
  if (!input.people.length) throw new Error("Inclua as pessoas da equipe.");
  if (!input.openDays.length)
    throw new Error("Escolha pelo menos um dia de funcionamento.");
  const variant = Math.max(0, Math.round(input.variant ?? 0));
  const context = contextFor(input, weightsFor(styleOfVariant(variant)));
  const { n, sundayRun } = context;
  // In the walk every week has the same people on Sunday; when the Sunday rule
  // asks for more free Sundays than that, the weeks must differ.
  const onSunday = context.need.reduce((sum, row) => sum + row[6], 0);
  const sundayFits =
    sundayRun === 0 ||
    !Number.isFinite(sundayRun) ||
    Math.min(n, onSunday) <= n - Math.ceil(n / (sundayRun + 1));
  let walk =
    interchangeable(input) &&
    n > 1 &&
    input.rhythm === "rotating" &&
    (context.turns === 1 || Boolean(input.turnsRotate)) &&
    sundayFits;
  // With the Sunday rule there are two ways to hand out the free Sundays.
  const twoWays =
    input.rhythm === "rotating" &&
    Number.isFinite(sundayRun) &&
    sundayRun > 0 &&
    onSunday > 0;
  // Small teams afford a few starting points; the best cycle wins.
  const starts = Math.max(
    input.draft ? 1 : n <= 6 ? 6 : n <= 12 ? 3 : 1,
    twoWays ? 2 : 1,
  );
  let best: Candidate | null = null;
  for (let start = 0; start < starts; start++) {
    const jitter = () => randomFrom(1 + start + variant * 31);
    const budget = (attempts: number): Budget => ({
      left: input.draft
        ? context.turns > 1 && input.clash
          ? 6000
          : 0
        : Math.round(attempts / starts),
    });
    let candidate = walk
      ? composeWalk(context, jitter(), budget(48_000))
      : null;
    if (!candidate) {
      walk = false;
      candidate = composeMixed(
        context,
        jitter(),
        budget(28_000),
        twoWays && start % 2 === 0,
      );
    }
    if (!best || candidate.score < best.score - 1e-6) best = candidate;
    if (input.draft && best.gaps === 0) break;
  }
  const { table, codes } = best!;
  return { table, ...(context.turns > 1 ? { turnTable: codes } : {}) };
}

export interface ComposedPerson {
  /** Average, fewest and most work days a week over the cycle. */
  averageDays: number;
  minDays: number;
  maxDays: number;
  /** Net minutes a week, average of the cycle (0 without the turn minutes). */
  averageMinutes: number;
  peakMinutes: number;
  /** Longest run of work days, around the cycle. */
  longestRun: number;
  /** Sundays worked in a row, in weeks (Infinity: never free). */
  sundayStreak: number;
  /** Blocks of the cycle with two rest days side by side. */
  pairedWeeks: number;
  /** Blocks of the cycle with Saturday and Sunday free. */
  freeWeekends: number;
}
export interface CompositionReport {
  blocks: number;
  weeks: number;
  /** People at work: working[block][weekday]. */
  working: number[][];
  /** People at work by turn: byTurn[block][turn][weekday]. */
  byTurn: number[][][];
  /** People missing and beyond the need, block by block and weekday. */
  missing: number[][];
  extra: number[][];
  /** Averages per week. */
  neededPerWeek: number;
  workedPerWeek: number;
  missingPerWeek: number;
  extraPerWeek: number;
  people: ComposedPerson[];
}

/** Reads a composition back, day by day: the numbers the screens show. */
export function reportComposition(
  input: ComposerInput,
  composition: Composition,
): CompositionReport {
  const context = contextFor(input, BALANCED);
  const { table, turnTable } = composition;
  const blocks = table.length;
  const working = table.map((masks) =>
    WEEK.map((day) => masks.filter((mask) => !(mask & (1 << day))).length),
  );
  const byTurn = table.map((masks, block) =>
    context.need.map((_, turn) =>
      WEEK.map(
        (day) =>
          masks.filter(
            (mask, person) =>
              !(mask & (1 << day)) &&
              (!turnTable ||
                turnOnWeekday(turnTable[block][person], day) === turn),
          ).length,
      ),
    ),
  );
  const difference = (sign: 1 | -1) =>
    byTurn.map((turns) =>
      WEEK.map((day) =>
        turns.reduce(
          (sum, row, turn) =>
            sum + Math.max(0, sign * (context.need[turn][day] - row[day])),
          0,
        ),
      ),
    );
  const missing = difference(1);
  const extra = difference(-1);
  const sum = (rows: number[][]) =>
    rows.reduce(
      (total, row) => total + row.reduce((inner, value) => inner + value, 0),
      0,
    ) / blocks;
  const average = (values: number[]) =>
    values.reduce((total, value) => total + value, 0) / values.length;
  const people = input.people.map((_, person): ComposedPerson => {
    const masks = table.map((row) => row[person]);
    const days = masks.map((mask) => 7 - COUNT[mask]);
    const minutes = masks.map((mask, block) =>
      WEEK.reduce(
        (total, day) =>
          mask & (1 << day)
            ? total
            : total +
              context.personMinutes[person][
                turnTable ? turnOnWeekday(turnTable[block][person], day) : 0
              ][day],
        0,
      ),
    );
    let longestRun = 0;
    let run = 0;
    let streak = 0;
    let sundayStreak = 0;
    // Twice around, so the runs that cross the end of the cycle count.
    for (let round = 0; round < 2; round++)
      for (const mask of masks) {
        for (const day of WEEK) {
          run = mask & (1 << day) ? 0 : run + 1;
          longestRun = Math.max(longestRun, run);
        }
        streak = mask & SUNDAY ? 0 : streak + context.repeat;
        sundayStreak = Math.max(sundayStreak, streak);
      }
    return {
      averageDays: average(days),
      minDays: Math.min(...days),
      maxDays: Math.max(...days),
      averageMinutes: average(minutes),
      peakMinutes: Math.max(...minutes),
      longestRun,
      sundayStreak: masks.every((mask) => !(mask & SUNDAY))
        ? Number.POSITIVE_INFINITY
        : sundayStreak,
      pairedWeeks: masks.filter((mask, block) => {
        const next = masks[(block + 1) % blocks];
        const before = masks[(block - 1 + blocks) % blocks];
        return (
          PAIR[mask] === 1 ||
          Boolean(mask & SUNDAY && next & MONDAY) ||
          Boolean(mask & MONDAY && before & SUNDAY)
        );
      }).length,
      freeWeekends: masks.filter((mask) => (mask & 96) === 96).length,
    };
  });
  return {
    blocks,
    weeks: blocks * context.repeat,
    working,
    byTurn,
    missing,
    extra,
    neededPerWeek: context.need.reduce(
      (total, row) => total + row.reduce((inner, value) => inner + value, 0),
      0,
    ),
    workedPerWeek: sum(working),
    missingPerWeek: sum(missing),
    extraPerWeek: sum(extra),
    people,
  };
}
