import {
  isWeeklyModel,
  modelForWeek,
  versionCycleLength,
} from "../../domain/rotation";
import { useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  Info,
  Printer,
  ShieldCheck,
  Target,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Avatar, Badge, PageHeading } from "../../components/ui";
import { fmt, hours, regimeLabel, regimeShortLabel, shortDays } from "../../components/format";
import { addDays } from "../../domain/dates";
import {
  analysisCsv,
  analysisPeriod,
  analyzeSchedule,
  shiftAnalysisPeriod,
  type AnalysisRange,
} from "../../domain/analytics";
import { getWeek } from "../../domain/engine";
import { formatMoney } from "../../domain/overtime";
import { rhythmLabel, rhythmShortLabel } from "../../domain/restPlan";
import { sundayRuleLabel, sundayRuleWeeks } from "../../domain/sundayRules";
import { mondayOf } from "../../domain/dates";
import type { AppData } from "../../domain/types";
import CapacityPanel from "../capacity/CapacityPanel";
import type { OpenSchedule } from "../schedule/answers";
import { downloadBlob } from "../report/download";
import { printManagementReport } from "./print";
import "./management.css";

const baseRangeLabels: Record<AnalysisRange, string> = {
  week: "Semana",
  cycle: "Ciclo",
  month: "Mês",
  quarter: "12 semanas",
};
const publicationLabels = {
  draft: "Rascunho",
  published: "Publicada",
  revision: "Em revisão",
};
function signedHours(minutes: number) {
  return `${minutes > 0 ? "+" : minutes < 0 ? "−" : ""}${hours(Math.abs(minutes))}`;
}
export default function ManagementReport({
  data,
  monday,
  onSelectWeek,
  onAskSalary,
  onSchedule,
}: {
  data: AppData;
  monday: string;
  onSelectWeek?: (date: string) => void;
  onAskSalary?: () => void;
  onSchedule?: OpenSchedule;
}) {
  const [range, setRange] = useState<AnalysisRange>("week");
  const [anchor, setAnchor] = useState(monday);
  const [error, setError] = useState("");
  const [shut, setShut] = useState<Set<number>>(() => new Set([5]));
  const [printing, setPrinting] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  // One computation of the reference week (it was repeated four times per render).
  const anchorWeek = useMemo(() => getWeek(data, anchor), [data, anchor]);
  // The arrangement's real cycle (2.14: it was the team size). A fixed rest
  // repeats every week, so 4 weeks show how the weekends are shared; a very
  // long rotation shows its first year.
  const fullCycle = versionCycleLength(modelForWeek(data, anchor));
  const cycleLength = fullCycle > 1 ? Math.min(fullCycle, 52) : 4;
  const rangeLabels = {
    ...baseRangeLabels,
    cycle: `${fullCycle > 1 && cycleLength === fullCycle ? "Ciclo" : "Período"} · ${cycleLength} semanas`,
  };
  const period = useMemo(
    () => analysisPeriod(anchor, range, cycleLength),
    [anchor, range, cycleLength],
  );
  const fixedPattern = isWeeklyModel(anchorWeek.model);
  // Weekly regimes may keep fixed rest days or rotate them; say which.
  const anchorRhythm = anchorWeek.restRhythm;
  const analysis = useMemo(() => analyzeSchedule(data, period), [data, period]);
  const sundayRule = sundayRuleWeeks(data.settings);
  const sundaysOpen = analysis.weeks.some((week) =>
    week.days.some((day) => day.weekday === 6 && !day.closed),
  );
  const periodText = `${fmt(period.start, { day: "2-digit", month: "short", year: "numeric" })} — ${fmt(period.end, { day: "2-digit", month: "short", year: "numeric" })}`;
  const maxMinutes = Math.max(
    1,
    ...analysis.people.flatMap((person) => [
      person.minutes,
      person.baseMinutes,
    ]),
  );
  const attentionCount =
    analysis.deficitDays.length + analysis.pendingHolidayDays.length;
  const conclusion =
    analysis.openDays === 0
      ? "Nenhum dia de operação no período"
      : analysis.deficitDays.length
        ? "A cobertura precisa de atenção"
        : analysis.pendingHolidayDays.length
          ? "A escala precisa de confirmações"
          : analysis.hasAttention
            ? "Revise os pontos do planejamento"
            : analysis.comparableCycle
              ? "O planejamento atende aos critérios avaliados"
              : "Cobertura preservada neste recorte";
  const conclusionDescription = analysis.deficitDays.length
    ? `${analysis.deficitDays.length} ${analysis.deficitDays.length === 1 ? "dia tem" : "dias têm"} menos pessoas que o mínimo configurado. Autorizar uma exceção não elimina o déficit.`
    : analysis.pendingHolidayDays.length
      ? "A cobertura está preservada na previsão atual. Confirme os feriados antes de considerar o planejamento definitivo."
      : analysis.hasAttention
        ? "A cobertura está preservada. Os detalhes abaixo indicam o que ainda precisa ser conferido."
        : analysis.comparableCycle
          ? "Cobertura mínima preservada e nenhum alerta nas semanas analisadas. Confira também o equilíbrio do rodízio e a referência de horas."
          : fixedPattern
            ? "Não há alertas no período. Confira as horas e as folgas previstas por pessoa; dias fixos não pressupõem rodízio igual de sábados."
            : "Não há alertas de cobertura neste recorte. A igualdade das folgas deve ser avaliada em um ciclo completo sob a mesma regra.";
  async function print() {
    if (!reportRef.current) return;
    setPrinting(true);
    setError("");
    // The printed report always carries every section.
    const folded = shut;
    setShut(new Set());
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await printManagementReport(reportRef.current, period.start);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setShut(folded);
      setPrinting(false);
    }
  }
  const toggle = (id: number) =>
    setShut((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const toggleButton = (id: number) => (
    <button
      type="button"
      className="management-toggle"
      aria-expanded={!shut.has(id)}
      onClick={() => toggle(id)}
    >
      {shut.has(id) ? "Mostrar detalhes" : "Ocultar detalhes"}
    </button>
  );
  return (
    <div className="management-page">
      <PageHeading
        title="Análise gerencial"
        description="Cobertura, folgas, domingos e horas do período, com os números que explicam cada conclusão. Só para a gestão."
        action={
          <div className="management-export-actions">
            <button
              className="button secondary"
              onClick={() =>
                downloadBlob(
                  new Blob([analysisCsv(analysis)], {
                    type: "text/csv;charset=utf-8",
                  }),
                  `clara_gerencial_${period.start}_${period.end}.csv`,
                )
              }
            >
              <ArrowDownToLine size={16} /> Planilha CSV
            </button>
            <button
              className="button primary"
              disabled={printing}
              onClick={print}
            >
              <Printer size={16} />
              {printing ? "Preparando…" : "Imprimir / PDF"}
            </button>
          </div>
        }
      />
      <div className="management-controls">
        <div className="segmented" aria-label="Período da análise gerencial">
          {(Object.keys(rangeLabels) as AnalysisRange[]).map((option) => (
            <button
              key={option}
              aria-pressed={range === option}
              className={range === option ? "active" : ""}
              onClick={() => setRange(option)}
            >
              {rangeLabels[option]}
            </button>
          ))}
        </div>
        <div className="management-date-control">
          <button
            className="icon-button"
            aria-label="Período gerencial anterior"
            onClick={() => setAnchor(shiftAnalysisPeriod(period, -1))}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            <CalendarDays size={16} />
            <input
              aria-label="Data de referência da análise"
              type="date"
              value={anchor}
              onChange={(event) => {
                if (event.target.value) setAnchor(event.target.value);
              }}
            />
          </label>
          <button
            className="icon-button"
            aria-label="Próximo período gerencial"
            onClick={() => setAnchor(shiftAnalysisPeriod(period, 1))}
          >
            <ChevronRight size={18} />
          </button>
          <button className="button ghost" onClick={() => setAnchor(monday)}>
            Semana selecionada
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="management-error">
          {error}
        </p>
      )}
      <div ref={reportRef} className="management-document">
        <div className="management-document-head">
          <div>
            <span className="management-kicker">
              Relatório para a gestão
            </span>
            <h2>{data.settings.companyName}</h2>
            <p>{periodText}</p>
            <p className="management-rhythm">
              Folgas:{" "}
              {analysis.weeks[0]?.week.restRhythm
                ? rhythmLabel(analysis.weeks[0].week.restRhythm)
                : fixedPattern
                  ? "folgas fixas"
                  : "rodízio semanal"}
            </p>
          </div>
          <Badge tone="violet">
            <ShieldCheck size={13} /> Uso da gestão
          </Badge>
        </div>
        <section
          className={`management-verdict ${analysis.hasAttention ? "attention" : "clear"}`}
          aria-label="Conclusão do planejamento"
        >
          <span className="management-verdict-icon">
            {analysis.hasAttention ? (
              <TriangleAlert size={24} />
            ) : (
              <Check size={26} />
            )}
          </span>
          <div>
            <span className="management-kicker">Resumo do período</span>
            <h3>{conclusion}</h3>
            <p>{conclusionDescription}</p>
          </div>
          <span className="management-verdict-number">
            {analysis.coveragePercent === null
              ? "—"
              : `${analysis.coveragePercent}%`}
            <small>
              dos dias abertos
              <br />
              com cobertura
            </small>
          </span>
        </section>
        <div className="management-metrics">
          <div>
            <span>
              <Users size={17} /> Cobertura mínima
            </span>
            <strong>
              {analysis.coveredDays}
              <small> / {analysis.openDays} dias</small>
            </strong>
            <p>
              {analysis.deficitDays.length
                ? `${analysis.deficitDays.length} abaixo do mínimo · ${analysis.authorizedDeficitDays.length} com exceção autorizada`
                : "Todos os dias abertos cobertos"}
            </p>
          </div>
          <div>
            <span>
              <Clock3 size={17} /> Horas da equipe
            </span>
            <strong>{hours(analysis.totalMinutes)}</strong>
            <p>
              {signedHours(analysis.totalMinutes - analysis.baseMinutes)} em
              relação à base do modelo
            </p>
          </div>
          <div>
            <span>
              <Coffee size={17} /> Equilíbrio do rodízio
            </span>
            <strong className="management-metric-word">
              {analysis.equityPending
                ? "Pendente"
                : analysis.comparableCycle
                  ? analysis.balancedCycle
                    ? "Equilibrado"
                    : "Revisar"
                  : fixedPattern
                    ? anchorRhythm
                      ? rhythmShortLabel(anchorRhythm)
                      : "Dias fixos"
                    : "Visão parcial"}
            </strong>
            <p>
              {analysis.comparableCycle
                ? "Comparação de um ciclo completo"
                : fixedPattern
                  ? anchorRhythm && anchorRhythm.rhythm !== "fixed"
                    ? "Compare sábados e domingos livres em Agenda → Rodízio"
                    : "Folgas seguem o padrão semanal escolhido"
                  : "Igualdade deve ser conferida em um ciclo completo"}
            </p>
          </div>
          <div>
            <span>
              <Target size={17} /> Publicações
            </span>
            <strong>
              {analysis.publishedWeeks}
              <small> / {analysis.weeks.length} semanas</small>
            </strong>
            <p>
              {analysis.revisionWeeks} em revisão ·{" "}
              {analysis.weeks.length -
                analysis.publishedWeeks -
                analysis.revisionWeeks}{" "}
              em rascunho
            </p>
          </div>
        </div>
        <section className="management-section">
          <div className="management-section-title">
            <div>
              <span className="management-kicker">1 · Cobertura dos dias</span>
              <h3>Cobertura, dia a dia</h3>
              <p>
                Pessoas em serviço / mínimo configurado. Fechamentos ficam fora
                do indicador de cobertura.
              </p>
            </div>
            <span className="management-section-total">
              {analysis.openDays} dias abertos{" "}
              <span>· {analysis.closedDays} fechados</span>
            </span>
          </div>
          <div className="management-coverage-legend">
            <span>
              <i className="covered" /> Coberto
            </span>
            <span>
              <i className="deficit" /> Abaixo do mínimo
            </span>
            <span>
              <i className="pending" /> Feriado a confirmar
            </span>
            <span>
              <i className="closed" /> Fechado
            </span>
          </div>
          <div
            className="management-table-scroll"
            role="region"
            tabIndex={0}
            aria-label="Cobertura diária por semana; role horizontalmente se necessário"
          >
            <table className="management-coverage-table">
              <thead>
                <tr>
                  <th>Semana</th>
                  {shortDays.map((day) => (
                    <th key={day}>{day}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {analysis.weeks.map((row) => (
                  <tr key={row.week.monday}>
                    <th scope="row">
                      <button
                        className="management-week-link"
                        disabled={!onSelectWeek}
                        onClick={() => onSelectWeek?.(row.week.monday)}
                      >
                        {fmt(row.week.monday)} <ArrowRight size={13} />
                      </button>
                      <small>
                        {regimeShortLabel(row.week)} ·{" "}
                        {publicationLabels[row.publication]}
                        {row.publicationVersion
                          ? ` v${row.publicationVersion}`
                          : ""}
                      </small>
                    </th>
                    {Array.from({ length: 7 }, (_, weekday) => {
                      const day = row.days.find(
                        (item) => item.weekday === weekday,
                      );
                      if (!day)
                        return (
                          <td key={weekday}>
                            <span
                              className="management-day outside"
                              aria-label="Fora do período"
                            >
                              —
                            </span>
                          </td>
                        );
                      const pending = day.issues.some(
                        (issue) => issue.code === "holiday_pending",
                      );
                      return (
                        <td key={weekday}>
                          <div
                            className={`management-day ${day.closed ? "closed" : day.deficit ? "deficit" : "covered"} ${pending ? "pending" : ""}`}
                            title={`${fmt(day.date)} · ${day.holiday?.title ? `${day.holiday.title} · ` : ""}${day.closed ? "Fechado" : `${day.working.length} em serviço; mínimo ${day.minimum}`}${pending ? " · Feriado pendente" : ""}${day.authorized ? " · Exceção autorizada" : ""}`}
                          >
                            <small>{fmt(day.date)}</small>
                            <strong>
                              {day.closed ? (
                                "Fechado"
                              ) : (
                                <>
                                  {day.working.length}
                                  <span> / {day.minimum}</span>
                                </>
                              )}
                            </strong>
                            {pending && (
                              <span className="management-day-note">
                                Confirmar
                              </span>
                            )}
                            {day.authorized && (
                              <span className="management-day-note">
                                Autorizado
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!!analysis.authorizedDeficitDays.length && (
            <p className="management-inline-note">
              <Info size={15} /> Os dias autorizados continuam destacados como
              déficit. A exceção é uma decisão registrada, não cobertura
              adicional.
            </p>
          )}
        </section>
        <section
          className={`management-section ${shut.has(2) ? "collapsed" : ""}`}
        >
          <div className="management-section-title">
            <div>
              <span className="management-kicker">2 · Horas de cada pessoa</span>
              <h3>Horas de cada pessoa no período</h3>
              <p>
                Horas previstas na escala comparadas com o rodízio original do
                mesmo período.
              </p>
            </div>
            {toggleButton(2)}
          </div>
          <div className="management-hours-grid">
            <div className="management-hours-chart">
              <div className="management-chart-legend">
                <span>
                  <i /> Previsão atual
                </span>
                <span>
                  <i className="base" /> Base do modelo
                </span>
              </div>
              {analysis.people.map((person) => (
                <div className="management-person-bar" key={person.employee.id}>
                  <div>
                    <span>
                      <Avatar employee={person.employee} small />{" "}
                      {person.employee.name}
                    </span>
                    <strong>
                      {hours(person.minutes)}{" "}
                      <small>de {hours(person.baseMinutes)} base</small>
                    </strong>
                  </div>
                  <div
                    className="management-bar-track"
                    role="img"
                    aria-label={`${person.employee.name}: ${hours(person.minutes)} previstas, base ${hours(person.baseMinutes)}`}
                  >
                    <span
                      className="base"
                      style={{
                        width: `${(person.baseMinutes / maxMinutes) * 100}%`,
                      }}
                    />
                    <span
                      className="actual"
                      style={{
                        width: `${(person.minutes / maxMinutes) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="management-hours-explanation">
              <Clock3 size={24} />
              <h4>Entenda a diferença</h4>
              <p>
                A base considera os horários e o rodízio de cada regra, sem
                trocas, feriados ou ausências. A previsão incorpora esses
                ajustes.
              </p>
              <p>
                Horas de relógio, descontando os intervalos. Não calcula
                conversão de hora noturna, adicionais, folha de pagamento ou
                banco de horas.
              </p>
              {analysis.hasWeeklyLimits ? (
                <div>
                  <strong>Máximo semanal por pessoa</strong>
                  <p>
                    {analysis.contractExceedances.length
                      ? `${analysis.contractExceedances.length} ocorrências acima do limite individual ou padrão nas semanas completas do período.`
                      : "Nenhuma ocorrência acima do limite individual ou padrão nas semanas completas do período."}{" "}
                    Semanas parciais não são proporcionalizadas. Essa comparação
                    não certifica conformidade trabalhista.
                  </p>
                </div>
              ) : (
                <p className="management-small-note">
                  Para acompanhar o máximo semanal, informe os limites em Montar
                  escala.
                </p>
              )}
            </div>
          </div>
          {analysis.contractExceedances.length > 0 && (
            <section
              className="weekly-limit-report"
              aria-label="Excessos de horas semanais"
            >
              <div className="weekly-limit-heading">
                <div>
                  <h3>Acima do máximo semanal</h3>
                  <p>
                    Semanas completas · valores vigentes na escala de cada
                    semana.
                  </p>
                </div>
                <a className="button secondary small" href="#escala">
                  Ajustar limites e horários
                </a>
              </div>
              <div className="management-table-scroll">
                <table className="management-detail-table">
                  <thead>
                    <tr>
                      <th>Pessoa</th>
                      <th>Semana de</th>
                      <th>Previsão</th>
                      <th>Máximo</th>
                      <th>Excesso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.contractExceedances.map((entry) => (
                      <tr key={`${entry.monday}-${entry.employee.id}`}>
                        <th scope="row">{entry.employee.name}</th>
                        <td>{fmt(entry.monday)}</td>
                        <td>{hours(entry.minutes)}</td>
                        <td>{entry.limitHours}h</td>
                        <td>
                          <strong>{hours(entry.excessMinutes)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <div
            className="management-table-scroll"
            role="region"
            tabIndex={0}
            aria-label="Distribuição por colaborador"
          >
            <table className="management-detail-table">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th>Horas previstas</th>
                  <th>Diferença da base</th>
                  <th>Em serviço</th>
                  <th>Folgas úteis</th>
                  <th>Folgas sábado</th>
                  {fixedPattern && <th>Folgas domingo</th>}
                  {sundaysOpen && <th>Domingos trabalhados</th>}
                  <th>Ausências*</th>
                </tr>
              </thead>
              <tbody>
                {analysis.people.map((person) => (
                  <tr key={person.employee.id}>
                    <th scope="row">{person.employee.name}</th>
                    <td>{hours(person.minutes)}</td>
                    <td
                      className={
                        person.minutes !== person.baseMinutes
                          ? "management-value-different"
                          : ""
                      }
                    >
                      {signedHours(person.minutes - person.baseMinutes)}
                    </td>
                    <td>{person.workDays} dias</td>
                    <td>
                      {person.weekdayRest}
                      <small>
                        {shortDays
                          .slice(0, 5)
                          .map(
                            (day, index) => `${day} ${person.restDays[index]}`,
                          )
                          .join(" · ")}
                      </small>
                    </td>
                    <td>
                      <span className="management-saturday-count">
                        {person.saturdayRest}
                      </span>
                      <small>base: {person.baseSaturdayRest}</small>
                    </td>
                    {fixedPattern && <td>{person.restDays[6]}</td>}
                    {sundaysOpen && (
                      <td
                        className={
                          sundayRule > 0 && person.sundayStreak >= sundayRule
                            ? "management-sunday-over"
                            : ""
                        }
                      >
                        {person.sundaysWorked}
                        <small>
                          {person.sundayStreak} seguidos no máximo
                          {sundayRule > 0 && person.sundayStreak >= sundayRule
                            ? " · fora da regra"
                            : ""}
                        </small>
                      </td>
                    )}
                    <td>{person.absenceWorkDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="management-table-note">
            Folgas são posições do rodízio, inclusive quando coincidem com
            fechamento ou ausência. Domingos são contados quando fazem parte das
            folgas do modelo. Domingos trabalhados: só domingos abertos dentro
            do período; a regra escolhida em Montar escala é{" "}
            {sundayRule > 0
              ? sundayRuleLabel(sundayRule).toLowerCase()
              : "não acompanhar"}
            . *Ausências apenas em dias abertos em que a pessoa trabalharia;
            motivos particulares não são exibidos.
          </p>
          <div
            className={`management-equity-note ${analysis.balancedCycle ? "balanced" : ""}`}
          >
            <Coffee size={19} />
            <p>
              {analysis.comparableCycle
                ? analysis.balancedCycle
                  ? "Neste ciclo completo, todos têm a mesma quantidade de folgas úteis e aos sábados, sem compensações pendentes. Feriados e ausências ainda podem produzir horas diferentes."
                  : "Este ciclo completo tem diferença na distribuição das folgas ou compensações pendentes. Confira os ajustes antes de considerar o rodízio equilibrado."
                : fixedPattern
                  ? anchorRhythm?.rhythm === "rotating"
                    ? "As folgas giram entre as pessoas. Em um recorte menor que o ciclo, as contagens podem diferir; confira sábados e domingos livres em Agenda → Rodízio."
                    : anchorRhythm?.rhythm === "hybrid"
                      ? "Cada pessoa tem um dia útil fixo e o fim de semana livre reveza. Confira os domingos livres por pessoa nas colunas acima."
                      : "Nesta jornada, os dias se repetem a cada semana. A distribuição de folgas entre pessoas pode ser diferente; confira os totais e os ajustes pendentes acima."
                  : "Este recorte não corresponde a um ciclo completo sob a mesma regra. Diferenças nas folgas podem ser naturais; selecione “Ciclo” para avaliar a igualdade."}
            </p>
          </div>
        </section>
        <section className="management-section">
          <div className="management-section-title">
            <div>
              <span className="management-kicker">3 · O que decidir agora</span>
              <h3>
                {analysis.issues.length
                  ? "O que merece sua atenção"
                  : "Critérios conferidos"}
              </h3>
              <p>
                {attentionCount
                  ? `${attentionCount} ${attentionCount === 1 ? "ocorrência" : "ocorrências"} de déficit ou feriado pendente no período. Um mesmo dia pode conter ambos.`
                  : "Acompanhe os alertas, as compensações e as versões antes de compartilhar a escala."}
              </p>
            </div>
            <Badge tone={analysis.issues.length ? "amber" : "green"}>
              {analysis.issues.length}{" "}
              {analysis.issues.length === 1 ? "alerta" : "alertas"}
            </Badge>
          </div>
          {analysis.issues.length ? (
            <ul className="management-issue-list">
              {analysis.issues.map((issue, index) => (
                <li key={`${issue.monday}-${issue.code}-${index}`}>
                  <span className={`management-issue-icon ${issue.severity}`}>
                    <TriangleAlert size={17} />
                  </span>
                  <div>
                    <strong>{issue.message}</strong>
                    <small>
                      {issue.date
                        ? fmt(issue.date, {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : `Contexto da semana completa de ${fmt(issue.monday)}`}
                      {issue.authorized ? " · Exceção autorizada" : ""}
                    </small>
                  </div>
                  {onSelectWeek && (
                    <button
                      className="icon-button management-screen-only"
                      aria-label={`Conferir alerta na semana de ${fmt(issue.monday)}`}
                      onClick={() => onSelectWeek(issue.monday)}
                    >
                      <ArrowRight size={17} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="management-checked">
              <Check size={19} />
              <span>
                Sem déficits de cobertura, feriados pendentes ou alertas nas
                semanas do período.
              </span>
            </div>
          )}
          {analysis.compensations.length > 0 && (
            <div className="management-compensations">
              <h4>Compensações do rodízio</h4>
              {analysis.compensations.map((item) => (
                <div key={item.id}>
                  <div>
                    <strong>Troca de {fmt(item.monday)}</strong>
                    <p>
                      {item.steps.length
                        ? `Compensações previstas: ${item.steps.map((date) => fmt(date)).join(", ")}.`
                        : "Sem compensação futura registrada."}
                    </p>
                  </div>
                  <Badge tone={item.pending ? "amber" : "green"}>
                    {item.pending
                      ? "Revisar equilíbrio"
                      : "Equilíbrio preservado"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </section>
        <section
          className="management-section"
          aria-label="Horas extras e custo"
        >
          <div className="management-section-title">
            <div>
              <span className="management-kicker">
                4 · Horas extras e custo
              </span>
              <h3>
                {analysis.overtime.overtimeMinutes
                  ? `${hours(analysis.overtime.overtimeMinutes)} de hora extra prevista no período`
                  : "Nenhuma hora extra prevista no período"}
              </h3>
              <p>
                Horas acima do limite diário e semanal de cada pessoa, sem
                contar a mesma hora duas vezes. Custo estimado com o salário
                informado (uso da gestão, nunca no relatório da equipe).
              </p>
            </div>
            <span className="management-section-total">
              {analysis.overtime.cost !== null
                ? formatMoney(analysis.overtime.cost)
                : "Salário não informado"}
            </span>
          </div>
          {analysis.overtime.rows.some((row) => row.overtimeMinutes > 0) ? (
            <div
              className="management-table-scroll"
              role="region"
              tabIndex={0}
              aria-label="Horas extras por colaborador"
            >
              <table className="management-detail-table">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    <th>Horas previstas</th>
                    <th>Hora extra</th>
                    <th>Em dia normal</th>
                    <th>Domingo ou feriado</th>
                    <th>Custo estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.overtime.rows
                    .filter((row) => row.overtimeMinutes > 0)
                    .map((row) => (
                      <tr key={row.employeeId}>
                        <th scope="row">{row.name}</th>
                        <td>{hours(row.minutes)}</td>
                        <td>
                          <strong>{hours(row.overtimeMinutes)}</strong>
                        </td>
                        <td>{hours(row.normalOvertimeMinutes)}</td>
                        <td>{hours(row.premiumOvertimeMinutes)}</td>
                        <td>
                          {row.cost !== null
                            ? formatMoney(row.cost)
                            : "Sem salário"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="management-checked">
              <Check size={19} />
              <span>
                {analysis.hasWeeklyLimits || data.settings.dailyHoursLimit
                  ? "Ninguém passa dos limites de horas no período."
                  : "Defina o limite de horas por semana ou por dia para acompanhar as horas extras."}
              </span>
            </div>
          )}
          {analysis.overtime.missingSalaries > 0 && (
            <p className="management-inline-note">
              <Info size={15} /> {analysis.overtime.missingSalaries} pessoa(s)
              com hora extra sem salário informado.{" "}
              {onAskSalary && (
                <button
                  type="button"
                  className="text-button management-screen-only"
                  onClick={onAskSalary}
                >
                  Informar salário para estimar custo das horas extras
                </button>
              )}
            </p>
          )}
          <CapacityPanel
            data={data}
            monday={mondayOf(period.start)}
            onAskSalary={onAskSalary}
            onSchedule={onSchedule}
          />
        </section>
        <section
          className={`management-section management-audit-section ${shut.has(5) ? "collapsed" : ""}`}
        >
          <div className="management-section-title">
            <div>
              <span className="management-kicker">5 · De onde vêm os números</span>
              <h3>De onde vêm estes números</h3>
              <p>
                Semanas publicadas usam a última versão preservada. Semanas em
                revisão usam a prévia atual.
              </p>
              {toggleButton(5)}
          </div>
          </div>
          <div
            className="management-table-scroll"
            role="region"
            tabIndex={0}
            aria-label="Origem das semanas analisadas"
          >
            <table className="management-detail-table">
              <thead>
                <tr>
                  <th>Semana</th>
                  <th>Regra</th>
                  <th>Situação</th>
                  <th>Horas da equipe</th>
                  <th>Dias com déficit</th>
                  <th>Feriados pendentes</th>
                </tr>
              </thead>
              <tbody>
                {analysis.weeks.map((row) => (
                  <tr key={row.week.monday}>
                    <th scope="row">
                      {fmt(row.week.monday)} —{" "}
                      {fmt(addDays(row.week.monday, 6))}
                      {!row.fullWeek && (
                        <small>Somente dias dentro do período</small>
                      )}
                    </th>
                    <td>{regimeLabel(row.week)}</td>
                    <td>
                      <Badge
                        tone={
                          row.publication === "published"
                            ? "green"
                            : row.publication === "revision"
                              ? "amber"
                              : "neutral"
                        }
                      >
                        {publicationLabels[row.publication]}
                        {row.publicationVersion
                          ? ` · v${row.publicationVersion}`
                          : ""}
                      </Badge>
                    </td>
                    <td>{hours(row.minutes)}</td>
                    <td>{row.deficitDays}</td>
                    <td>{row.pendingDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <footer className="management-document-footer">
          <strong>
            clara. <span>escala da equipe</span>
          </strong>
          <p>
            Uso gerencial · {periodText}
            <br />
            Indicadores de planejamento baseados nos dados deste navegador. O
            parecer se limita à cobertura configurada, aos alertas do sistema e
            ao rodízio; não substitui a validação dos contratos e das regras
            aplicáveis.
          </p>
        </footer>
      </div>
    </div>
  );
}
