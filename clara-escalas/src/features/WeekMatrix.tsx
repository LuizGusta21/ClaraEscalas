import { isWeeklyModel } from "../domain/rotation";
import { shiftEnd } from "../domain/hours";
import { shiftOfPerson } from "../domain/engine";
import { missingPeople } from "../domain/dayTurns";
import { personDayPlanned } from "../domain/overtime";
import { Coffee, Clock3, CircleMinus, PhoneCall } from "lucide-react";
import type { Week } from "../domain/types";
import { Avatar } from "../components/ui";
import { fmt, hours, shortDays } from "../components/format";

export default function WeekMatrix({
  week,
  onCell,
}: {
  week: Week;
  /** Direct edit: a person on a day. Without it, the table is read-only. */
  onCell?: (date: string, employeeId: string) => void;
}) {
  const days = week.days.filter(
    (day) => day.weekday < 6 || isWeeklyModel(week.model),
  );
  return (
    <section
      className="week-matrix-panel"
      aria-label="Quadro semanal por pessoa"
    >
      <div className="matrix-legend">
        <span>
          <i className="work" /> Trabalha
        </span>
        <span>
          <i className="rest" /> Folga
        </span>
        <span>
          <i className="absent" /> Ausente
        </span>
        <span>
          <i className="closed" /> Fechado
        </span>
      </div>
      <div
        className="week-matrix-scroll"
        role="region"
        aria-label="Escala semanal por colaborador; deslize para ver todos os dias"
        tabIndex={0}
      >
        <table className="week-matrix">
          <caption className="visually-hidden">
            Escala por pessoa, semana de {fmt(week.monday)}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Sua equipe <small>{week.employees.length} pessoas</small>
              </th>
              {days.map((day) => (
                <th
                  key={day.date}
                  scope="col"
                  className={
                    day.weekday === 5
                      ? "matrix-saturday"
                      : day.weekday === 6
                        ? "matrix-sunday"
                        : ""
                  }
                >
                  {shortDays[day.weekday]}{" "}
                  <strong>
                    {fmt(day.date, { day: "2-digit", month: "2-digit" })}
                  </strong>
                </th>
              ))}
              <th scope="col">
                Horas <small>na semana</small>
              </th>
            </tr>
          </thead>
          <tbody>
            {week.employees.map((employee) => (
              <tr key={employee.id}>
                <th scope="row">
                  <span className="matrix-person">
                    <Avatar employee={employee} />
                    <span>
                      {employee.name}
                      <small>Colaborador(a)</small>
                    </span>
                  </span>
                </th>
                {days.map((day) => {
                  const state = day.closed
                    ? "closed"
                    : day.unavailable.includes(employee.id)
                      ? "absent"
                      : day.off.includes(employee.id)
                        ? "rest"
                        : "work";
                  const own = shiftOfPerson(day, employee.id);
                  const extra = day.extra?.includes(employee.id);
                  const label = `${employee.name}, ${day.label} ${fmt(day.date)}: ${state === "work" ? `${own.start}–${shiftEnd(own)}, ${own.breakMinutes} minutos de intervalo${extra ? ", chamada extra" : ""}` : state === "rest" ? (day.dayOff?.includes(employee.id) ? "Folga avulsa" : "Folga") : state === "absent" ? "Ausente" : "Unidade fechada"}`;
                  const content =
                    state === "work" ? (
                      <>
                        {extra ? <PhoneCall size={13} /> : <Clock3 size={13} />}
                        <span>
                          {own.start}
                          <small>{shiftEnd(own)}</small>
                        </span>
                      </>
                    ) : state === "rest" ? (
                      <>
                        <Coffee size={14} />
                        <span>Folga</span>
                      </>
                    ) : (
                      <>
                        <CircleMinus size={13} />
                        <span>
                          {state === "closed" ? "Fechado" : "Ausente"}
                        </span>
                      </>
                    );
                  return (
                    <td key={day.date}>
                      {onCell && state !== "closed" ? (
                        <button
                          type="button"
                          className={`matrix-cell ${state} ${extra ? "extra" : ""} ${day.personShifts?.[employee.id] ? "personal" : ""}`}
                          title={label}
                          aria-label={`${label}. Ver ações`}
                          onClick={() => onCell(day.date, employee.id)}
                        >
                          {content}
                        </button>
                      ) : (
                        <div className={`matrix-cell ${state}`} title={label}>
                          {content}
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className="matrix-total">
                  {hours(week.minutes[employee.id] ?? 0)}
                  {week.weeklyLimits?.[employee.id] !== undefined &&
                    (() => {
                      const agreed = week.days.reduce(
                        (sum, d) => sum + personDayPlanned(d, employee.id),
                        0,
                      );
                      const regular = (week.minutes[employee.id] ?? 0) - agreed;
                      return (
                        <small
                          className={
                            regular > week.weeklyLimits[employee.id] * 60
                              ? "hours-over-limit"
                              : ""
                          }
                        >
                          máx. {week.weeklyLimits[employee.id]}h
                        </small>
                      );
                    })()}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">
                Cobertura <small>pessoas / mínimo</small>
              </th>
              {days.map((day) => (
                <td
                  key={day.date}
                  className={
                    !day.closed && missingPeople(day) > 0
                      ? "matrix-deficit"
                      : ""
                  }
                >
                  {day.closed
                    ? "Fechado"
                    : `${day.working.length} / ${day.minimum}`}
                </td>
              ))}
              <td>Horas líquidas</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="matrix-note">
        Horários de entrada e saída. Os totais descontam o intervalo. +1 dia
        indica saída no dia seguinte.
        {onCell
          ? " Toque em um dia de uma pessoa para trocar folga, marcar falta ou mudar o horário."
          : ""}
      </p>
    </section>
  );
}
