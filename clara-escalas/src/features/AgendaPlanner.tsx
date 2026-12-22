import { shiftEnd } from "../domain/hours";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Coffee,
  LayoutGrid,
  Maximize2,
  Rows3,
  Users,
} from "lucide-react";
import type { AppData } from "../domain/types";
import { addDays, mondayOf, todayCivil } from "../domain";
import { modelForWeek, versionCycleLength } from "../domain/rotation";
import { shiftOfPerson } from "../domain/engine";
import {
  dayWindow,
  hasTurns,
  missingPeople,
  sameBreak,
  turnGroups,
  turnOfPerson,
} from "../domain/dayTurns";
import { Avatar, Badge, Dialog, PageHeading } from "../components/ui";
import { fmt, hours, regimeShortLabel, restingOnly, shortDays } from "../components/format";
import { personDayMinutes } from "../domain/overtime";
import CycleSummary from "./CycleSummary";
import type { QuickEditTarget } from "./QuickEditDialog";
import {
  calendarWeeks,
  monthBounds,
  personDayState,
  shiftMonth,
} from "./agenda/calendar";
import "./agenda/agenda.css";

type View = "month" | "people" | "cycle";
export default function AgendaPlanner({
  data,
  monday,
  onSelect,
  onQuickEdit,
}: {
  data: AppData;
  monday: string;
  onSelect: (monday: string) => void;
  /** Direct edit of a day or of a person on a day, with preview. */
  onQuickEdit?: (target: QuickEditTarget) => void;
}) {
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState(monday);
  const [person, setPerson] = useState("all");
  const [span, setSpan] = useState(5);
  const [expanded, setExpanded] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const bounds = monthBounds(anchor);
  const weeks = useMemo(() => {
    const month = monthBounds(anchor);
    return calendarWeeks(
      data,
      view === "month" ? month.gridStart : mondayOf(anchor),
      view === "month" ? month.count : span * 7,
    );
  }, [data, anchor, view, span]);
  const days = weeks.flatMap((week) => week.days);
  const periodPeople = [
    ...new Map(
      weeks.flatMap((w) => w.employees).map((e) => [e.id, e]),
    ).values(),
  ];
  const employees = periodPeople.filter(
    (e) => person === "all" || e.id === person,
  );
  const dayWeek = selectedDay
    ? weeks.find((week) => week.days.some((day) => day.date === selectedDay))
    : undefined;
  const chosenDay = dayWeek?.days.find((day) => day.date === selectedDay);
  const visibleDays =
    view === "month"
      ? days.filter((day) => day.date >= bounds.start && day.date <= bounds.end)
      : days;
  const covered = visibleDays.filter(
    (day) => !day.closed && missingPeople(day) === 0,
  ).length;
  const open = visibleDays.filter((day) => !day.closed).length;
  const pending = visibleDays.filter((day) => day.issues.length > 0).length;
  const today = todayCivil();
  const statusOfWeek = (date: string) =>
    data.revisions.includes(date)
      ? "Em revisão"
      : data.publications.some((p) => p.weekMonday === date)
        ? "Publicada"
        : "Rascunho";
  function move(direction: -1 | 1) {
    setAnchor(
      view === "month"
        ? shiftMonth(anchor, direction)
        : addDays(
            mondayOf(anchor),
            direction *
              (view === "cycle"
                ? versionCycleLength(modelForWeek(data, mondayOf(anchor))) * 7
                : span * 7),
          ),
    );
  }
  const content = (
    <div className={`agenda-workspace ${expanded ? "agenda-expanded" : ""}`}>
      <div className="agenda-view-controls">
        <div
          className="segmented"
          role="group"
          aria-label="Visualização da agenda"
        >
          <button
            className={view === "month" ? "active" : ""}
            aria-pressed={view === "month"}
            onClick={() => setView("month")}
          >
            <CalendarDays size={15} /> Calendário
          </button>
          <button
            className={view === "people" ? "active" : ""}
            aria-pressed={view === "people"}
            onClick={() => setView("people")}
          >
            <Rows3 size={15} /> Por pessoa
          </button>
          <button
            className={view === "cycle" ? "active" : ""}
            aria-pressed={view === "cycle"}
            onClick={() => setView("cycle")}
          >
            <LayoutGrid size={15} /> Folgas por semana
          </button>
        </div>
        {view !== "cycle" && (
          <label className="agenda-person-filter">
            <Users size={16} />
            <select
              aria-label="Filtrar pessoa na agenda"
              value={person}
              onChange={(e) => setPerson(e.target.value)}
            >
              <option value="all">Toda a equipe</option>
              {periodPeople.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="agenda-period-controls">
        <div>
          <span className="agenda-kicker">
            {view === "month"
              ? "Mês"
              : view === "people"
                ? "Cada pessoa, semana a semana"
                : "Quem folga em cada semana"}
          </span>
          <h2>
            {view === "month"
              ? fmt(bounds.start, { month: "long", year: "numeric" })
              : view === "cycle"
                ? `A partir de ${fmt(mondayOf(anchor))}`
                : `${fmt(mondayOf(anchor))} — ${fmt(addDays(mondayOf(anchor), span * 7 - 1))}`}
          </h2>
        </div>
        <div className="agenda-period-actions">
          {view === "people" && (
            <select
              aria-label="Semanas na visão por pessoa"
              value={span}
              onChange={(e) => setSpan(Number(e.target.value))}
            >
              <option value={1}>1 semana</option>
              <option value={5}>5 semanas</option>
              <option value={12}>12 semanas</option>
            </select>
          )}
          <input
            type="date"
            aria-label="Data de referência da agenda"
            value={anchor}
            onChange={(e) => {
              if (e.target.value) setAnchor(e.target.value);
            }}
          />
          <button
            className="button small subtle"
            onClick={() => setAnchor(today)}
          >
            Hoje
          </button>
          <div className="arrow-controls">
            <button
              className="icon-button"
              aria-label="Período anterior da agenda"
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="icon-button"
              aria-label="Próximo período da agenda"
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </div>
      {view !== "cycle" && (
        <div className="agenda-context">
          <span>
            <i className="agenda-dot work" />
            <strong>
              {covered}/{open}
            </strong>{" "}
            dias com cobertura
          </span>
          <span>
            <i className={`agenda-dot ${pending ? "pending" : "work"}`} />
            <strong>{pending}</strong> dias com alertas
          </span>
          <span className="agenda-context-hint">
            {person === "all"
              ? "Indicadores de toda a equipe"
              : `Foco em ${employees[0]?.name} · cobertura da equipe`}
          </span>
        </div>
      )}
      {view === "month" && (
        <div
          className="agenda-calendar-scroll"
          role="region"
          tabIndex={0}
          aria-label="Calendário mensal; deslize para ver todos os dias"
        >
          <div
            className="agenda-calendar"
            role="grid"
            aria-label={`Agenda de ${fmt(bounds.start, { month: "long", year: "numeric" })}`}
          >
            <div className="agenda-calendar-head" role="row">
              {shortDays.map((day) => (
                <div key={day} role="columnheader">
                  {day}
                </div>
              ))}
            </div>
            {weeks.map((week) => (
              <div className="agenda-calendar-row" role="row" key={week.monday}>
                {week.days.map((day) => {
                  const focused =
                    person === "all" ? null : personDayState(day, person);
                  const names = restingOnly(day)
                    .map((id) => week.employees.find((e) => e.id === id)?.name)
                    .join(", ");
                  const outside =
                    day.date < bounds.start || day.date > bounds.end;
                  const deficient =
                    !day.closed && missingPeople(day) > 0;
                  return (
                    <div
                      role="gridcell"
                      key={day.date}
                      className={`agenda-grid-cell ${outside ? "outside" : ""}`}
                    >
                      <button
                        className={`agenda-calendar-day ${day.closed ? "closed" : ""} ${day.weekday === 5 ? "saturday-day" : ""} ${day.weekday === 6 ? "sunday-day" : ""} ${day.holiday ? "holiday-day" : ""} ${deficient ? "deficit-day" : ""}`}
                        onClick={() => setSelectedDay(day.date)}
                        aria-label={`${fmt(day.date, { day: "numeric", month: "long" })}: ${focused?.label ?? (day.closed ? "Fechado" : `${day.working.length} em serviço`)}${day.issues.length ? ", com alertas" : ""}. Ver detalhes`}
                      >
                        <div className="agenda-day-top">
                          <span className={day.date === today ? "today" : ""}>
                            {fmt(day.date, { day: "numeric" })}
                          </span>
                          {statusOfWeek(week.monday) !== "Rascunho" && (
                            <span className="agenda-published">
                              {statusOfWeek(week.monday)}
                            </span>
                          )}
                          {day.issues.length > 0 && (
                            <i
                              className="agenda-attention-dot"
                              aria-label="Ponto de atenção"
                            />
                          )}
                        </div>
                        {day.holiday && (
                          <span className="agenda-holiday-name">
                            {day.holiday.title}
                          </span>
                        )}
                        {focused ? (
                          <span
                            className={`agenda-focus-status ${focused.kind}`}
                          >
                            {focused.label}
                            {focused.kind === "work" && (
                              <small>
                                {shiftOfPerson(day, person).start} –{" "}
                                {shiftEnd(shiftOfPerson(day, person))}
                              </small>
                            )}
                          </span>
                        ) : day.closed ? (
                          <span className="agenda-closed-label">
                            <Coffee size={13} /> Fechado
                          </span>
                        ) : (
                          <>
                            <span className="agenda-coverage-count">
                              <i
                                className={`agenda-dot ${deficient ? "absent" : "work"}`}
                              />
                              {day.working.length} em serviço{" "}
                              <small>/ {day.minimum}</small>
                            </span>
                            {restingOnly(day).length > 0 && (
                              <span className="agenda-rest-names">
                                <Coffee size={12} />
                                <span>{names}</span>
                              </span>
                            )}
                            {day.unavailable.length > 0 && (
                              <span className="agenda-absence-count">
                                {day.unavailable.length} indisponível(is)
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
      {view === "people" && (
        <div
          className="agenda-timeline-scroll"
          role="region"
          tabIndex={0}
          aria-label="Planejamento por pessoa; deslize para percorrer as semanas"
        >
          <table className="agenda-timeline">
            <caption className="visually-hidden">
              Trabalho, folgas e ausências por pessoa
            </caption>
            <thead>
              <tr>
                <th rowSpan={2} className="agenda-sticky-person">
                  Equipe
                </th>
                {weeks.map((week) => (
                  <th
                    colSpan={7}
                    key={week.monday}
                    className="agenda-week-group"
                  >
                    <button onClick={() => onSelect(week.monday)}>
                      {fmt(week.monday)} — {fmt(addDays(week.monday, 6))}{" "}
                      <ArrowRight size={12} />
                    </button>
                    <small>
                      {regimeShortLabel(week)} · {statusOfWeek(week.monday)}
                    </small>
                  </th>
                ))}
                <th rowSpan={2}>Horas</th>
              </tr>
              <tr>
                {days.map((day) => (
                  <th
                    key={day.date}
                    className={day.weekday === 0 ? "agenda-week-start" : ""}
                  >
                    {shortDays[day.weekday]}
                    <strong>{fmt(day.date, { day: "2-digit" })}</strong>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees.map((employee) => (
                <tr key={employee.id}>
                  <th scope="row" className="agenda-sticky-person">
                    <span>
                      <Avatar employee={employee} />
                      {employee.name}
                    </span>
                  </th>
                  {days.map((day) => {
                    const status = personDayState(day, employee.id);
                    return (
                      <td
                        key={day.date}
                        className={day.weekday === 0 ? "agenda-week-start" : ""}
                      >
                        <button
                          className={`agenda-timeline-cell ${status.kind}`}
                          title={`${employee.name} · ${fmt(day.date)} · ${status.label}`}
                          aria-label={`${employee.name}, ${fmt(day.date)}, ${status.label}; ver detalhes`}
                          onClick={() => setSelectedDay(day.date)}
                        >
                          {status.short}
                        </button>
                      </td>
                    );
                  })}
                  <td className="agenda-timeline-hours">
                    {hours(
                      days.reduce(
                        (total, day) =>
                          total + personDayMinutes(day, employee.id),
                        0,
                      ),
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th className="agenda-sticky-person">Em serviço / mínimo</th>
                {days.map((day) => (
                  <td
                    key={day.date}
                    className={
                      !day.closed && missingPeople(day) > 0
                        ? "agenda-count-deficit"
                        : ""
                    }
                  >
                    {day.closed ? "—" : `${day.working.length}/${day.minimum}`}
                  </td>
                ))}
                <td>líquidas</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {view === "cycle" && (
        <CycleSummary
          key={anchor}
          data={data}
          monday={mondayOf(anchor)}
          onSelect={onSelect}
        />
      )}
      {view !== "cycle" && (
        <div className="agenda-legend">
          <span>
            <i className="agenda-dot work" /> T · Trabalho
          </span>
          <span>
            <i className="agenda-dot rest" /> F · Folga
          </span>
          <span>
            <i className="agenda-dot absent" /> A · Ausente
          </span>
          <span>
            <i className="agenda-dot closed" /> — · Fechado
          </span>
          <small>Clique em um dia para ver os detalhes.</small>
        </div>
      )}
    </div>
  );
  // With one person selected, the detail shows that person's hours.
  const chosenShift =
    chosenDay && person !== "all" && chosenDay.working.includes(person)
      ? shiftOfPerson(chosenDay, person)
      : undefined;
  return (
    <>
      <PageHeading
        title="Agenda e ciclo"
        description="O mês inteiro, a semana de cada pessoa e como as folgas se dividem nas próximas semanas."
        action={
          <button
            className="button secondary"
            onClick={() => setExpanded(true)}
          >
            <Maximize2 size={17} /> Ampliar agenda
          </button>
        }
      />
      {expanded ? (
        <Dialog
          title="Agenda ampliada"
          subtitle="Mais espaço para comparar o planejamento da equipe."
          wide
          onClose={() => setExpanded(false)}
        >
          {content}
        </Dialog>
      ) : (
        content
      )}
      {chosenDay && dayWeek && (
        <Dialog
          title={`${chosenDay.label}, ${fmt(chosenDay.date)}`}
          subtitle={
            chosenDay.closed
              ? "Unidade fechada"
              : chosenShift
                ? `${chosenShift.start} – ${shiftEnd(chosenShift)} · ${chosenShift.breakMinutes} min de intervalo`
                : `${dayWindow(chosenDay)}${sameBreak(chosenDay) ? ` · ${turnGroups(chosenDay)[0].shift.breakMinutes} min de intervalo` : ""}`
          }
          onClose={() => setSelectedDay(null)}
        >
          {chosenDay.holiday && (
            <div className="agenda-detail-holiday">
              <CalendarDays size={17} />
              {chosenDay.holiday.title}
              <Badge tone="amber">
                {chosenDay.holiday.operation === "needs_review"
                  ? "Confirmar funcionamento"
                  : chosenDay.holiday.operation === "closed"
                    ? "Fechado"
                    : "Funcionamento definido"}
              </Badge>
            </div>
          )}
          <div className="agenda-detail-people">
            {dayWeek.employees.map((employee) => {
              const status = personDayState(chosenDay, employee.id);
              return (
                <div key={employee.id}>
                  <Avatar employee={employee} />
                  <strong>{employee.name}</strong>
                  <span className={`agenda-focus-status ${status.kind}`}>
                    {status.label}
                  </span>
                  {hasTurns(chosenDay) &&
                    turnOfPerson(chosenDay, employee.id) && (
                      <small>
                        {turnOfPerson(chosenDay, employee.id)!.label}
                      </small>
                    )}
                  {chosenDay.off.includes(employee.id) &&
                    status.kind !== "rest" && (
                      <small>Folga do rodízio prevista</small>
                    )}
                  {onQuickEdit && !chosenDay.closed && (
                    <button
                      type="button"
                      className="text-button agenda-person-action"
                      aria-label={`Ações para ${employee.name} em ${fmt(chosenDay.date)}`}
                      onClick={() => {
                        setSelectedDay(null);
                        setExpanded(false);
                        onQuickEdit({
                          monday: dayWeek.monday,
                          date: chosenDay.date,
                          employeeId: employee.id,
                        });
                      }}
                    >
                      Ações
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {!chosenDay.closed && (
            <p className="agenda-detail-coverage">
              {chosenDay.working.length} em serviço · mínimo de{" "}
              {chosenDay.minimum}
            </p>
          )}
          {chosenDay.issues.map((issue, i) => (
            <p key={i} className="agenda-detail-issue">
              {issue.message}
              {issue.authorized ? " · Exceção autorizada" : ""}
            </p>
          ))}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setSelectedDay(null)}
            >
              Fechar
            </button>
            {onQuickEdit && !chosenDay.closed && (
              <button
                className="button secondary"
                onClick={() => {
                  setSelectedDay(null);
                  setExpanded(false);
                  onQuickEdit({ monday: dayWeek.monday, date: chosenDay.date });
                }}
              >
                <Pencil size={16} /> Editar este dia
              </button>
            )}
            <button
              className="button primary"
              onClick={() => {
                setSelectedDay(null);
                setExpanded(false);
                onSelect(dayWeek.monday);
              }}
            >
              Abrir esta semana <ArrowRight size={17} />
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
