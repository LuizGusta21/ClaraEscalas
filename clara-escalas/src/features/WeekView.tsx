import { isWeeklyModel } from "../domain/rotation";
import { shiftEnd, shiftLabel } from "../domain/hours";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  LockKeyhole,
  CircleAlert,
  LayoutGrid,
  Rows3,
  Maximize2,
  Pencil,
  Send,
  UserPlus,
  UserRoundX,
} from "lucide-react";
import type { AppData, Employee, Week } from "../domain/types";
import { addDays, mondayOf, todayCivil, weeksBetween } from "../domain/dates";
import { sameShift } from "../domain/engine";
import {
  dayWindow,
  isCoverageIssue,
  missingPeople,
  sameBreak,
  turnGroups,
} from "../domain/dayTurns";
import { modelForWeek, nextRestChange } from "../domain/rotation";
import { rhythmLabel } from "../domain/restPlan";
import { weekOvertime } from "../domain/overtime";
import { Avatar, Notice, PageHeading } from "../components/ui";
import { fmt, hours, regimeLabel, restingOnly } from "../components/format";
import WeekMatrix from "./WeekMatrix";
import NewWayNotice from "./NewWayNotice";
import WeekStatus from "./WeekStatus";
import type { OpenSchedule } from "./schedule/answers";
import HoursPanel, { type HoursPeriod } from "./hours/HoursPanel";
import SundayPanel from "./SundayPanel";
import FirstSteps, { type FirstStep } from "./FirstSteps";
import WeekInsight from "./WeekInsight";
import { chooseWeekInsight } from "./weekInsightChoice";
import { DayKindTag } from "../components/DayKind";
import { holidayDays, weekNeeds } from "../domain/profileInsights";
import { useFitAnalysis } from "./suggestions/useFitAnalysis";
import type { QuickEditTarget } from "./QuickEditDialog";
import LawCard from "./law/LawCard";

interface Props {
  data: AppData;
  week: Week;
  experienceLevel: "essential" | "guided" | "complete";
  onWeek: (monday: string) => void;
  onNavigate: (page: string) => void;
  onSwap: () => void;
  onAbsence: () => void;
  onRevision: () => void;
  onQuickEdit: (target: QuickEditTarget) => void;
  /** Compares hiring with overtime calls, in money. */
  onCapacity: () => void;
  /** Opens the adaptation to the new working-time law (EC 141/2026). */
  onLaw?: () => void;
  /** Opens Montar escala, at a part of it or trying a way out. */
  onSchedule: OpenSchedule;
  /** Opens the movement questionnaire. */
  onProfile: () => void;
  /** Checklist shown for a few weeks after the first setup. */
  firstSteps?: { steps: FirstStep[]; onHide: () => void };
}
const HIDDEN_INSIGHT = "clara.insight.hidden";
function hiddenInsight(): string {
  try {
    return sessionStorage.getItem(HIDDEN_INSIGHT) ?? "";
  } catch {
    return "";
  }
}

function PersonChip({
  employee,
  rest = false,
  absent = false,
  note,
  onClick,
}: {
  employee: Employee;
  rest?: boolean;
  /** Absence, vacation or leave on this day: tapping offers to undo it. */
  absent?: boolean;
  note?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`person person-button ${rest ? "rest-person" : ""} ${absent ? "absent-person" : ""}`}
      title={`${employee.name}: ver ações`}
      aria-label={`${employee.name}${absent ? ", ausente" : ""}${note ? `, ${note}` : ""}: ver ações`}
      onClick={onClick}
    >
      <Avatar employee={employee} small />
      {employee.name}
      {note && <small className="person-note">{note}</small>}
    </button>
  );
}


export default function WeekView({
  data,
  week,
  experienceLevel,
  onWeek,
  onNavigate,
  onSwap,
  onAbsence,
  onRevision,
  onQuickEdit,
  onCapacity,
  onLaw,
  onSchedule,
  onProfile,
  firstSteps,
}: Props) {
  const [view, setView] = useState<"days" | "people">("days");
  const [period, setPeriod] = useState<HoursPeriod>("week");
  const [hidden, setHidden] = useState(hiddenInsight);
  const profile = data.settings.demandProfile;
  const eves = useMemo(
    () => holidayDays(data, week.monday, addDays(week.monday, 7)).eves,
    [data, week.monday],
  );
  const needs = useMemo(
    () => (profile ? weekNeeds(week, profile, eves) : []),
    [week, profile, eves],
  );
  const needOf = useMemo(
    () => new Map(needs.map((day) => [day.date, day])),
    [needs],
  );
  // The 52-week analysis runs in a Web Worker; the week never waits for it.
  const fit = useFitAnalysis(data, Boolean(profile));
  const insight = chooseWeekInsight(
    Boolean(profile),
    needs,
    fit.analysis,
    todayCivil(),
  );
  const showInsight =
    insight !== null &&
    insight.id !== hidden &&
    !(insight.action.kind === "profile" && firstSteps);
  const essential = experienceLevel === "essential";
  const latest = data.publications
    .filter((p) => p.weekMonday === week.monday)
    .at(-1);
  const revising = data.revisions.includes(week.monday);
  const holidayIssues = week.issues.filter(
    (i) => i.code.includes("holiday") || i.code.includes("HOLIDAY"),
  );
  const otherIssues = week.issues.filter(
    (i) => !holidayIssues.includes(i) && !isCoverageIssue(i),
  );
  const serious = otherIssues.filter((issue) => issue.severity === "error");
  const warnings = otherIssues.filter((issue) => issue.severity !== "error");
  // Essential mode summarizes many warnings, but a few stay visible: hours and
  // rest alerts are never hidden behind a menu. Reset when navigating weeks.
  const [warningOverride, setWarningOverride] = useState<{
    monday: string;
    open: boolean;
  } | null>(null);
  const showWarnings =
    warningOverride?.monday === week.monday
      ? warningOverride.open
      : !essential || warnings.length <= 3;
  const people = useMemo(
    () => new Map(week.employees.map((employee) => [employee.id, employee])),
    [week],
  );
  const find = (id: string) => people.get(id)!;
  const overtime = useMemo(
    () => weekOvertime(week, data.settings, data.events),
    [week, data.settings, data.events],
  );
  const short = week.days.some((day) => missingPeople(day) > 0);
  const version = modelForWeek(data, week.monday);
  // Before the first rule there is no schedule yet: the week is a projection.
  const firstMonday = data.modelVersions
    .map((item) => item.effectiveFrom)
    .sort()[0];
  const beforeStart = Boolean(firstMonday && week.monday < firstMonday);
  const turnover = useMemo(() => {
    const weekIndex = weeksBetween(version.anchorMonday, week.monday);
    const changes = week.employees
      .map((employee) =>
        nextRestChange(
          version,
          version.startingPositions[employee.id],
          weekIndex,
        ),
      )
      .filter(
        (change): change is NonNullable<typeof change> => change !== null,
      );
    if (!changes.length) return null;
    return Math.min(...changes.map((change) => change.inWeeks));
  }, [version, week]);
  const rhythm = week.restRhythm
    ? rhythmLabel(week.restRhythm)
    : isWeeklyModel(week.model)
      ? "Folgas fixas"
      : `Rodízio de ${week.employees.length} semanas: a folga muda toda semana`;
  const today = todayCivil();
  const edit = (date: string, employeeId?: string) =>
    onQuickEdit({
      monday: week.monday,
      date,
      ...(employeeId ? { employeeId } : {}),
    });
  return (
    <>
      <PageHeading
        title="Escala da semana"
        description="Toque em um dia ou em uma pessoa para trocar folga, marcar falta ou mudar horário."
        action={
          <div className="heading-actions">
            {!essential && (
              <button
                className="button secondary"
                onClick={() => onNavigate("ciclo")}
              >
                <Maximize2 size={17} /> Abrir agenda
              </button>
            )}
            <button
              className="button primary"
              onClick={() => onNavigate("relatorio")}
            >
              <Send size={17} /> Enviar para a equipe <ArrowRight size={17} />
            </button>
          </div>
        }
      />
      <section className="week-toolbar" aria-label="Navegação de semanas">
        <div className="week-label">
          <span className="calendar-tile">
            <CalendarDays size={23} />
          </span>
          <div>
            <h2>
              {fmt(
                week.monday,
                week.monday.slice(0, 7) !== addDays(week.monday, 6).slice(0, 7)
                  ? { day: "numeric", month: "short" }
                  : { day: "numeric" },
              )}{" "}
              a{" "}
              {fmt(addDays(week.monday, 6), {
                day: "numeric",
                month: "long",
              })}
              <span className="year"> {week.monday.slice(0, 4)}</span>
            </h2>
            <span>
              {isWeeklyModel(week.model)
                ? week.restRhythm && week.restRhythm.cycleLength > 1
                  ? `Semana ${week.cycleWeek} de ${week.restRhythm.cycleLength}`
                  : "Padrão semanal"
                : `Semana ${week.cycleWeek} de ${week.employees.length}`}{" "}
              <span className="dot-separator" aria-hidden="true">
                ·
              </span>{" "}
              {regimeLabel(week)}
            </span>
          </div>
        </div>
        <div className="week-controls">
          <label className="date-jump" title="Ir para uma data">
            <CalendarDays size={17} />
            <input
              aria-label="Ir para data"
              type="date"
              value={week.monday}
              onChange={(e) =>
                e.target.value && onWeek(mondayOf(e.target.value))
              }
            />
          </label>
          <button
            className="button small subtle"
            onClick={() => onWeek(mondayOf(todayCivil()))}
          >
            Hoje
          </button>
          <div className="arrow-controls">
            <button
              aria-label="Semana anterior"
              className="icon-button"
              onClick={() => onWeek(addDays(week.monday, -7))}
            >
              <ChevronLeft size={19} />
            </button>
            <button
              aria-label="Próxima semana"
              className="icon-button"
              onClick={() => onWeek(addDays(week.monday, 7))}
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>
      </section>
      <WeekStatus
        data={data}
        week={week}
        overtime={overtime}
        sent={Boolean(latest && !revising)}
        askToSend={!beforeStart}
        today={today}
        onDay={(date) => edit(date)}
        onSchedule={onSchedule}
      />
      {short && !essential && (
        <button
          type="button"
          className="text-button wk-compare"
          onClick={onCapacity}
        >
          Comparar o custo de contratar e de pagar hora extra{" "}
          <ArrowRight size={15} />
        </button>
      )}
      {firstSteps && (
        <FirstSteps steps={firstSteps.steps} onHide={firstSteps.onHide} />
      )}
      {onLaw && <LawCard data={data} week={week} onAdapt={onLaw} />}
      {!version.brief &&
        !data.modelVersions.some((item) => Boolean(item.brief)) &&
        !short && <NewWayNotice onOpen={() => onSchedule("result")} />}
      {beforeStart && (
        <div className="publication-strip review pre-start" role="status">
          <CalendarDays size={17} />
          <span>
            A escala começa em {fmt(firstMonday)}. Esta semana vem antes do
            início: é só uma projeção do rodízio, para consulta.
          </span>
          <button
            type="button"
            className="text-button"
            onClick={() => onWeek(firstMonday)}
          >
            Ir para a primeira semana
          </button>
        </div>
      )}
      {holidayIssues.length > 0 && (
        <div className="holiday-banner">
          <span className="holiday-banner-icon">
            <CalendarDays size={20} />
          </span>
          <div>
            <strong>Um feriado pede sua atenção</strong>
            <span>
              {week.days
                .filter(
                  (d) =>
                    d.holiday &&
                    (d.holiday.operation === "needs_review" ||
                      d.holiday.verification !== "confirmed"),
                )
                .map((d) => `${fmt(d.date)} · ${d.holiday!.title}`)
                .join(" · ")}
              . Confirme o funcionamento da unidade.
            </span>
          </div>
          <button onClick={() => onNavigate("feriados")}>
            Revisar feriado <ArrowRight size={16} />
          </button>
        </div>
      )}
      {otherIssues.length > 0 && (
        <div className="issue-list">
          {serious.map((issue, i) => (
            <Notice key={`e${i}`} tone="red">
              {issue.message}
              {issue.authorized && " · Exceção autorizada"}
            </Notice>
          ))}
          {warnings.length > 0 &&
            (showWarnings ? (
              warnings.map((issue, i) => (
                <Notice key={`w${i}`} tone="amber">
                  {issue.message}
                  {issue.authorized && " · Exceção autorizada"}
                </Notice>
              ))
            ) : (
              <button
                type="button"
                className="warnings-toggle"
                onClick={() =>
                  setWarningOverride({ monday: week.monday, open: true })
                }
              >
                <CircleAlert size={16} /> {warnings.length}{" "}
                {warnings.length === 1
                  ? "aviso de horas ou descanso"
                  : "avisos de horas ou descanso"}{" "}
                · ver detalhes
              </button>
            ))}
        </div>
      )}
      {latest && (
        <div className={`publication-strip ${revising ? "review" : ""}`}>
          <LockKeyhole size={17} />
          <span>
            {revising
              ? `Alterações pendentes. A versão ${latest.version} continua preservada no histórico.`
              : `Esta escala foi publicada pelo gestor. A versão ${latest.version} está protegida.`}
          </span>
          {!revising && (
            <button className="text-button" onClick={onRevision}>
              Criar revisão
            </button>
          )}
        </div>
      )}
      {showInsight && insight && (
        <WeekInsight
          choice={insight}
          onProfile={onProfile}
          onSuggestions={() => onNavigate("sugestoes")}
          onCall={(date) => edit(date)}
          onHide={() => {
            try {
              sessionStorage.setItem(HIDDEN_INSIGHT, insight.id);
            } catch {
              /* the choice lasts while this screen is open */
            }
            setHidden(insight.id);
          }}
        />
      )}
      <div className="section-toolbar">
        <div>
          <h2>
            Quem trabalha e quem folga{" "}
            <span className="mini-label">
              {week.days[6].closed ? "seg a sáb" : "seg a dom"}
            </span>
          </h2>
          <p className="rhythm-line">
            <ArrowLeftRight size={14} /> {rhythm}
            {turnover !== null &&
              ` · próxima virada em ${fmt(addDays(week.monday, turnover * 7))}`}
          </p>
        </div>
        <div className="actions-inline">
          <button className="button secondary small" onClick={onSwap}>
            <ArrowLeftRight size={16} /> Trocar folga
          </button>
          <button className="button secondary small" onClick={onAbsence}>
            <UserRoundX size={16} /> Faltou alguém
          </button>
        </div>
      </div>
      <div className="week-viewbar">
        <div
          className="segmented"
          role="group"
          aria-label="Visualização da semana"
        >
          <button
            className={view === "days" ? "active" : ""}
            aria-pressed={view === "days"}
            onClick={() => setView("days")}
          >
            <LayoutGrid size={15} /> Por dia
          </button>
          <button
            className={view === "people" ? "active" : ""}
            aria-pressed={view === "people"}
            onClick={() => setView("people")}
          >
            <Rows3 size={15} /> Por pessoa
          </button>
        </div>
        {!essential && (
          <button className="text-button" onClick={() => onNavigate("gestao")}>
            Analisar o período <ArrowRight size={15} />
          </button>
        )}
      </div>
      {view === "people" ? (
        <WeekMatrix
          week={week}
          onCell={(date, employeeId) => edit(date, employeeId)}
        />
      ) : (
        <div className="day-grid">
          {week.days
            .filter((d) => d.weekday < 6 || isWeeklyModel(week.model))
            .map((day) => (
              <article
                className={`day-card ${day.weekday === 5 ? "saturday" : ""} ${day.weekday === 6 ? "sunday-card" : ""} ${day.holiday ? "holiday-card" : ""} ${day.closed ? "closed" : ""} ${day.date === today ? "today" : ""}`}
                key={day.date}
                data-testid={`day-${day.weekday}`}
              >
                <header>
                  <div>
                    <div className="day-title">
                      <h3>{day.label}</h3>
                      {day.date === today && (
                        <em className="today-tag">hoje</em>
                      )}
                      {!day.closed && needOf.get(day.date) && (
                        <DayKindTag
                          kind={needOf.get(day.date)!.kind}
                          need={needOf.get(day.date)!.need}
                        />
                      )}
                    </div>
                    <div className="day-time">
                      <Clock3 size={13} />
                      {day.closed ? "Unidade fechada" : dayWindow(day)}{" "}
                      {!day.closed &&
                        sameBreak(day) &&
                        day.shift.breakMinutes > 0 && (
                          <span>· {hours(day.shift.breakMinutes)} de almoço</span>
                        )}
                    </div>
                  </div>
                  <div className="day-head-side">
                    <span className="day-date">
                      {fmt(day.date, { day: "2-digit" })}
                      <small>
                        {fmt(day.date, { month: "short" }).replace(".", "")}
                      </small>
                    </span>
                    {!day.closed && (
                      <button
                        type="button"
                        className="icon-button day-edit"
                        aria-label={`Editar ${day.label}, ${fmt(day.date)}`}
                        title="Mudar horário, cobrir falta ou chamar alguém"
                        onClick={() => edit(day.date)}
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                  </div>
                </header>
                {day.holiday && (
                  <div
                    className={`holiday-label ${day.holiday.operation === "needs_review" ? "pending" : ""}`}
                  >
                    <CalendarDays size={12} />
                    {day.holiday.title}
                    {day.holiday.operation === "needs_review" && (
                      <span>Revisar</span>
                    )}
                  </div>
                )}
                <div className="day-people">
                  <span className="micro-label">
                    {day.closed ? "Funcionamento" : "Trabalham"}{" "}
                    <span>{day.working.length ? day.working.length : ""}</span>
                  </span>
                  {day.closed ? (
                    <p className="closed-message">
                      Descanso para toda a equipe.
                      {day.weekday === 6 && !day.holiday && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => onSchedule("hours")}
                        >
                          Abrir aos domingos
                        </button>
                      )}
                    </p>
                  ) : (
                    turnGroups(day).map((turn, index) => (
                      <div
                        key={turn.label}
                        className={turn.label ? "wk-turn" : undefined}
                      >
                        {turn.label && (
                          <span className={`wk-turn-name turn-${index}`}>
                            <i aria-hidden="true" />
                            <strong>{turn.label}</strong>{" "}
                            {turn.shift.start} – {shiftEnd(turn.shift)}
                          </span>
                        )}
                        <div className="person-list">
                          {turn.people.map((id) => {
                            const own = day.personShifts?.[id];
                            return (
                              <PersonChip
                                key={id}
                                employee={find(id)}
                                note={
                                  day.extra?.includes(id)
                                    ? "chamada extra"
                                    : own && !sameShift(own, turn.shift)
                                      ? shiftLabel(own)
                                      : undefined
                                }
                                onClick={() => edit(day.date, id)}
                              />
                            );
                          })}
                          {turn.people.length === 0 && (
                            <span className="no-rest">Ninguém ainda</span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  {!day.closed && (
                    <div className="rest-area">
                      <span className="micro-label">
                        <Coffee size={13} /> Folgam
                      </span>
                      <div className="person-list">
                        {restingOnly(day).length ? (
                          restingOnly(day).map((id) => (
                            <PersonChip
                              key={id}
                              employee={find(id)}
                              rest
                              onClick={() => edit(day.date, id)}
                            />
                          ))
                        ) : (
                          <span className="no-rest">Ninguém de folga</span>
                        )}
                      </div>
                    </div>
                  )}
                  {day.unavailable.length > 0 && (
                    <div className="unavailable">
                      <span className="micro-label">Ausentes</span>
                      <div className="person-list">
                        {day.unavailable.map((id) => (
                          <PersonChip
                            key={id}
                            employee={find(id)}
                            absent
                            onClick={() => edit(day.date, id)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                {missingPeople(day) > 0 && (
                  <footer>
                    <span className="coverage-dot bad" />
                    {day.working.length < day.minimum
                      ? `${day.working.length} de ${day.minimum} pessoas`
                      : "Falta gente em um turno"}
                    <button
                      type="button"
                      className="coverage-status action"
                      onClick={() => edit(day.date)}
                    >
                      <UserPlus size={14} /> Chamar alguém
                    </button>
                  </footer>
                )}
              </article>
            ))}
        </div>
      )}
      {!isWeeklyModel(week.model) && (
        <div className="sunday">
          <span>
            <Coffee size={16} />
            <strong>Domingo, {fmt(addDays(week.monday, 6))}</strong> · fechado,
            sem início de turno
          </span>
          <button
            type="button"
            className="text-button"
            onClick={() => onSchedule("hours")}
          >
            Abrir aos domingos
          </button>
        </div>
      )}
      {!week.days[6].closed && (
        <SundayPanel
          data={data}
          week={week}
          onEdit={(date, employeeId) => edit(date, employeeId)}
        />
      )}
      <HoursPanel
        data={data}
        week={week}
        period={period}
        onPeriod={setPeriod}
        onWeek={onWeek}
        onTeam={() => onSchedule("team")}
        onPerson={(employeeId) => edit(week.monday, employeeId)}
      />
    </>
  );
}
