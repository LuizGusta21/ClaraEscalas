import { isWeeklyModel } from "../domain/rotation";
import { shiftEnd, shiftLabel } from "../domain/hours";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  LockKeyhole,
  ShieldCheck,
  Users,
  CircleAlert,
  CircleCheck,
  LayoutGrid,
  Rows3,
  Maximize2,
  Pencil,
  Send,
  Timer,
  UserRoundX,
  Scale,
} from "lucide-react";
import type { AppData, Employee, Week } from "../domain/types";
import { addDays, mondayOf, todayCivil, weeksBetween } from "../domain/dates";
import { modelForWeek, nextRestChange } from "../domain/rotation";
import { rhythmLabel } from "../domain/restPlan";
import { weekOvertime } from "../domain/overtime";
import { diagnoseCapacity } from "../domain/capacity";
import { Avatar, Badge, Notice, PageHeading } from "../components/ui";
import { fmt, hours, modelNames, restingOnly } from "../components/format";
import WeekMatrix from "./WeekMatrix";
import KeepLoadNotice from "./KeepLoadNotice";
import HoursPanel, { type HoursPeriod } from "./hours/HoursPanel";
import SundayPanel from "./SundayPanel";
import FirstSteps, { type FirstStep } from "./FirstSteps";
import WeekInsight from "./WeekInsight";
import { chooseWeekInsight } from "./weekInsightChoice";
import { DayKindTag } from "../components/DayKind";
import { holidayDays, weekNeeds } from "../domain/profileInsights";
import { useFitAnalysis } from "./suggestions/useFitAnalysis";
import { capacityHeadline } from "./capacity/headline";
import type { QuickEditTarget } from "./QuickEditDialog";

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
  onCapacity: () => void;
  /** Opens the rules (days, hours and rest), for example to open on Sunday. */
  onOpenRules: () => void;
  /** Opens the movement questionnaire. */
  onProfile: () => void;
  /** Opens the rules with "Manter carga cheia" on, to preview it. */
  onKeepLoad: () => void;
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

/** The week at a glance: covered?, who works/rests today, overtime, shared? */
function WeekStatus({
  data,
  week,
  overtime,
  onNavigate,
  onQuickEdit,
}: {
  data: AppData;
  week: Week;
  overtime: ReturnType<typeof weekOvertime>;
  onNavigate: (page: string) => void;
  onQuickEdit: (target: QuickEditTarget) => void;
}) {
  const open = week.days.filter((day) => !day.closed);
  const short = open.filter((day) => day.working.length < day.minimum);
  const today = todayCivil();
  const reference =
    week.days.find((day) => day.date === today) ?? open[0] ?? week.days[0];
  const isToday = reference.date === today;
  const name = (id: string) =>
    week.employees.find((e) => e.id === id)?.name ?? id;
  const totalOvertime = Object.values(overtime).reduce(
    (sum, person) => sum + person.overtimeMinutes,
    0,
  );
  const topOvertime = Object.values(overtime)
    .filter((person) => person.overtimeMinutes > 0)
    .sort((a, b) => b.overtimeMinutes - a.overtimeMinutes);
  const hasLimits =
    Object.keys(week.weeklyLimits ?? {}).length > 0 ||
    data.settings.dailyHoursLimit !== undefined;
  const latest = data.publications
    .filter((p) => p.weekMonday === week.monday)
    .at(-1);
  const revising = data.revisions.includes(week.monday);
  return (
    <section className="week-status" aria-label="Resumo da semana">
      <div className={`status-tile ${short.length ? "bad" : "ok"}`}>
        <span className="status-icon">
          {short.length ? <CircleAlert size={20} /> : <CircleCheck size={20} />}
        </span>
        <div>
          <span>Gente suficiente?</span>
          <strong>
            {open.length - short.length} de {open.length} dias cobertos
          </strong>
          <small>
            {short.length
              ? short
                  .slice(0, 2)
                  .map(
                    (day) =>
                      `${day.label.split("-")[0].toLowerCase()}: falta ${day.minimum - day.working.length}`,
                  )
                  .join(" · ") +
                (short.length > 2 ? ` · +${short.length - 2}` : "")
              : "Todos os dias abertos com o mínimo"}
          </small>
        </div>
      </div>
      <button
        type="button"
        className="status-tile"
        onClick={() =>
          onQuickEdit({ monday: week.monday, date: reference.date })
        }
      >
        <span className="status-icon violet">
          <Users size={20} />
        </span>
        <div>
          <span>
            {isToday ? "Hoje" : reference.label.split("-")[0]} ·{" "}
            {fmt(reference.date)}
          </span>
          <strong>
            {reference.closed
              ? "Fechado"
              : `${reference.working.length} ${reference.working.length === 1 ? "trabalha" : "trabalham"}`}
          </strong>
          <small>
            {restingOnly(reference).length
              ? `Folga: ${restingOnly(reference).map(name).join(", ")}`
              : "Ninguém de folga"}
            {reference.unavailable.length > 0 &&
              ` · Ausente: ${reference.unavailable.map(name).join(", ")}`}
          </small>
        </div>
      </button>
      <div className={`status-tile ${totalOvertime ? "warn" : "ok"}`}>
        <span className="status-icon">
          <Timer size={20} />
        </span>
        <div>
          <span>Hora extra prevista</span>
          <strong>{totalOvertime ? hours(totalOvertime) : "Nenhuma"}</strong>
          <small>
            {totalOvertime
              ? topOvertime
                  .slice(0, 2)
                  .map(
                    (person) =>
                      `${name(person.employeeId)} +${hours(person.overtimeMinutes)}`,
                  )
                  .join(" · ")
              : hasLimits
                ? "Dentro dos limites definidos"
                : "Defina o limite de horas em Equipe"}
          </small>
        </div>
      </div>
      <button
        type="button"
        className={`status-tile ${latest && !revising ? "ok" : "neutral"}`}
        onClick={() => onNavigate("relatorio")}
      >
        <span className="status-icon">
          <Send size={20} />
        </span>
        <div>
          <span>Equipe avisada?</span>
          <strong>
            {latest
              ? revising
                ? `Revisão da v${latest.version}`
                : `Enviada · v${latest.version}`
              : "Ainda não enviada"}
          </strong>
          <small>
            {latest && !revising
              ? "Versão protegida"
              : "Gere a imagem e envie no WhatsApp"}
          </small>
        </div>
      </button>
    </section>
  );
}

/** One plain sentence about the week, before any number or table. */
function WeekVerdict({ week }: { week: Week }) {
  const open = week.days.filter((day) => !day.closed);
  const short = open.filter((day) => day.working.length < day.minimum);
  if (!open.length) return null;
  return (
    <p
      className={`week-verdict ${short.length ? "bad" : "ok"}`}
      role="status"
    >
      {short.length ? <CircleAlert size={20} /> : <CircleCheck size={20} />}
      <span>
        {short.length
          ? `Atenção: falta gente em ${short.map((day) => day.label).join(", ")}. Toque no dia para resolver.`
          : `Esta semana está completa: os ${open.length} dias abertos têm gente suficiente.`}
      </span>
    </p>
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
  onOpenRules,
  onProfile,
  onKeepLoad,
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
  const otherIssues = week.issues.filter((i) => !holidayIssues.includes(i));
  const serious = otherIssues.filter((issue) => issue.severity === "error");
  const warnings = otherIssues.filter((issue) => issue.severity !== "error");
  // Essential mode summarizes many warnings, but a few stay visible: hours and
  // rest alerts are never hidden behind a menu.
  const [showWarnings, setShowWarnings] = useState(
    !essential || warnings.length <= 3,
  );
  const people = useMemo(
    () => new Map(week.employees.map((employee) => [employee.id, employee])),
    [week],
  );
  const find = (id: string) => people.get(id)!;
  const diagnosis = useMemo(() => {
    try {
      return diagnoseCapacity(data, week.monday);
    } catch {
      return null;
    }
  }, [data, week.monday]);
  const headline = diagnosis ? capacityHeadline(diagnosis) : null;
  // The suggested way to reach the minimum, in one line (details in the
  // panel). Computed after the week is on screen and loaded on demand, so the
  // coverage engine stays out of the opening download.
  const [suggestion, setSuggestion] = useState<{
    data: AppData;
    monday: string;
    text: string | null;
  } | null>(null);
  const missingPeople = Boolean(headline && headline.tone !== "ok");
  useEffect(() => {
    if (!missingPeople) return;
    let active = true;
    void Promise.all([
      import("../domain/coveragePlan"),
      import("../domain/coverageAdvisor"),
    ])
      .then(([plan, advisor]) => {
        if (!active) return;
        let text: string | null = null;
        try {
          const advice = plan.adviseCoverageFor(data, week.monday);
          const chosen =
            advice.status === "enough"
              ? undefined
              : advice.strategies.find((s) => s.kind === advice.recommended);
          if (chosen)
            text = `${chosen.title} · ${advisor.strategyCostText(chosen)}`;
        } catch {
          text = null;
        }
        setSuggestion({ data, monday: week.monday, text });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [missingPeople, data, week.monday]);
  const suggested =
    suggestion && suggestion.data === data && suggestion.monday === week.monday
      ? suggestion.text
      : null;
  const overtime = useMemo(
    () => weekOvertime(week, data.settings),
    [week, data.settings],
  );
  const shortDays = week.days.filter(
    (day) => !day.closed && day.working.length < day.minimum,
  );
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
      : "Rodízio: a folga muda toda semana";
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
      <WeekVerdict week={week} />
      {firstSteps && (
        <FirstSteps steps={firstSteps.steps} onHide={firstSteps.onHide} />
      )}
      <KeepLoadNotice data={data} onPreview={onKeepLoad} />
      <HoursPanel
        data={data}
        week={week}
        period={period}
        onPeriod={setPeriod}
        onWeek={onWeek}
        onTeam={() => onNavigate("equipe")}
      />
      {period === "week" && (
        <>
          <section className="week-toolbar" aria-label="Navegação de semanas">
            <div className="week-label">
              <span className="calendar-tile">
                <CalendarDays size={23} />
              </span>
              <div>
                <h2>
                  {fmt(
                    week.monday,
                    week.monday.slice(0, 7) !==
                      addDays(week.monday, 6).slice(0, 7)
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
                  Modelo {modelNames[week.model]}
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
          <WeekStatus
            data={data}
            week={week}
            overtime={overtime}
            onNavigate={onNavigate}
            onQuickEdit={onQuickEdit}
          />
          {(headline?.tone !== "ok" || shortDays.length > 0) &&
            diagnosis &&
            headline && (
              <section
                className={`diagnosis-card ${headline.tone === "ok" ? "warn" : headline.tone}`}
              >
                <span className="diagnosis-icon" aria-hidden="true">
                  {headline.tone === "bad" ? (
                    <UserRoundX size={22} />
                  ) : (
                    <Scale size={22} />
                  )}
                </span>
                <div>
                  {headline.tone !== "ok" ? (
                    <>
                      <strong>{headline.title}</strong>
                      <p>{headline.detail}</p>
                      {suggested && (
                        <p className="diagnosis-suggestion">
                          <b>Sugestão:</b> {suggested}.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <strong>Falta gente nesta semana</strong>
                      <p>
                        {shortDays
                          .map(
                            (day) =>
                              `${day.label}: ${day.working.length} de ${day.minimum}`,
                          )
                          .join(" · ")}
                        . A equipe dá conta numa semana normal: veja quem pode
                        cobrir.
                      </p>
                    </>
                  )}
                </div>
                <div className="diagnosis-actions">
                  {shortDays.length > 0 && (
                    <button
                      type="button"
                      className="button primary small"
                      onClick={() => edit(shortDays[0].date)}
                    >
                      Resolver {shortDays[0].label.split("-")[0].toLowerCase()}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button secondary small"
                    onClick={onCapacity}
                  >
                    Comparar contratar × hora extra
                  </button>
                </div>
              </section>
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
                    onClick={() => setShowWarnings(true)}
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
              <button
                className="text-button"
                onClick={() => onNavigate("gestao")}
              >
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
                          {!day.closed && needOf.get(day.date) && (
                            <DayKindTag
                              kind={needOf.get(day.date)!.kind}
                              need={needOf.get(day.date)!.need}
                            />
                          )}
                        </div>
                        <div className="day-time">
                          <Clock3 size={13} />
                          {day.closed
                            ? "Unidade fechada"
                            : `${day.shift.start} – ${shiftEnd(day.shift)}`}{" "}
                          {!day.closed && (
                            <span>· {day.shift.breakMinutes}min intervalo</span>
                          )}
                        </div>
                      </div>
                      <div className="day-head-side">
                        <span className="day-date">
                          {day.date === today && (
                            <em className="today-tag">hoje</em>
                          )}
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
                        <span>
                          {day.working.length ? day.working.length : ""}
                        </span>
                      </span>
                      {day.closed ? (
                        <p className="closed-message">
                          Descanso para toda a equipe.
                          {day.weekday === 6 && !day.holiday && (
                            <button
                              type="button"
                              className="text-button"
                              onClick={onOpenRules}
                            >
                              Abrir aos domingos
                            </button>
                          )}
                        </p>
                      ) : (
                        <div className="person-list">
                          {day.working.map((id) => (
                            <PersonChip
                              key={id}
                              employee={find(id)}
                              note={
                                day.extra?.includes(id)
                                  ? "chamada extra"
                                  : day.personShifts?.[id]
                                    ? shiftLabel(day.personShifts[id])
                                    : undefined
                              }
                              onClick={() => edit(day.date, id)}
                            />
                          ))}
                        </div>
                      )}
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
                    <footer>
                      <span
                        className={`coverage-dot ${day.issues.some((i) => i.severity === "error") ? "bad" : ""}`}
                      />
                      {day.closed
                        ? "Unidade fechada"
                        : `${day.working.length} em serviço · mínimo de ${day.minimum}`}
                      {!day.closed && day.working.length < day.minimum ? (
                        <button
                          type="button"
                          className="coverage-status action"
                          onClick={() => edit(day.date)}
                        >
                          Atenção · resolver
                        </button>
                      ) : (
                        <span className="coverage-status">
                          {day.closed ? "Fechada" : "Cobertura OK"}
                        </span>
                      )}
                    </footer>
                  </article>
                ))}
            </div>
          )}
          {!isWeeklyModel(week.model) && (
            <div className="sunday">
              <span>
                <Coffee size={16} />
                <strong>Domingo, {fmt(addDays(week.monday, 6))}</strong> ·
                fechado, sem início de turno
              </span>
              <button
                type="button"
                className="text-button"
                onClick={onOpenRules}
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
          <div className="week-bottom">
            <section className="team-summary">
              <div className="section-title">
                <h3>Horas de cada pessoa</h3>
                <span>Toque para ver a semana da pessoa</span>
              </div>
              <div className="team-hours">
                {week.employees.map((e) => {
                  const person = overtime[e.id];
                  return (
                    <button
                      type="button"
                      key={e.id}
                      className="team-hours-person"
                      onClick={() => edit(week.monday, e.id)}
                      aria-label={`${e.name}: ${hours(week.minutes[e.id] ?? 0)} na semana${person?.overtimeMinutes ? `, ${hours(person.overtimeMinutes)} de hora extra` : ""}`}
                    >
                      <Avatar employee={e} />
                      <span>
                        {e.name}
                        <strong>{hours(week.minutes[e.id] ?? 0)}</strong>
                        {person?.overtimeMinutes > 0 && (
                          <Badge tone="amber">
                            +{hours(person.overtimeMinutes)} extra
                          </Badge>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
            {!essential && (
              <button
                className="cycle-teaser"
                onClick={() => onNavigate("ciclo")}
              >
                <span className="teaser-icon">
                  <ShieldCheck size={24} />
                </span>
                <span>
                  <strong>Rodízio das próximas semanas</strong>
                  <small>
                    Quem folga em cada sábado e domingo, pessoa por pessoa.
                  </small>
                </span>
                <ArrowRight size={20} />
              </button>
            )}
          </div>
          <div className="week-caption">
            <span>
              {modelNames[week.model]} <span>·</span>{" "}
              {isWeeklyModel(week.model)
                ? rhythm
                : `Rodízio de ${week.employees.length} semanas`}
            </span>
            <span>
              <ShieldCheck size={13} /> Alterações sempre com prévia
            </span>
          </div>
        </>
      )}
    </>
  );
}
