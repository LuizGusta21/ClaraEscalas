import {
  isRestDay,
  isWeeklyModel,
  modelForWeek,
  nextRestChange,
  restDays,
} from "../domain/rotation";
import { rhythmLabel } from "../domain/restPlan";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarDays, CalendarSync, Coffee } from "lucide-react";
import type { AppData } from "../domain/types";
import { addDays, engineIndex, getWeek, weeksBetween } from "../domain";
import { Avatar, Badge } from "../components/ui";
import { fmt, hours, regimeShortLabel, restLabel, shortDays } from "../components/format";

export default function CycleSummary({
  data,
  monday,
  onSelect,
}: {
  data: AppData;
  monday: string;
  onSelect: (monday: string) => void;
}) {
  const first = getWeek(data, monday);
  const weekly = isWeeklyModel(first.model);
  const cycleLength = first.employees.length;
  // Weekly regimes: 4 to 12 weeks show how Saturdays and Sundays are shared.
  const options = weekly
    ? [4, 8, 12]
    : [cycleLength, Math.max(12, cycleLength * 2)];
  const [customRange, setRange] = useState<number | null>(null);
  const range = customRange ?? (weekly ? 8 : cycleLength);
  const weeks = useMemo(() => {
    const index = engineIndex(data);
    return Array.from({ length: range }, (_, i) =>
      getWeek(data, addDays(monday, i * 7), index),
    );
  }, [data, monday, range]);
  const version = modelForWeek(data, monday);
  const weekIndex = weeksBetween(version.anchorMonday, monday);
  const sundayOpen = weeks.some((w) => !w.days[6].closed);
  const people = [
    ...new Map(
      weeks.flatMap((w) => w.employees).map((e) => [e.id, e]),
    ).values(),
  ];
  return (
    <>
      <div className="rhythm-banner">
        <CalendarSync size={20} />
        <div>
          <strong>
            {first.restRhythm
              ? rhythmLabel(first.restRhythm)
              : weekly
                ? "Folgas fixas"
                : "Rodízio: cada semana a folga passa para a próxima posição"}
          </strong>
          <span>
            {first.restRhythm && first.restRhythm.cycleLength > 1
              ? `O ciclo completo tem ${first.restRhythm.cycleLength} semanas. `
              : ""}
            Ajustes e ausências da agenda já aparecem nas contagens.
          </span>
        </div>
      </div>
      <div className="section-toolbar">
        <h2>
          <CalendarDays size={19} /> {range} semanas de folgas
        </h2>
        <div className="segmented" aria-label="Período do ciclo">
          {options.map((n) => (
            <button
              key={n}
              className={range === n ? "active" : ""}
              onClick={() => setRange(Number(n))}
            >
              {n} semanas
            </button>
          ))}
        </div>
      </div>
      <div className="table-card">
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Tabela do ciclo: role horizontalmente para ver todos os dias"
        >
          <table className="cycle-table">
            <thead>
              <tr>
                <th>Semana</th>
                {shortDays.map((day, i) => (
                  <th
                    key={day}
                    className={
                      i === 5 ? "saturday-col" : i === 6 ? "sunday-col" : ""
                    }
                  >
                    Folga {day}
                  </th>
                ))}
                <th>Em serviço sábado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.monday}>
                  <td>
                    <strong>
                      {fmt(w.monday)} — {fmt(addDays(w.monday, weekly ? 6 : 5))}
                    </strong>
                    <span className="table-meta">
                      Semana {w.cycleWeek} · {regimeShortLabel(w)}
                      {w.adjusted ? " · Ajustada" : ""}
                      {data.revisions.includes(w.monday)
                        ? " · Em revisão"
                        : data.publications.some(
                              (p) => p.weekMonday === w.monday,
                            )
                          ? " · Publicada"
                          : ""}
                      {w.days.some((d) => d.holiday) ? " · Feriado" : ""}
                      {w.equityPending ? " · Equidade pendente" : ""}
                    </span>
                    {w.monday === monday && (
                      <Badge tone="violet">Selecionada</Badge>
                    )}
                  </td>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <td
                      key={d}
                      className={
                        d === 5 ? "saturday-col" : d === 6 ? "sunday-col" : ""
                      }
                    >
                      <span className="table-names">
                        {w.days[d].closed && weekly
                          ? "Fechado"
                          : w.employees
                              .filter((e) => isRestDay(w.assignments[e.id], d))
                              .map((e) => e.name)
                              .join(", ") || "—"}
                      </span>
                    </td>
                  ))}
                  <td>
                    {w.days[5].working
                      .map((id) => w.employees.find((e) => e.id === id)?.name)
                      .join(", ") ||
                      (w.days[5].closed ? "Fechado" : "Ninguém escalado")}
                  </td>
                  <td>
                    <button
                      className="icon-button"
                      aria-label={`Abrir semana de ${fmt(w.monday)}`}
                      onClick={() => onSelect(w.monday)}
                    >
                      <ArrowRight size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <section className="equity-panel">
        <div className="section-toolbar">
          <div>
            <h2>Fins de semana bem divididos?</h2>
            <p>Contagens reais do período selecionado, incluindo ajustes.</p>
          </div>
          <Coffee size={25} />
        </div>
        <div className="equity-grid">
          {people.map((e) => {
            const position = version.startingPositions[e.id];
            const change =
              position === undefined
                ? null
                : nextRestChange(version, position, weekIndex);
            return (
              <div className="equity-person" key={e.id}>
                <Avatar employee={e} />
                <h3>{e.name}</h3>
                <strong>
                  {
                    weeks.filter(
                      (w) =>
                        isRestDay(w.assignments[e.id], 5) && !w.days[5].closed,
                    ).length
                  }
                  <small> sábados livres</small>
                </strong>
                {sundayOpen && (
                  <strong className="equity-sundays">
                    {
                      weeks.filter(
                        (w) =>
                          isRestDay(w.assignments[e.id], 6) &&
                          !w.days[6].closed,
                      ).length
                    }
                    <small> domingos livres</small>
                  </strong>
                )}
                <div className="slot-dots">
                  {weeks.map((w) => (
                    <span
                      className={
                        isRestDay(w.assignments[e.id], 5) ||
                        (sundayOpen && isRestDay(w.assignments[e.id], 6))
                          ? "sat"
                          : ""
                      }
                      key={w.monday}
                      title={`Folga de ${e.name} em ${fmt(w.monday)}`}
                    >
                      {restLabel(w.assignments[e.id])}
                    </span>
                  ))}
                </div>
                <span>
                  {hours(
                    weeks.reduce((sum, w) => sum + (w.minutes[e.id] ?? 0), 0),
                  )}{" "}
                  planejadas no período
                </span>
                {change && (
                  <small className="equity-next">
                    Próxima virada: {fmt(addDays(monday, change.inWeeks * 7))} →{" "}
                    {restDays(change.rest)
                      .map((d) => shortDays[d])
                      .join(" · ")}
                  </small>
                )}
              </div>
            );
          })}
        </div>
        <p className="footnote">
          Fechamentos e ausências reduzem horas previstas. As folgas contadas
          seguem o modelo de cada semana. Períodos parciais podem ter saldos
          diferentes.
        </p>
      </section>
    </>
  );
}
