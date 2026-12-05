import { isWeeklyModel } from "../../domain/rotation";
import { shiftEnd } from "../../domain/hours";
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
    a.start === b.start && a.end === b.end && a.breakMinutes === b.breakMinutes;
  const working = (day: WeekSnapshot["days"][number]) =>
    day.working
      .map((id) => {
        const own = day.personShifts?.[id];
        return own && !same(own, day.shift)
          ? `${nameOf(id)} (${own.start}–${shiftEnd(own)})`
          : nameOf(id);
      })
      .join(", ");
  return [
    `*Escala da semana ${shortDate(snapshot.monday)} a ${shortDate(snapshot.days[isWeeklyModel(snapshot.model) ? 6 : 5]?.date ?? snapshot.monday)} — ${version > 1 ? `ATUALIZADA · versão ${version}` : `versão ${version}`}*`,
    snapshot.companyName,
    ...snapshot.days
      .filter((day) => day.weekday < 6 || isWeeklyModel(snapshot.model))
      .map(
        (day) =>
          `\n*${day.label} ${shortDate(day.date)}*${day.holiday ? ` · ${day.holiday.title}` : ""}\n${day.closed ? "Unidade fechada" : `${day.shift.start}–${shiftEnd(day.shift)} · intervalo ${day.shift.breakMinutes} min\nEm serviço: ${working(day) || "ninguém"}`}${restingOnly(day).length ? `\nDe folga: ${person(restingOnly(day))}` : ""}${day.unavailable.length ? `\nIndisponível: ${person(day.unavailable)}` : ""}`,
      ),
    isWeeklyModel(snapshot.model)
      ? "\nSaídas noturnas indicadas com +1 dia."
      : "\nDomingo: sem início de turno. Saídas noturnas indicadas com +1 dia.",
    snapshot.publicNote,
  ]
    .filter(Boolean)
    .join("\n");
}
