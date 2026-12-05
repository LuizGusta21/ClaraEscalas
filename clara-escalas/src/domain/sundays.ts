import { addDays } from "./dates";
import { engineIndex, getWeek, type EngineIndex } from "./engine";
import { sundayRuleWeeks } from "./sundayRules";
import type { AppData, Employee, Week } from "./types";

export * from "./sundayRules";

export interface SundayPerson {
  employee: Employee;
  /** Works on this week's Sunday. */
  works: boolean;
  /** Sundays worked in a row up to this one (0 when this Sunday is free). */
  streak: number;
  /** True when the earliest known week was reached while counting. */
  streakFromStart: boolean;
  /** Latest Sunday without work before this one, within the lookback. */
  lastFree?: string;
  /** Next Sunday without work after this one, within the horizon. */
  nextFree?: string;
  /** First Sunday, from this one on, on which the run reaches the rule. */
  breach?: string;
  /** Sundays in a row on the breach date. */
  breachRun?: number;
}
export interface SundayOverview {
  date: string;
  open: boolean;
  rule: number;
  people: SundayPerson[];
}

const sundayOf = (monday: string) => addDays(monday, 6);
const worksOnSunday = (week: Week, id: string) =>
  !week.days[6].closed && week.days[6].working.includes(id);

/**
 * Sunday picture of one week: who works, how many Sundays in a row, the last
 * and next free Sunday, and when the rule would be broken. Weeks before the
 * first schedule rule, or without the person in the team, stop the count
 * backwards. The week asked for and the weeks after it are always read: a
 * week before the first rule is the projection the week screen shows.
 */
export function sundayOverview(
  data: AppData,
  monday: string,
  options: { index?: EngineIndex; lookback?: number; horizon?: number } = {},
): SundayOverview {
  const index = options.index ?? engineIndex(data);
  const lookback = options.lookback ?? 12;
  const horizon = options.horizon ?? 12;
  const rule = sundayRuleWeeks(data.settings);
  const firstMonday = data.modelVersions
    .map((version) => version.effectiveFrom)
    .sort()[0];
  const weeks = new Map<number, Week | null>();
  const weekAt = (offset: number): Week | null => {
    if (weeks.has(offset)) return weeks.get(offset)!;
    const target = addDays(monday, offset * 7);
    let week: Week | null = null;
    if (offset >= 0 || !firstMonday || target >= firstMonday)
      try {
        week = getWeek(data, target, index);
      } catch {
        week = null;
      }
    weeks.set(offset, week);
    return week;
  };
  const current = weekAt(0);
  if (!current)
    return { date: sundayOf(monday), open: false, rule, people: [] };
  const inTeam = (week: Week | null, id: string) =>
    Boolean(week?.employees.some((employee) => employee.id === id));
  const people = current.employees.map((employee): SundayPerson => {
    const id = employee.id;
    const works = worksOnSunday(current, id);
    let streak = works ? 1 : 0;
    let streakFromStart = false;
    let lastFree: string | undefined;
    for (let step = 1; step <= lookback; step++) {
      const week = weekAt(-step);
      if (!inTeam(week, id)) {
        if (works && !lastFree) streakFromStart = true;
        break;
      }
      if (worksOnSunday(week!, id)) {
        if (!lastFree && works) streak++;
      } else {
        lastFree = sundayOf(week!.monday);
        break;
      }
    }
    let nextFree: string | undefined;
    let breach: string | undefined;
    let breachRun: number | undefined;
    if (rule > 0 && streak >= rule) {
      breach = sundayOf(current.monday);
      breachRun = streak;
    }
    let run = streak;
    for (let step = 1; step <= horizon; step++) {
      const week = weekAt(step);
      if (!inTeam(week, id)) break;
      if (!worksOnSunday(week!, id)) {
        nextFree = sundayOf(week!.monday);
        break;
      }
      run++;
      if (rule > 0 && !breach && run >= rule) {
        breach = sundayOf(week!.monday);
        breachRun = run;
      }
    }
    return {
      employee,
      works,
      streak,
      streakFromStart,
      ...(lastFree ? { lastFree } : {}),
      ...(nextFree ? { nextFree } : {}),
      ...(breach ? { breach, breachRun } : {}),
    };
  });
  return {
    date: sundayOf(current.monday),
    open: !current.days[6].closed,
    rule,
    people,
  };
}
