/**
 * Each person's fixed routine (CLARA 2.12): own lunch time and planned
 * overtime agreed with the person ("fica 1 h a mais de segunda a sexta").
 *
 * Rows are dated and append-only, like the standing shifts: the latest row on
 * or before a date wins, so published weeks keep the hours they were sent
 * with. The routine applies on ordinary days on top of the person's hours
 * (own hours, else the unit's hours of that weekday); a one-off change of the
 * day, holiday hours or a one-off change for the person replace it.
 */
import { DAY_NAMES, todayCivil } from "./dates";
import {
  clockOf,
  formatHours,
  shiftDuration,
  timeMinutes,
  validateShift,
} from "./hours";
import { audit, cloneData } from "./shared";
import { requireFutureMonday } from "./standingShifts";
import type { AppData, PersonRoutine, Shift } from "./types";

/** The lunch starts at least this long after the entry and ends this long before the exit. */
export const LUNCH_EDGE_MINUTES = 60;
export const LUNCH_LENGTHS = [15, 30, 45, 60, 90, 120] as const;
export const OVERTIME_STEPS = [15, 30, 60, 90, 120] as const;

export function routineOn(
  rows: PersonRoutine[] | undefined,
  employeeId: string,
  date: string,
): PersonRoutine | undefined {
  let found: PersonRoutine | undefined;
  for (const row of rows ?? [])
    if (
      row.employeeId === employeeId &&
      row.effectiveFrom <= date &&
      (!found || row.effectiveFrom >= found.effectiveFrom)
    )
      found = row;
  return found;
}

/** The lunch fits a shift: 1 h after the entry and 1 h before the exit. */
export function lunchFits(
  shift: Shift,
  lunch: { start: string; minutes: number },
): boolean {
  const offset =
    (timeMinutes(lunch.start) - timeMinutes(shift.start) + 1440) % 1440;
  return (
    offset >= LUNCH_EDGE_MINUTES &&
    offset + lunch.minutes <= shiftDuration(shift) - LUNCH_EDGE_MINUTES
  );
}

/**
 * The person's hours on a weekday with the routine: the lunch replaces the
 * break when it fits the hours of that day (a short Saturday keeps its own
 * break); planned overtime stretches the end (or the start) on its weekdays.
 * Whatever does not fit is left out, never forced.
 */
export function applyRoutine(
  base: Shift,
  routine: PersonRoutine | undefined,
  weekday: number,
): Shift {
  if (!routine) return base;
  let shift: Shift = { ...base };
  if (routine.lunch && lunchFits(base, routine.lunch))
    shift = {
      ...shift,
      breakStart: routine.lunch.start,
      breakMinutes: routine.lunch.minutes,
    };
  const extra = routine.overtime;
  // Overtime already in the hours stays where it is; the routine only adds
  // on the same side (one block of overtime a day).
  const sameSide =
    !base.overtimeMinutes ||
    (base.overtimeAt === "start") === (extra?.at === "start");
  if (extra && extra.weekdays.includes(weekday) && sameSide) {
    const start = timeMinutes(shift.start);
    const longer: Shift =
      extra.at === "end"
        ? { ...shift, end: clockOf(timeMinutes(shift.end) + extra.minutes) }
        : { ...shift, start: clockOf(start - extra.minutes) };
    const total = (base.overtimeMinutes ?? 0) + extra.minutes;
    const candidate: Shift = {
      ...longer,
      overtimeMinutes: total,
      ...(extra.at === "start" ? { overtimeAt: "start" as const } : {}),
    };
    // Starting before midnight would move the shift to the day before.
    const fits =
      (extra.at === "end" || start - extra.minutes >= 0) &&
      shiftDuration(longer) === shiftDuration(shift) + extra.minutes;
    if (fits) {
      try {
        validateShift(candidate);
        shift = candidate;
      } catch {
        /* longer than the law and the app allow: the routine is not applied */
      }
    }
  }
  return shift;
}

export function validateRoutine(
  routine: Omit<PersonRoutine, "employeeId" | "effectiveFrom">,
): void {
  if (routine.lunch) {
    timeMinutes(routine.lunch.start);
    if (
      !Number.isInteger(routine.lunch.minutes) ||
      routine.lunch.minutes < 15 ||
      routine.lunch.minutes > 120
    )
      throw new Error("Escolha um almoço de 15 minutos a 2 horas.");
  }
  if (routine.overtime) {
    const { minutes, weekdays, at } = routine.overtime;
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120)
      throw new Error(
        "A hora extra combinada vai de 5 minutos a 2 horas por dia (CLT, art. 59).",
      );
    if (
      !Array.isArray(weekdays) ||
      !weekdays.length ||
      weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(weekdays).size !== weekdays.length
    )
      throw new Error("Escolha em quais dias a hora extra acontece.");
    if (at !== "end" && at !== "start")
      throw new Error("Escolha se a hora extra é depois da saída ou antes da entrada.");
  }
}

/**
 * Saves the routine of one or more people from a Monday on. Without lunch and
 * overtime it brings them back to their usual hours (one more row: published
 * weeks keep the routine they were sent with).
 */
export function setPersonRoutine(
  data: AppData,
  employeeIds: string[],
  routine: Omit<PersonRoutine, "employeeId" | "effectiveFrom">,
  effectiveFrom: string,
  today = todayCivil(),
): AppData {
  if (!employeeIds.length) throw new Error("Escolha a pessoa.");
  // From next week on (2.14): the days already worked keep their hours.
  requireFutureMonday(effectiveFrom, today);
  validateRoutine(routine);
  const next = cloneData(data);
  const rows = (next.settings.personRoutines ??= []);
  for (const employeeId of employeeIds) {
    if (!next.employees.some((employee) => employee.id === employeeId))
      throw new Error("Selecione uma pessoa da equipe.");
    rows.push({
      employeeId,
      effectiveFrom,
      ...(routine.lunch ? { lunch: { ...routine.lunch } } : {}),
      ...(routine.overtime
        ? {
            overtime: {
              ...routine.overtime,
              weekdays: [...routine.overtime.weekdays].sort((a, b) => a - b),
            },
          }
        : {}),
    });
  }
  const names = next.employees
    .filter((employee) => employeeIds.includes(employee.id))
    .map((employee) => employee.name)
    .join(", ");
  audit(
    next,
    "person_routine",
    `${routineSummary(routine) || "Volta ao horário de sempre"} para ${names}, a partir de ${effectiveFrom.split("-").reverse().join("/")}.`,
    undefined,
    { employeeIds, routine, effectiveFrom },
  );
  return next;
}

const SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
/** "seg a sex", "seg, qua e sex", "todos os dias". */
export function weekdaysText(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return "todos os dias";
  const run =
    sorted.length > 2 &&
    sorted.every((day, index) => index === 0 || day === sorted[index - 1] + 1);
  if (run) return `${SHORT[sorted[0]]} a ${SHORT[sorted.at(-1)!]}`;
  if (sorted.length === 1) return DAY_NAMES[sorted[0]].toLowerCase();
  return `${sorted.slice(0, -1).map((day) => SHORT[day]).join(", ")} e ${SHORT[sorted.at(-1)!]}`;
}

/** Plain-language summary: "Almoço às 12:00 (1h) · +1h extra seg a sex, depois da saída". */
export function routineSummary(
  routine: Omit<PersonRoutine, "employeeId" | "effectiveFrom"> | undefined,
): string {
  if (!routine) return "";
  const parts: string[] = [];
  if (routine.lunch)
    parts.push(
      `Almoço às ${routine.lunch.start} (${formatHours(routine.lunch.minutes)})`,
    );
  if (routine.overtime)
    parts.push(
      `+${formatHours(routine.overtime.minutes)} extra ${weekdaysText(routine.overtime.weekdays)}, ${routine.overtime.at === "end" ? "depois da saída" : "antes da entrada"}`,
    );
  return parts.join(" · ");
}

/**
 * A published individual shift is explained by a routine: some routine row of
 * the person, applied to their own hours (any standing row) or to the hours of
 * the day, gives exactly that shift. Used by the backup validation.
 */
export function routineExplains(
  rows: PersonRoutine[] | undefined,
  standing: Shift[],
  employeeId: string,
  date: string,
  weekday: number,
  dayShift: Shift,
  personShift: Shift,
  same: (a: Shift, b: Shift) => boolean,
): boolean {
  for (const row of rows ?? []) {
    if (row.employeeId !== employeeId || row.effectiveFrom > date) continue;
    for (const base of [dayShift, ...standing])
      if (same(applyRoutine(base, row, weekday), personShift)) return true;
  }
  return false;
}
