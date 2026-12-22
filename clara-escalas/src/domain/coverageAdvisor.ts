import {
  chargesFactor,
  MAX_CONSECUTIVE_WORK_DAYS,
  MAX_DAILY_OVERTIME_HOURS,
  PART_TIME_MAX_WEEKLY_HOURS,
  STANDARD_DAILY_HOURS,
  STANDARD_WEEKLY_HOURS,
  TIRING_WEEKLY_OVERTIME_HOURS,
} from "./laborRules";
import {
  breakEvenHours,
  formatMoney,
  overtimeCost,
  overtimeOf,
  premiumDay,
  WEEKS_PER_MONTH,
  type DayHours,
} from "./overtime";
import {
  buildRestPlan,
  checkArrangement,
  daysOfMask,
  distributeRest,
  planRestMask,
  ruleDraft,
  slotRestDays,
  type ArrangementCheck,
  type CoverageRestRule,
  type RestAvoid,
} from "./restPlan";
import { MinCostFlow, type FlowEdge } from "./minCostFlow";
import { referenceSalary } from "./planCost";
import { planSundayRun } from "./sundayRules";
import { EC141_WORK_DAYS } from "./laborLaw";
import type { CostSettings, ShortfallPreference } from "./types";

/**
 * Coverage advice (CLARA 2.5): what it takes for the schedule to put, every
 * open day, at least the people the manager said the business needs, and what
 * each way of getting there costs.
 *
 * The need always comes from the manager (the minimums of the rules); the
 * team never defines it. For a regular week (no absences or one-off
 * decisions), and over the whole arrangement cycle (2.14: it was cut at 12
 * weeks), the advice compares:
 *
 * - keep: the current arrangement already covers every day;
 * - redistribute: moving rest days closes the gaps at no cost;
 * - overtime: calling people on rest days, always keeping one weekly rest
 *   (or the closed day), never a 7th day in a row and never breaking the
 *   Sunday rule. Calls are assigned by a min-cost max-flow over
 *   people × days, so the largest possible coverage is found and, among the
 *   ways to reach it, the one with the least added overtime, spread evenly;
 * - more-days: each person works one or more extra days a week (5×2 → 6×1);
 * - part-time: a part-time person (folguista) on the days still missing;
 * - hire: the fewest full-time people that close every gap (Gale–Ryser:
 *   max(highest need, ceil(Σ need ÷ work days))).
 * - fewer: accept fewer people, on the calmest days.
 *
 * "Best arrangement" means what the rule change would build (checkArrangement,
 * CLARA 2.14): with fixed rests, each person's rest goes first to a day they
 * cannot work anyway, only the rests a minimum needs change day, preferred
 * days come next and the rest go to the days with the most room, calm days
 * first; in the hybrid rhythm the fixed rests avoid the weekend and the
 * weekend turns come on top, so the extra free Sunday is never promised away.
 *
 * Costs are in reais when salaries are known and always in "salaries" (the
 * monthly cost divided by one salary), so the cheapest path can be chosen even
 * without salaries. Estimates for planning, not payroll: overtime premium,
 * optional charges and reflex as configured; no night premium or agreements.
 */

export interface CoveragePerson {
  id?: string;
  name: string;
  weeklyLimitMinutes?: number;
  /** Weekdays the person cannot work (recurring unavailability). */
  unavailable?: number[];
  /** Weekdays the person prefers to rest. */
  preferred?: number[];
  /**
   * Open-day rest days the person has today in a fixed or hybrid rule: a
   * reorganization keeps them unless a minimum needs the change.
   */
  keepRest?: number[];
}
export interface CoveragePolicyInput {
  whenShort?: ShortfallPreference;
  maxWeeklyOvertimeHours: number;
  partTimeOk: boolean;
}
export const DEFAULT_POLICY: CoveragePolicyInput = {
  maxWeeklyOvertimeHours: TIRING_WEEKLY_OVERTIME_HOURS,
  partTimeOk: true,
};
export interface CoverageCase {
  people: CoveragePerson[];
  /** Open weekdays (0 = Monday … 6 = Sunday). */
  openDays: number[];
  /** Work days per person in a regular week. */
  workDays: number;
  /** People needed on each weekday (0 when closed). */
  need: number[];
  /** Net minutes of each weekday's shift (0 when closed). */
  shiftMinutes: number[];
  /** Open-day rest days of each person in each week of the cycle. */
  restWeeks: number[][][];
  dailyLimitMinutes?: number;
  /** Weekly hours of a new full-time person (default: 44 h). */
  contractWeeklyMinutes?: number;
  costs: CostSettings;
  policy?: CoveragePolicyInput;
  /** Weekday demand level (−1 calmer … 1 busier): rests and gaps go to calm days. */
  priority?: number[];
  /** Largest team the app manages (30). */
  maxTeam?: number;
  /**
   * Rest rhythm of the rule, kept by any change the advice proposes (see
   * ruleDraft). In the hybrid rhythm ("folga fixa + domingo revezado") fixed
   * rests stay off the weekend and, every `everyWeeks` weeks, each person
   * also rests on the weekend days, keeping the weekday rest. Without it,
   * rests may go to any open day.
   */
  restRule?: CoverageRestRule;
  /**
   * Sunday rule in weeks: at most `sundayRule − 1` Sundays worked in a row
   * (0 or absent: not followed). Overtime calls never break it.
   */
  sundayRule?: number;
  /**
   * Working-time law of the week (CLARA 2.12, see laborLaw.ts). Under EC
   * 141/2026 without a collective agreement, no change offers more than
   * `maxWorkDays` work days, and weekly calls on a rest day that make a
   * 6-day week fall outside the manager's choices. Absent: no law limits
   * (the advice of 2.11).
   */
  law?: CoverageLaw;
}
export interface CoverageLaw {
  ec141: boolean;
  weeklyHours: number;
  maxWorkDays: number;
  agreement: boolean;
}
// The rule draft moved to restPlan.ts (2.14); kept here for existing imports.
export { ruleDraft, type CoverageRestRule };

export type StrategyKind =
  | "keep"
  | "redistribute"
  | "overtime"
  | "more-days"
  | "part-time"
  | "hire"
  | "fewer";
export interface StrategyPerson {
  name: string;
  extraDaysPerWeek: number;
  overtimeHoursPerWeek: number;
}
export interface CoverageStrategy {
  kind: StrategyKind;
  title: string;
  summary: string;
  /** Meets every minimum in every week of the cycle. */
  covers: boolean;
  /** Open weekdays that reach the minimum in a regular week. */
  coveredDays: number;
  openDays: number;
  /** Person-days still missing per week. */
  missingPerWeek: number;
  overtimeHoursPerWeek: number;
  overtimeHoursPerMonth: number;
  maxPersonOvertimeHoursPerWeek: number;
  people: StrategyPerson[];
  newPeople: number;
  /** part-time: weekly hours of each new person. */
  newPersonHours?: number[];
  /** part-time: weekdays each new person works. */
  newPersonDays?: number[][];
  /** part-time: on the current rests, or on reorganized ones. */
  partTimeBasis?: "current" | "reorganized";
  /** more-days: work days per person after the change. */
  workDays?: number;
  /** fewer: weekdays (and how many people) left below the minimum. */
  shortDays?: { weekday: number; missing: number }[];
  /** redistribute: whose rest days change, and to which days. */
  restChanges?: RestChange[];
  /** Estimated monthly cost in BRL; null without the salaries it needs. */
  costPerMonth: number | null;
  /** Monthly cost divided by one salary (always known). */
  salaryShare: number;
  /** Within the manager's overtime cap and part-time choice. */
  withinPolicy: boolean;
  cautions: string[];
}
export interface RestChange {
  name: string;
  /** Open-day rest days today. */
  from: number[];
  /** Open-day rest days after the reorganization. */
  to: number[];
}
export type CoverageStatus = "enough" | "fixable" | "short";
export interface CoverageAdvice {
  status: CoverageStatus;
  headline: string;
  detail: string;
  teamSize: number;
  openDays: number[];
  workDays: number;
  need: number[];
  /** People working per weekday, worst week of the cycle. */
  scheduled: number[];
  /** Person-days missing per week with the current arrangement (average). */
  missingNow: number;
  /** Person-days missing per week with the best arrangement of this team. */
  structuralMissing: number;
  /** Person-days the minimums ask for, per week. */
  neededPersonDays: number;
  /** Person-days the team works per week on paper (people × work days). */
  availablePersonDays: number;
  /**
   * Person-days worked per week now (average of the cycle): below the paper
   * value with extra rests (free Sunday of the hybrid rhythm) or absences.
   */
  workedPersonDays: number;
  /** Person-days per week above the minimum of their day (average). */
  surplusPersonDays: number;
  /** Fewest people that cover every minimum without overtime. */
  mathMinimum: number;
  strategies: CoverageStrategy[];
  recommended: StrategyKind;
  breakEvenHours: number;
  salaryKnown: boolean;
  /** Overtime already in the regular schedule (hours per week, whole team). */
  baseOvertimeHoursPerWeek: number;
  cautions: string[];
  tips: string[];
}

const WEEKDAY_WORDS = [
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
  "domingo",
];
/** "a, b e c". */
export function dayWordsList(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
}
export function dayWords(days: readonly number[]): string {
  return dayWordsList(days.map((day) => WEEKDAY_WORDS[day]));
}
const one = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
export const hoursText = (hours: number) =>
  `${one(Math.round(hours * 10) / 10)} h`;
const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
export function salaryShareText(share: number): string {
  if (share <= 0) return "sem custo";
  if (share < 0.95)
    return `≈ ${Math.max(1, Math.round(share * 100))}% de um salário`;
  if (share < 1.05) return "≈ 1 salário";
  return `≈ ${one(Math.round(share * 10) / 10)} salários`;
}
/** "R$ 1.234,00 por mês" when known, else the share of a salary. */
export function strategyCostText(strategy: CoverageStrategy): string {
  // Overtime that nobody can take is not "free": it does not happen.
  if (strategy.kind === "overtime" && !strategy.people.length)
    return "nenhuma chamada possível";
  if (strategy.salaryShare <= 0) return "sem custo";
  return strategy.costPerMonth !== null
    ? `${formatMoney(strategy.costPerMonth)} por mês`
    : `${salaryShareText(strategy.salaryShare)} por mês`;
}

/** Cost of a call beyond the law's work days: above any overtime difference. */
const LAW_CALL = 10_000_000;

interface WeekCalls {
  /** Weekdays each person is called on. */
  calls: number[][];
  uncovered: number;
}

/**
 * Calls on rest days for one week: the largest coverage that keeps one weekly
 * rest per person (none needed when a weekday is closed), with the least
 * estimated added overtime, spread evenly. `forbidden` holds "person:day"
 * pairs that would stretch a run of work days beyond six. `lawDays` (EC
 * 141/2026 without an agreement): a call that takes someone beyond it comes
 * only after every call within it, so the largest coverage is kept and the
 * fewest people pass the law's work days.
 */
export function assignCalls(
  input: Pick<CoverageCase, "people" | "openDays" | "need" | "shiftMinutes">,
  rests: readonly (readonly number[])[],
  limits: readonly number[],
  forbidden: ReadonlySet<string> = new Set(),
  lawDays = 7,
): WeekCalls {
  const n = input.people.length;
  const closedExists = input.openDays.length < 7;
  const off = (person: number, day: number) =>
    (rests[person] ?? []).includes(day) ||
    (input.people[person].unavailable ?? []).includes(day);
  const missing = Array.from({ length: 7 }, (_, day) => {
    if (!input.openDays.includes(day)) return 0;
    let working = 0;
    for (let person = 0; person < n; person++) if (!off(person, day)) working++;
    return Math.max(0, input.need[day] - working);
  });
  const total = missing.reduce((sum, value) => sum + value, 0);
  const calls = input.people.map(() => [] as number[]);
  if (total === 0) return { calls, uncovered: 0 };
  const shortDays = missing.flatMap((value, day) => (value > 0 ? [day] : []));
  const callLength =
    shortDays.reduce((sum, day) => sum + input.shiftMinutes[day], 0) /
    shortDays.length;
  const source = 0;
  const sink = n + 8;
  const flow = new MinCostFlow(n + 9);
  const used: { person: number; day: number; edge: FlowEdge }[] = [];
  for (let person = 0; person < n; person++) {
    const blocked = (input.people[person].unavailable ?? []).filter((day) =>
      input.openDays.includes(day),
    );
    // Rest days the person could work; one day off stays free every week
    // (a closed weekday or a day the person cannot work already is one).
    const rest = (rests[person] ?? []).filter((day) => !blocked.includes(day));
    const keep = closedExists || blocked.length > 0 ? 0 : 1;
    const capacity = Math.max(0, rest.length - keep);
    const base = input.openDays
      .filter((day) => !off(person, day))
      .reduce((sum, day) => sum + input.shiftMinutes[day], 0);
    const workDays = input.openDays.filter((day) => !off(person, day)).length;
    const limit = limits[person];
    const over = (minutes: number) => Math.max(0, minutes - limit);
    for (let call = 1; call <= capacity; call++) {
      // Convex: each extra call adds at least as much overtime as the one
      // before, and a call beyond the law's work days costs more than any
      // call within them.
      const added =
        over(base + call * callLength) - over(base + (call - 1) * callLength);
      flow.add(
        source,
        1 + person,
        1,
        Math.round(added) * 4 + call + (workDays + call > lawDays ? LAW_CALL : 0),
      );
    }
    for (const day of rest)
      if (missing[day] > 0 && !forbidden.has(`${person}:${day}`))
        used.push({
          person,
          day,
          edge: flow.add(
            1 + person,
            1 + n + day,
            1,
            day === 6 ? Math.round(input.shiftMinutes[day] / 3) : 0,
          ),
        });
  }
  shortDays.forEach((day) => flow.add(1 + n + day, sink, missing[day], 0));
  const covered = flow.run(source, sink);
  for (const { person, day, edge } of used)
    if (edge.cap === 0) calls[person].push(day);
  calls.forEach((days) => days.sort((a, b) => a - b));
  return { calls, uncovered: total - covered };
}

function weekHours(
  input: Pick<CoverageCase, "openDays" | "shiftMinutes" | "costs">,
  working: (day: number) => boolean,
  /** Days worked as a call on a rest day: the weekly excess is theirs first. */
  called: (day: number) => boolean = () => false,
): DayHours[] {
  return Array.from({ length: 7 }, (_, weekday) => {
    const works = input.openDays.includes(weekday) && working(weekday);
    const call = works && called(weekday);
    return {
      date: `d${weekday}`,
      weekday,
      minutes: works ? input.shiftMinutes[weekday] : 0,
      // The Sunday premium: a call on the Sunday rest, or every Sunday when
      // the agreement says so (2.14).
      premium: premiumDay({ weekday }, call, input.costs),
      ...(call ? { called: true } : {}),
    };
  });
}

/**
 * What each position of a coverage case should respect when the rests are
 * rebuilt for `count` positions: unavailable, preferred and current rest days
 * (positions beyond the team are newcomers without restrictions).
 */
export function coverageAvoid(
  people: readonly CoveragePerson[],
  count: number,
): (RestAvoid | undefined)[] {
  return Array.from({ length: count }, (_, position) => {
    const person = people[position];
    if (!person) return undefined;
    const row: RestAvoid = {
      unavailableDays: person.unavailable ?? [],
      preferredOffDays: person.preferred ?? [],
      ...(person.keepRest?.length ? { keepRestDays: person.keepRest } : {}),
    };
    return row.unavailableDays.length ||
      row.preferredOffDays.length ||
      row.keepRestDays
      ? row
      : undefined;
  });
}

interface Tally {
  extra: number[];
  overtime: number[];
  money: number | null;
  units: number;
  uncovered: number;
  worstShort: number[];
}

export function adviseCoverage(input: CoverageCase): CoverageAdvice {
  const n = input.people.length;
  const openDays = [...input.openDays].sort((a, b) => a - b);
  const k = Math.max(1, Math.min(input.workDays, openDays.length));
  const rest = openDays.length - k;
  const need = Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day) ? Math.max(0, input.need[day] ?? 0) : 0,
  );
  const shift = Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day) ? Math.max(0, input.shiftMinutes[day] ?? 0) : 0,
  );
  const base: CoverageCase = { ...input, openDays, need, shiftMinutes: shift };
  const policy = input.policy ?? DEFAULT_POLICY;
  const costs = input.costs;
  const priority = input.priority ?? [];
  const maxTeam = input.maxTeam ?? 30;
  const weeks: number[][][] = input.restWeeks.length
    ? input.restWeeks
    : [input.people.map(() => [])];
  const salaryRef = referenceSalary(costs);
  const salaryKnown = salaryRef !== undefined;
  const salaryOf = (person: CoveragePerson) =>
    (person.id ? costs.salaries?.[person.id] : undefined) ?? salaryRef;
  const contractMinutes =
    input.contractWeeklyMinutes ??
    (input.law?.weeklyHours ?? STANDARD_WEEKLY_HOURS) * 60;
  const lawDays = input.law?.maxWorkDays ?? 6;
  const charges = chargesFactor(costs.chargesPercent);
  // Benefits of one new person per month (2.14): only hiring pays them. In
  // salaries, so the ranking of the ways compares them too.
  const benefits = costs.benefitsPerPerson ?? 0;
  const benefitShare =
    salaryRef !== undefined && salaryRef > 0 ? benefits / salaryRef : 0;
  const unitCosts: CostSettings = {
    ...costs,
    defaultMonthlySalary: 1,
    salaries: {},
  };
  const costWith = (salary: number | undefined): CostSettings | null =>
    salary === undefined
      ? null
      : { ...costs, defaultMonthlySalary: salary, salaries: {} };

  const neededPersonDays = need.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(0, ...need);
  const mathMinimum = Math.max(peak, Math.ceil(neededPersonDays / k), 1);

  // Current arrangement, week by week.
  const unavailable = input.people.map((person) =>
    (person.unavailable ?? []).filter((day) => openDays.includes(day)),
  );
  const isOff = (
    rests: readonly (readonly number[])[],
    person: number,
    day: number,
  ) => (rests[person] ?? []).includes(day) || unavailable[person].includes(day);
  const working = (rests: readonly (readonly number[])[], day: number) => {
    let count = 0;
    for (let person = 0; person < n; person++)
      if (!isOff(rests, person, day)) count++;
    return count;
  };
  // People who cannot work a weekday occupy a place without covering it.
  const blocked = Array.from(
    { length: 7 },
    (_, day) => unavailable.filter((days) => days.includes(day)).length,
  );
  const planNeed = need.map((value, day) =>
    openDays.includes(day) ? value + blocked[day] : 0,
  );
  const scheduled = Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day)
      ? Math.min(...weeks.map((rests) => working(rests, day)))
      : 0,
  );
  const missingNow =
    weeks.reduce(
      (sum, rests) =>
        sum +
        openDays.reduce(
          (inner, day) => inner + Math.max(0, need[day] - working(rests, day)),
          0,
        ),
      0,
    ) / weeks.length;
  const coveredNow = openDays.filter(
    (day) => scheduled[day] >= need[day],
  ).length;
  // Person-days worked per week now (average) and why it can fall below
  // n × k: extra rests (the free Sunday of the hybrid rhythm keeps the weekday
  // rest too) and weekdays someone cannot work. People above the minimum on
  // one day do not cover another, so: missing = needed − worked + surplus.
  let workedNow = 0;
  let surplusNow = 0;
  let extraRestNow = 0;
  let absentNow = 0;
  for (const rests of weeks) {
    for (const day of openDays) {
      const count = working(rests, day);
      workedNow += count;
      surplusNow += Math.max(0, count - need[day]);
    }
    for (let person = 0; person < n; person++) {
      const own = (rests[person] ?? []).filter((day) => openDays.includes(day));
      extraRestNow += Math.max(
        0,
        Math.min(k, openDays.length) - (openDays.length - own.length),
      );
      absentNow += unavailable[person].filter(
        (day) => !own.includes(day),
      ).length;
    }
  }
  workedNow /= weeks.length;
  surplusNow /= weeks.length;
  extraRestNow /= weeks.length;
  absentNow /= weeks.length;

  // Weekly limit per person; without one, the person's own schedule that week.
  const ownMinutes = (rests: readonly number[], person: number) =>
    openDays
      .filter(
        (day) => !rests.includes(day) && !unavailable[person].includes(day),
      )
      .reduce((sum, day) => sum + shift[day], 0);
  const baseOvertime = input.people.map((person, index) => {
    let total = 0;
    for (const rests of weeks)
      total += overtimeOf(
        weekHours(base, (day) => !isOff(rests, index, day)),
        person.weeklyLimitMinutes,
        input.dailyLimitMinutes,
      ).overtimeMinutes;
    return total / weeks.length;
  });
  const baseOvertimeHoursPerWeek =
    baseOvertime.reduce((sum, value) => sum + value, 0) / 60;

  // Best arrangement, exactly as the rule change would build it
  // (checkArrangement): rests first on days the person cannot work, only the
  // rests a minimum needs change day, calm days take rests and gaps first. In
  // the hybrid rhythm, while it stays valid (at least one fixed rest, room
  // for it outside the weekend), fixed rests avoid the weekend days and the
  // weekend turns come on top: position p has its turn in the weeks w with
  // w ≡ p (mod everyWeeks).
  const restRule = input.restRule;
  /** Weekend days and period of the hybrid plan for `days` work days, if any. */
  const turnFor = (days: number) => {
    const draft = ruleDraft(restRule, openDays, days);
    return draft.rhythm === "hybrid" && draft.everyWeeks >= 1
      ? { days: draft.weekendDays ?? [6], everyWeeks: draft.everyWeeks }
      : null;
  };
  const arrangements = new Map<string, ArrangementCheck>();
  /** The best arrangement of `count` positions working `days` days (cached). */
  const arrangement = (
    count: number,
    days: number,
    minimums: readonly number[] = need,
  ): ArrangementCheck => {
    const key = `${count}|${days}|${minimums.join(",")}`;
    let check = arrangements.get(key);
    if (!check) {
      check = checkArrangement(
        ruleDraft(restRule, openDays, days),
        count,
        minimums,
        priority,
        coverageAvoid(input.people, count),
      );
      arrangements.set(key, check);
    }
    return check;
  };
  /** Shortfall per weekday in each week of the best arrangement's cycle. */
  const bestWeeks = (count: number, days: number): number[][] =>
    arrangement(count, days).missing;
  const sumOf = (values: readonly number[]) =>
    values.reduce((total, value) => total + value, 0);
  const best = bestWeeks(n, k);
  const structural = Array.from(
    { length: 7 },
    (_, day) => sumOf(best.map((week) => week[day])) / best.length,
  );
  const structuralMissing = sumOf(structural);

  // Sunday rule: Sundays worked in a row over the repeating cycle (closed or
  // unavailable Sundays count as free).
  const sundayRule = openDays.includes(6)
    ? Math.max(0, Math.round(input.sundayRule ?? 0))
    : 0;
  const longestTrue = (flags: readonly boolean[]) => {
    if (!flags.length) return 0;
    if (flags.every(Boolean)) return Infinity;
    let longest = 0,
      run = 0;
    for (let index = 0; index < flags.length * 2; index++) {
      run = flags[index % flags.length] ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    return longest;
  };
  const sundayRunNow = sundayRule
    ? Math.max(
        0,
        ...input.people.map((_, person) =>
          longestTrue(weeks.map((rests) => !isOff(rests, person, 6))),
        ),
      )
    : 0;
  /**
   * A caution when the plan a change would build (for `count` people working
   * `days` days, rests placed by the manager's `minimums`) breaks the Sunday
   * rule that the current schedule keeps.
   */
  const sundayCaution = (
    count: number,
    days: number,
    minimums: readonly number[] = need,
  ): string | null => {
    if (!sundayRule) return null;
    let run: number;
    try {
      const draft = ruleDraft(restRule, openDays, days);
      run = planSundayRun(
        arrangement(count, days, minimums).plan ??
          buildRestPlan(
            draft,
            count,
            minimums,
            [],
            priority,
            coverageAvoid(input.people, count),
          ),
      );
    } catch {
      return null;
    }
    if (run < sundayRule || run <= sundayRunNow) return null;
    return run === Infinity
      ? `Com essa mudança, alguém fica sem domingo livre, e a regra pede 1 a cada ${sundayRule} semanas.`
      : `Com essa mudança, alguém trabalha ${run} domingos seguidos, e a regra pede 1 domingo livre a cada ${sundayRule} semanas.`;
  };

  const strategies: CoverageStrategy[] = [];
  const common = (
    kind: StrategyKind,
    title: string,
    summary: string,
  ): CoverageStrategy => ({
    kind,
    title,
    summary,
    covers: false,
    coveredDays: coveredNow,
    openDays: openDays.length,
    missingPerWeek: missingNow,
    overtimeHoursPerWeek: 0,
    overtimeHoursPerMonth: 0,
    maxPersonOvertimeHoursPerWeek: 0,
    people: [],
    newPeople: 0,
    costPerMonth: 0,
    salaryShare: 0,
    withinPolicy: true,
    cautions: [],
  });

  // Overtime calls on the current arrangement.
  const tally: Tally = {
    extra: input.people.map(() => 0),
    overtime: input.people.map(() => 0),
    money: 0,
    units: 0,
    uncovered: 0,
    worstShort: Array(7).fill(0),
  };
  const weekLimits = weeks.map((rests) =>
    input.people.map(
      (person, index) =>
        person.weeklyLimitMinutes ?? ownMinutes(rests[index] ?? [], index),
    ),
  );
  // Longest run of work days of a person over the repeating cycle.
  const runOf = (person: number, plan: WeekCalls[] | null) => {
    const flags: boolean[] = [];
    weeks.forEach((rests, week) => {
      for (let day = 0; day < 7; day++)
        flags.push(
          openDays.includes(day) &&
            (!isOff(rests, person, day) ||
              Boolean(plan?.[week].calls[person].includes(day))),
        );
    });
    if (flags.every(Boolean)) return Infinity;
    let longest = 0,
      run = 0;
    for (let index = 0; index < flags.length * 2; index++) {
      run = flags[index % flags.length] ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    return longest;
  };
  const allowedRun = input.people.map((_, person) =>
    Math.max(MAX_CONSECUTIVE_WORK_DAYS, runOf(person, null)),
  );
  // Sundays worked in a row with the calls; never up to the Sunday rule (or
  // beyond what the schedule already does, when it already breaks it).
  const sundayFlags = (person: number, plan: WeekCalls[] | null) =>
    weeks.map(
      (rests, week) =>
        !isOff(rests, person, 6) ||
        Boolean(plan?.[week].calls[person].includes(6)),
    );
  const allowedSundays = input.people.map((_, person) =>
    sundayRule
      ? Math.max(sundayRule - 1, longestTrue(sundayFlags(person, null)))
      : Infinity,
  );
  const forbidden = weeks.map(() => new Set<string>());
  let plan: WeekCalls[] = [];
  // Each round forbids at least one more call, so this always ends.
  for (let round = 0; round <= weeks.length * n * 7; round++) {
    plan = weeks.map((rests, week) =>
      assignCalls(
        base,
        rests,
        weekLimits[week],
        forbidden[week],
        input.law?.maxWorkDays ?? 7,
      ),
    );
    let repaired = false;
    for (let person = 0; person < n; person++) {
      if (longestTrue(sundayFlags(person, plan)) > allowedSundays[person]) {
        // Forbid the last Sunday call inside the too-long run of Sundays.
        const flags = sundayFlags(person, plan);
        let run = 0;
        let lastCall = -1;
        for (let index = 0; index < flags.length * 2; index++) {
          const week = index % flags.length;
          if (!flags[week]) {
            run = 0;
            lastCall = -1;
            continue;
          }
          run++;
          if (plan[week].calls[person].includes(6)) lastCall = week;
          if (run > allowedSundays[person] && lastCall >= 0) {
            forbidden[lastCall].add(`${person}:6`);
            repaired = true;
            break;
          }
        }
      }
      if (runOf(person, plan) <= allowedRun[person]) continue;
      // Forbid the last call of this person that sits in a too-long run.
      const flags: {
        week: number;
        day: number;
        work: boolean;
        call: boolean;
      }[] = [];
      weeks.forEach((rests, week) => {
        for (let day = 0; day < 7; day++) {
          const call = plan[week].calls[person].includes(day);
          flags.push({
            week,
            day,
            call,
            work:
              openDays.includes(day) && (!isOff(rests, person, day) || call),
          });
        }
      });
      let run = 0;
      let lastCall: (typeof flags)[number] | null = null;
      for (let index = 0; index < flags.length * 2; index++) {
        const flag = flags[index % flags.length];
        if (!flag.work) {
          run = 0;
          lastCall = null;
          continue;
        }
        run++;
        if (flag.call) lastCall = flag;
        if (run > allowedRun[person] && lastCall) {
          forbidden[lastCall.week].add(`${person}:${lastCall.day}`);
          repaired = true;
          break;
        }
      }
    }
    if (!repaired) break;
  }
  // Most work days anyone has in a week with the calls (law check).
  let busiestWeek = 0;
  for (const [week, rests] of weeks.entries()) {
    const limits = weekLimits[week];
    const result = plan[week];
    tally.uncovered += result.uncovered;
    input.people.forEach((person, index) => {
      const calls = result.calls[index];
      if (!calls.length) return;
      busiestWeek = Math.max(
        busiestWeek,
        openDays.filter((day) => !isOff(rests, index, day)).length +
          calls.length,
      );
      const plain = overtimeOf(
        weekHours(base, (day) => !isOff(rests, index, day)),
        limits[index],
        input.dailyLimitMinutes,
      );
      const called = overtimeOf(
        weekHours(
          base,
          (day) => !isOff(rests, index, day) || calls.includes(day),
          (day) => isOff(rests, index, day) && calls.includes(day),
        ),
        limits[index],
        input.dailyLimitMinutes,
      );
      tally.extra[index] += calls.length;
      tally.overtime[index] += called.overtimeMinutes - plain.overtimeMinutes;
      const delta = (settings: CostSettings) =>
        overtimeCost(
          called.normalOvertimeMinutes,
          called.premiumOvertimeMinutes,
          settings,
        )! -
        overtimeCost(
          plain.normalOvertimeMinutes,
          plain.premiumOvertimeMinutes,
          settings,
        )!;
      tally.units += delta(unitCosts);
      const money = costWith(salaryOf(person));
      if (tally.money !== null)
        tally.money = money === null ? null : tally.money + delta(money);
    });
  }
  const perWeek = (value: number) => value / weeks.length;
  const overtimeStrategy = (): CoverageStrategy | null => {
    const calls = tally.extra.reduce((sum, value) => sum + value, 0);
    if (missingNow === 0) return null;
    const uncovered = perWeek(tally.uncovered);
    const rows = input.people
      .map((person, index) => ({
        name: person.name,
        extraDaysPerWeek: perWeek(tally.extra[index]),
        overtimeHoursPerWeek: perWeek(tally.overtime[index]) / 60,
      }))
      .filter((row) => row.extraDaysPerWeek > 0);
    const hours = rows.reduce((sum, row) => sum + row.overtimeHoursPerWeek, 0);
    const maxPerson = Math.max(
      0,
      ...rows.map((row) => row.overtimeHoursPerWeek),
    );
    const strategy = common(
      "overtime",
      "Chamar em dia de folga (hora extra)",
      calls === 0
        ? "Ninguém pode ser chamado sem perder a folga da semana."
        : uncovered > 0
          ? `Cobre ${one(perWeek(calls))} de ${one(missingNow)} dias de trabalho que faltam por semana; o resto exigiria tirar a folga semanal de alguém.`
          : `${Number.isInteger(perWeek(calls)) ? "" : "Em média, "}${one(perWeek(calls))} ${perWeek(calls) === 1 ? "chamada" : "chamadas"} por semana em dia de folga, somando a equipe, sem tirar a folga da semana de ninguém.`,
    );
    strategy.covers = uncovered === 0 && calls > 0;
    strategy.missingPerWeek = uncovered;
    strategy.coveredDays = strategy.covers ? openDays.length : coveredNow;
    strategy.people = rows;
    strategy.overtimeHoursPerWeek = hours;
    strategy.overtimeHoursPerMonth = hours * WEEKS_PER_MONTH;
    strategy.maxPersonOvertimeHoursPerWeek = maxPerson;
    strategy.salaryShare = perWeek(tally.units) * WEEKS_PER_MONTH;
    strategy.costPerMonth =
      tally.money === null ? null : perWeek(tally.money) * WEEKS_PER_MONTH;
    strategy.withinPolicy = maxPerson <= policy.maxWeeklyOvertimeHours + 1e-9;
    if (!strategy.withinPolicy)
      strategy.cautions.push(
        `Alguém faria ${hoursText(maxPerson)} extras por semana, acima das ${hoursText(policy.maxWeeklyOvertimeHours)} que você aceita.`,
      );
    if (input.law && calls > 0 && busiestWeek > input.law.maxWorkDays) {
      strategy.withinPolicy = false;
      strategy.cautions.push(
        `Toda semana alguém trabalharia ${busiestWeek} dias. Pela EC 141/2026, a semana tem ${input.law.maxWorkDays} dias de trabalho e 2 de descanso; mais que isso, só com acordo ou convenção coletiva. Chamar na folga deve ser exceção, e a folga trabalhada sem compensar sai em dobro (TST, Súmula 146).`,
      );
    }
    if (calls === 0) return strategy.missingPerWeek > 0 ? strategy : null;
    return strategy;
  };

  // More work days per person (for example 5×2 → 6×1).
  const moreDaysStrategy = (): CoverageStrategy | null => {
    if (missingNow === 0) return null;
    for (
      let days = k + 1;
      days <= Math.min(6, openDays.length, lawDays);
      days++
    ) {
      const restLeft = openDays.length - days;
      if (bestWeeks(n, days).some((week) => week.some((value) => value > 0)))
        continue;
      // Rests as the rule change places them (the same plan); in the hybrid
      // rhythm each person also rests on the weekend one week in
      // `everyWeeks`. In the rotating rhythm the rests per person are read
      // from the balanced rows (everyone passes through every slot).
      const turn = turnFor(days);
      const plan = arrangement(n, days).plan;
      const rows = plan
        ? slotRestDays(plan)
        : distributeRest(openDays, restLeft, n, planNeed, [], priority);
      // Position p has its first weekend turn in week p.
      const turnRows = rows.map((row, position) =>
        plan && turn ? daysOfMask(planRestMask(plan, position, position)) : row,
      );
      let units = 0;
      let money: number | null = 0;
      const people = input.people.map((person, index) => {
        const limit =
          person.weeklyLimitMinutes ??
          weeks.reduce(
            (sum, rests) => sum + ownMinutes(rests[index] ?? [], index),
            0,
          ) / weeks.length;
        const weekAfter = (turnWeek: boolean) =>
          overtimeOf(
            weekHours(
              base,
              (day) =>
                !(turnWeek ? turnRows : rows)[index].includes(day) &&
                !unavailable[index].includes(day),
            ),
            limit,
            input.dailyLimitMinutes,
          );
        const plainWeek = weekAfter(false);
        const share = turn ? 1 / turn.everyWeeks : 0;
        const turnWeek = turn ? weekAfter(true) : plainWeek;
        const after = {
          normalOvertimeMinutes:
            plainWeek.normalOvertimeMinutes * (1 - share) +
            turnWeek.normalOvertimeMinutes * share,
          premiumOvertimeMinutes:
            plainWeek.premiumOvertimeMinutes * (1 - share) +
            turnWeek.premiumOvertimeMinutes * share,
          overtimeMinutes:
            plainWeek.overtimeMinutes * (1 - share) +
            turnWeek.overtimeMinutes * share,
        };
        // Overtime this person already makes in the current schedule.
        let beforeNormal = 0,
          beforePremium = 0,
          beforeTotal = 0;
        for (const rests of weeks) {
          const result = overtimeOf(
            weekHours(base, (day) => !isOff(rests, index, day)),
            limit,
            input.dailyLimitMinutes,
          );
          beforeNormal += result.normalOvertimeMinutes / weeks.length;
          beforePremium += result.premiumOvertimeMinutes / weeks.length;
          beforeTotal += result.overtimeMinutes / weeks.length;
        }
        const delta = (settings: CostSettings) =>
          Math.max(
            0,
            overtimeCost(
              after.normalOvertimeMinutes,
              after.premiumOvertimeMinutes,
              settings,
            )! - overtimeCost(beforeNormal, beforePremium, settings)!,
          );
        units += delta(unitCosts);
        const settings = costWith(salaryOf(person));
        if (money !== null)
          money = settings === null ? null : money + delta(settings);
        return {
          name: person.name,
          extraDaysPerWeek: days - k,
          overtimeHoursPerWeek:
            Math.max(0, after.overtimeMinutes - beforeTotal) / 60,
        };
      });
      const hours = people.reduce(
        (sum, row) => sum + row.overtimeHoursPerWeek,
        0,
      );
      const maxPerson = Math.max(
        0,
        ...people.map((row) => row.overtimeHoursPerWeek),
      );
      const strategy = common(
        "more-days",
        days === 6
          ? "Passar para 6×1 (6 dias de trabalho)"
          : `Cada pessoa trabalha ${days} dias por semana`,
        `Cada pessoa trabalha ${days - k === 1 ? "1 dia" : `${days - k} dias`} a mais por semana, com a folga fixa na escala.${restLeft === 0 && openDays.length < 7 ? " A folga da semana fica no dia fechado." : ""}`,
      );
      strategy.covers = true;
      strategy.missingPerWeek = 0;
      strategy.coveredDays = openDays.length;
      strategy.workDays = days;
      strategy.people = people;
      strategy.overtimeHoursPerWeek = hours;
      strategy.overtimeHoursPerMonth = hours * WEEKS_PER_MONTH;
      strategy.maxPersonOvertimeHoursPerWeek = maxPerson;
      strategy.salaryShare = units * WEEKS_PER_MONTH;
      strategy.costPerMonth = money === null ? null : money * WEEKS_PER_MONTH;
      strategy.withinPolicy = maxPerson <= policy.maxWeeklyOvertimeHours + 1e-9;
      if (!strategy.withinPolicy)
        strategy.cautions.push(
          `Cada pessoa faria até ${hoursText(maxPerson)} extras por semana, acima das ${hoursText(policy.maxWeeklyOvertimeHours)} que você aceita.`,
        );
      const sunday = sundayCaution(n, days);
      if (sunday) {
        strategy.withinPolicy = false;
        strategy.cautions.push(sunday);
      }
      if (input.law?.ec141 && days > EC141_WORK_DAYS)
        strategy.cautions.push(
          "Seis dias por semana só valem pelo acordo ou convenção coletiva que você informou, com a compensação no mesmo mês (EC 141/2026). Confira as regras da sua categoria.",
        );
      return strategy;
    }
    return null;
  };

  // Part-time person (folguista) on the days still missing. The current
  // arrangement comes first, week by week (what the schedule really does);
  // when it cannot be covered within 30 h, the reorganized one is used.
  type Folguista = {
    days: number[];
    everyWeek: number[];
    minutes: number;
  };
  const folguistas = (
    missingWeeks: readonly (readonly number[])[],
  ): Folguista[] | null => {
    const most = Math.max(0, ...missingWeeks.flat());
    if (most === 0 || most > 2 || n + most > maxTeam) return null;
    const result: Folguista[] = [];
    for (let level = 1; level <= most; level++) {
      const perWeek = missingWeeks.map((missing) =>
        openDays.filter((day) => missing[day] >= level),
      );
      // The part-time person also needs a weekly rest, and at most 30 h.
      if (perWeek.some((days) => days.length >= 7)) return null;
      const minutes = perWeek.map((days) =>
        days.reduce((sum, day) => sum + shift[day], 0),
      );
      if (Math.max(...minutes) > PART_TIME_MAX_WEEKLY_HOURS * 60) return null;
      result.push({
        days: openDays.filter((day) =>
          perWeek.some((days) => days.includes(day)),
        ),
        everyWeek: openDays.filter((day) =>
          perWeek.every((days) => days.includes(day)),
        ),
        minutes:
          minutes.reduce((sum, value) => sum + value, 0) / perWeek.length,
      });
    }
    return result;
  };
  const partTimeStrategy = (): CoverageStrategy | null => {
    if (structuralMissing === 0) return null;
    const current = folguistas(
      weeks.map((rests) =>
        Array.from({ length: 7 }, (_, day) =>
          openDays.includes(day)
            ? Math.max(0, need[day] - working(rests, day))
            : 0,
        ),
      ),
    );
    const plans = current ?? folguistas(best);
    if (!plans) return null;
    const most = plans.length;
    const share = plans.reduce(
      (sum, plan) => sum + (plan.minutes / contractMinutes) * charges,
      0,
    );
    const describe = (plan: Folguista, index: number) => {
      const who = index === 0 ? "Uma pessoa" : "Outra pessoa";
      const occasional = plan.days.filter(
        (day) => !plan.everyWeek.includes(day),
      );
      const hours = hoursText(plan.minutes / 60);
      if (!occasional.length)
        return `${who} trabalha ${plan.days.length === 1 ? "1 dia" : `${plan.days.length} dias`} por semana (${dayWords(plan.days)}), ${hours} por semana, cobrindo as folgas dos outros.`;
      return `${who} trabalha ${plan.everyWeek.length ? `${dayWords(plan.everyWeek)} toda semana e ` : ""}${dayWords(occasional)} em algumas semanas, cerca de ${hours} por semana, cobrindo as folgas dos outros.`;
    };
    const strategy = common(
      "part-time",
      most === 1
        ? "Contratar um folguista (meio período)"
        : `Contratar ${most} folguistas (meio período)`,
      plans.map(describe).join(" "),
    );
    strategy.covers = true;
    strategy.missingPerWeek = 0;
    strategy.coveredDays = openDays.length;
    strategy.newPeople = most;
    strategy.newPersonHours = plans.map((plan) => plan.minutes / 60);
    strategy.newPersonDays = plans.map((plan) => plan.days);
    strategy.partTimeBasis = current ? "current" : "reorganized";
    // Benefits pro rata by hours, like the salary (2.14).
    const hoursShare = plans.reduce(
      (sum, plan) => sum + plan.minutes / contractMinutes,
      0,
    );
    strategy.salaryShare = share + hoursShare * benefitShare;
    strategy.costPerMonth =
      salaryRef === undefined ? null : strategy.salaryShare * salaryRef;
    strategy.withinPolicy = policy.partTimeOk;
    if (!current)
      strategy.cautions.push(
        "Funciona com as folgas da equipe reorganizadas nos dias mais calmos.",
      );
    if (!policy.partTimeOk)
      strategy.cautions.push(
        "Você disse que prefere não contratar meio período.",
      );
    return strategy;
  };

  // Full-time hire: enough people for the busiest day and for the week,
  // counting that someone who cannot work some weekdays delivers fewer days.
  const deliverable = unavailable.reduce(
    (sum, days) => sum + Math.min(k, openDays.length - days.length),
    0,
  );
  const hireAdded = Math.max(
    0,
    ...openDays.map((day) => need[day] - (n - blocked[day])),
    Math.ceil((neededPersonDays - deliverable) / k),
    structuralMissing > 0 ? 1 : 0,
  );
  const hireStrategy = (): CoverageStrategy | null => {
    if (hireAdded <= 0) return null;
    // Checked: newcomers have no restrictions; grow until every day is met.
    let added = hireAdded;
    while (
      n + added < maxTeam * 2 &&
      bestWeeks(n + added, k).some((week) => week.some((value) => value > 0))
    )
      added++;
    // A rest rhythm can leave days short whatever the team size (for example
    // 3 work days with a free weekend turn): then hiring is never promised.
    const left = bestWeeks(n + added, k);
    const stillShort = left.some((week) => week.some((value) => value > 0));
    const strategy = common(
      "hire",
      added === 1 ? "Contratar 1 pessoa" : `Contratar ${added} pessoas`,
      stillShort
        ? `Mesmo com ${people(n + added)} em ${k} dias por semana, este jeito de folgar deixa dias abaixo do mínimo.`
        : `Com ${people(n + added)} em ${k} dias por semana, todos os dias têm o mínimo sem hora extra para cobrir folgas.`,
    );
    // Covers the business even above the app's team limit (a caution says so).
    strategy.covers = !stillShort;
    strategy.missingPerWeek = stillShort
      ? left.reduce((sum, week) => sum + sumOf(week), 0) / left.length
      : 0;
    strategy.coveredDays = stillShort
      ? openDays.filter((day) => left.every((week) => week[day] === 0)).length
      : openDays.length;
    strategy.newPeople = added;
    if (stillShort)
      strategy.cautions.push(
        "Com esse jeito de folgar, contratar não resolve: mude os dias de trabalho ou o jeito de folgar em Montar escala.",
      );
    // The count assumes the best arrangement: when it moves someone's rest
    // of today, say so (adding people keeps the agreed rests as they are).
    const hiredPlan = stillShort ? null : arrangement(n + added, k).plan;
    if (
      hiredPlan &&
      slotRestDays(hiredPlan).some((row, position) => {
        const from = input.people[position]?.keepRest;
        return from !== undefined && from.join(",") !== row.join(",");
      })
    )
      strategy.cautions.push(
        "Depois de cadastrar quem entrar, use “Reorganizar as folgas”: algumas folgas de hoje mudam de dia para todos os dias terem o mínimo.",
      );
    strategy.salaryShare = added * (charges + benefitShare);
    strategy.costPerMonth =
      salaryRef === undefined ? null : strategy.salaryShare * salaryRef;
    if (n + added > maxTeam)
      strategy.cautions.push(
        `A Clara organiza equipes de até ${maxTeam} pessoas por unidade.`,
      );
    return strategy;
  };

  // Accept fewer people on the calmest days.
  const fewerStrategy = (): CoverageStrategy | null => {
    if (structuralMissing === 0) return null;
    // The worst week of the cycle, so the lowered minimum holds every week
    // (free Sundays of the hybrid rhythm included).
    const worst = Array.from({ length: 7 }, (_, day) =>
      Math.max(0, ...best.map((week) => week[day])),
    );
    const shortDays = openDays
      .filter((day) => worst[day] > 0)
      .map((weekday) => ({ weekday, missing: worst[weekday] }));
    const strategy = common(
      "fewer",
      "Ficar com menos gente em alguns dias",
      `Sem custo: ${shortDays
        .map(
          (day) =>
            `${WEEKDAY_WORDS[day.weekday]} com ${people(need[day.weekday] - day.missing)}`,
        )
        .join(
          ", ",
        )}${priority.some((level) => level !== 0) ? ", nos dias mais calmos" : ""}.`,
    );
    strategy.covers = false;
    strategy.missingPerWeek = structuralMissing;
    strategy.coveredDays = openDays.length - shortDays.length;
    strategy.shortDays = shortDays;
    strategy.withinPolicy = true;
    strategy.cautions.push(
      "O atendimento fica mais lento nesses dias, e qualquer falta deixa o dia ainda mais curto.",
    );
    // The minimums the action saves (acceptedMinimums): never below 1.
    const sunday = sundayCaution(
      n,
      k,
      need.map((value, day) =>
        openDays.includes(day) ? Math.max(1, value - worst[day]) : 0,
      ),
    );
    if (sunday) {
      strategy.withinPolicy = false;
      strategy.cautions.push(sunday);
    }
    return strategy;
  };

  let status: CoverageStatus;
  if (missingNow === 0) status = "enough";
  else if (structuralMissing === 0) status = "fixable";
  else status = "short";

  if (status === "fixable") {
    // Who changes rest days: the same plan the action saves.
    const plan = arrangement(n, k).plan;
    const restChanges: RestChange[] = [];
    if (plan)
      slotRestDays(plan).forEach((to, position) => {
        const person = input.people[position];
        const from = person?.keepRest;
        if (person && from && from.join(",") !== to.join(","))
          restChanges.push({ name: person.name, from: [...from], to });
      });
    const allDays = `os ${openDays.length} dias abertos ficam com o mínimo`;
    const strategy = common(
      "redistribute",
      "Reorganizar as folgas",
      !plan || !input.people.some((person) => person.keepRest)
        ? `Sem custo e sem contratar: as folgas passam para os dias com mais gente sobrando, e ${allDays}.`
        : restChanges.length === 1
          ? `Sem custo e sem contratar: só ${restChanges[0].from.length === 1 ? "a folga" : "as folgas"} de ${restChanges[0].name} ${restChanges[0].from.length === 1 ? "muda" : "mudam"} (${dayWords(restChanges[0].from)} → ${dayWords(restChanges[0].to)}), e ${allDays}.`
          : restChanges.length <= 3
            ? `Sem custo e sem contratar: só as folgas de ${dayWordsList(restChanges.map((change) => change.name))} mudam de dia, e ${allDays}.`
            : `Sem custo e sem contratar: ${restChanges.length} pessoas mudam o dia de folga, e ${allDays}.`,
    );
    strategy.covers = true;
    strategy.missingPerWeek = 0;
    strategy.coveredDays = openDays.length;
    if (restChanges.length) strategy.restChanges = restChanges;
    const sunday = sundayCaution(n, k);
    if (sunday) {
      strategy.withinPolicy = false;
      strategy.cautions.push(sunday);
    }
    strategies.push(strategy);
  }
  if (status !== "enough") {
    for (const make of [
      overtimeStrategy,
      moreDaysStrategy,
      partTimeStrategy,
      hireStrategy,
      fewerStrategy,
    ]) {
      const strategy = make();
      if (strategy) strategies.push(strategy);
    }
  }

  // Recommendation: the cheapest way that covers every day within the
  // manager's choices; their preferred way wins when it costs at most 15%
  // more. "fewer" only when the manager prefers it or nothing covers.
  // Reorganizing comes first when it keeps the Sunday rule.
  let recommended: StrategyKind = "keep";
  const reorganize = strategies.find(
    (strategy) => strategy.kind === "redistribute",
  );
  if (status === "fixable" && reorganize?.withinPolicy)
    recommended = "redistribute";
  else if (status !== "enough") {
    const covering = strategies.filter(
      (strategy) => strategy.covers && strategy.kind !== "redistribute",
    );
    const eligible = covering.filter((strategy) => strategy.withinPolicy);
    const pool = eligible.length ? eligible : covering;
    const cheapest = [...pool].sort(
      (a, b) =>
        a.salaryShare - b.salaryShare ||
        a.maxPersonOvertimeHoursPerWeek - b.maxPersonOvertimeHoursPerWeek,
    )[0];
    const family: Record<ShortfallPreference, StrategyKind[]> = {
      overtime: ["overtime", "more-days"],
      hire: ["part-time", "hire"],
      fewer: ["fewer"],
    };
    const preferred = policy.whenShort
      ? [...pool]
          .filter((strategy) =>
            family[policy.whenShort!].includes(strategy.kind),
          )
          .sort((a, b) => a.salaryShare - b.salaryShare)[0]
      : undefined;
    if (
      policy.whenShort === "fewer" &&
      strategies.some((s) => s.kind === "fewer")
    )
      recommended = "fewer";
    else if (
      preferred &&
      cheapest &&
      preferred.salaryShare <= cheapest.salaryShare * 1.15 + 0.01
    )
      recommended = preferred.kind;
    else if (cheapest) recommended = cheapest.kind;
    else recommended = reorganize ? "redistribute" : "fewer";
  }
  strategies.sort(
    (a, b) =>
      Number(b.kind === recommended) - Number(a.kind === recommended) ||
      Number(b.covers) - Number(a.covers) ||
      a.salaryShare - b.salaryShare,
  );

  // Cautions and tips for the whole picture.
  const cautions: string[] = [];
  const tips: string[] = [];
  const overtime = strategies.find((strategy) => strategy.kind === "overtime");
  if (overtime && overtime.missingPerWeek > 0)
    cautions.push(
      `Só com hora extra não dá: para ter o mínimo todos os dias, alguém trabalharia a semana inteira sem folga. A lei pede um descanso de 24 h seguidas por semana (CLT, art. 67), e a folga trabalhada sem compensar sai em dobro (TST, Súmula 146).`,
    );
  const tiring = strategies.find(
    (strategy) =>
      (strategy.kind === "overtime" || strategy.kind === "more-days") &&
      strategy.kind === recommended &&
      strategy.maxPersonOvertimeHoursPerWeek > TIRING_WEEKLY_OVERTIME_HOURS,
  );
  if (tiring)
    cautions.push(
      `Cerca de ${hoursText(tiring.maxPersonOvertimeHoursPerWeek)} extras por semana para uma pessoa é muito: cansaço aumenta erros, faltas e pedidos de demissão.`,
    );
  if (
    (recommended === "overtime" || recommended === "more-days") &&
    (strategies.find((strategy) => strategy.kind === recommended)
      ?.overtimeHoursPerWeek ?? 0) > 0
  )
    cautions.push(
      "Hora extra toda semana vira habitual: entra nas férias, no 13º, no FGTS e no descanso semanal (TST, Súmula 172), e cortá-la depois de um ano dá direito a indenização (TST, Súmula 291).",
    );
  const longest = Math.max(0, ...shift);
  if (longest > (STANDARD_DAILY_HOURS + MAX_DAILY_OVERTIME_HOURS) * 60)
    cautions.push(
      `Há jornada de ${hoursText(longest / 60)} líquidas: passa do limite de 2 h extras por dia (CLT, art. 59).`,
    );
  if (
    status === "enough" &&
    openDays.some((day) => scheduled[day] === need[day] && need[day] > 0)
  )
    cautions.push(
      "Sem sobra em alguns dias: uma falta ou férias já deixa o dia abaixo do mínimo.",
    );
  const breakEven = breakEvenHours(costs, salaryRef);
  if (status !== "enough") {
    tips.push(
      benefits && salaryRef !== undefined
        ? `Uma contratação (salário, encargos e benefícios) equivale a cerca de ${Math.round(breakEven)} h extras por mês. Passando disso com frequência, contratar costuma sair mais barato.`
        : `Um salário equivale a cerca de ${Math.round(breakEven)} h extras por mês. Passando disso com frequência, contratar costuma sair mais barato.`,
    );
    if (strategies.some((strategy) => strategy.kind === "part-time"))
      tips.push(
        "Folguista é quem trabalha nos dias de folga dos outros. Em contrato de até 30 h por semana (CLT, art. 58-A), custa só uma parte do salário.",
      );
    if (
      overtime ||
      strategies.some((strategy) => strategy.kind === "more-days")
    )
      tips.push(
        "Com acordo escrito, a hora extra pode virar folga em um dia calmo em até 6 meses (banco de horas, CLT, art. 59, § 5º), em vez de ser paga.",
      );
    if (
      input.law?.ec141 &&
      !input.law.agreement &&
      k < Math.min(6, openDays.length) &&
      k >= lawDays
    )
      tips.push(
        `Pela EC 141/2026, cada pessoa trabalha até ${lawDays} dias por semana. Passar para 6×1 só com acordo ou convenção coletiva; se a sua categoria tiver, informe em Montar escala.`,
      );
  }
  if (priority.some((level) => level !== 0) && rest > 0)
    tips.push(
      "As folgas e as faltas de gente vão primeiro para os dias mais calmos.",
    );
  if (!salaryKnown && status !== "enough")
    tips.push("Informe o salário médio para ver os valores em reais.");

  const missingWeek = Math.round(missingNow * 10) / 10;
  const headline =
    status === "enough"
      ? baseOvertimeHoursPerWeek > 0.05
        ? `A equipe cobre o mínimo, com ${hoursText(baseOvertimeHoursPerWeek)} extras por semana já na escala`
        : "A equipe cobre o mínimo de todos os dias"
      : status === "fixable"
        ? "Reorganizando as folgas, a equipe cobre todos os dias"
        : missingWeek === 1
          ? "Falta 1 dia de trabalho por semana para ter o mínimo"
          : `Faltam ${one(missingWeek)} dias de trabalho por semana para ter o mínimo`;
  // The detail adds up to the headline: needed − worked + surplus = missing.
  const tenth = (value: number) => Math.round(value * 10) / 10;
  const lostReasons = [
    extraRestNow >= 0.05 ? "as folgas a mais (como o domingo livre)" : "",
    absentNow >= 0.05 ? "os dias em que alguém não pode trabalhar" : "",
  ].filter(Boolean);
  const workedText =
    Math.abs(workedNow - n * k) >= 0.05
      ? `${people(n)} × ${k} dias entregam ${n * k}, ou ${one(tenth(workedNow))} em média${lostReasons.length ? ` com ${lostReasons.join(" e ")}` : ""}`
      : `${people(n)} × ${k} dias entregam ${n * k}`;
  const surplusText =
    tenth(surplusNow) > 0
      ? ` ${one(tenth(surplusNow))} ${tenth(surplusNow) === 1 ? "dia de trabalho cai" : "dias de trabalho caem"} em dias que já têm o mínimo.`
      : "";
  const coveredText =
    weeks.length > 1
      ? `${coveredNow} de ${openDays.length} dias abertos têm o mínimo em todas as semanas.`
      : `${coveredNow} de ${openDays.length} dias abertos ficam com o mínimo.`;
  const detail =
    status === "enough"
      ? `${coveredNow} de ${openDays.length} dias abertos com o mínimo, com ${people(n)} trabalhando ${k} dias por semana.`
      : `O mínimo pede ${neededPersonDays} dias de trabalho por semana; ${workedText}.${surplusText} ${coveredText}`;

  return {
    status,
    headline,
    detail,
    teamSize: n,
    openDays,
    workDays: k,
    need,
    scheduled,
    missingNow,
    structuralMissing,
    neededPersonDays,
    availablePersonDays: n * k,
    workedPersonDays: workedNow,
    surplusPersonDays: surplusNow,
    mathMinimum,
    strategies,
    recommended,
    breakEvenHours: breakEven,
    salaryKnown,
    baseOvertimeHoursPerWeek,
    cautions,
    tips,
  };
}
