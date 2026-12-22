/**
 * Lunch and rest of each person, for the whole team at once (CLARA 2.13).
 *
 * One screen shows everyone's lunch, lets the manager change it or ask the
 * Clara to stagger it, and saves everything in one step. Lunch times are kept
 * as person routines (dated, append-only, see personRoutines.ts), so weeks
 * already published never change and agreed overtime is kept as it is.
 *
 * Everything here is read-only except `applyLunchDraft`, which returns a new
 * AppData (a copy); nothing here writes to the database.
 */
import { todayCivil } from "./dates";
import { getWeek } from "./engine";
import { dayMap, type MapGap } from "./dayMap";
import { turnOfPerson } from "./dayTurns";
import { clockOf, shiftDuration, timeMinutes } from "./hours";
import { legalWeekCheck } from "./laborLaw";
import {
  LUNCH_EDGE_MINUTES,
  lunchFits,
  routineOn,
  validateRoutine,
} from "./personRoutines";
import { requireFutureMonday, standingShiftOn } from "./standingShifts";
import { audit, cloneData } from "./shared";
import type {
  AdjustmentEvent,
  AppData,
  AppSettings,
  ScheduleDay,
  Shift,
  Week,
} from "./types";

export interface Lunch {
  start: string;
  minutes: number;
}
/** The lunch each person should have from a Monday on; null = no fixed time. */
export type LunchDraft = Record<string, Lunch | null>;

/** Lengths offered on screen (the routine accepts 15 minutes to 2 hours). */
export const LUNCH_OPTIONS = [15, 30, 45, 60, 90, 120] as const;
const STEP = 15;

export interface BreakPerson {
  employeeId: string;
  name: string;
  /**
   * Usual hours in the week, before the routine: the person's own hours, or
   * the unit's hours of the day; the most common among the days worked.
   */
  base: Shift;
  /** Weekdays the person works in the week (0 = Monday). */
  weekdays: number[];
  /** Lunch in force on the Monday (routine), or null. */
  saved: Lunch | null;
}

export const sameLunch = (a: Lunch | null, b: Lunch | null): boolean =>
  a === b || Boolean(a && b && a.start === b.start && a.minutes === b.minutes);

const keyOf = (shift: Shift) =>
  `${shift.start}|${shift.end}|${shift.breakMinutes}`;

/** Hours before the routine: the person's own, their turn's or the day's. */
const ownBase = (data: AppData, day: ScheduleDay, employeeId: string): Shift =>
  standingShiftOn(data.settings.standingShifts, employeeId, day.date) ??
  turnOfPerson(day, employeeId)?.shift ??
  day.shift;

/**
 * Everyone who works in the week starting on `monday`, with their usual
 * hours and saved lunch, in the order of the team. People who do not work
 * that week (vacation, all days off) are left out: there is nothing to plan.
 */
export function breakPeople(
  data: AppData,
  monday: string,
  week: Week = getWeek(data, monday),
): BreakPerson[] {
  const result: BreakPerson[] = [];
  for (const employee of week.employees) {
    const counts = new Map<string, { shift: Shift; days: number[] }>();
    for (const day of week.days) {
      if (day.closed || !day.working.includes(employee.id)) continue;
      const base = ownBase(data, day, employee.id);
      const entry = counts.get(keyOf(base));
      if (entry) entry.days.push(day.weekday);
      else counts.set(keyOf(base), { shift: base, days: [day.weekday] });
    }
    if (!counts.size) continue;
    // Most common hours; a tie goes to the hours of the earliest weekday.
    const usual = [...counts.values()].sort(
      (a, b) => b.days.length - a.days.length || a.days[0] - b.days[0],
    )[0];
    const lunch = routineOn(
      data.settings.personRoutines,
      employee.id,
      monday,
    )?.lunch;
    result.push({
      employeeId: employee.id,
      name: employee.name,
      base: usual.shift,
      weekdays: [...counts.values()]
        .flatMap((entry) => entry.days)
        .sort((a, b) => a - b),
      saved: lunch ? { ...lunch } : null,
    });
  }
  return result;
}

/**
 * Lunch starts, every 15 minutes, that fit the hours with this length: at
 * least 1 hour after the entry and ending 1 hour before the exit (the same
 * rule the schedule uses; see lunchFits).
 */
export function lunchStarts(base: Shift, minutes: number): string[] {
  const start = timeMinutes(base.start);
  const last = shiftDuration(base) - LUNCH_EDGE_MINUTES - minutes;
  const list: string[] = [];
  for (
    let offset = Math.ceil((start + LUNCH_EDGE_MINUTES) / STEP) * STEP - start;
    offset <= last;
    offset += STEP
  )
    list.push(clockOf(start + offset));
  return list;
}

/**
 * The start closest to the middle of the hours, for someone who has no fixed
 * lunch yet (keeps the length of the break of the hours, 1 hour at least for
 * a day longer than 6 hours).
 */
export function defaultLunch(base: Shift): Lunch | null {
  const gross = shiftDuration(base);
  const minutes =
    base.breakMinutes >= 15
      ? Math.min(120, base.breakMinutes)
      : gross - 15 > 6 * 60
        ? 60
        : 15;
  const starts = lunchStarts(base, minutes);
  if (!starts.length) return null;
  const middle = timeMinutes(base.start) + (gross - minutes) / 2;
  const distance = (clock: string) => {
    const offset = (timeMinutes(clock) - timeMinutes(base.start) + 1440) % 1440;
    return Math.abs(timeMinutes(base.start) + offset - middle);
  };
  const best = [...starts].sort((a, b) => distance(a) - distance(b))[0];
  return { start: best, minutes };
}

/**
 * CLT, art. 71: more than 6 hours of work ask for 1 to 2 hours of rest; more
 * than 4 hours, 15 minutes. Information for the manager, never a block (a
 * collective agreement may reduce it).
 */
export function lunchLawNote(base: Shift, minutes: number): string | null {
  const work = shiftDuration(base) - minutes;
  if (work > 6 * 60 && minutes < 60)
    return "Mais de 6 h de trabalho pedem intervalo de 1 a 2 h (CLT, art. 71). Menos que 1 h só com acordo ou convenção coletiva.";
  if (work > 4 * 60 && minutes < 15)
    return "Mais de 4 h de trabalho pedem 15 minutos de intervalo (CLT, art. 71).";
  return null;
}

/**
 * Weekdays the person works on which this lunch does not fit the hours of
 * the day (a short Saturday, for example). On those days the person keeps
 * the usual break of the day, as the schedule does.
 */
export function lunchMisfits(
  data: AppData,
  week: Week,
  employeeId: string,
  lunch: Lunch,
): number[] {
  return week.days
    .filter((day) => !day.closed && day.working.includes(employeeId))
    .filter(
      (day) =>
        !lunchFits(ownBase(data, day, employeeId), lunch),
    )
    .map((day) => day.weekday);
}

/** People whose lunch in the draft differs from the one saved on `from`. */
export function changedLunches(
  data: AppData,
  draft: LunchDraft,
  from: string,
): string[] {
  return Object.entries(draft)
    .filter(
      ([employeeId, lunch]) =>
        !sameLunch(
          routineOn(data.settings.personRoutines, employeeId, from)?.lunch ??
            null,
          lunch,
        ),
    )
    .map(([employeeId]) => employeeId);
}

/**
 * The data with the lunches of the draft from `from` on: one routine row for
 * each person whose lunch changed, keeping the overtime agreed with them, and
 * one line in the history. Returns the same object when nothing changed.
 */
export function applyLunchDraft(
  data: AppData,
  draft: LunchDraft,
  from: string,
  today = todayCivil(),
): AppData {
  requireFutureMonday(from, today);
  const changed = changedLunches(data, draft, from);
  if (!changed.length) return data;
  const next = cloneData(data);
  const rows = (next.settings.personRoutines ??= []);
  const parts: string[] = [];
  for (const employeeId of changed) {
    const person = next.employees.find(
      (employee) => employee.id === employeeId,
    );
    if (!person) throw new Error("Selecione uma pessoa da equipe.");
    const lunch = draft[employeeId];
    const overtime = routineOn(rows, employeeId, from)?.overtime;
    const routine = {
      ...(lunch ? { lunch: { ...lunch } } : {}),
      ...(overtime
        ? { overtime: { ...overtime, weekdays: [...overtime.weekdays] } }
        : {}),
    };
    validateRoutine(routine);
    rows.push({ employeeId, effectiveFrom: from, ...routine });
    parts.push(
      `${person.name} ${lunch ? `às ${lunch.start} (${lunch.minutes} min)` : "sem horário fixo"}`,
    );
  }
  audit(
    next,
    "person_routine",
    `Almoços a partir de ${from.split("-").reverse().join("/")}: ${parts.join("; ")}.`,
    undefined,
    {
      effectiveFrom: from,
      lunches: Object.fromEntries(
        changed.map((employeeId) => [employeeId, draft[employeeId]]),
      ),
    },
  );
  return next;
}

/**
 * People whose regular week newly exceeds (or further exceeds) the legal
 * weekly limit after a lunch change (e.g. shortening lunch from 60 to 30 min).
 */
export function lunchOverHours(
  before: Week,
  after: Week,
  settings: AppSettings,
  events: AdjustmentEvent[] = [],
): {
  employeeId: string;
  name: string;
  regularMinutes: number;
  weeklyHours: number;
}[] {
  const prevCheck = legalWeekCheck(before, settings, events);
  const nextCheck = legalWeekCheck(after, settings, events);
  const prevOver = new Map(
    prevCheck.people.map((person) => [person.employeeId, person.overMinutes]),
  );
  return nextCheck.overHours
    .filter(
      (person) => person.overMinutes > (prevOver.get(person.employeeId) ?? 0),
    )
    .map((person) => ({
      employeeId: person.employeeId,
      name: person.name,
      regularMinutes: person.regularMinutes,
      weeklyHours: nextCheck.weeklyHours,
    }));
}

export interface LunchMoment extends MapGap {
  date: string;
  weekday: number;
}
export interface BreakCoverage {
  /**
   * Moments below the day's need because lunches are together, which a
   * better spread avoids: more people at lunch than there are to spare, or,
   * on a day with nobody to spare, two or more at once.
   */
  short: LunchMoment[];
  /**
   * Moments one person below the need on a day whose team is the need itself
   * (nobody to spare), with a single person at lunch: no spread avoids them.
   */
  unavoidable: LunchMoment[];
  /**
   * Fewest people at work while someone is at lunch, against the need at
   * that moment (the tightest open day of the week); null with no lunch time.
   */
  worst: LunchMoment | null;
  /** Moments with two or more people at lunch together. */
  together: number;
  /** People with a break of the hours but no time (counted as present). */
  unplaced: string[];
}

/**
 * How lunches leave the team, day by day, against the minimum of each day
 * (the need of the day map). Only moments with someone at lunch count: a day
 * short of people for other reasons has its own alert in the week.
 */
export function breakCoverage(
  week: Week,
  previous?: ScheduleDay,
): BreakCoverage {
  const short: LunchMoment[] = [];
  const unavoidable: LunchMoment[] = [];
  let worst: LunchMoment | null = null;
  let together = 0;
  const unplaced = new Set<string>();
  week.days.forEach((day, index) => {
    if (day.closed || !day.working.length) return;
    const map = dayMap(
      week,
      day.date,
      index === 0 && previous ? { previous } : {},
    );
    for (const name of map.unplacedBreaks) unplaced.add(name);
    together += map.lunchOverlaps.length;
    // Only moments the lunch causes: below the need for other reasons, the
    // week has its own alert.
    for (const gap of map.gaps) {
      if (!gap.atLunch.length) continue;
      const spare = gap.present + gap.atLunch.length - gap.needed;
      if (spare < 0) continue;
      const moment = { ...gap, date: day.date, weekday: day.weekday };
      // With people to spare, more at lunch than the spare; with nobody to
      // spare, more than one at a time. One alone then is unavoidable.
      if (gap.atLunch.length > Math.max(spare, 1)) short.push(moment);
      else unavoidable.push(moment);
    }
    for (const step of map.steps) {
      if (!step.atLunch.length || step.needed <= 0) continue;
      if (
        !worst ||
        step.present - step.needed < worst.present - worst.needed ||
        (step.present - step.needed === worst.present - worst.needed &&
          step.present < worst.present)
      )
        worst = {
          start: step.start,
          end: step.start + STEP,
          present: step.present,
          needed: step.needed,
          atLunch: step.atLunch,
          date: day.date,
          weekday: day.weekday,
        };
    }
  });
  return { short, unavoidable, worst, together, unplaced: [...unplaced] };
}
