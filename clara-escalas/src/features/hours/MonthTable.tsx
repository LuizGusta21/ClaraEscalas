import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthHoursSummary } from "../../domain/hoursPanel";
import { addDays } from "../../domain/dates";
import type { AppData } from "../../domain/types";
import { fmt, hours } from "../../components/format";
import { HoursTotals } from "./HoursPanel";

function shiftMonth(month: string, step: number): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 7);
}
const day = (date: string) => fmt(date, { day: "2-digit" });
const shortDate = (date: string) =>
  fmt(date, { day: "numeric", month: "short" });

/** Person × week, whole weeks that start in the month. */
export default function MonthTable({
  data,
  only,
  initialMonth,
  onWeek,
  onTeam,
}: {
  data: AppData;
  only?: ReadonlySet<string>;
  initialMonth: string;
  onWeek: (monday: string) => void;
  onTeam: () => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const result = useMemo(
    () => monthHoursSummary(data, month, only),
    [data, month, only],
  );
  // Everyone who appears in any week, projections included.
  const people = new Map<string, string>();
  for (const week of result.weeks)
    for (const person of week.summary.people)
      people.set(person.id, person.name);
  const totals = new Map(result.total.people.map((p) => [p.id, p]));
  const first = result.weeks[0].monday;
  const last = addDays(result.weeks[result.weeks.length - 1].monday, 6);
  return (
    <>
      <div className="hours-month-nav">
        <button
          type="button"
          className="button secondary"
          aria-label="Mês anterior"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft size={16} />
        </button>
        <div>
          <h3>{fmt(`${month}-01`, { month: "long", year: "numeric" })}</h3>
          <span>
            Semanas de {shortDate(first)} a {shortDate(last)}
          </span>
        </div>
        <button
          type="button"
          className="button secondary"
          aria-label="Próximo mês"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <HoursTotals summary={result.total} period="month" onTeam={onTeam} />
      <div className="hours-table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Pessoa</th>
              {result.weeks.map((week) => (
                <th scope="col" key={week.monday}>
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`Abrir a semana de ${shortDate(week.monday)}`}
                    onClick={() => onWeek(week.monday)}
                  >
                    {day(week.monday)}–{day(addDays(week.monday, 6))}
                  </button>
                  {week.projection && <small>projeção</small>}
                </th>
              ))}
              <th scope="col">Mês</th>
            </tr>
          </thead>
          <tbody>
            {[...people].map(([id, name]) => {
              const total = totals.get(id);
              return (
                <tr key={id}>
                  <th scope="row">{name}</th>
                  {result.weeks.map((week) => {
                    const person = week.summary.people.find((p) => p.id === id);
                    return (
                      <td
                        key={week.monday}
                        className={person?.unusedMinutes ? "short" : ""}
                      >
                        {person ? hours(person.minutes) : "—"}
                      </td>
                    );
                  })}
                  <td className={total?.unusedMinutes ? "short" : ""}>
                    {total
                      ? total.limitMinutes === null || result.total.ceiling
                        ? hours(total.minutes)
                        : `${hours(total.comparableMinutes)} de ${hours(total.limitMinutes)}`
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!result.total.ceiling && (
        <p className="footnote">Células marcadas: abaixo da carga semanal.</p>
      )}
    </>
  );
}
