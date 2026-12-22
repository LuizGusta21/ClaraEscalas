/**
 * Hours scheduled against contracted hours, per week and per month. Management
 * information only: it never enters the team report or snapshots.
 */
import { addDays } from "./dates";
import { engineIndex, getWeek } from "./engine";
import type { AppData, Week } from "./types";

export type ShortReason =
  "day-off" | "extra-rest" | "absence" | "holiday" | "short-shift";
export interface PersonHours {
  id: string;
  name: string;
  minutes: number;
  /** Minutes of the weeks that have a limit: what compares with it. */
  comparableMinutes: number;
  /** Contracted minutes; null when the person has no weekly limit. */
  limitMinutes: number | null;
  unusedMinutes: number;
  excessMinutes: number;
  reasons: ShortReason[];
}
export interface HoursSummary {
  /**
   * The weekly hours are a ceiling, not a debt (schedules composed from the
   * need of each day, 2.15): working less is what the manager asked for, so
   * nothing counts as unused.
   */
  ceiling: boolean;
  /** Everyone. */
  scheduledMinutes: number;
  /** Only people with a weekly limit: what compares with the contracted. */
  comparableMinutes: number;
  /** null: nobody has a weekly limit. */
  contractedMinutes: number | null;
  unusedMinutes: number;
  excessMinutes: number;
  withoutLimit: number;
  people: PersonHours[];
}
export interface MonthHours {
  weeks: { monday: string; projection: boolean; summary: HoursSummary }[];
  /** Weeks before the schedule starts are left out. */
  total: HoursSummary;
}

function reasonsOf(week: Week, id: string): ShortReason[] {
  const reasons: ShortReason[] = [];
  const rhythm = week.restRhythm;
  if (week.days.some((day) => day.dayOff?.includes(id)))
    reasons.push("day-off");
  if (rhythm) {
    const rests = week.days.filter(
      (day) =>
        rhythm.openDays.includes(day.weekday) &&
        !day.closed &&
        day.off.includes(id) &&
        !day.dayOff?.includes(id),
    ).length;
    if (rests > rhythm.openDays.length - rhythm.workDays)
      reasons.push("extra-rest");
  }
  if (week.days.some((day) => !day.closed && day.unavailable.includes(id)))
    reasons.push("absence");
  // A holiday only explains the gap when it took a work day away: not when it
  // fell on a rest day and the person still works the whole rhythm.
  const worked = week.days.filter((day) => day.working.includes(id)).length;
  if (
    week.days.some((day) => day.closed && day.holiday) &&
    (!rhythm || worked < rhythm.workDays)
  )
    reasons.push("holiday");
  return reasons.length ? reasons : ["short-shift"];
}

function summaryOf(people: PersonHours[], ceiling: boolean): HoursSummary {
  const sum = (pick: (person: PersonHours) => number) =>
    people.reduce((total, person) => total + pick(person), 0);
  const limited = people.filter((person) => person.limitMinutes !== null);
  return {
    ceiling,
    scheduledMinutes: sum((person) => person.minutes),
    comparableMinutes: sum((person) => person.comparableMinutes),
    contractedMinutes: limited.length
      ? sum((person) => person.limitMinutes ?? 0)
      : null,
    unusedMinutes: sum((person) => person.unusedMinutes),
    excessMinutes: sum((person) => person.excessMinutes),
    withoutLimit: people.length - limited.length,
    people,
  };
}

/** `only` limits the summary to those people (a team filter). */
export function weekHoursSummary(
  week: Week,
  only?: ReadonlySet<string>,
): HoursSummary {
  const people = week.employees.filter((e) => !only || only.has(e.id));
  const ceiling = Boolean(week.restRhythm?.composed);
  return summaryOf(
    people.map((employee) => {
      const minutes = week.minutes[employee.id] ?? 0;
      const limit = week.weeklyLimits?.[employee.id];
      const limitMinutes = limit ? Math.round(limit * 60) : null;
      const unused =
        limitMinutes === null || ceiling
          ? 0
          : Math.max(0, limitMinutes - minutes);
      return {
        id: employee.id,
        name: employee.name,
        minutes,
        comparableMinutes: limitMinutes === null ? 0 : minutes,
        limitMinutes,
        unusedMinutes: unused,
        excessMinutes:
          limitMinutes === null ? 0 : Math.max(0, minutes - limitMinutes),
        reasons: unused > 0 ? reasonsOf(week, employee.id) : [],
      };
    }),
    ceiling,
  );
}

/** Mondays that fall inside a month written as "2026-12". */
export function monthMondays(month: string): string[] {
  const first = `${month}-01`;
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const mondays: string[] = [];
  for (
    let monday = addDays(first, (7 - weekday) % 7);
    monday.startsWith(month);
    monday = addDays(monday, 7)
  )
    mondays.push(monday);
  return mondays;
}

export function monthHoursSummary(
  data: AppData,
  month: string,
  only?: ReadonlySet<string>,
): MonthHours {
  const index = engineIndex(data);
  const start = data.modelVersions
    .map((version) => version.effectiveFrom)
    .sort()[0];
  const weeks = monthMondays(month).map((monday) => ({
    monday,
    projection: monday < start,
    summary: weekHoursSummary(getWeek(data, monday, index), only),
  }));
  const people = new Map<string, PersonHours>();
  for (const week of weeks) {
    if (week.projection) continue;
    for (const person of week.summary.people) {
      const known = people.get(person.id);
      if (!known) {
        people.set(person.id, { ...person, reasons: [...person.reasons] });
        continue;
      }
      known.name = person.name;
      known.minutes += person.minutes;
      known.comparableMinutes += person.comparableMinutes;
      if (person.limitMinutes !== null)
        known.limitMinutes = (known.limitMinutes ?? 0) + person.limitMinutes;
      known.unusedMinutes += person.unusedMinutes;
      known.excessMinutes += person.excessMinutes;
      known.reasons = [...new Set([...known.reasons, ...person.reasons])];
    }
  }
  const counted = weeks.filter((week) => !week.projection);
  return {
    weeks,
    total: summaryOf(
      [...people.values()],
      counted.length > 0 && counted.every((week) => week.summary.ceiling),
    ),
  };
}

/**
 * Paid hours the schedule itself leaves unused (extra rest or short shifts),
 * worth looking at before hiring. One-off reasons (absence, holiday, day off)
 * are not capacity the manager can count on.
 */
export function idleHoursBeforeHiring(
  week: Week,
): { minutes: number; names: string[] } | null {
  const idle: { minutes: number; name: string }[] = [];
  for (const employee of week.employees) {
    const limit = week.weeklyLimits?.[employee.id];
    if (!limit) continue;
    const limitMinutes = Math.round(limit * 60);
    const unused = Math.max(0, limitMinutes - (week.minutes[employee.id] ?? 0));
    if (unused <= 0) continue;
    const reasons = reasonsOf(week, employee.id);
    if (reasons.every((r) => r === "extra-rest" || r === "short-shift"))
      idle.push({ minutes: unused, name: employee.name });
  }
  return idle.length
    ? {
        minutes: idle.reduce((sum, person) => sum + person.minutes, 0),
        names: idle.map((person) => person.name),
      }
    : null;
}
