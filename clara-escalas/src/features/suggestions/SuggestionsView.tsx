import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Check,
  CircleCheck,
  HandCoins,
  Info,
  Pencil,
  Plane,
  Scale,
  UserPlus,
  Users,
} from "lucide-react";
import type { AppData } from "../../domain/types";
import {
  addDays,
  civilDateOf,
  DAY_NAMES,
  mondayOf,
  SHORT_DAYS,
  todayCivil,
} from "../../domain/dates";
import { engineIndex, getWeek } from "../../domain/engine";
import { weekOvertime, formatMoney } from "../../domain/overtime";
import { changeModel } from "../../domain/mutations";
import { modelForWeek, openDaysOf } from "../../domain/rotation";
import {
  DAY_KIND_LABELS,
  MONTH_NAMES,
  peakPeople,
} from "../../domain/demandProfile";
import type {
  FitAnalysis,
  HireAdvice,
  RebalanceResult,
} from "../../domain/profileFit";
import {
  rebalanceRuleChange,
  suggestionStart,
  upcomingNeeds,
  vacationAdvice,
  type WeekReinforcement,
} from "../../domain/profileInsights";
import { recordsAgainstProfile } from "../../domain/profileRecords";
import { Badge, Notice, PageHeading } from "../../components/ui";
import { fmt } from "../../components/format";
import { KindMeter } from "../../components/DayKind";
import type { QuickEditTarget } from "../QuickEditDialog";
import ProfileGlance, { WeekShape } from "./ProfileGlance";
import { useFitAnalysis } from "./useFitAnalysis";
import CoverageOptions from "../capacity/CoverageOptions";
import { adviseCoverageFor } from "../../domain/coveragePlan";
import { featureLabel } from "../../domain/plans";
import "./suggestions.css";

interface Props {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
  onNavigate: (page: string) => void;
  onOpenWeek: (monday: string) => void;
  onQuickEdit: (target: QuickEditTarget) => void;
  onEditProfile: () => void;
  onAskSalary: () => void;
  onAbsence: () => void;
}

const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
const round1 = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
/** "1 chamada", "2,5 chamadas": the word agrees with the rounded number. */
const count = (value: number, one: string, many: string) =>
  `${round1(value)} ${round1(value) === "1" ? one : many}`;
/** Hours as people say them: "menos de 1 h", "≈ 8 h". */
function hoursText(minutes: number): string {
  const hours = minutes / 60;
  if (hours < 0.5) return "menos de 1 h";
  return `≈ ${Math.round(hours)} h`;
}
const money = (value: number) => formatMoney(Math.round(value));
function list(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
}
const dayWord = (weekday: number) =>
  DAY_NAMES[weekday].split("-")[0].toLowerCase();
const restDayList = (days: number[]) =>
  days.length ? list(days.map((day) => SHORT_DAYS[day].toLowerCase())) : "—";

function Section({
  icon: Icon,
  title,
  tag,
  children,
  tone = "",
  id,
}: {
  icon: typeof Users;
  title: string;
  tag?: string;
  children: React.ReactNode;
  tone?: string;
  id: string;
}) {
  return (
    <section className={`sg-card ${tone}`} aria-labelledby={id}>
      <header className="sg-card-head">
        <span className="sg-card-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        <h2 id={id}>{title}</h2>
        {tag && <Badge tone="neutral">{tag}</Badge>}
      </header>
      {children}
    </section>
  );
}

function Pending() {
  return (
    <p className="sg-pending" role="status">
      <span className="loading-ring" /> Calculando em segundo plano: 52 semanas
      da sua escala contra o seu movimento…
    </p>
  );
}

/** Before → after for each weekday, against what the profile asks for. */
function WeekCompare({
  rebalance,
  need,
}: {
  rebalance: RebalanceResult;
  need: number[];
}) {
  const open = rebalance.plan.openDays;
  const before = rebalance.before.staffByWeekday;
  const after = rebalance.after.staffByWeekday;
  return (
    <div className="sg-compare-wrap">
      <table className="sg-compare">
        <caption className="visually-hidden">
          Pessoas trabalhando por dia, hoje e com a sugestão
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Linha</span>
            </th>
            {open.map((day) => (
              <th
                scope="col"
                key={day}
                className={day === 6 ? "is-sunday" : ""}
              >
                {SHORT_DAYS[day]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="need">
            <th scope="row">Seu movimento pede</th>
            {open.map((day) => (
              <td key={day}>{need[day]}</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Hoje</th>
            {open.map((day) => (
              <td key={day}>{round1(before[day])}</td>
            ))}
          </tr>
          <tr className="after">
            <th scope="row">Com a sugestão</th>
            {open.map((day) => (
              <td
                key={day}
                className={
                  after[day] > before[day]
                    ? "up"
                    : after[day] < before[day]
                      ? "down"
                      : ""
                }
              >
                {round1(after[day])}
                {after[day] > before[day] && <span aria-hidden="true"> ↑</span>}
                {after[day] < before[day] && <span aria-hidden="true"> ↓</span>}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Meter({
  label,
  before,
  after,
  total,
}: {
  label: string;
  before: number;
  after?: number;
  total: number;
}) {
  const pct = (value: number) => (total ? (value / total) * 100 : 0);
  return (
    <div className="sg-meter">
      <span className="sg-meter-label">{label}</span>
      <span className="sg-meter-value">
        {after === undefined ? (
          <strong>
            {before} de {total}
          </strong>
        ) : (
          <>
            {before} <ArrowRight size={13} aria-label="para" />{" "}
            <strong>
              {after} de {total}
            </strong>
          </>
        )}
      </span>
      <span className="sg-meter-bar" aria-hidden="true">
        {after !== undefined && (
          <i className="after" style={{ width: `${pct(after)}%` }} />
        )}
        <i className="before" style={{ width: `${pct(before)}%` }} />
      </span>
    </div>
  );
}

function RebalanceCard({
  data,
  analysis,
  rebalance,
  onSave,
  onNavigate,
}: {
  data: AppData;
  analysis: FitAnalysis;
  rebalance: RebalanceResult;
  onSave: Props["onSave"];
  onNavigate: Props["onNavigate"];
}) {
  const first = [suggestionStart(data).start, analysis.start].sort().at(-1)!;
  const mondays = Array.from({ length: 8 }, (_, index) =>
    addDays(first, index * 7),
  );
  const [effective, setEffective] = useState(first);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const gains = rebalance.restDelta.flatMap((delta, day) =>
    delta < 0 ? [day] : [],
  );
  const losses = rebalance.restDelta.flatMap((delta, day) =>
    delta > 0 ? [day] : [],
  );
  const currentCoverage = modelForWeek(data, first).coverage;
  const minimumChanges = rebalance.coverage.flatMap((value, day) =>
    value !== currentCoverage[day] ? [day] : [],
  );
  async function apply() {
    setSaving(true);
    setError("");
    try {
      const next = changeModel(
        data,
        rebalanceRuleChange(data, rebalance, effective),
      );
      await onSave(
        next,
        `Sugestão aplicada a partir de ${fmt(effective, { day: "numeric", month: "long" })}. As semanas anteriores e as publicadas não mudam.`,
      );
    } catch (cause) {
      setError((cause as Error).message);
      setSaving(false);
    }
  }
  const moveCount = rebalance.moves.length;
  return (
    <Section
      id="sg-rebalance"
      icon={Scale}
      title="Mais gente nos dias cheios"
      tag="Sem custo"
      tone="lead"
    >
      <p className="sg-lead">
        {rebalance.personal
          ? `Com ${moveCount} ${moveCount === 1 ? "mudança de folga" : "mudanças de folga"}, `
          : `Mudando ${moveCount} ${moveCount === 1 ? "folga" : "folgas"} de dia no rodízio, `}
        {gains.length > 0 &&
          `${list(gains.map(dayWord))} ${gains.length === 1 ? "ganha" : "ganham"} gente`}
        {gains.length > 0 && losses.length > 0 && " e "}
        {losses.length > 0 &&
          `${list(losses.map(dayWord))}, ${losses.length === 1 ? "mais calmo, fica" : "mais calmos, ficam"} com menos`}
        . A equipe e as horas de cada pessoa continuam as mesmas.
      </p>
      {rebalance.converted && (
        <p className="sg-note">
          Para isso, o rodízio 01/02 passa a ser <strong>5×2</strong> com folgas
          que giram toda semana: os mesmos 5 dias de trabalho por pessoa, de
          segunda a sábado.
        </p>
      )}
      <div className="sg-meters">
        <Meter
          label="Dias com a gente que o seu movimento pede, no próximo ano"
          before={rebalance.before.enough}
          after={rebalance.after.enough}
          total={rebalance.before.dates}
        />
        {rebalance.before.busyDates > 0 && (
          <Meter
            label="Dias cheios e de pico atendidos"
            before={rebalance.before.busyEnough}
            after={rebalance.after.busyEnough}
            total={rebalance.before.busyDates}
          />
        )}
      </div>
      <WeekCompare rebalance={rebalance} need={analysis.needByWeekday} />
      {rebalance.personal ? (
        <ul className="sg-moves" aria-label="Quem muda de folga">
          {rebalance.moves.map((move) => (
            <li key={move.position}>
              <strong>{move.name}</strong>
              <span>
                folga {restDayList(move.from)}{" "}
                <ArrowRight size={13} aria-label="passa para" />{" "}
                <b>{restDayList(move.to)}</b>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sg-note">
          No rodízio, as folgas continuam girando entre todos; muda só em que
          dias elas caem.
        </p>
      )}
      {minimumChanges.length > 0 && (
        <p className="sg-note">
          O mínimo de{" "}
          {list(
            minimumChanges.map(
              (day) =>
                `${dayWord(day)} passa de ${currentCoverage[day]} para ${rebalance.coverage[day]}`,
            ),
          )}
          , porque você contou que{" "}
          {minimumChanges.length === 1
            ? "esse dia é mais calmo"
            : "esses dias são mais calmos"}
          .
        </p>
      )}
      {rebalance.personal && (
        <p className="sg-note soft">
          Converse com quem muda antes de aplicar. Se alguém tem um acordo de
          folga, ajuste em Horários e regras.
        </p>
      )}
      {error && <Notice tone="red">{error}</Notice>}
      {confirming ? (
        <div
          className="sg-confirm"
          role="group"
          aria-label="Confirmar a sugestão"
        >
          <p>
            A partir de{" "}
            <strong>
              {fmt(effective, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </strong>
            , {rebalance.personal ? "as folgas mudam" : "o rodízio muda"} como
            acima. Nada muda antes disso, e as semanas publicadas ficam como
            estão.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button secondary"
              disabled={saving}
              onClick={() => setConfirming(false)}
            >
              Agora não
            </button>
            <button
              type="button"
              className="button primary"
              disabled={saving}
              onClick={apply}
            >
              {saving ? "Aplicando…" : "Confirmar mudança"} <Check size={16} />
            </button>
          </div>
        </div>
      ) : (
        <div className="sg-apply">
          <label className="field">
            <span>Começar em</span>
            <select
              value={effective}
              onChange={(event) => setEffective(event.target.value)}
            >
              {mondays.map((monday) => (
                <option key={monday} value={monday}>
                  segunda,{" "}
                  {fmt(monday, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button primary"
            onClick={() => setConfirming(true)}
          >
            Usar esta sugestão <ArrowRight size={16} />
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => onNavigate("equipe")}
          >
            Prefiro ajustar em Horários e regras
          </button>
        </div>
      )}
    </Section>
  );
}

function ReinforcementCard({
  weeks,
  onOpenWeek,
  onQuickEdit,
}: {
  weeks: WeekReinforcement[];
  onOpenWeek: (monday: string) => void;
  onQuickEdit: (target: QuickEditTarget) => void;
}) {
  const withGaps = weeks.filter((week) => week.gaps.length);
  const total = withGaps.reduce((sum, week) => sum + week.missing, 0);
  return (
    <Section
      id="sg-reinforce"
      icon={CalendarRange}
      title="Semanas que pedem reforço"
      tag="Próximas 8 semanas"
    >
      {withGaps.length === 0 ? (
        <p className="sg-good">
          <CircleCheck size={17} /> Nas próximas 8 semanas, todos os dias têm a
          gente que o seu movimento pede, contando faltas, férias e feriados já
          marcados.
        </p>
      ) : (
        <>
          <p className="sg-lead">
            {withGaps.length} de {weeks.length} semanas têm dias com menos gente
            do que o seu movimento pede: {total}{" "}
            {total === 1 ? "pessoa-dia" : "pessoas-dia"} no total.
          </p>
          <ul className="sg-weeks">
            {withGaps.slice(0, 4).map((week) => (
              <li key={week.monday}>
                <div className="sg-week-head">
                  <strong>
                    {fmt(week.monday, { day: "numeric", month: "short" })} a{" "}
                    {fmt(addDays(week.monday, 6), {
                      day: "numeric",
                      month: "short",
                    })}
                  </strong>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onOpenWeek(week.monday)}
                  >
                    Abrir a semana <ArrowRight size={14} />
                  </button>
                </div>
                <div className="sg-gaps">
                  {week.gaps.map((day) => (
                    <button
                      type="button"
                      key={day.date}
                      className={`sg-gap ${day.kind}`}
                      onClick={() =>
                        onQuickEdit({ monday: week.monday, date: day.date })
                      }
                      aria-label={`${DAY_NAMES[day.weekday]}, ${fmt(day.date)}: dia ${DAY_KIND_LABELS[day.kind]}, ${day.working} de ${count(day.need, "pessoa", "pessoas")}. Chamar alguém`}
                    >
                      <KindMeter kind={day.kind} />
                      <span>
                        {SHORT_DAYS[day.weekday]}{" "}
                        {fmt(day.date, { day: "2-digit" })}
                      </span>
                      <small>
                        {day.working} de {day.need}
                      </small>
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {withGaps.length > 4 && (
            <p className="sg-note">
              E mais {count(withGaps.length - 4, "semana", "semanas")} depois
              dessas.
            </p>
          )}
          <p className="sg-note soft">
            Toque num dia para chamar alguém de folga, com prévia de horas antes
            de confirmar.
          </p>
        </>
      )}
    </Section>
  );
}

function HireCard({
  advice,
  hasSalary,
  chargesPercent = 0,
  overtimeReflex = false,
  onAskSalary,
}: {
  advice: HireAdvice;
  hasSalary: boolean;
  /** Employer charges in the costs (they apply to salaries and overtime). */
  chargesPercent?: number;
  /** Reflex of habitual overtime on the paid weekly rest (DSR). */
  overtimeReflex?: boolean;
  onAskSalary: () => void;
}) {
  const { overtime, hire, temporary, partTime } = advice;
  const partDays = partTime
    ? list(partTime.days.map((day) => SHORT_DAYS[day].toLowerCase()))
    : "";
  const season = list(advice.peakMonths.map((month) => MONTH_NAMES[month]));
  // Overtime outside the temporary months, per month of the rest of the year.
  const restOfYear =
    advice.peakMonths.length < 12
      ? overtime.byMonth.reduce(
          (sum, month, index) =>
            advice.peakMonths.includes(index)
              ? sum
              : sum + month.overtimeMinutes,
          0,
        ) /
        (12 - advice.peakMonths.length)
      : 0;
  const pick = (chosen: boolean) =>
    chosen ? (
      <span className="sg-pick">
        <Check size={12} strokeWidth={3} /> Sugerido
      </span>
    ) : null;
  const headline =
    advice.verdict === "enough"
      ? "Sua equipe dá conta do movimento que você contou"
      : advice.verdict === "hire-needed"
        ? "Só hora extra não basta"
        : advice.verdict === "temporary"
          ? `Reforço temporário em ${season}`
          : advice.verdict === "part-time"
            ? "Um folguista de meio período sai mais em conta"
            : advice.verdict === "hire"
              ? "Contratar 1 pessoa sai mais em conta"
              : advice.verdict === "overtime"
                ? "Por enquanto, hora extra sai mais em conta"
                : "Falta informação para comparar";
  const detail =
    advice.verdict === "enough"
      ? "Com a escala salva, nenhum dia do próximo ano fica abaixo do que o seu movimento pede. Sem hora extra para reforço e sem contratação."
      : advice.verdict === "hire-needed"
        ? `Mesmo chamando quem está de folga, faltariam cerca de ${count(overtime.uncoveredPerMonth, "pessoa-dia", "pessoas-dia")} por mês sem tirar a folga semanal de alguém.${hire ? "" : " A comparação com uma contratação vai até equipes de 30 pessoas."}`
        : advice.verdict === "temporary"
          ? `${
              temporary?.reason === "gap"
                ? `Nesse período, mesmo chamando quem está de folga, faltariam cerca de ${count(Math.round(advice.seasonUncovered), "pessoa-dia", "pessoas-dia")}.`
                : "Nesse período, a hora extra passaria de um salário por mês."
            } ${
              restOfYear < 30
                ? "No resto do ano, a equipe atual dá conta."
                : "No resto do ano, alguns reforços com hora extra dão conta."
            } Sai mais em conta do que uma pessoa a mais o ano todo.`
          : advice.verdict === "part-time" && partTime
            ? `Uma pessoa trabalha ${partTime.days.length} ${partTime.days.length === 1 ? "dia" : "dias"} por semana (${partDays}), ${Math.round(partTime.weeklyHours)} h, nos dias que mais pedem gente${partTime.overtimeMinutesPerMonth >= 30 ? ", e algumas horas extras cobrem os picos" : ""}. Sai mais em conta do que hora extra o ano todo ou uma pessoa em tempo integral.`
            : advice.verdict === "unknown"
              ? "Cadastre a carga semanal e o salário em Equipe e preferências para a Clara separar o que é hora extra."
              : advice.costKnown
                ? advice.verdict === "hire"
                  ? "Na soma do mês, o salário de mais uma pessoa fica abaixo das horas extras para reforçar a equipe atual."
                  : "Na soma do mês, as horas extras para reforçar ficam abaixo de um salário."
                : `Comparação pelas horas: ${hoursText(overtime.overtimeMinutesPerMonth)} extras por mês, e um salário equivale a cerca de ${Math.round(advice.breakEvenHours)} h extras.`;
  return (
    <Section
      id="sg-hire"
      icon={HandCoins}
      title="Hora extra ou contratar?"
      tag="Só para a gestão"
    >
      <div className={`sg-verdict ${advice.verdict}`}>
        <strong>{headline}</strong>
        <p>{detail}</p>
      </div>
      {advice.verdict !== "enough" && (
        <div className="sg-scenarios">
          <article
            aria-label="Com a equipe atual"
            className={advice.verdict === "overtime" ? "chosen" : undefined}
          >
            <h3>
              <Users size={16} /> Com a equipe atual
              {pick(advice.verdict === "overtime")}
            </h3>
            <dl>
              <div>
                <dt>Reforços por mês</dt>
                <dd>
                  {count(overtime.callDaysPerMonth, "chamada", "chamadas")} em
                  dia de folga
                </dd>
              </div>
              <div>
                <dt>Horas extras por mês</dt>
                <dd>{hoursText(overtime.overtimeMinutesPerMonth)}</dd>
              </div>
              <div className="cost">
                <dt>Custo estimado por mês</dt>
                <dd>
                  {hasSalary && overtime.overtimeCostPerMonth !== null
                    ? money(overtime.overtimeCostPerMonth)
                    : "informe o salário"}
                </dd>
              </div>
              {overtime.uncoveredPerMonth >= 0.05 && (
                <div className="warn">
                  <dt>Sem como cobrir</dt>
                  <dd>
                    {count(
                      overtime.uncoveredPerMonth,
                      "pessoa-dia",
                      "pessoas-dia",
                    )}{" "}
                    por mês
                  </dd>
                </div>
              )}
            </dl>
          </article>
          {hire && (
            <article
              aria-label="Contratando 1 pessoa"
              className={
                advice.verdict === "hire" || advice.verdict === "hire-needed"
                  ? "chosen"
                  : undefined
              }
            >
              <h3>
                <UserPlus size={16} /> Contratando 1 pessoa
                {pick(
                  advice.verdict === "hire" || advice.verdict === "hire-needed",
                )}
              </h3>
              <dl>
                <div>
                  <dt>Reforços por mês</dt>
                  <dd>
                    {hire.callDaysPerMonth < 0.05
                      ? "nenhum"
                      : count(hire.callDaysPerMonth, "chamada", "chamadas")}
                  </dd>
                </div>
                <div>
                  <dt>Horas extras por mês</dt>
                  <dd>
                    {hire.overtimeMinutesPerMonth < 30
                      ? "nenhuma"
                      : hoursText(hire.overtimeMinutesPerMonth)}
                  </dd>
                </div>
                <div className="cost">
                  <dt>Custo estimado por mês</dt>
                  <dd>
                    {hire.totalCostPerMonth !== null
                      ? money(hire.totalCostPerMonth)
                      : "informe o salário"}
                    {hire.hireCostPerMonth !== null && (
                      <small>
                        {chargesPercent > 0
                          ? "salário com encargos de quem entra: "
                          : "salário-base de quem entra: "}
                        {money(hire.hireCostPerMonth)}
                      </small>
                    )}
                  </dd>
                </div>
              </dl>
            </article>
          )}
          {partTime && (
            <article
              aria-label="Folguista de meio período"
              className={advice.verdict === "part-time" ? "chosen" : undefined}
            >
              <h3>
                <UserPlus size={16} /> Folguista (meio período)
                {pick(advice.verdict === "part-time")}
              </h3>
              <dl>
                <div>
                  <dt>Dias de trabalho</dt>
                  <dd>
                    {partDays} · {Math.round(partTime.weeklyHours)} h por semana
                  </dd>
                </div>
                <div>
                  <dt>Horas extras por mês</dt>
                  <dd>
                    {partTime.overtimeMinutesPerMonth < 30
                      ? "nenhuma"
                      : hoursText(partTime.overtimeMinutesPerMonth)}
                  </dd>
                </div>
                <div className="cost">
                  <dt>Custo estimado por mês</dt>
                  <dd>
                    {hasSalary && partTime.totalCostPerMonth !== null
                      ? money(partTime.totalCostPerMonth)
                      : `≈ ${Math.max(1, Math.round(partTime.salaryShare * 100))}% de um salário`}
                    {partTime.hireCostPerMonth !== null && (
                      <small>
                        salário proporcional: {money(partTime.hireCostPerMonth)}
                      </small>
                    )}
                  </dd>
                </div>
                {partTime.uncoveredPerMonth >= 0.05 && (
                  <div className="warn">
                    <dt>Sem como cobrir</dt>
                    <dd>
                      {count(
                        partTime.uncoveredPerMonth,
                        "pessoa-dia",
                        "pessoas-dia",
                      )}{" "}
                      por mês
                    </dd>
                  </div>
                )}
              </dl>
            </article>
          )}
          {temporary && (
            <article aria-label="Temporário só no pico" className="chosen">
              <h3>
                <CalendarClock size={16} /> Temporário só no pico
                {pick(true)}
              </h3>
              <dl>
                <div>
                  <dt>Meses com reforço</dt>
                  <dd>{season}</dd>
                </div>
                <div>
                  <dt>Horas extras por mês</dt>
                  <dd>
                    {temporary.overtimeMinutesPerMonth < 30
                      ? "nenhuma"
                      : hoursText(temporary.overtimeMinutesPerMonth)}
                  </dd>
                </div>
                <div className="cost">
                  <dt>Custo estimado por mês</dt>
                  <dd>
                    {hasSalary && temporary.costPerMonth !== null
                      ? money(temporary.costPerMonth)
                      : "informe o salário"}
                    <small>média do ano, salário só nesses meses</small>
                  </dd>
                </div>
              </dl>
            </article>
          )}
        </div>
      )}
      {advice.verdict !== "enough" && (
        <p className="sg-note">
          Um salário equivale a cerca de{" "}
          <strong>{Math.round(advice.breakEvenHours)} h extras por mês</strong>{" "}
          (divisor e adicional de Custos e horas extras). Hora extra parece
          barata porque chega aos poucos; aqui ela aparece somada, na mesma
          conta do salário.
        </p>
      )}
      {advice.verdict === "overtime" && advice.peakMonths.length > 0 && (
        <p className="sg-note">
          Em {season}, a hora extra sozinha passaria de um salário: um reforço
          temporário só nesse período pode sair mais barato.
        </p>
      )}
      {advice.maxPersonOvertimeMinutes >= 20 * 60 && (
        <p className="sg-note">
          Alguém faria {hoursText(advice.maxPersonOvertimeMinutes)} extras por
          mês. Hora extra frequente cansa; vale dividir os reforços ou contar
          com mais uma pessoa.
        </p>
      )}
      {advice.baseOvertimeMinutesPerMonth >= 60 && (
        <p className="sg-note soft">
          A escala já tem {hoursText(advice.baseOvertimeMinutesPerMonth)} extras
          por mês antes de qualquer reforço (jornadas acima do limite semanal).
          Elas aparecem nos dois casos e ficam fora da comparação.
        </p>
      )}
      {!advice.limitsKnown && advice.verdict !== "enough" && (
        <p className="sg-note soft">
          Para quem não tem carga semanal cadastrada, a Clara conta como hora
          extra todo reforço além da escala normal da pessoa.
        </p>
      )}
      <p className="sg-note soft">
        A conta olha só para os próximos 12 meses: horas extras já pagas não
        entram.{" "}
        {chargesPercent > 0
          ? `Inclui encargos de ${chargesPercent}%${overtimeReflex ? " e o reflexo da hora extra no descanso semanal" : ""}; não inclui adicional noturno.`
          : overtimeReflex
            ? "Inclui o reflexo da hora extra no descanso semanal; sem encargos nem adicional noturno."
            : "Estimativa sem encargos, reflexo no descanso semanal (DSR) ou adicional noturno."}
      </p>
      {!hasSalary && advice.verdict !== "enough" && (
        <button
          type="button"
          className="button secondary small"
          onClick={onAskSalary}
        >
          Informar salário para comparar em reais
        </button>
      )}
    </Section>
  );
}

export default function SuggestionsView({
  data,
  onSave,
  onNavigate,
  onOpenWeek,
  onQuickEdit,
  onEditProfile,
  onAskSalary,
  onAbsence,
}: Props) {
  const profile = data.settings.demandProfile;
  const fit = useFitAnalysis(data, Boolean(profile));
  const today = todayCivil();
  const monday = mondayOf(today);
  const openDays = useMemo(() => {
    const { lastRule } = suggestionStart(data, today);
    return openDaysOf(modelForWeek(data, lastRule));
  }, [data, today]);
  const index = useMemo(() => engineIndex(data), [data]);
  const glance = useMemo(() => {
    let open = 0,
      covered = 0,
      overtime = 0;
    const away = new Set<string>();
    for (let week = 0; week < 4; week++) {
      const current = getWeek(data, addDays(monday, week * 7), index);
      for (const day of current.days) {
        if (day.closed) continue;
        open++;
        if (day.working.length >= day.minimum) covered++;
        for (const id of day.unavailable) away.add(id);
      }
      overtime += Object.values(weekOvertime(current, data.settings)).reduce(
        (sum, person) => sum + person.overtimeMinutes,
        0,
      );
    }
    return { open, covered, overtime, away: away.size };
  }, [data, index, monday]);
  const upcoming = useMemo(
    () =>
      profile ? upcomingNeeds(data, profile, monday, 8, index, today) : [],
    [data, profile, monday, index, today],
  );
  const vacations = useMemo(
    () => (profile ? vacationAdvice(data, profile, today) : null),
    [data, profile, today],
  );
  const records = useMemo(
    () => (profile ? recordsAgainstProfile(data, profile) : null),
    [data, profile],
  );
  const gapDays = upcoming.reduce((sum, week) => sum + week.gaps.length, 0);
  const hasSalary = Boolean(
    data.settings.costs?.defaultMonthlySalary ||
    Object.keys(data.settings.costs?.salaries ?? {}).length,
  );
  const analysis = fit.analysis;
  // The minimums of the rules, week by week: how to reach them (any profile).
  const coverage = useMemo(() => {
    try {
      return adviseCoverageFor(data, monday);
    } catch {
      return null;
    }
  }, [data, monday]);
  const coverageSection =
    coverage && coverage.status !== "enough" ? (
      <Section
        id="sg-minimum"
        icon={Users}
        title="Como ter o mínimo todos os dias"
        tag={featureLabel("coverageAdvisor") ?? undefined}
      >
        <p className="sg-lead">
          <strong>{coverage.headline}.</strong> {coverage.detail}
        </p>
        <CoverageOptions
          data={data}
          monday={monday}
          advice={coverage}
          bare
          onSave={onSave}
          onAskSalary={onAskSalary}
          onOpenTeam={() => onNavigate("equipe")}
        />
      </Section>
    ) : null;
  return (
    <div className="suggestions-page">
      <PageHeading
        title="Sugestões"
        description="A partir do movimento que você contou e da escala salva. Os cálculos rodam em segundo plano; nada muda sem você confirmar."
        action={
          profile ? (
            <button
              type="button"
              className="button secondary"
              onClick={onEditProfile}
            >
              <Pencil size={16} /> Refazer as perguntas
            </button>
          ) : undefined
        }
      />
      <section className="sg-glance" aria-label="Em poucas palavras">
        <div>
          <span>Próximas 4 semanas</span>
          <strong>
            {glance.covered} de {glance.open} dias
          </strong>
          <small>com o mínimo de pessoas</small>
        </div>
        <div>
          <span>Hora extra prevista</span>
          <strong>
            {glance.overtime ? hoursText(glance.overtime) : "nenhuma"}
          </strong>
          <small>nas próximas 4 semanas</small>
        </div>
        <div>
          <span>Dias que pedem reforço</span>
          <strong>
            {profile
              ? gapDays
                ? count(gapDays, "dia", "dias")
                : "nenhum"
              : "—"}
          </strong>
          <small>
            {profile
              ? "nas próximas 8 semanas, pelo seu movimento"
              : "conte o seu movimento para saber"}
          </small>
        </div>
        <div>
          <span>Ausências marcadas</span>
          <strong>{glance.away ? people(glance.away) : "nenhuma"}</strong>
          <small>nas próximas 4 semanas</small>
        </div>
      </section>
      {!profile ? (
        <section className="sg-invite" aria-labelledby="sg-invite-title">
          <div>
            <h2 id="sg-invite-title">Como é o movimento do seu negócio?</h2>
            <p>
              Sete perguntas rápidas sobre o seu negócio, os dias da semana, o
              mês, o ano e como cobrir quem falta. Com elas, a Clara simula as
              próximas 52 semanas da sua escala e mostra:
            </p>
            <ul>
              <li>onde pôr mais gente, mudando o mínimo de folgas;</li>
              <li>quais semanas pedem reforço;</li>
              <li>
                se vale mais pagar hora extra, ter um folguista ou contratar;
              </li>
              <li>os melhores meses para férias.</li>
            </ul>
            <button
              type="button"
              className="button primary"
              onClick={onEditProfile}
            >
              Responder agora · 1 minuto <ArrowRight size={16} />
            </button>
          </div>
          <div className="sg-invite-art" aria-hidden="true">
            <span>Sua semana</span>
            <WeekShape levels={[1, -1, 0, 0, 1, 1, -1]} openDays={openDays} />
            <small>Exemplo</small>
          </div>
        </section>
      ) : null}
      {!profile && coverageSection}
      {!profile ? null : (
        <div className="sg-layout">
          <div className="sg-main">
            {fit.pending && (
              <Section
                id="sg-calc"
                icon={Scale}
                title="Mais gente nos dias cheios"
              >
                <Pending />
              </Section>
            )}
            {fit.error && (
              <Notice tone="amber">
                Não foi possível calcular as sugestões agora: {fit.error}
              </Notice>
            )}
            {analysis?.rebalance && (
              <RebalanceCard
                key={analysis.start + analysis.rebalance.moves.length}
                data={data}
                analysis={analysis}
                rebalance={analysis.rebalance}
                onSave={onSave}
                onNavigate={onNavigate}
              />
            )}
            {analysis && !analysis.rebalance && (
              <Section
                id="sg-fit"
                icon={Scale}
                title="Sua escala e o seu movimento"
              >
                <p className="sg-good">
                  <CircleCheck size={17} /> As folgas já estão nos melhores dias
                  para o movimento que você contou: nenhuma mudança de folga
                  traria ganho que valha a troca.
                </p>
                <div className="sg-meters">
                  <Meter
                    label="Dias com a gente que o seu movimento pede, no próximo ano"
                    before={analysis.current.enough}
                    total={analysis.current.dates}
                  />
                </div>
              </Section>
            )}
            {coverageSection}
            <ReinforcementCard
              weeks={upcoming}
              onOpenWeek={onOpenWeek}
              onQuickEdit={onQuickEdit}
            />
            {analysis && (
              <HireCard
                advice={analysis.advice}
                hasSalary={hasSalary}
                chargesPercent={data.settings.costs?.chargesPercent ?? 0}
                overtimeReflex={Boolean(data.settings.costs?.overtimeReflex)}
                onAskSalary={onAskSalary}
              />
            )}
            {vacations &&
              (vacations.calmMonths.length > 0 ||
                vacations.busyMonths.length > 0) && (
                <Section id="sg-vacation" icon={Plane} title="Férias">
                  {vacations.calmMonths.length > 0 && (
                    <p className="sg-lead">
                      Bons meses para férias:{" "}
                      <strong>
                        {list(
                          vacations.calmMonths.map(
                            (month) => MONTH_NAMES[month],
                          ),
                        )}
                      </strong>
                      ,{" "}
                      {vacations.calmMonths.length === 1
                        ? "o mês mais calmo"
                        : "os meses mais calmos"}
                      .
                    </p>
                  )}
                  {vacations.busyMonths.length > 0 && (
                    <p className="sg-note">
                      Se der, evite{" "}
                      {list(
                        vacations.busyMonths.map((month) => MONTH_NAMES[month]),
                      )}
                      ,{" "}
                      {vacations.busyMonths.length === 1
                        ? "o mês mais cheio"
                        : "os meses mais cheios"}
                      .
                    </p>
                  )}
                  {vacations.conflicts.map((conflict) => (
                    <p
                      className="sg-note warn"
                      key={conflict.name + conflict.start}
                    >
                      As férias de {conflict.name} ({fmt(conflict.start)} a{" "}
                      {fmt(conflict.end)}) caem em{" "}
                      {list(conflict.months.map((month) => MONTH_NAMES[month]))}
                      , um período mais cheio.
                    </p>
                  ))}
                  <button
                    type="button"
                    className="button secondary small"
                    onClick={onAbsence}
                  >
                    <CalendarDays size={15} /> Marcar férias
                  </button>
                </Section>
              )}
            {records && (
              <Section
                id="sg-records"
                icon={Info}
                title="Seus registros de movimento"
              >
                <p className="sg-lead">
                  Os {records.records} dias registrados em Planejar equipe têm a
                  maior média em{" "}
                  <strong>{list(records.busiest.map(dayWord))}</strong>.{" "}
                  {records.matches
                    ? "Bate com o que você contou."
                    : "É diferente do que você contou: vale refazer as perguntas."}
                </p>
              </Section>
            )}
            <details className="sg-method">
              <summary>Como a Clara calcula</summary>
              <p>
                Cada data das próximas 52 semanas vira um dia calmo, normal,
                cheio ou de pico, somando o que você marcou para o dia da
                semana, a época do mês, o mês e a véspera de feriado. Cada tipo
                pede a quantidade de pessoas que você informou; o pico é um
                passo acima do dia cheio.
              </p>
              <p>
                A Clara compara essa necessidade com quem trabalha pela escala
                salva, sem contar faltas e férias, e procura o menor número de
                mudanças de folga que põe gente onde falta. Cada mudança precisa
                atender pelo menos 3 dias a mais por ano; o domingo livre, as
                indisponibilidades e o limite de 6 dias seguidos são
                respeitados.
              </p>
              <p>
                Para hora extra × contratar, simula quem pode ser chamado em dia
                de folga (sempre com uma folga na semana), calcula as horas
                extras pelos limites de cada pessoa (sem carga semanal
                cadastrada, todo reforço além da escala normal conta como hora
                extra) e compara com o salário de mais uma pessoa. Quando a
                falta se concentra em até 3 meses, a sugestão é um reforço
                temporário nesse período. É uma estimativa para decidir com
                calma, não um cálculo de folha nem certificação trabalhista.
              </p>
            </details>
          </div>
          <aside className="sg-aside" aria-labelledby="sg-profile-title">
            <div className="sg-profile">
              <h2 id="sg-profile-title">Seu movimento</h2>
              <p className="sg-profile-meta">
                Respondido em{" "}
                {fmt(civilDateOf(profile.updatedAt), {
                  day: "numeric",
                  month: "long",
                })}{" "}
                · pelo que você contou
              </p>
              <ProfileGlance profile={profile} openDays={openDays} />
              <p className="sg-people-line">
                Calmo {profile.calmPeople} · Normal {profile.normalPeople} ·
                Cheio {profile.busyPeople} · Pico {peakPeople(profile)}
              </p>
              {profile.note && (
                <p className="sg-profile-note">“{profile.note}”</p>
              )}
              <button
                type="button"
                className="button secondary small"
                onClick={onEditProfile}
              >
                <Pencil size={15} /> Editar respostas
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
