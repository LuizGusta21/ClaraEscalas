/**
 * A saved schedule read back as answers (CLARA 2.15): what the settings edit,
 * since when a change may hold and what the plan needs to know. It never
 * composes anything, so the opening screens may use it; saving a change is in
 * ruleChanges.ts.
 */
import { addDays, civilDateOf, mondayOf, todayCivil } from "./dates";
import { getWeek } from "./engine";
import { routineOn } from "./personRoutines";
import { unavailableAt } from "./profileInsights";
import {
  effectivePlan,
  employeesForWeek,
  modelForWeek,
  weeklyLimitFor,
} from "./rotation";
import { closedMaskOf, daysOfMask, maskOf } from "./restPlan";
import { weekdayPriority } from "./segments";
import { sundayRuleWeeks } from "./sundayRules";
import { briefFromVersion } from "./teamBrief";
import type { Composition } from "./composer";
import type { PlanContext } from "./teamPlan";
import type {
  AppData,
  ModelVersion,
  PersonRule,
  RestRhythm,
  TeamBrief,
} from "./types";

/** What the manager edits: the answers and the rhythm of the days off. */
export interface ScheduleDraft {
  brief: TeamBrief;
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays?: number[];
}
export interface ScheduleMember {
  id: string;
  name: string;
  maxWeeklyHours?: number;
  lunch?: { start: string; minutes: number };
}
/** The rule that ends the list: in force, or already scheduled. */
export const lastVersion = (data: AppData): ModelVersion =>
  [...data.modelVersions]
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    .at(-1)!;

/** The team did not get this week yet and nobody adjusted a day of it. */
export function weekUntouched(data: AppData, monday: string): boolean {
  const sunday = addDays(monday, 6);
  const inside = (date: string) => date >= monday && date <= sunday;
  return (
    !data.publications.some((entry) => entry.weekMonday === monday) &&
    !data.events.some(
      (event) =>
        !event.reversedBy &&
        (event.kind === "swap"
          ? event.steps.some((step) => step.monday === monday)
          : event.kind === "absence"
            ? event.start <= sunday && event.end >= monday
            : event.kind === "reversal"
              ? false
              : inside(event.date) ||
                (event.kind === "dayoff" &&
                  event.compensateDate !== undefined &&
                  inside(event.compensateDate))),
    )
  );
}

export interface ChangeStart {
  /** Monday suggested for the change. */
  monday: string;
  /** First Monday it may start: this week, while nobody received it. */
  earliest: string;
  /** Rule adjusted in place when the change starts on the suggested Monday. */
  replaces?: ModelVersion;
}
/**
 * When a change may start. A rule the team never received is adjusted in place
 * while it is still ahead or was made yesterday or today: whoever just signed
 * up and corrects an answer sees it in this week, instead of waiting for the
 * next Monday. Later on this week is only offered, never suggested, because
 * part of it was probably worked already.
 */
export function changeStart(data: AppData, today = todayCivil()): ChangeStart {
  const last = lastVersion(data);
  const from = last.effectiveFrom;
  const thisWeek = mondayOf(today);
  const nextWeek = addDays(thisWeek, 7);
  let earliest = from > thisWeek ? from : thisWeek;
  if (earliest === thisWeek && !weekUntouched(data, thisWeek))
    earliest = nextWeek;
  if (
    earliest === from &&
    data.publications.some((entry) => entry.modelVersionId === last.id)
  )
    earliest = addDays(from, 7);
  const recent = civilDateOf(last.createdAt) >= addDays(today, -1);
  if (earliest === from && (from > thisWeek || recent))
    return { monday: from, earliest, replaces: last };
  return { monday: earliest > nextWeek ? earliest : nextWeek, earliest };
}

/**
 * Rests an earlier schedule agreed with each person: in the fixed rhythm the
 * whole week, in the hybrid one the weekdays (the weekend takes turns).
 */
function agreedRests(version: ModelVersion): Record<string, PersonRule> {
  const plan = effectivePlan(version);
  if (!plan || plan.rhythm === "rotating") return {};
  const turning =
    plan.rhythm === "hybrid" ? maskOf(plan.weekendDays ?? [6]) : 0;
  const free = closedMaskOf(plan.openDays) | turning;
  return Object.fromEntries(
    Object.entries(version.startingPositions).flatMap(([id, position]) => {
      const restDays = daysOfMask(plan.slots[position] & ~free);
      return restDays.length ? [[id, { restDays }]] : [];
    }),
  );
}

/** The answers of a version, ready for the editor. */
export function scheduleDraftOf(version: ModelVersion): ScheduleDraft {
  const plan = effectivePlan(version);
  const people = version.brief ? {} : agreedRests(version);
  return {
    brief: {
      ...briefFromVersion(version),
      ...(Object.keys(people).length ? { people } : {}),
    },
    rhythm: plan?.rhythm ?? "rotating",
    everyWeeks: plan?.everyWeeks ?? 1,
    ...(plan?.weekendDays ? { weekendDays: [...plan.weekendDays] } : {}),
  };
}
/** The team of a week with its own weekly limits, in the order of the places. */
export function membersOf(data: AppData, monday: string): ScheduleMember[] {
  const version = modelForWeek(data, monday);
  return employeesForWeek(data, monday).map(({ id, name, maxWeeklyHours }) => {
    const limit =
      version.weeklyLimits && Object.hasOwn(version.weeklyLimits, id)
        ? (version.weeklyLimits[id] ?? undefined)
        : maxWeeklyHours;
    const lunch = routineOn(data.settings.personRoutines, id, monday)?.lunch;
    return {
      id,
      name,
      ...(limit !== undefined ? { maxWeeklyHours: limit } : {}),
      ...(lunch ? { lunch: { ...lunch } } : {}),
    };
  });
}

/** Last weekday each person rested in the week before `monday`. */
function lastRestsBefore(
  data: AppData,
  people: readonly Pick<ScheduleMember, "id">[],
  monday: string,
): (number | undefined)[] | undefined {
  const prior = addDays(monday, -7);
  if (!data.modelVersions.some((entry) => entry.effectiveFrom <= prior))
    return undefined;
  const week = getWeek(data, prior);
  const known = new Set(week.employees.map((employee) => employee.id));
  return people.map(({ id }) => {
    if (!known.has(id)) return undefined;
    for (let day = 6; day >= 0; day--)
      if (!week.days[day].working.includes(id)) return day;
    return undefined;
  });
}

/** Everything the plan needs besides the answers, read from the saved data. */
export function planContextFor(
  data: AppData,
  change: Pick<ScheduleDraft, "rhythm" | "everyWeeks" | "weekendDays"> & {
    people: readonly ScheduleMember[];
    contractWeeklyHours?: number | null;
  },
  monday: string,
): PlanContext {
  const { settings } = data;
  const unavailable = unavailableAt(data, monday);
  const preferred = new Map(
    (settings.planning?.preferences ?? []).map((row) => [
      row.employeeId,
      row.preferredOffDays,
    ]),
  );
  const priority = weekdayPriority(
    settings.demandProfile,
    settings.businessSegment,
  );
  const lastRests = lastRestsBefore(data, change.people, monday);
  const contractHours = Object.hasOwn(change, "contractWeeklyHours")
    ? (change.contractWeeklyHours ?? undefined)
    : weeklyLimitFor(data, modelForWeek(data, monday));
  return {
    members: change.people.map((person) => ({
      id: person.id,
      name: person.name,
      ...(person.maxWeeklyHours !== undefined
        ? { maxWeeklyHours: person.maxWeeklyHours }
        : {}),
      ...(person.lunch ? { lunch: { ...person.lunch } } : {}),
      ...(unavailable.get(person.id)?.length
        ? { unavailableDays: unavailable.get(person.id) }
        : {}),
      ...(preferred.get(person.id)?.length
        ? { preferredOffDays: preferred.get(person.id) }
        : {}),
    })),
    startDate: monday,
    ...(contractHours !== undefined ? { weeklyHours: contractHours } : {}),
    rhythm: change.rhythm,
    everyWeeks: change.everyWeeks,
    ...(change.weekendDays ? { weekendDays: change.weekendDays } : {}),
    sundayWeeks: sundayRuleWeeks(settings),
    ...(priority ? { priority } : {}),
    ...(lastRests ? { lastRests } : {}),
  };
}

/**
 * The question that reads a saved schedule back, with its own table instead of
 * a new one. Null for the schedules from before the answers existed.
 */
export function savedPlanOf(
  data: AppData,
  version: ModelVersion,
  asOf = version.effectiveFrom,
): { brief: TeamBrief; context: PlanContext; saved: Composition } | null {
  const table = version.restPlan?.table;
  if (!version.brief || !table) return null;
  const { turnTable } = version.restPlan!;
  const context = planContextFor(
    data,
    {
      ...scheduleDraftOf(version),
      people: membersOf(data, asOf),
    },
    asOf,
  );
  delete context.lastRests;
  return {
    brief: version.brief,
    context,
    saved: { table, ...(turnTable ? { turnTable } : {}) },
  };
}
