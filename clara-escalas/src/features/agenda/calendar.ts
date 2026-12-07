import {
  addDays,
  civilStamp,
  engineIndex,
  getWeek,
  mondayOf,
  weeksBetween,
} from "../../domain";
import type { AppData, ScheduleDay } from "../../domain/types";

export function monthBounds(date: string) {
  const start = `${date.slice(0, 7)}-01`;
  const next = new Date(civilStamp(start));
  next.setUTCMonth(next.getUTCMonth() + 1);
  const end = addDays(next.toISOString().slice(0, 10), -1);
  const gridStart = mondayOf(start);
  const count = (weeksBetween(gridStart, mondayOf(end)) + 1) * 7;
  return { start, end, gridStart, count };
}
export function shiftMonth(date: string, direction: number) {
  const next = new Date(civilStamp(`${date.slice(0, 7)}-01`));
  next.setUTCMonth(next.getUTCMonth() + direction);
  return next.toISOString().slice(0, 10);
}
export function calendarWeeks(data: AppData, start: string, dayCount: number) {
  const first = mondayOf(start);
  const count = weeksBetween(first, mondayOf(addDays(start, dayCount - 1))) + 1;
  // The grid only reads the data: every week shares one set of lookups.
  const index = engineIndex(data);
  return Array.from({ length: count }, (_, i) =>
    getWeek(data, addDays(first, i * 7), index),
  );
}
export function personDayState(day: ScheduleDay, id: string) {
  if (day.closed) return { kind: "closed", label: "Fechado", short: "—" };
  if (day.unavailable.includes(id))
    return { kind: "absent", label: "Ausente", short: "A" };
  if (day.off.includes(id))
    return {
      kind: "rest",
      label: day.dayOff?.includes(id) ? "Folga avulsa" : "Folga",
      short: "F",
    };
  if (!day.working.includes(id))
    return { kind: "closed", label: "Fora da equipe nesta data", short: "—" };
  if (day.extra?.includes(id))
    return { kind: "work", label: "Chamada extra", short: "E" };
  return { kind: "work", label: "Em serviço", short: "T" };
}
