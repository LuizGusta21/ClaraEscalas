/**
 * The day hour by hour (CLARA 2.12): who is at work at each moment, who is at
 * lunch, planned overtime, night shifts from the day before, and the moments
 * with fewer people than the business needs.
 *
 * Need at each moment: the day's minimum ("people at the same time") during
 * the day's hours; in a day with turns (2.15), what the turn at that moment
 * needs. Only when the manager asks for it, the periods of the
 * "Planejar equipe" study (people together per period) are used instead; the
 * study stays a study and is never copied into the schedule. A break without a
 * time counts as present (its position is unknown), and the screen says so: a
 * gap found is real; no gap found with unplaced breaks is not a guarantee.
 *
 * Read-only: nothing here changes the schedule. Suggested lunch times become
 * person routines only after the manager confirms.
 */
import { breakOffset, clockOf, shiftDuration, timeMinutes } from "./hours";
import { lunchFits, LUNCH_EDGE_MINUTES } from "./personRoutines";
import { neededAt, turnGroups } from "./dayTurns";
import { shiftOfPerson } from "./engine";
import type { StaffingInput } from "./staffing";
import type { ScheduleDay, Shift, Week } from "./types";

export const STEP = 15;
export type SpanKind = "work" | "lunch" | "overtime";
export interface MapSpan {
  /** Minutes from 00:00 of the day; night shifts go past 1440. */
  start: number;
  end: number;
  kind: SpanKind;
}
export interface MapRow {
  employeeId: string;
  name: string;
  shift: Shift;
  spans: MapSpan[];
  /** The break has a length but no time (counted as present). */
  breakUnplaced: boolean;
  /** Night shift that began the day before. */
  fromPreviousDay: boolean;
}
export interface MapStep {
  start: number;
  present: number;
  needed: number;
  atLunch: string[];
}
export interface MapGap {
  start: number;
  end: number;
  present: number;
  needed: number;
  atLunch: string[];
}
export interface DayMap {
  date: string;
  weekday: number;
  closed: boolean;
  /** Where the need comes from. */
  needSource: "periods" | "minimum";
  axis: { start: number; end: number };
  rows: MapRow[];
  steps: MapStep[];
  gaps: MapGap[];
  lunchOverlaps: { start: number; end: number; names: string[] }[];
  unplacedBreaks: string[];
  /** Lowest presence where people are needed (null: no need that day). */
  lowest: { present: number; needed: number } | null;
}

/** Spans of a shift starting at `offset` minutes (0 = this day's 00:00). */
export function shiftSpans(shift: Shift, offset = 0): MapSpan[] {
  const start = offset + timeMinutes(shift.start);
  const end = start + shiftDuration(shift);
  const overtime = shift.overtimeMinutes ?? 0;
  const base: MapSpan[] =
    overtime && shift.overtimeAt === "start"
      ? [
          { start, end: start + overtime, kind: "overtime" },
          { start: start + overtime, end, kind: "work" },
        ]
      : overtime
        ? [
            { start, end: end - overtime, kind: "work" },
            { start: end - overtime, end, kind: "overtime" },
          ]
        : [{ start, end, kind: "work" }];
  const breakAt = breakOffset(shift);
  if (breakAt === undefined || shift.breakMinutes <= 0)
    return base.filter((span) => span.end > span.start);
  const lunchStart = start + breakAt;
  const lunchEnd = lunchStart + shift.breakMinutes;
  const spans: MapSpan[] = [];
  for (const span of base) {
    if (span.end <= lunchStart || span.start >= lunchEnd) {
      spans.push(span);
      continue;
    }
    if (span.start < lunchStart)
      spans.push({ start: span.start, end: lunchStart, kind: span.kind });
    if (span.end > lunchEnd)
      spans.push({ start: lunchEnd, end: span.end, kind: span.kind });
  }
  spans.push({ start: lunchStart, end: lunchEnd, kind: "lunch" });
  return spans
    .filter((span) => span.end > span.start)
    .sort((a, b) => a.start - b.start);
}

/** People needed at each minute of the day, from the planning periods. */
function periodNeed(
  staffing: StaffingInput,
  weekday: number,
): ((minute: number) => number) | null {
  const ranges: { start: number; end: number; posts: number }[] = [];
  const add = (day: number, shift: number) => {
    for (const period of staffing.days.find((entry) => entry.weekday === day)
      ?.periods ?? []) {
      const start = timeMinutes(period.start);
      let end = period.end === "24:00" ? 1440 : timeMinutes(period.end);
      if (end <= start) end += 1440;
      ranges.push({ start: start + shift, end: end + shift, posts: period.posts });
    }
  };
  add(weekday, 0);
  add((weekday + 6) % 7, -1440);
  // No period touches this day: fall back to the day's minimum.
  if (!ranges.some((range) => range.end > 0 && range.start < 1440)) return null;
  return (minute) =>
    ranges
      .filter((range) => range.start <= minute && range.end > minute)
      .reduce((sum, range) => sum + range.posts, 0);
}

/**
 * The map of one day of a computed or published week. `previous` is the day
 * before (from the same or the previous week), for night shifts that cross
 * midnight; without it, Monday shows only its own shifts.
 */
export function dayMap(
  week: Week,
  date: string,
  options: { previous?: ScheduleDay; staffing?: StaffingInput } = {},
): DayMap {
  const index = week.days.findIndex((entry) => entry.date === date);
  if (index < 0) throw new Error("Escolha um dia desta semana.");
  const day = week.days[index];
  const previous = options.previous ?? (index > 0 ? week.days[index - 1] : undefined);
  const names = new Map(week.employees.map((employee) => [employee.id, employee.name]));
  const nameOf = (id: string) => names.get(id) ?? "Pessoa";
  const rows: MapRow[] = [];
  if (!day.closed)
    for (const id of day.working) {
      const shift = shiftOfPerson(day, id);
      rows.push({
        employeeId: id,
        name: nameOf(id),
        shift,
        spans: shiftSpans(shift),
        breakUnplaced: shift.breakMinutes > 0 && shift.breakStart === undefined,
        fromPreviousDay: false,
      });
    }
  if (previous && !previous.closed)
    for (const id of previous.working) {
      const shift = shiftOfPerson(previous, id);
      const spans = shiftSpans(shift, -1440)
        .filter((span) => span.end > 0)
        .map((span) => ({ ...span, start: Math.max(0, span.start) }));
      if (spans.length)
        rows.push({
          employeeId: id,
          name: nameOf(id),
          shift,
          spans,
          breakUnplaced: shift.breakMinutes > 0 && shift.breakStart === undefined,
          fromPreviousDay: true,
        });
    }
  const fromPeriods = options.staffing
    ? periodNeed(options.staffing, day.weekday)
    : null;
  const turns = turnGroups(day);
  const dayStart = Math.min(
    ...turns.map((turn) => timeMinutes(turn.shift.start)),
  );
  const dayEnd = Math.max(
    ...turns.map(
      (turn) => timeMinutes(turn.shift.start) + shiftDuration(turn.shift),
    ),
  );
  const ownNeed = neededAt(day);
  // Any shift of the day before that crosses midnight still needs its people after 00:00.
  const nightNeed = previous && !previous.closed ? neededAt(previous) : null;
  const need = (minute: number) =>
    fromPeriods
      ? day.closed
        ? 0
        : fromPeriods(minute)
      : Math.max(ownNeed(minute), nightNeed?.(minute + 1440) ?? 0);
  const edges = rows.flatMap((row) => row.spans.flatMap((span) => [span.start, span.end]));
  if (!day.closed && !fromPeriods) edges.push(dayStart, dayEnd);
  const floor = (value: number) => Math.floor(value / STEP) * STEP;
  const ceil = (value: number) => Math.ceil(value / STEP) * STEP;
  const axis = edges.length
    ? { start: floor(Math.min(...edges)), end: ceil(Math.max(...edges)) }
    : { start: dayStart, end: dayEnd };
  if (fromPeriods) {
    // Show the periods of need even where nobody is scheduled.
    for (let minute = 0; minute < 1440; minute += STEP)
      if (fromPeriods(minute) > 0) {
        axis.start = Math.min(axis.start, minute);
        axis.end = Math.max(axis.end, minute + STEP);
      }
  }
  const steps: MapStep[] = [];
  for (let minute = axis.start; minute < axis.end; minute += STEP) {
    const middle = minute + STEP / 2;
    let present = 0;
    const atLunch: string[] = [];
    for (const row of rows) {
      const span = row.spans.find((entry) => entry.start <= middle && entry.end > middle);
      if (!span) continue;
      if (span.kind === "lunch") atLunch.push(row.name);
      else present++;
    }
    steps.push({ start: minute, present, needed: need(middle), atLunch });
  }
  const gaps: MapGap[] = [];
  for (const step of steps) {
    if (step.needed <= 0 || step.present >= step.needed) continue;
    const last = gaps.at(-1);
    if (
      last &&
      last.end === step.start &&
      last.present === step.present &&
      last.needed === step.needed &&
      last.atLunch.join() === step.atLunch.join()
    )
      last.end = step.start + STEP;
    else
      gaps.push({
        start: step.start,
        end: step.start + STEP,
        present: step.present,
        needed: step.needed,
        atLunch: step.atLunch,
      });
  }
  const lunchOverlaps: DayMap["lunchOverlaps"] = [];
  for (const step of steps) {
    if (step.atLunch.length < 2) continue;
    const last = lunchOverlaps.at(-1);
    if (last && last.end === step.start && last.names.join() === step.atLunch.join())
      last.end = step.start + STEP;
    else
      lunchOverlaps.push({
        start: step.start,
        end: step.start + STEP,
        names: step.atLunch,
      });
  }
  const needed = steps.filter((step) => step.needed > 0);
  const lowest = needed.length
    ? needed.reduce((worst, step) =>
        step.present - step.needed < worst.present - worst.needed ? step : worst,
      )
    : null;
  return {
    date,
    weekday: day.weekday,
    closed: day.closed,
    needSource: fromPeriods ? "periods" : "minimum",
    axis,
    rows,
    steps,
    gaps,
    lunchOverlaps,
    unplacedBreaks: rows
      .filter((row) => row.breakUnplaced && !row.fromPreviousDay)
      .map((row) => row.name),
    lowest: lowest ? { present: lowest.present, needed: lowest.needed } : null,
  };
}

/** "07:30" for minutes of the day; "02:00 (+1)" past midnight. */
export function mapClock(minutes: number): string {
  const next = minutes >= 1440 ? " (+1)" : minutes < 0 ? " (−1)" : "";
  return `${clockOf(minutes)}${next}`;
}

export interface LunchSuggestion {
  employeeId: string;
  name: string;
  start: string;
  minutes: number;
  /** Current lunch time, when it has one. */
  before?: string;
}
export interface LunchPlan {
  suggestions: LunchSuggestion[];
  /** Worst moment of the week, before and after (present − needed). */
  before: { present: number; needed: number } | null;
  after: { present: number; needed: number } | null;
  /** Moments with two or more people at lunch, in the week, before and after. */
  overlapsBefore: number;
  overlapsAfter: number;
}

/**
 * Lunch times that keep the most people at work, for the whole week at once
 * (a routine has one lunch time for every day). Greedy and deterministic: in
 * order of the usual lunch time, each person takes the 15-minute start that
 * leaves the fewest people at lunch together, then the fewest moments below
 * the need, then the closest to the middle of the hours. Lunch starts 2 hours
 * after the entry when the hours allow (never before 1 hour) and ends at least
 * 1 hour before the exit, with at most 6 hours of work before it when possible.
 * The length of each person's break is kept (30 minutes or more).
 */
export function suggestLunches(
  week: Week,
  options: {
    staffing?: StaffingInput;
    only?: string[];
    previous?: ScheduleDay;
  } = {},
): LunchPlan {
  const open = week.days.filter((day) => !day.closed && day.working.length);
  const maps = open.map((day) =>
    dayMap(week, day.date, {
      staffing: options.staffing,
      ...(day.weekday === 0 && options.previous
        ? { previous: options.previous }
        : {}),
    }),
  );
  // Usual hours of each person: their most common shift in the week (the
  // first one seen on a tie), so one special day does not move every lunch.
  const people = new Map<string, { name: string; shift: Shift; days: number[] }>();
  const shiftCounts = new Map<string, Map<string, { shift: Shift; count: number }>>();
  for (const map of maps)
    for (const row of map.rows) {
      if (row.fromPreviousDay || row.shift.breakMinutes < 30) continue;
      if (options.only && !options.only.includes(row.employeeId)) continue;
      const entry = people.get(row.employeeId);
      if (entry) entry.days.push(map.weekday);
      else
        people.set(row.employeeId, {
          name: row.name,
          shift: row.shift,
          days: [map.weekday],
        });
      const key = `${row.shift.start}|${row.shift.end}|${row.shift.breakMinutes}`;
      const counts = shiftCounts.get(row.employeeId) ?? new Map();
      const seen = counts.get(key);
      if (seen) seen.count++;
      else counts.set(key, { shift: row.shift, count: 1 });
      shiftCounts.set(row.employeeId, counts);
    }
  for (const [id, entry] of people) {
    let usual: { shift: Shift; count: number } | undefined;
    for (const item of shiftCounts.get(id)?.values() ?? [])
      if (!usual || item.count > usual.count) usual = item;
    if (usual) entry.shift = usual.shift;
  }
  // Presence without the lunch of the people being planned.
  const base = maps.map((map) =>
    map.steps.map((step) => ({
      start: step.start,
      needed: step.needed,
      present:
        step.present +
        map.rows.filter(
          (row) =>
            people.has(row.employeeId) &&
            !row.fromPreviousDay &&
            row.spans.some(
              (span) =>
                span.kind === "lunch" &&
                span.start <= step.start + STEP / 2 &&
                span.end > step.start + STEP / 2,
            ),
        ).length,
      lunch: map.rows.filter(
        (row) =>
          !people.has(row.employeeId) &&
          row.spans.some(
            (span) =>
              span.kind === "lunch" &&
              span.start <= step.start + STEP / 2 &&
              span.end > step.start + STEP / 2,
          ),
      ).length,
    })),
  );
  const order = [...people.entries()]
    .map(([id, entry]) => {
      const start = timeMinutes(entry.shift.start);
      const length = shiftDuration(entry.shift);
      const minutes = entry.shift.breakMinutes;
      const edgeEnd = start + length - LUNCH_EDGE_MINUTES - minutes;
      let earliest = start + 120;
      let latest = Math.min(edgeEnd, start + 360);
      if (latest < earliest) {
        earliest = start + LUNCH_EDGE_MINUTES;
        latest = edgeEnd;
      }
      earliest = Math.ceil(earliest / STEP) * STEP;
      latest = Math.floor(latest / STEP) * STEP;
      const middle = Math.round((start + (length - minutes) / 2) / STEP) * STEP;
      const preferred = Math.min(latest, Math.max(earliest, middle));
      return { id, ...entry, minutes, earliest, latest, preferred };
    })
    .filter((entry) => entry.latest >= entry.earliest)
    .sort((a, b) => a.preferred - b.preferred || a.name.localeCompare(b.name));
  const chosen = new Map<string, number>();
  for (const person of order) {
    let best: { start: number; cost: number } | null = null;
    for (let start = person.earliest; start <= person.latest; start += STEP) {
      let together = 0,
        below = 0;
      maps.forEach((map, mapIndex) => {
        if (!person.days.includes(map.weekday)) return;
        const shift = map.rows.find((row) => row.employeeId === person.id)?.shift;
        if (!shift || !lunchFits(shift, { start: clockOf(start), minutes: person.minutes }))
          return;
        for (const step of base[mapIndex]) {
          const middle = step.start + STEP / 2;
          if (middle < start || middle >= start + person.minutes) continue;
          together = Math.max(together, step.lunch + 1);
          if (step.needed > 0 && step.present - 1 < step.needed) below++;
        }
      });
      const cost =
        together * 10_000 + below * 100 + Math.abs(start - person.preferred) / STEP;
      if (!best || cost < best.cost) best = { start, cost };
    }
    if (!best) continue;
    chosen.set(person.id, best.start);
    maps.forEach((map, mapIndex) => {
      if (!person.days.includes(map.weekday)) return;
      const shift = map.rows.find((row) => row.employeeId === person.id)?.shift;
      if (!shift || !lunchFits(shift, { start: clockOf(best!.start), minutes: person.minutes }))
        return;
      for (const step of base[mapIndex]) {
        const middle = step.start + STEP / 2;
        if (middle < best!.start || middle >= best!.start + person.minutes) continue;
        step.present--;
        step.lunch++;
      }
    });
  }
  const worst = (list: { present: number; needed: number }[]) => {
    const needed = list.filter((step) => step.needed > 0);
    return needed.length
      ? needed.reduce((low, step) =>
          step.present - step.needed < low.present - low.needed ? step : low,
        )
      : null;
  };
  const before = worst(maps.flatMap((map) => map.steps));
  const after = worst(base.flat());
  return {
    suggestions: order
      .filter((person) => chosen.has(person.id))
      .map((person) => ({
        employeeId: person.id,
        name: person.name,
        start: clockOf(chosen.get(person.id)!),
        minutes: person.minutes,
        ...(person.shift.breakStart ? { before: person.shift.breakStart } : {}),
      })),
    before: before ? { present: before.present, needed: before.needed } : null,
    after: after ? { present: after.present, needed: after.needed } : null,
    overlapsBefore: maps.reduce((sum, map) => sum + map.lunchOverlaps.length, 0),
    overlapsAfter: base.reduce(
      (sum, steps) =>
        sum +
        steps.filter(
          (step, i) => step.lunch >= 2 && (i === 0 || steps[i - 1].lunch < 2),
        ).length,
      0,
    ),
  };
}
