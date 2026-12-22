import type { Issue, ScheduleDay, Shift } from "./types";
import { shiftDuration, shiftEnd, timeMinutes } from "./hours";

/**
 * Reading a day by its turns (CLARA 2.15). A day with one turn answers with a
 * single group without a name, so every screen can use the same loop: the week,
 * the dialog of the day, the team report and its text.
 */
export interface TurnGroup {
  /** Empty when the day has a single turn. */
  label: string;
  shift: Shift;
  /** People the turn needs. */
  minimum: number;
  people: string[];
}

export const hasTurns = (day: Pick<ScheduleDay, "turns">): boolean =>
  (day.turns?.length ?? 0) > 1;

export const turnGroups = (
  day: Pick<ScheduleDay, "turns" | "shift" | "minimum" | "working">,
): TurnGroup[] =>
  hasTurns(day)
    ? day.turns!
    : [
        {
          label: "",
          shift: day.shift,
          minimum: day.minimum,
          people: day.working,
        },
      ];

/** First start and last end of the day, over all its turns. */
export function dayWindow(
  day: Pick<ScheduleDay, "turns" | "shift">,
  dash = " – ",
): string {
  const last = hasTurns(day) ? day.turns!.at(-1)!.shift : day.shift;
  const first = hasTurns(day) ? day.turns![0].shift : day.shift;
  return `${first.start}${dash}${shiftEnd(last)}`;
}

/** First start and last end, as clock times of the same or the next day. */
export const dayEnds = (
  day: Pick<ScheduleDay, "turns" | "shift">,
): { start: string; end: string } => ({
  start: (hasTurns(day) ? day.turns![0].shift : day.shift).start,
  end: (hasTurns(day) ? day.turns!.at(-1)!.shift : day.shift).end,
});

/**
 * People needed at each minute of the day (0 = its 00:00; past 1440 on the next
 * day). Turns that follow each other never add up while one hands over to the
 * other; the two halves of a staggered team do, because they work together
 * most of the day.
 */
export function neededAt(
  day: Pick<
    ScheduleDay,
    "turns" | "shift" | "minimum" | "working" | "closed"
  >,
): (minute: number) => number {
  if (day.closed) return () => 0;
  const parts = turnGroups(day).map((turn) => {
    const start = timeMinutes(turn.shift.start);
    return {
      start,
      end: start + shiftDuration(turn.shift),
      minimum: turn.minimum,
    };
  });
  const coWork = (
    a: { start: number; end: number },
    b: { start: number; end: number },
  ) =>
    Math.min(a.end, b.end) - Math.max(a.start, b.start) >
    Math.min(a.end - a.start, b.end - b.start) / 2;
  return (minute) => {
    const active = parts.filter(
      (part) => part.start <= minute && part.end > minute,
    );
    if (active.length <= 1) return active[0]?.minimum ?? 0;
    // Sum any turns that overlap for most of the shorter turn (e.g. staggered
    // halves or whole-day + morning/afternoon in half-days), without double
    // counting sequential turns at a handoff.
    let best = 0;
    for (let i = 0; i < active.length; i++) {
      let sum = active[i].minimum;
      for (let j = 0; j < active.length; j++)
        if (j !== i && coWork(active[i], active[j])) sum += active[j].minimum;
      if (sum > best) best = sum;
    }
    return best;
  };
}

/** Whether every turn of the day has the same break. */
export const sameBreak = (day: Pick<ScheduleDay, "turns" | "shift">): boolean =>
  !hasTurns(day) ||
  day.turns!.every(
    (turn) => turn.shift.breakMinutes === day.turns![0].shift.breakMinutes,
  );

/** The hours of the turn a person works on the day; the day's own otherwise. */
export const turnOfPerson = (
  day: Pick<ScheduleDay, "turns" | "shift" | "minimum" | "working">,
  employeeId: string,
): TurnGroup | undefined =>
  turnGroups(day).find((turn) => turn.people.includes(employeeId));

/**
 * People missing on a day. With turns, somebody beyond the need of the morning
 * does not cover the afternoon, so it adds what each turn lacks.
 */
export const missingPeople = (
  day: Pick<
    ScheduleDay,
    "turns" | "shift" | "minimum" | "working" | "closed"
  >,
): number =>
  day.closed
    ? 0
    : turnGroups(day).reduce(
        (sum, turn) => sum + Math.max(0, turn.minimum - turn.people.length),
        0,
      );

/** The gaps the week status already tells, turn by turn. */
export const isCoverageIssue = (issue: Issue): boolean =>
  issue.code === "coverage" || issue.code === "turn_coverage";
