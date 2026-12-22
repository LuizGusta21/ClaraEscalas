import { addDays, weeksBetween } from "./dates";
import {
  breakEvenHours as breakEvenOf,
  employerCost,
  overtimeCost,
  overtimeFactor,
  overtimeOf,
  WEEKS_PER_MONTH,
} from "./overtime";
import {
  closedMaskOf,
  daysOfMask,
  maskOf,
  orderForRotation,
  planLongestRun,
  planRestMask,
  validateRestPlan,
  withKeptLoad,
} from "./restPlan";
import { planSundayRun, sundayRunAllowed } from "./sundayRules";
import {
  dayKind,
  peopleFor,
  weekdayNeed,
  type DayKind,
  type DemandProfile,
} from "./demandProfile";
import { ANALYSIS_WEEKS, rotationAsPlan } from "./fitPlan";
import type { CostSettings, Model, RestPlan } from "./types";

/**
 * How well the saved schedule follows the movement the manager described, and
 * what would make it follow better. Pure functions over a small, cloneable
 * input (FitInput): the app runs them in a Web Worker, away from the screen.
 *
 * Model, per date of the next `weeks` weeks (52 by default):
 * - need: people the profile asks for that date (calm, normal, busy or peak);
 * - staff: people the regular arrangement puts to work (no absences or
 *   one-off decisions; recurring unavailability counts as not working).
 *
 * The arrangement is improved by moving single rest days from one weekday to
 * another, each move adding the most served person-days per year. Served
 * person-days per weekday are concave in the number of people, so pairwise
 * moves reach the best allocation when nothing blocks them; recurring
 * unavailability, the Sunday rule and runs of more than six work days do
 * block moves. Each move must add more than MOVE_THRESHOLD person-days per
 * year: small gains never justify changing someone's rest day. Gaps that
 * remain are covered in a simulation by calling people on rest days (the
 * overtime path) or by one more person (the hiring path).
 *
 * Estimates for planning, not payroll or labour-law certification.
 */

export { ANALYSIS_WEEKS, rotationAsPlan };
/** A rest move must add more than this many served person-days per year. */
export const MOVE_THRESHOLD = 2;

export interface FitPerson {
  id: string;
  name: string;
  weeklyLimitMinutes?: number;
  /** Weekdays the person cannot work (recurring unavailability). */
  unavailable: number[];
  /** Weekdays the person prefers to rest. */
  preferred: number[];
}
export interface FitInput {
  profile: DemandProfile;
  /** First Monday a change could start; the analysis starts there. */
  start: string;
  weeks: number;
  anchorMonday: string;
  mode: Model;
  /** The weekly plan in force; rotations 01/02 as the equivalent rotating plan. */
  plan: RestPlan;
  /** One per rotation position, in position order. */
  people: FitPerson[];
  /** Net minutes of the planned shift of each weekday. */
  shiftMinutes: number[];
  /** Minimum people per weekday saved in the rules. */
  coverage: number[];
  sundayRule: number;
  dailyLimitMinutes?: number;
  defaultWeeklyLimitMinutes?: number;
  costs: CostSettings;
  /** Holidays on which the business closes. */
  closedDates: string[];
  /** Official holidays on which the business opens (premium overtime). */
  holidayDates: string[];
  /** Days before a holiday. */
  eveDates: string[];
  /** True for composed schedules: base need comes from `coverage`, adjusted by season. */
  composed?: boolean;
  /** Collective agreement allows 6 work days per week under EC 141. */
  sixDaysAgreement?: boolean;
}

export interface HorizonDay {
  date: string;
  weekday: number;
  /** Weeks after `start`. */
  week: number;
  /** Calendar month, 0 = January. */
  month: number;
  need: number;
  kind: DayKind;
  premium: boolean;
}
export interface FitSummary {
  /** Open dates analysed. */
  dates: number;
  /** Dates with at least the people the profile asks for. */
  enough: number;
  busyDates: number;
  busyEnough: number;
  needDays: number;
  /** Person-days missing for the profile (Σ max(0, need − staff)). */
  shortDays: number;
  /** Person-days above the profile (Σ max(0, staff − need)). */
  idleDays: number;
  shortByMonth: number[];
  shortByWeekday: number[];
  /** Average people working per open weekday (0 when closed). */
  staffByWeekday: number[];
}
export interface RestMove {
  position: number;
  /** Set when rest days belong to a person (fixed and hybrid rhythms). */
  personId?: string;
  name?: string;
  from: number[];
  to: number[];
}
export interface RebalanceResult {
  plan: RestPlan;
  mode: Model;
  /** Rotation 01/02 read as 5×2 with rest that rotates every week. */
  converted: boolean;
  /** Moves belong to people (fixed/hybrid) or to rotating slots. */
  personal: boolean;
  moves: RestMove[];
  /** Rest days that leave (−) or arrive (+) on each weekday. */
  restDelta: number[];
  coverage: number[];
  before: FitSummary;
  after: FitSummary;
}
export interface CoverPerson {
  id?: string;
  name: string;
  callDaysPerMonth: number;
  overtimeMinutesPerMonth: number;
}
export interface CoverScenario {
  teamSize: number;
  newPeople: number;
  /** Person-days the profile asks for that the arrangement misses, per month. */
  shortPerMonth: number;
  /** Calls on rest days per month. */
  callDaysPerMonth: number;
  /** Minutes worked on those calls, per month. */
  callMinutesPerMonth: number;
  /** Overtime added by the calls, per month (limits of each person). */
  overtimeMinutesPerMonth: number;
  overtimeCostPerMonth: number | null;
  hireCostPerMonth: number | null;
  totalCostPerMonth: number | null;
  /** Person-days nobody can cover without losing the weekly rest, per month. */
  uncoveredPerMonth: number;
  /** Calendar months: added overtime minutes and uncovered person-days. */
  byMonth: { overtimeMinutes: number; callDays: number; uncovered: number }[];
  people: CoverPerson[];
}
/** A temporary person in a few months, overtime in the others. */
export interface TemporaryOption {
  /** gap: overtime alone leaves days uncovered there · cost: it is cheaper. */
  reason: "gap" | "cost";
  months: number[];
  overtimeMinutesPerMonth: number;
  /** Salary of the temporary months plus overtime, averaged per month. */
  costPerMonth: number | null;
  /** The same in overtime hours, a salary counted as the break-even. */
  equivalentHoursPerMonth: number;
}
export type HireVerdict =
  | "enough"
  | "overtime"
  | "hire"
  | "hire-needed"
  | "temporary"
  | "part-time"
  | "unknown";
/** A part-time person (folguista) on the weekdays that miss the most people. */
export interface PartTimeOption extends CoverScenario {
  /** Weekdays the part-time person works every week. */
  days: number[];
  weeklyHours: number;
  /** Share of a full-time salary (hours ÷ weekly contract). */
  salaryShare: number;
  /** The same in overtime hours per month, a salary counted as the break-even. */
  equivalentHoursPerMonth: number;
}
export interface HireAdvice {
  verdict: HireVerdict;
  /** Costs come from informed salaries; otherwise the verdict uses hours. */
  costKnown: boolean;
  overtime: CoverScenario;
  hire: CoverScenario | null;
  /** Overtime hours per month that cost about one monthly salary. */
  breakEvenHours: number;
  /**
   * Verdict "temporary": the months (at most three) a temporary reinforcement
   * should cover. Verdict "overtime": months whose overtime alone passes the
   * break-even. Empty otherwise.
   */
  peakMonths: number[];
  /** Person-days nobody can cover in those months, in a year. */
  seasonUncovered: number;
  /** Verdict "temporary": that option, as a monthly average over the year. */
  temporary: TemporaryOption | null;
  /** Overtime the arrangement already has before any call, per month. */
  baseOvertimeMinutesPerMonth: number;
  /** Highest added overtime of one person, per month. */
  maxPersonOvertimeMinutes: number;
  /**
   * Every person has a weekly hour limit. Otherwise, reinforcement beyond a
   * person's own schedule counts as overtime.
   */
  limitsKnown: boolean;
  /** A part-time person on the busiest weekdays (null when nothing is missing). */
  partTime: PartTimeOption | null;
}
export interface FitAnalysis {
  start: string;
  weeks: number;
  teamSize: number;
  /** Base need of each weekday in a usual week (0 when closed). */
  needByWeekday: number[];
  current: FitSummary;
  rebalance: RebalanceResult | null;
  advice: HireAdvice;
}

const perMonth = (total: number, weeks: number) =>
  (total * WEEKS_PER_MONTH) / weeks;

const monthPartOfDate = (date: string) => {
  const day = Number(date.slice(8, 10));
  return day <= 10 ? 0 : day <= 20 ? 1 : 2;
};

export function horizonOf(input: FitInput): HorizonDay[] {
  const closed = new Set(input.closedDates);
  const holidays = new Set(input.holidayDates);
  const eves = new Set(input.eveDates);
  const openDays = [...input.plan.openDays].sort((a, b) => a - b);
  const days: HorizonDay[] = [];
  for (let week = 0; week < input.weeks; week++)
    for (const weekday of openDays) {
      const date = addDays(input.start, week * 7 + weekday);
      if (closed.has(date)) continue;
      const eve = eves.has(date);
      const month = Number(date.slice(5, 7)) - 1;
      const kind = dayKind(input.profile, date, eve);
      const seasonal =
        input.profile.monthParts[monthPartOfDate(date)] +
        input.profile.months[month] +
        (eve && input.profile.holidayEves ? 1 : 0);
      const need = input.composed
        ? Math.max(
            1,
            (input.coverage[weekday] ?? 1) +
              Math.max(-1, Math.min(2, seasonal)),
          )
        : peopleFor(input.profile, kind);
      days.push({
        date,
        weekday,
        week,
        month,
        need,
        kind,
        // Official holidays always; Sundays when the agreement pays every
        // Sunday (a call on the Sunday rest is priced where the call is, 2.14).
        premium:
          holidays.has(date) ||
          (weekday === 6 && Boolean(input.costs.everySundayPremium)),
      });
    }
  return days;
}

/** Recomputes "keep full load" after rest slots or the team change. */
function rekeep(plan: RestPlan, people: readonly FitPerson[]): RestPlan {
  return plan.turnSlots
    ? withKeptLoad(
        plan,
        people.map((person) => ({
          unavailableDays: person.unavailable,
          preferredOffDays: person.preferred,
        })),
      )
    : plan;
}

const unavailableOn = (person: FitPerson | undefined, weekday: number) =>
  person?.unavailable.includes(weekday) ?? false;

function weekMasks(plan: RestPlan, offset: number): number[] {
  return plan.slots.map((_, position) => planRestMask(plan, position, offset));
}
function workingCount(
  masks: readonly number[],
  people: readonly FitPerson[],
  weekday: number,
): number {
  let working = 0;
  for (let position = 0; position < masks.length; position++)
    if (
      (masks[position] & (1 << weekday)) === 0 &&
      !unavailableOn(people[position], weekday)
    )
      working++;
  return working;
}

/** Staff per horizon day for a plan (index-aligned with the horizon). */
function staffing(
  input: FitInput,
  plan: RestPlan,
  people: readonly FitPerson[],
  horizon: readonly HorizonDay[],
): number[] {
  const offset = weeksBetween(input.anchorMonday, input.start);
  let masks: number[] = [];
  let week = -1;
  return horizon.map((day) => {
    if (day.week !== week) {
      week = day.week;
      masks = weekMasks(plan, offset + week);
    }
    return workingCount(masks, people, day.weekday);
  });
}

function summarize(
  horizon: readonly HorizonDay[],
  staff: readonly number[],
): FitSummary {
  const summary: FitSummary = {
    dates: horizon.length,
    enough: 0,
    busyDates: 0,
    busyEnough: 0,
    needDays: 0,
    shortDays: 0,
    idleDays: 0,
    shortByMonth: Array(12).fill(0),
    shortByWeekday: Array(7).fill(0),
    staffByWeekday: Array(7).fill(0),
  };
  const counts = Array(7).fill(0);
  horizon.forEach((day, index) => {
    const people = staff[index];
    const short = Math.max(0, day.need - people);
    summary.needDays += day.need;
    summary.shortDays += short;
    summary.idleDays += Math.max(0, people - day.need);
    summary.shortByMonth[day.month] += short;
    summary.shortByWeekday[day.weekday] += short;
    summary.staffByWeekday[day.weekday] += people;
    counts[day.weekday]++;
    if (short === 0) summary.enough++;
    if (day.kind === "busy" || day.kind === "peak") {
      summary.busyDates++;
      if (short === 0) summary.busyEnough++;
    }
  });
  summary.staffByWeekday = summary.staffByWeekday.map((total, weekday) =>
    counts[weekday] ? Math.round((total / counts[weekday]) * 10) / 10 : 0,
  );
  return summary;
}

interface Gains {
  /** Dates of weekday w that need more than s people. */
  (weekday: number, staff: number): number;
}
function gainsOf(horizon: readonly HorizonDay[]): Gains {
  const needs = Array.from({ length: 7 }, () => [] as number[]);
  for (const day of horizon) needs[day.weekday].push(day.need);
  const table = needs.map((values) => {
    const top = Math.max(0, ...values);
    return Array.from(
      { length: top + 2 },
      (_, staff) => values.filter((need) => need > staff).length,
    );
  });
  return (weekday, staff) => {
    if (staff < 0) return needs[weekday].length;
    const row = table[weekday];
    return staff < row.length ? row[staff] : 0;
  };
}

/**
 * Moves single rest days to the weekdays that gain most from one more person,
 * as long as the move adds more than MOVE_THRESHOLD served person-days a
 * year and keeps every rule. Deterministic: ties go to the cheapest change
 * (someone already moved, preferences kept), then to the earliest weekday and
 * position.
 */
export function rebalanceSlots(
  input: FitInput,
  horizon: readonly HorizonDay[],
): number[] {
  const plan = input.plan;
  const count = plan.slots.length;
  const original = [...plan.slots];
  const slots = [...plan.slots];
  if (plan.table) return slots;
  const restPerPerson = plan.openDays.length - plan.workDays;
  const weekend = plan.rhythm === "hybrid" ? maskOf(plan.weekendDays ?? []) : 0;
  const candidates = plan.openDays.filter(
    (day) => (weekend & (1 << day)) === 0,
  );
  if (restPerPerson < 1 || candidates.length < 2 || count < 2) return slots;
  const personal = plan.rhythm !== "rotating";
  const person = (position: number) =>
    personal ? input.people[position] : undefined;
  const gain = gainsOf(horizon);
  const floor = (weekday: number) =>
    Math.min(input.coverage[weekday] ?? 0, weekdayNeed(input.profile, weekday));
  const maxRun = Math.max(6, planLongestRun(plan));
  const baseSunday = planSundayRun(plan);
  const keepsRules = (candidate: RestPlan) => {
    if (planLongestRun(candidate) > maxRun) return false;
    const run = planSundayRun(candidate);
    return sundayRunAllowed(run, input.sundayRule) || run <= baseSunday;
  };
  const rejected = new Set<string>();
  for (let step = 0; step < count * restPerPerson * 4; step++) {
    const staff = Array.from({ length: 7 }, (_, weekday) =>
      slots.reduce(
        (sum, mask, position) =>
          sum +
          ((mask & (1 << weekday)) === 0 &&
          !unavailableOn(person(position), weekday)
            ? 1
            : 0),
        0,
      ),
    );
    const options: {
      position: number;
      from: number;
      to: number;
      delta: number;
      cost: number;
      key: string;
    }[] = [];
    for (const from of candidates)
      for (const to of candidates) {
        if (from === to) continue;
        const gained = gain(from, staff[from]);
        for (let position = 0; position < count; position++) {
          const mask = slots[position];
          if ((mask & (1 << from)) === 0 || (mask & (1 << to)) !== 0) continue;
          const who = person(position);
          // Working on a day the person cannot work adds nobody.
          if (unavailableOn(who, from)) continue;
          const absentThere = unavailableOn(who, to);
          if (!absentThere && staff[to] - 1 < floor(to)) continue;
          const delta = gained - (absentThere ? 0 : gain(to, staff[to] - 1));
          if (delta <= MOVE_THRESHOLD) continue;
          const key = `${position}:${from}:${to}:${mask}`;
          if (rejected.has(key)) continue;
          let cost = slots[position] !== original[position] ? 0.5 : 1;
          if (who?.preferred.includes(from)) cost += 2;
          if (who?.preferred.includes(to)) cost -= 0.5;
          options.push({ position, from, to, delta, cost, key });
        }
      }
    if (!options.length) break;
    options.sort(
      (a, b) =>
        b.delta - a.delta ||
        a.cost - b.cost ||
        a.from - b.from ||
        a.to - b.to ||
        a.position - b.position,
    );
    let applied = false;
    for (const option of options.slice(0, 40)) {
      const next = [...slots];
      next[option.position] =
        (slots[option.position] & ~(1 << option.from)) | (1 << option.to);
      if (!keepsRules(rekeep({ ...plan, slots: next }, input.people))) {
        rejected.add(option.key);
        continue;
      }
      slots[option.position] = next[option.position];
      applied = true;
      break;
    }
    if (!applied) break;
  }
  return slots;
}

function restDeltaOf(
  plan: RestPlan,
  before: readonly number[],
  after: readonly number[],
): number[] {
  const closed = closedMaskOf(plan.openDays);
  return Array.from({ length: 7 }, (_, weekday) => {
    if ((closed & (1 << weekday)) !== 0) return 0;
    const count = (slots: readonly number[]) =>
      slots.filter((mask) => (mask & (1 << weekday)) !== 0).length;
    return count(after) - count(before);
  });
}

/**
 * Covers what the profile asks for beyond the arrangement by calling people
 * on rest days: whoever rests that day, can work it and keeps at least one
 * rest day of the week (when no weekday is closed) is called, fewest call
 * minutes first. Overtime counts only what the calls add, with each person's
 * weekly limit and the optional daily limit.
 */
function simulateCover(
  input: FitInput,
  plan: RestPlan,
  people: readonly FitPerson[],
  horizon: readonly HorizonDay[],
  salaryFor: (position: number) => number | undefined,
  newPeople: number,
  hireSalary: number | undefined,
  /** People added on each weekday (a part-time person), before any call. */
  bonus: readonly number[] = [],
): CoverScenario {
  const offset = weeksBetween(input.anchorMonday, input.start);
  const closedWeekdays = 7 - plan.openDays.length;
  const byWeek = new Map<number, HorizonDay[]>();
  for (const day of horizon) {
    const list = byWeek.get(day.week);
    if (list) list.push(day);
    else byWeek.set(day.week, [day]);
  }
  const totals = people.map(() => ({ calls: 0, minutes: 0, overtime: 0 }));
  const byMonth = Array.from({ length: 12 }, () => ({
    overtimeMinutes: 0,
    callDays: 0,
    uncovered: 0,
  }));
  let short = 0;
  let uncovered = 0;
  let overtimeCostTotal: number | null = 0;
  // Track consecutive work days and consecutive Sundays across weeks so calls
  // do not simulate illegal 7+ day streaks or breach the Sunday rule.
  const tailRun = people.map(() => 0);
  const sundayStreak = people.map(() => 0);
  const openSet = new Set(plan.openDays);
  for (let week = 0; week < input.weeks; week++) {
    const days = byWeek.get(week) ?? [];
    const masks = weekMasks(plan, offset + week);
    const calls = people.map(() => [] as number[]);
    const callMinutes = people.map(() => 0);
    const restDays = masks.map(
      (mask) => days.filter((day) => (mask & (1 << day.weekday)) !== 0).length,
    );
    const worksWithCall = (position: number, weekday: number, extraDay?: number) => {
      if (!openSet.has(weekday) || unavailableOn(people[position], weekday))
        return false;
      const resting = (masks[position] & (1 << weekday)) !== 0;
      if (!resting) return true;
      return calls[position].includes(weekday) || weekday === extraDay;
    };
    const maxRunWithCall = (position: number, extraDay: number) => {
      let run = tailRun[position];
      let worst = run;
      for (let d = 0; d < 7; d++) {
        run = worksWithCall(position, d, extraDay) ? run + 1 : 0;
        if (run > worst) worst = run;
      }
      return worst;
    };
    const baseMaxRun = (position: number) => {
      let run = tailRun[position];
      let worst = run;
      for (let d = 0; d < 7; d++) {
        run = worksWithCall(position, d) ? run + 1 : 0;
        if (run > worst) worst = run;
      }
      return worst;
    };
    const workedDaysThisWeek = (position: number) =>
      Array.from({ length: 7 }, (_, d) => d).filter((d) =>
        worksWithCall(position, d),
      ).length;
    const weekSunday = addDays(input.start, week * 7 + 6);
    const lawMaxDays = input.sixDaysAgreement
      ? 6
      : weekSunday >= "2026-12-16"
        ? 5
        : 6;
    for (const day of days) {
      let missing =
        day.need -
        workingCount(masks, people, day.weekday) -
        (bonus[day.weekday] ?? 0);
      if (missing <= 0) continue;
      short += missing;
      while (missing > 0) {
        let best = -1;
        let bestTier = 99;
        for (let position = 0; position < people.length; position++) {
          if ((masks[position] & (1 << day.weekday)) === 0) continue;
          if (unavailableOn(people[position], day.weekday)) continue;
          if (calls[position].includes(day.weekday)) continue;
          if (
            calls[position].length >=
            restDays[position] - (closedWeekdays === 0 ? 1 : 0)
          )
            continue;
          // Prefer candidates who avoid >=7 consecutive days, Sunday rule breach,
          // and a 6th work day under EC 141 before falling back to other resting staff.
          const beforeRun = baseMaxRun(position);
          const breaksRun =
            maxRunWithCall(position, day.weekday) > Math.max(6, beforeRun);
          const breaksSunday =
            day.weekday === 6 &&
            input.sundayRule > 0 &&
            sundayStreak[position] + 1 >= input.sundayRule;
          const beyondLaw = workedDaysThisWeek(position) + 1 > lawMaxDays;
          const tier =
            (calls[position].length > 0 ? 8 : 0) +
            (breaksRun ? 4 : 0) +
            (breaksSunday ? 2 : 0) +
            (beyondLaw ? 1 : 0);
          if (
            best < 0 ||
            tier < bestTier ||
            (tier === bestTier &&
              (callMinutes[position] < callMinutes[best] ||
                (callMinutes[position] === callMinutes[best] &&
                  totals[position].calls < totals[best].calls)))
          ) {
            best = position;
            bestTier = tier;
          }
        }
        if (best < 0) break;
        calls[best].push(day.weekday);
        callMinutes[best] += input.shiftMinutes[day.weekday] ?? 0;
        byMonth[day.month].callDays++;
        missing--;
      }
      if (missing > 0) {
        uncovered += missing;
        byMonth[day.month].uncovered += missing;
      }
    }
    for (let position = 0; position < people.length; position++) {
      let run = tailRun[position];
      for (let d = 0; d < 7; d++)
        run = worksWithCall(position, d) ? run + 1 : 0;
      tailRun[position] = run;
      sundayStreak[position] = worksWithCall(position, 6)
        ? sundayStreak[position] + 1
        : 0;
    }
    people.forEach((person, position) => {
      if (!calls[position].length) return;
      const hours = (withCalls: boolean) =>
        Array.from({ length: 7 }, (_, weekday) => {
          const day = days.find((item) => item.weekday === weekday);
          const resting = (masks[position] & (1 << weekday)) !== 0;
          const called =
            withCalls && resting && calls[position].includes(weekday);
          const works =
            day && !unavailableOn(person, weekday) && (!resting || called);
          return {
            date: addDays(input.start, week * 7 + weekday),
            weekday,
            minutes: works ? (input.shiftMinutes[weekday] ?? 0) : 0,
            // A call on the Sunday rest is priced as a Sunday (2.14).
            premium: Boolean(day?.premium) || (called && weekday === 6),
            // A call on a rest day takes the weekly excess first.
            ...(works && called ? { called: true } : {}),
          };
        });
      // Without a weekly limit, whatever goes beyond the person's own
      // schedule that week counts as overtime.
      const planned = hours(false);
      const limit =
        person.weeklyLimitMinutes ??
        planned.reduce((sum, day) => sum + day.minutes, 0);
      const base = overtimeOf(planned, limit, input.dailyLimitMinutes);
      const called = overtimeOf(hours(true), limit, input.dailyLimitMinutes);
      const added = called.overtimeMinutes - base.overtimeMinutes;
      totals[position].calls += calls[position].length;
      totals[position].minutes += callMinutes[position];
      totals[position].overtime += added;
      const month = days[0]?.month ?? 0;
      byMonth[month].overtimeMinutes += added;
      if (overtimeCostTotal !== null && added > 0) {
        const salary = salaryFor(position);
        if (salary === undefined) overtimeCostTotal = null;
        else {
          const costs: CostSettings = {
            ...input.costs,
            defaultMonthlySalary: salary,
            salaries: {},
          };
          const before = overtimeCost(
            base.normalOvertimeMinutes,
            base.premiumOvertimeMinutes,
            costs,
          )!;
          const after = overtimeCost(
            called.normalOvertimeMinutes,
            called.premiumOvertimeMinutes,
            costs,
          )!;
          overtimeCostTotal += after - before;
        }
      }
    });
  }
  const weeks = input.weeks;
  const overtimeMinutes = totals.reduce((sum, row) => sum + row.overtime, 0);
  const hireCost =
    newPeople === 0
      ? 0
      : hireSalary === undefined
        ? null
        : employerCost(hireSalary, input.costs) * newPeople;
  const overtimeCostPerMonth =
    overtimeCostTotal === null ? null : perMonth(overtimeCostTotal, weeks);
  return {
    teamSize: people.length,
    newPeople,
    shortPerMonth: perMonth(short, weeks),
    callDaysPerMonth: perMonth(
      totals.reduce((sum, row) => sum + row.calls, 0),
      weeks,
    ),
    callMinutesPerMonth: perMonth(
      totals.reduce((sum, row) => sum + row.minutes, 0),
      weeks,
    ),
    overtimeMinutesPerMonth: perMonth(overtimeMinutes, weeks),
    overtimeCostPerMonth,
    hireCostPerMonth: hireCost,
    totalCostPerMonth:
      hireCost === null || overtimeCostPerMonth === null
        ? null
        : hireCost + overtimeCostPerMonth,
    uncoveredPerMonth: perMonth(uncovered, weeks),
    byMonth,
    people: people.map((person, position) => ({
      id: person.id || undefined,
      name: person.name,
      callDaysPerMonth: perMonth(totals[position].calls, weeks),
      overtimeMinutesPerMonth: perMonth(totals[position].overtime, weeks),
    })),
  };
}

/** Overtime the arrangement already has, before any call, per month. */
function baseOvertime(
  input: FitInput,
  plan: RestPlan,
  people: readonly FitPerson[],
  horizon: readonly HorizonDay[],
): number {
  const offset = weeksBetween(input.anchorMonday, input.start);
  let total = 0;
  for (let week = 0; week < input.weeks; week++) {
    const masks = weekMasks(plan, offset + week);
    const open = new Set(
      horizon.filter((day) => day.week === week).map((day) => day.weekday),
    );
    people.forEach((person, position) => {
      const result = overtimeOf(
        Array.from({ length: 7 }, (_, weekday) => ({
          date: addDays(input.start, week * 7 + weekday),
          weekday,
          minutes:
            open.has(weekday) &&
            (masks[position] & (1 << weekday)) === 0 &&
            !unavailableOn(person, weekday)
              ? (input.shiftMinutes[weekday] ?? 0)
              : 0,
          premium: weekday === 6,
        })),
        person.weeklyLimitMinutes,
        input.dailyLimitMinutes,
      );
      total += result.overtimeMinutes;
    });
  }
  return perMonth(total, input.weeks);
}

/**
 * One more person, resting on the weekdays where an extra person helps least.
 * In a rotating plan the rotation is reordered if the new slot would create
 * runs of more than six work days.
 */
function planWithNewPerson(
  input: FitInput,
  plan: RestPlan,
  people: readonly FitPerson[],
  horizon: readonly HorizonDay[],
): RestPlan {
  const weekend = plan.rhythm === "hybrid" ? maskOf(plan.weekendDays ?? []) : 0;
  const candidates = plan.openDays.filter(
    (day) => (weekend & (1 << day)) === 0,
  );
  const rest = plan.openDays.length - plan.workDays;
  const gain = gainsOf(horizon);
  const masks = weekMasks(plan, weeksBetween(input.anchorMonday, input.start));
  const staff = (weekday: number) => workingCount(masks, people, weekday);
  const restDays = [...candidates]
    .sort(
      (a, b) =>
        gain(a, staff(a)) - gain(b, staff(b)) ||
        input.profile.weekdays[a] - input.profile.weekdays[b] ||
        a - b,
    )
    .slice(0, rest);
  const slot = closedMaskOf(plan.openDays) | maskOf(restDays);
  if (plan.table) {
    const table = plan.table.map((row) => [...row, slot]);
    const next: RestPlan = {
      openDays: plan.openDays,
      workDays: plan.workDays,
      rhythm: plan.rhythm,
      everyWeeks: plan.everyWeeks,
      slots: [...plan.slots, slot],
      ...(plan.weekendDays ? { weekendDays: plan.weekendDays } : {}),
      table,
    };
    return validateRestPlan(next, next.slots.length);
  }
  let next: RestPlan = rekeep(
    { ...plan, slots: [...plan.slots, slot] },
    people,
  );
  if (
    plan.rhythm === "rotating" &&
    planLongestRun(next) > Math.max(6, planLongestRun(plan))
  )
    next = { ...next, slots: orderForRotation(next.slots) };
  return validateRestPlan(rekeep(next, people), next.slots.length);
}

function moveList(
  input: FitInput,
  before: readonly number[],
  after: readonly number[],
): RestMove[] {
  const closed = closedMaskOf(input.plan.openDays);
  const personal = input.plan.rhythm !== "rotating";
  return after.flatMap((mask, position) => {
    if (mask === before[position]) return [];
    const person = input.people[position];
    return [
      {
        position,
        ...(personal && person
          ? { personId: person.id, name: person.name }
          : {}),
        from: daysOfMask(before[position] & ~closed),
        to: daysOfMask(mask & ~closed),
      },
    ];
  });
}

const chargesOf = (costs: CostSettings) =>
  1 + Math.max(0, costs.chargesPercent ?? 0) / 100;

/** Salary for estimates: individual, else the default, else the team average. */
export function referenceSalary(costs: CostSettings): number | undefined {
  if (costs.defaultMonthlySalary !== undefined)
    return costs.defaultMonthlySalary;
  const values = Object.values(costs.salaries ?? {});
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : undefined;
}

/** A season is at most this many months. */
export const SEASON_MONTHS = 3;
/**
 * The fewest busiest months (up to SEASON_MONTHS) that hold the gap, when the
 * rest of the year misses less than half a person-day a month and each of
 * those months misses at least one. Empty when the gap is spread out.
 */
function seasonOf(perMonth: readonly number[]): number[] {
  const total = perMonth.reduce((sum, value) => sum + value, 0);
  const order = perMonth
    .map((value, month) => ({ value, month }))
    .sort((a, b) => b.value - a.value || a.month - b.month);
  let taken = 0;
  for (let count = 1; count <= SEASON_MONTHS; count++) {
    const month = order[count - 1];
    if (month.value < 1) return [];
    taken += month.value;
    if (
      (total - taken) / (12 - count) < 0.5 &&
      !(count === SEASON_MONTHS && (order[count]?.value ?? 0) >= month.value)
    )
      return order
        .slice(0, count)
        .map((item) => item.month)
        .sort((a, b) => a - b);
  }
  return [];
}

export function analyzeFit(input: FitInput): FitAnalysis {
  const plan = validateRestPlan(input.plan, input.plan.slots.length);
  const checked: FitInput = { ...input, plan };
  const horizon = horizonOf(checked);
  const people = input.people;
  const current = summarize(horizon, staffing(checked, plan, people, horizon));
  const needByWeekday = Array.from({ length: 7 }, (_, weekday) =>
    plan.openDays.includes(weekday)
      ? input.composed
        ? (input.coverage[weekday] ?? 0)
        : weekdayNeed(input.profile, weekday)
      : 0,
  );

  const slots = rebalanceSlots(checked, horizon);
  const changed = slots.some((mask, index) => mask !== plan.slots[index]);
  let rebalance: RebalanceResult | null = null;
  let best = plan;
  if (changed) {
    const next = validateRestPlan(
      rekeep({ ...plan, slots }, people),
      slots.length,
    );
    const after = summarize(horizon, staffing(checked, next, people, horizon));
    if (after.shortDays < current.shortDays) {
      best = next;
      const staffBefore = current.staffByWeekday;
      const staffAfter = after.staffByWeekday;
      const restDelta = restDeltaOf(plan, plan.slots, slots);
      // Minimums only come down where rest days arrived, and never below
      // what the profile says that weekday needs.
      const coverage = input.coverage.map((value, weekday) =>
        restDelta[weekday] > 0 &&
        staffAfter[weekday] < staffBefore[weekday] &&
        Math.floor(staffAfter[weekday]) < value
          ? Math.max(
              Math.floor(staffAfter[weekday]),
              Math.min(value, needByWeekday[weekday]),
            )
          : value,
      );
      rebalance = {
        plan: next,
        mode: input.mode === "M1" || input.mode === "M2" ? "5X2" : input.mode,
        converted: input.mode === "M1" || input.mode === "M2",
        personal: plan.rhythm !== "rotating",
        moves: moveList(checked, plan.slots, slots),
        restDelta,
        coverage,
        before: current,
        after,
      };
    }
  }

  const salaryFor =
    (list: readonly FitPerson[]) =>
    (position: number): number | undefined => {
      const id = list[position]?.id;
      return (
        (id ? input.costs.salaries?.[id] : undefined) ??
        referenceSalary(input.costs)
      );
    };
  const overtime = simulateCover(
    checked,
    best,
    people,
    horizon,
    salaryFor(people),
    0,
    undefined,
  );
  let hire: CoverScenario | null = null;
  if (best.slots.length < 30 && overtime.shortPerMonth > 0) {
    const newcomer: FitPerson = {
      id: "",
      name: "Nova pessoa",
      weeklyLimitMinutes: input.defaultWeeklyLimitMinutes,
      unavailable: [],
      preferred: [],
    };
    const hiredPeople = [...people, newcomer];
    const hiredPlan = planWithNewPerson(checked, best, people, horizon);
    hire = simulateCover(
      checked,
      hiredPlan,
      hiredPeople,
      horizon,
      salaryFor(hiredPeople),
      1,
      referenceSalary(input.costs),
    );
  }
  const premium = input.costs.overtimePercent;
  const breakEvenHours = breakEvenOf(input.costs, referenceSalary(input.costs));
  const costKnown =
    overtime.totalCostPerMonth !== null &&
    (hire === null || hire.totalCostPerMonth !== null);
  const overtimeHours = overtime.overtimeMinutesPerMonth / 60;
  let verdict: HireVerdict;
  if (overtime.shortPerMonth < 0.05) verdict = "enough";
  else if (
    overtime.uncoveredPerMonth >= 0.5 &&
    // Without a hire scenario (a team of 30), the gap still asks for people.
    (hire === null || hire.uncoveredPerMonth < overtime.uncoveredPerMonth)
  )
    verdict = "hire-needed";
  else if (hire === null) verdict = "overtime";
  else if (costKnown)
    verdict =
      (hire.totalCostPerMonth ?? Infinity) <
      (overtime.totalCostPerMonth ?? Infinity)
        ? "hire"
        : "overtime";
  else if (overtimeHours > 0 || overtime.callMinutesPerMonth > 0)
    verdict = overtimeHours > breakEvenHours ? "hire" : "overtime";
  else verdict = "unknown";
  // Months as a year would have them (the horizon is 52 weeks by default).
  const perYear = ANALYSIS_WEEKS / input.weeks;
  const uncoveredByMonth = overtime.byMonth.map(
    (month) => month.uncovered * perYear,
  );
  const hoursByMonth = (scenario: CoverScenario) =>
    scenario.byMonth.map((month) => (month.overtimeMinutes / 60) * perYear);
  const aboveSalary = hoursByMonth(overtime).flatMap((hours, month) =>
    hours > breakEvenHours ? [month] : [],
  );
  // A temporary person in a few months (the hire scenario there) and the
  // current team with overtime in the other months.
  const salary = referenceSalary(input.costs);
  const rate =
    overtime.overtimeCostPerMonth !== null && overtimeHours > 0
      ? overtime.overtimeCostPerMonth / overtimeHours
      : salary !== undefined
        ? (salary / input.costs.monthlyDivisor) *
          (1 + premium / 100) *
          overtimeFactor(input.costs)
        : undefined;
  const temporaryFor = (
    reason: TemporaryOption["reason"],
    months: readonly number[],
    scenario: CoverScenario,
  ): TemporaryOption => {
    const own = hoursByMonth(overtime);
    const helped = hoursByMonth(scenario);
    const hours = own.reduce(
      (sum, value, month) =>
        sum + (months.includes(month) ? helped[month] : value),
      0,
    );
    return {
      reason,
      months: [...months],
      overtimeMinutesPerMonth: (hours * 60) / 12,
      costPerMonth:
        salary !== undefined && rate !== undefined
          ? (months.length * employerCost(salary, input.costs) + rate * hours) /
            12
          : null,
      equivalentHoursPerMonth: (months.length * breakEvenHours + hours) / 12,
    };
  };
  let temporary: TemporaryOption | null = null;
  if (verdict === "hire-needed" && hire !== null) {
    // A gap that lives in one season asks for a temporary reinforcement
    // there, not for one more person all year.
    const season = seasonOf(uncoveredByMonth);
    if (season.length) temporary = temporaryFor("gap", season, hire);
  } else if (
    (verdict === "hire" || verdict === "overtime") &&
    hire !== null &&
    aboveSalary.length > 0 &&
    aboveSalary.length <= SEASON_MONTHS
  ) {
    // Overtime passes a salary only in a few months: compare a temporary
    // person in those months with both paths, in reais when salaries are
    // known and in salary-equivalent hours otherwise.
    const option = temporaryFor("cost", aboveSalary, hire);
    const cheaper =
      costKnown && option.costPerMonth !== null
        ? option.costPerMonth <
          Math.min(
            overtime.totalCostPerMonth ?? Infinity,
            hire.totalCostPerMonth ?? Infinity,
          )
        : option.equivalentHoursPerMonth <
          Math.min(
            overtimeHours,
            breakEvenHours + hire.overtimeMinutesPerMonth / 60,
          );
    if (cheaper) temporary = option;
  }
  if (temporary) verdict = "temporary";
  // A part-time person (folguista) on the weekdays that miss the most
  // people, up to 30 h a week; calls still cover what remains.
  let partTime: PartTimeOption | null = null;
  if (overtime.shortPerMonth >= 0.05 && people.length < 30) {
    const short = summarize(
      horizon,
      staffing(checked, best, people, horizon),
    ).shortByWeekday;
    const contract = input.defaultWeeklyLimitMinutes ?? 44 * 60;
    const days: number[] = [];
    let minutes = 0;
    for (const weekday of [...best.openDays]
      .filter((day) => short[day] > 0)
      .sort((a, b) => short[b] - short[a] || a - b)) {
      const length = input.shiftMinutes[weekday] ?? 0;
      if (days.length >= 6 || minutes + length > 30 * 60) continue;
      days.push(weekday);
      minutes += length;
    }
    if (days.length) {
      days.sort((a, b) => a - b);
      const bonus = Array.from({ length: 7 }, (_, day) =>
        days.includes(day) ? 1 : 0,
      );
      const scenario = simulateCover(
        checked,
        best,
        people,
        horizon,
        salaryFor(people),
        0,
        undefined,
        bonus,
      );
      const salaryCost =
        salary === undefined
          ? null
          : (minutes / contract) * employerCost(salary, input.costs);
      const share =
        salary !== undefined
          ? (minutes / contract) * (employerCost(salary, input.costs) / salary)
          : (minutes / contract) * chargesOf(input.costs);
      partTime = {
        ...scenario,
        newPeople: 1,
        hireCostPerMonth: salaryCost,
        totalCostPerMonth:
          salaryCost === null || scenario.overtimeCostPerMonth === null
            ? null
            : salaryCost + scenario.overtimeCostPerMonth,
        days,
        weeklyHours: minutes / 60,
        salaryShare: share,
        equivalentHoursPerMonth:
          (minutes / contract) * breakEvenHours +
          scenario.overtimeMinutesPerMonth / 60,
      };
    }
  }
  // The part-time person wins when it covers at least as well as the chosen
  // way and costs less (in reais, or in salary-equivalent hours).
  if (partTime && verdict !== "enough" && verdict !== "unknown") {
    const tempUncovered =
      temporary !== null
        ? (() => {
            const tempSet = new Set(temporary.months);
            const total = Array.from({ length: 12 }, (_, month) =>
              tempSet.has(month)
                ? (hire?.byMonth[month]?.uncovered ?? 0)
                : overtime.byMonth[month].uncovered,
            ).reduce((sum, value) => sum + value, 0);
            return perMonth(total, input.weeks);
          })()
        : overtime.uncoveredPerMonth;
    const chosen: { uncovered: number; cost: number | null; hours: number } =
      verdict === "temporary" && temporary
        ? {
            uncovered: tempUncovered,
            cost: temporary.costPerMonth,
            hours: temporary.equivalentHoursPerMonth,
          }
        : verdict === "overtime"
          ? {
              uncovered: overtime.uncoveredPerMonth,
              cost: overtime.totalCostPerMonth,
              hours: overtimeHours,
            }
          : {
              uncovered: hire?.uncoveredPerMonth ?? overtime.uncoveredPerMonth,
              cost: hire?.totalCostPerMonth ?? null,
              hours: hire
                ? breakEvenHours +
                  hire.overtimeMinutesPerMonth / 60
                : Infinity,
            };
    const coversAsWell =
      partTime.uncoveredPerMonth <= Math.max(chosen.uncovered, 0.05) + 1e-9 ||
      partTime.uncoveredPerMonth < 0.5;
    const cheaper =
      costKnown && partTime.totalCostPerMonth !== null && chosen.cost !== null
        ? partTime.totalCostPerMonth < chosen.cost
        : partTime.equivalentHoursPerMonth < chosen.hours;
    if (coversAsWell && cheaper) {
      verdict = "part-time";
      temporary = null;
    }
  }
  const peakMonths = temporary
    ? temporary.months
    : verdict === "overtime"
      ? aboveSalary
      : [];
  const seasonUncovered = temporary
    ? temporary.months.reduce((sum, month) => sum + uncoveredByMonth[month], 0)
    : 0;
  return {
    start: input.start,
    weeks: input.weeks,
    teamSize: people.length,
    needByWeekday,
    current,
    rebalance,
    advice: {
      verdict,
      costKnown,
      overtime,
      hire,
      breakEvenHours,
      peakMonths,
      seasonUncovered,
      temporary,
      baseOvertimeMinutesPerMonth: baseOvertime(checked, best, people, horizon),
      maxPersonOvertimeMinutes: Math.max(
        0,
        ...overtime.people.map((person) => person.overtimeMinutesPerMonth),
      ),
      partTime,
      limitsKnown: people.every(
        (person) => person.weeklyLimitMinutes !== undefined,
      ),
    },
  };
}
