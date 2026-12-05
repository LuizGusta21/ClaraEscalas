import { addDays, mondayOf, todayCivil } from "./dates";
import type { RestAvoid } from "./restPlan";
import { engineIndex, getHolidays, getWeek } from "./engine";
import type { EngineIndex } from "./engine";
import { liquidMinutes } from "./hours";
import { costSettings } from "./overtime";
import { earliestRuleChangeDate } from "./mutations";
import {
  dayShiftsOf,
  effectivePlan,
  employeesForWeek,
  isWeeklyModel,
  modelForWeek,
  rotationSequence,
  shiftForWeekday,
} from "./rotation";
import { sundayRuleWeeks } from "./sundayRules";
import {
  dayKind,
  holidayEveDates,
  peopleFor,
  type DayKind,
  type DemandProfile,
} from "./demandProfile";
import { ANALYSIS_WEEKS, rotationAsPlan } from "./fitPlan";
import type { FitInput, FitPerson, RebalanceResult } from "./profileFit";
import type { AppData, RuleChange, Week } from "./types";

/**
 * Bridges between saved data and the movement profile: builds the small input
 * the background analysis needs, reads real weeks (absences, calls, holidays)
 * against the profile, and turns an accepted suggestion into a rule change.
 */

/** Last rule and the first Monday a new rule could start. */
export function suggestionStart(
  data: AppData,
  today = todayCivil(),
): { lastRule: string; start: string } {
  const lastRule = data.modelVersions
    .map((version) => version.effectiveFrom)
    .sort()
    .at(-1)!;
  const start = [earliestRuleChangeDate(data, today), addDays(lastRule, 7)]
    .sort()
    .at(-1)!;
  return { lastRule, start };
}

/** Preferences in force on a Monday (same choice as the engine). */
function preferencesAt(data: AppData, monday: string) {
  const versions = data.settings.availabilityVersions;
  const rows = versions
    ? [...versions]
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
        .find((version) => version.effectiveFrom <= monday)?.preferences
    : monday >= (data.settings.planningEffectiveFrom ?? "0000-01-01")
      ? data.settings.planning?.preferences
      : undefined;
  return rows ?? [];
}

/** Recurring unavailability in force on a Monday. */
export function unavailableAt(data: AppData, monday: string) {
  return new Map(
    preferencesAt(data, monday).map((row) => [
      row.employeeId,
      [...row.unavailableDays],
    ]),
  );
}

/** Unavailable and preferred days off of each rotation position. */
export function restAvoidAt(
  data: AppData,
  monday: string,
  positions: Record<string, number>,
): (RestAvoid | undefined)[] {
  const avoid: (RestAvoid | undefined)[] = Array.from(
    { length: Object.keys(positions).length },
    () => undefined,
  );
  const unavailable = unavailableAt(data, monday);
  // Preferences are not versioned: the ones saved now apply.
  const preferred = new Map(
    (data.settings.planning?.preferences ?? []).map((row) => [
      row.employeeId,
      row.preferredOffDays,
    ]),
  );
  for (const [employeeId, position] of Object.entries(positions)) {
    const cannot = unavailable.get(employeeId);
    const rather = preferred.get(employeeId);
    if (cannot?.length || rather?.length)
      avoid[position] = {
        unavailableDays: cannot ?? [],
        preferredOffDays: [...(rather ?? [])],
      };
  }
  return avoid;
}

/** Holidays of the years a period touches: closed, open and their eves. */
export function holidayDays(
  data: AppData,
  first: string,
  last: string,
): { closed: string[]; open: string[]; eves: Set<string> } {
  const years: number[] = [];
  for (
    let year = Number(first.slice(0, 4));
    year <= Number(last.slice(0, 4)) + 1;
    year++
  )
    years.push(year);
  const holidays = years.flatMap((year) => getHolidays(data, year));
  return {
    closed: holidays
      .filter((holiday) => holiday.operation === "closed")
      .map((holiday) => holiday.date),
    open: holidays
      .filter((holiday) => holiday.operation !== "closed")
      .map((holiday) => holiday.date),
    eves: holidayEveDates(holidays),
  };
}

/**
 * Input of the background analysis: the rule in force from the first Monday a
 * change could start, its team and limits, the profile and the holidays of
 * the next 52 weeks. Null without a profile.
 */
export function fitInputFor(
  data: AppData,
  today = todayCivil(),
): FitInput | null {
  const profile = data.settings.demandProfile;
  if (!profile) return null;
  const { lastRule, start } = suggestionStart(data, today);
  const version = modelForWeek(data, lastRule);
  const team = employeesForWeek(data, lastRule);
  const count = team.length;
  const plan = isWeeklyModel(version.mode)
    ? effectivePlan(version)!
    : rotationAsPlan(rotationSequence(version.mode, count));
  const unavailable = unavailableAt(data, start);
  const preferred = new Map(
    (data.settings.planning?.preferences ?? []).map((row) => [
      row.employeeId,
      [...row.preferredOffDays],
    ]),
  );
  const contract = data.settings.contractWeeklyHours;
  const people: FitPerson[] = Array.from({ length: count }, () => ({
    id: "",
    name: "",
    unavailable: [],
    preferred: [],
  }));
  for (const employee of team) {
    const hours = employee.maxWeeklyHours ?? contract;
    people[version.startingPositions[employee.id]] = {
      id: employee.id,
      name: employee.name,
      ...(hours !== undefined
        ? { weeklyLimitMinutes: Math.round(hours * 60) }
        : {}),
      unavailable: unavailable.get(employee.id) ?? [],
      preferred: preferred.get(employee.id) ?? [],
    };
  }
  const end = addDays(start, ANALYSIS_WEEKS * 7 - 1);
  const holidays = holidayDays(data, start, end);
  return {
    profile: structuredClone(profile),
    start,
    weeks: ANALYSIS_WEEKS,
    anchorMonday: version.anchorMonday,
    mode: version.mode,
    plan: structuredClone(plan),
    people,
    shiftMinutes: Array.from({ length: 7 }, (_, weekday) =>
      plan.openDays.includes(weekday)
        ? liquidMinutes(shiftForWeekday(version, weekday))
        : 0,
    ),
    coverage: [...version.coverage],
    sundayRule: sundayRuleWeeks(data.settings),
    ...(data.settings.dailyHoursLimit !== undefined
      ? { dailyLimitMinutes: Math.round(data.settings.dailyHoursLimit * 60) }
      : {}),
    ...(contract !== undefined
      ? { defaultWeeklyLimitMinutes: Math.round(contract * 60) }
      : {}),
    costs: costSettings(data.settings),
    closedDates: holidays.closed,
    holidayDates: holidays.open,
    eveDates: [...holidays.eves],
  };
}

/** The accepted suggestion as a rule that starts on `effectiveFrom`. */
export function rebalanceRuleChange(
  data: AppData,
  rebalance: RebalanceResult,
  effectiveFrom: string,
): RuleChange {
  const { lastRule } = suggestionStart(data);
  const version = modelForWeek(data, lastRule);
  return {
    mode: rebalance.mode,
    effectiveFrom,
    anchorMonday: version.anchorMonday,
    dayShifts: dayShiftsOf(version),
    coverage: [...rebalance.coverage],
    restPlan: structuredClone(rebalance.plan),
  };
}

export interface DayNeed {
  date: string;
  weekday: number;
  label: string;
  kind: DayKind;
  need: number;
  working: number;
  minimum: number;
}

/** Open days of a real week against the profile. */
export function weekNeeds(
  week: Week,
  profile: DemandProfile,
  eves: ReadonlySet<string>,
): DayNeed[] {
  return week.days
    .filter((day) => !day.closed)
    .map((day) => {
      const kind = dayKind(profile, day.date, eves.has(day.date));
      return {
        date: day.date,
        weekday: day.weekday,
        label: day.label,
        kind,
        need: peopleFor(profile, kind),
        working: day.working.length,
        minimum: day.minimum,
      };
    });
}

export interface WeekReinforcement {
  monday: string;
  days: DayNeed[];
  /** Person-days the profile asks for beyond who works. */
  missing: number;
  /** Days with fewer people than the profile asks for. */
  gaps: DayNeed[];
}

/**
 * Weeks from `fromMonday` as the team sees them (published versions,
 * absences, holidays, swaps and calls included) read against the profile.
 * Gaps only count from `today` on: a past day cannot be reinforced. Shares
 * one engine index for all weeks.
 */
export function upcomingNeeds(
  data: AppData,
  profile: DemandProfile,
  fromMonday: string,
  weeks = 8,
  index: EngineIndex = engineIndex(data),
  today = todayCivil(),
): WeekReinforcement[] {
  const holidays = holidayDays(
    data,
    fromMonday,
    addDays(fromMonday, weeks * 7),
  );
  return Array.from({ length: weeks }, (_, offset) => {
    const monday = addDays(fromMonday, offset * 7);
    const days = weekNeeds(
      getWeek(data, monday, index),
      profile,
      holidays.eves,
    );
    const gaps = days.filter(
      (day) => day.date >= today && day.working < day.need,
    );
    return {
      monday,
      days,
      gaps,
      missing: gaps.reduce((sum, day) => sum + day.need - day.working, 0),
    };
  });
}

export interface VacationAdvice {
  calmMonths: number[];
  busyMonths: number[];
  /** Vacations of the next 12 months that touch a busier month. */
  conflicts: { name: string; start: string; end: string; months: number[] }[];
}
/** Calmer months are better for vacations; vacations in busier months show up. */
export function vacationAdvice(
  data: AppData,
  profile: DemandProfile,
  today = todayCivil(),
): VacationAdvice {
  const calmMonths = profile.months.flatMap((level, month) =>
    level < 0 ? [month] : [],
  );
  const busyMonths = profile.months.flatMap((level, month) =>
    level > 0 ? [month] : [],
  );
  const horizon = addDays(today, 365);
  const conflicts = data.events.flatMap((event) => {
    if (
      event.kind !== "absence" ||
      event.category !== "Férias" ||
      event.reversedBy ||
      event.end < today ||
      event.start > horizon
    )
      return [];
    const months = new Set<number>();
    for (
      let date = event.start > today ? event.start : today;
      date <= event.end && date <= horizon;
      date = addDays(date, 1)
    ) {
      const month = Number(date.slice(5, 7)) - 1;
      if (profile.months[month] > 0) months.add(month);
    }
    if (!months.size) return [];
    const person = data.employees.find(
      (employee) => employee.id === event.employeeId,
    );
    return [
      {
        name: person?.name ?? "Uma pessoa",
        start: event.start,
        end: event.end,
        months: [...months].sort((a, b) => a - b),
      },
    ];
  });
  return { calmMonths, busyMonths, conflicts };
}

/** The Monday of today's week (the first week the suggestions look at). */
export const thisMonday = (today = todayCivil()) => mondayOf(today);
