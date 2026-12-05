import type { Shift } from "../domain/types";

export interface DaySchedule {
  /** 0 = Monday … 6 = Sunday. */
  openDays: number[];
  dayShifts: Shift[];
  /** Minimum people per weekday (optional editing). */
  coverage?: number[];
}

const sameShift = (a: Shift, b: Shift) =>
  a.start === b.start && a.end === b.end && a.breakMinutes === b.breakMinutes;

/**
 * Quick mode applies when Monday–Friday share hours and open state. Different
 * minimums per weekday do not block it: they are summarised in the weekday row.
 */
export function canUseQuickMode(value: DaySchedule): boolean {
  const weekdays = [0, 1, 2, 3, 4];
  const open = weekdays.map((day) => value.openDays.includes(day));
  return (
    open.every((entry) => entry === open[0]) &&
    weekdays.every((day) => sameShift(value.dayShifts[day], value.dayShifts[0]))
  );
}

/** True when every day of the group asks for the same minimum of people. */
export function sameMinimum(coverage: number[], days: number[]): boolean {
  return days.every((day) => coverage[day] === coverage[days[0]]);
}
