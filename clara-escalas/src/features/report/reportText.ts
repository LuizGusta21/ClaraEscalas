import { isWeeklyModel } from "../../domain/rotation";
import { breakLabel, shiftEnd } from "../../domain/hours";
import {
  dayWindow,
  hasTurns,
  sameBreak,
  turnGroups,
} from "../../domain/dayTurns";
import type { Shift, WeekSnapshot } from "../../domain/types";
import { restingOnly } from "../../components/format";

/** WhatsApp summary of the public report: names, days and hours only. */
export function reportText(snapshot: WeekSnapshot, version: number): string {
  const shortDate = (value: string) =>
    `${value.slice(8, 10)}/${value.slice(5, 7)}`;
  const nameOf = (id: string) =>
    snapshot.employees.find((entry) => entry.id === id)?.name ?? "Colaborador";
  const person = (ids: string[]) => ids.map(nameOf).join(", ");
  const same = (a: Shift, b: Shift) =>
    a.start === b.start &&
    a.end === b.end &&
    a.breakMinutes === b.breakMinutes &&
    (a.breakStart ?? "") === (b.breakStart ?? "");
  // Own lunch time or break length (2.12/2.15): only the difference when hours match.
  const hoursOf = (own: Shift, day: Shift) => {
    const lunch = breakLabel(own);
    const window = `${own.start}–${shiftEnd(own)}`;
    const sameWindow = own.start === day.start && own.end === day.end;
    if (lunch) return sameWindow ? lunch : `${window}, ${lunch}`;
    if (sameWindow && own.breakMinutes !== day.breakMinutes)
      return `intervalo ${own.breakMinutes} min`;
    return window;
  };
  type Day = WeekSnapshot["days"][number];
  const working = (day: Day, ids: string[], shift: Shift) =>
    ids
      .map((id) => {
        const own = day.personShifts?.[id];
        return own && !same(own, shift)
          ? `${nameOf(id)} (${hoursOf(own, shift)})`
          : nameOf(id);
      })
      .join(", ") || "ninguém";
  // A day with turns lists each one with its hours and its people (2.15).
  const atWork = (day: Day) =>
    turnGroups(day)
      .map((turn) =>
        hasTurns(day)
          ? `${turn.label} (${turn.shift.start}–${shiftEnd(turn.shift)}): ${working(day, turn.people, turn.shift)}`
          : `Em serviço: ${working(day, turn.people, turn.shift)}`,
      )
      .join("\n");
  const openLine = (day: Day) =>
    `${dayWindow(day, "–")}${sameBreak(day) ? ` · intervalo ${turnGroups(day)[0].shift.breakMinutes} min` : ""}`;
  return [
    `*Escala da semana ${shortDate(snapshot.monday)} a ${shortDate(snapshot.days[isWeeklyModel(snapshot.model) ? 6 : 5]?.date ?? snapshot.monday)} — ${version > 1 ? `ATUALIZADA · versão ${version}` : `versão ${version}`}*`,
    snapshot.companyName,
    ...snapshot.days
      .filter((day) => day.weekday < 6 || isWeeklyModel(snapshot.model))
      .map(
        (day) =>
          `\n*${day.label} ${shortDate(day.date)}*${day.holiday ? ` · ${day.holiday.title}` : ""}\n${day.closed ? "Unidade fechada" : `${openLine(day)}\n${atWork(day)}`}${!day.closed && restingOnly(day).length ? `\nDe folga: ${person(restingOnly(day))}` : ""}${day.unavailable.length ? `\nIndisponível: ${person(day.unavailable)}` : ""}`,
      ),
    isWeeklyModel(snapshot.model)
      ? "\nSaídas noturnas indicadas com +1 dia."
      : "\nDomingo: sem início de turno. Saídas noturnas indicadas com +1 dia.",
    snapshot.publicNote,
  ]
    .filter(Boolean)
    .join("\n");
}
