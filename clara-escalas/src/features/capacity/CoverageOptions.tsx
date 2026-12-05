import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  ChevronDown,
  Clock3,
  HandCoins,
  Lightbulb,
  ShieldAlert,
  Shuffle,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import type { AppData } from "../../domain/types";
import {
  dayWords,
  hoursText,
  salaryShareText,
  strategyCostText,
  type CoverageAdvice,
  type CoverageStrategy,
  type StrategyKind,
} from "../../domain/coverageAdvisor";
import {
  acceptedMinimums,
  applyCoverCalls,
  moreDaysRuleChange,
  planCoverCalls,
  type CallPlan,
} from "../../domain/coveragePlan";
import { changeModel } from "../../domain/mutations";
import { suggestionStart } from "../../domain/profileInsights";
import { addDays, mondayOf, todayCivil } from "../../domain/dates";
import { formatMoney } from "../../domain/overtime";
import { featureLabel } from "../../domain/plans";
import { fmt, shortDays } from "../../components/format";
import "./coverage.css";

const ICONS: Record<StrategyKind, typeof Users> = {
  keep: Check,
  redistribute: Shuffle,
  overtime: Clock3,
  "more-days": CalendarClock,
  "part-time": UserPlus,
  hire: UserPlus,
  fewer: UserMinus,
};

/** Small label for features of a paid package ("Premium · liberado no teste"). */
export function PlanBadge({
  feature,
}: {
  feature: Parameters<typeof featureLabel>[0];
}) {
  const label = featureLabel(feature);
  return label ? <span className="plan-badge">{label}</span> : null;
}

function peopleLine(strategy: CoverageStrategy): string | null {
  const rows = strategy.people.filter((row) => row.overtimeHoursPerWeek > 0.05);
  if (!rows.length) return null;
  const shown = rows
    .slice(0, 4)
    .map((row) => `${row.name} +${hoursText(row.overtimeHoursPerWeek)}`)
    .join(" · ");
  return `${shown}${rows.length > 4 ? ` · +${rows.length - 4}` : ""} por semana`;
}

function StrategyFacts({ strategy }: { strategy: CoverageStrategy }) {
  const people = peopleLine(strategy);
  return (
    <dl className="cov-facts">
      <div>
        <dt>Custo</dt>
        <dd>
          {strategyCostText(strategy)}
          {strategy.costPerMonth !== null && strategy.salaryShare > 0 && (
            <small>{salaryShareText(strategy.salaryShare)}</small>
          )}
        </dd>
      </div>
      <div>
        <dt>Dias com o mínimo</dt>
        <dd>
          {strategy.coveredDays} de {strategy.openDays}
        </dd>
      </div>
      {strategy.overtimeHoursPerMonth > 0.05 && (
        <div>
          <dt>Hora extra</dt>
          <dd>
            {hoursText(strategy.overtimeHoursPerMonth)} por mês
            {people && <small>{people}</small>}
          </dd>
        </div>
      )}
      {strategy.newPersonHours && (
        <div>
          <dt>Quem entra</dt>
          <dd>
            {strategy.newPersonHours
              .map((hours) => `${hoursText(hours)} por semana`)
              .join(" + ")}
            <small>
              {strategy.newPersonDays
                ?.map((days) => days.map((day) => shortDays[day]).join(", "))
                .join(" · ")}
            </small>
          </dd>
        </div>
      )}
    </dl>
  );
}

/**
 * The ways to reach the minimum every day, with the suggested one first and
 * the others one tap away. Numbers are management estimates; actions always
 * show what changes before anything is saved.
 */
export default function CoverageOptions({
  data,
  monday,
  advice,
  compact = false,
  bare = false,
  onSave,
  onAskSalary,
  onOpenTeam,
}: {
  data: AppData;
  monday: string;
  advice: CoverageAdvice;
  compact?: boolean;
  /** Inside a card that already has its own title. */
  bare?: boolean;
  onSave?: (next: AppData, message: string) => Promise<void>;
  onAskSalary?: () => void;
  onOpenTeam?: () => void;
}) {
  const [showOthers, setShowOthers] = useState(false);
  const [pending, setPending] = useState<StrategyKind | null>(null);
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mondays = useMemo(() => {
    if (compact || !onSave) return [];
    const taken = new Set(data.modelVersions.map((version) => version.effectiveFrom));
    const first = suggestionStart(data).start;
    return Array.from({ length: 10 }, (_, index) => addDays(first, index * 7))
      .filter((date) => !taken.has(date))
      .slice(0, 8);
  }, [compact, data, onSave]);
  const callStart = useMemo(() => {
    const today = todayCivil();
    const thisMonday = mondayOf(today);
    const next = today === thisMonday ? thisMonday : addDays(thisMonday, 7);
    return monday > next ? monday : next;
  }, [monday]);
  const [callPlan, setCallPlan] = useState<CallPlan | null>(null);
  if (advice.status === "enough" && compact) return null;
  const recommended = advice.strategies.find(
    (strategy) => strategy.kind === advice.recommended,
  );
  const others = advice.strategies.filter((strategy) => strategy !== recommended);
  const start = from || mondays[0] || "";

  async function run(next: () => AppData, message: string) {
    if (!onSave) return;
    setBusy(true);
    setError("");
    try {
      await onSave(next(), message);
      setPending(null);
      setCallPlan(null);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function open(kind: StrategyKind) {
    setError("");
    setPending(kind);
    if (kind === "overtime") setCallPlan(planCoverCalls(data, callStart, 4));
  }

  const action = (strategy: CoverageStrategy) => {
    if (compact || !onSave) return null;
    if (strategy.kind === "overtime" && strategy.covers)
      return (
        <button
          type="button"
          className="button secondary small"
          onClick={() => open("overtime")}
        >
          <Clock3 size={15} /> Planejar a hora extra das próximas 4 semanas
        </button>
      );
    if (
      (strategy.kind === "more-days" || strategy.kind === "redistribute") &&
      mondays.length
    )
      return (
        <button
          type="button"
          className="button secondary small"
          onClick={() => open(strategy.kind)}
        >
          <CalendarClock size={15} />{" "}
          {strategy.kind === "redistribute"
            ? "Reorganizar as folgas"
            : `Mudar para ${strategy.workDays} dias de trabalho`}
        </button>
      );
    if (strategy.kind === "fewer" && mondays.length)
      return (
        <button
          type="button"
          className="button secondary small"
          onClick={() => open("fewer")}
        >
          <UserMinus size={15} /> Aceitar menos gente nesses dias
        </button>
      );
    if ((strategy.kind === "part-time" || strategy.kind === "hire") && onOpenTeam)
      return (
        <button type="button" className="button secondary small" onClick={onOpenTeam}>
          <Users size={15} /> Cadastrar quem entrar
        </button>
      );
    return null;
  };

  const confirm = (strategy: CoverageStrategy) => {
    if (pending !== strategy.kind) return null;
    if (strategy.kind === "overtime" && callPlan) {
      const ready = callPlan.weeks.filter((week) => !week.skipped);
      const left = callPlan.weeks.filter((week) => week.skipped);
      return (
        <div className="cov-confirm" role="group" aria-label="Confirmar o plano de hora extra">
          {callPlan.calls ? (
            <p>
              <strong>
                {callPlan.calls} {callPlan.calls === 1 ? "chamada" : "chamadas"} em dia de
                folga
              </strong>{" "}
              em {ready.length} {ready.length === 1 ? "semana" : "semanas"} a partir de{" "}
              {fmt(callStart)}: {hoursText(callPlan.overtimeMinutes / 60)} extras
              {callPlan.cost !== null && callPlan.cost > 0
                ? `, cerca de ${formatMoney(callPlan.cost)}`
                : ""}
              . Cada chamada aparece na semana e pode ser desfeita.
            </p>
          ) : (
            <p>
              Nas próximas semanas, não há chamada que cubra o dia inteiro sem tirar a
              folga da semana de alguém.
            </p>
          )}
          {left.length > 0 && (
            <p className="cov-soft">
              {left.length === 1 ? "Uma semana fica" : `${left.length} semanas ficam`} de
              fora (
              {left
                .map(
                  (week) =>
                    `${fmt(week.monday)}: ${week.skipped === "published" ? "já enviada; abra uma revisão" : "a hora extra não cobre tudo"}`,
                )
                .join("; ")}
              ). Resolva na própria semana.
            </p>
          )}
          <div className="cov-confirm-actions">
            <button type="button" className="button secondary small" onClick={() => setPending(null)}>
              Cancelar
            </button>
            {callPlan.calls > 0 && (
              <button
                type="button"
                className="button primary small"
                disabled={busy}
                onClick={() =>
                  run(
                    () => applyCoverCalls(data, callPlan),
                    `${callPlan.calls} chamadas de hora extra planejadas. Confira na semana.`,
                  )
                }
              >
                {busy ? "Salvando…" : "Confirmar as chamadas"}
              </button>
            )}
          </div>
        </div>
      );
    }
    const workDays =
      strategy.kind === "more-days" ? strategy.workDays! : advice.workDays;
    const coverage =
      strategy.kind === "fewer" && strategy.shortDays
        ? acceptedMinimums(data, monday, strategy.shortDays)
        : undefined;
    return (
      <div className="cov-confirm" role="group" aria-label="Confirmar a mudança">
        <p>
          {strategy.kind === "redistribute"
            ? "As folgas são reorganizadas para todos os dias terem o mínimo."
            : strategy.kind === "fewer"
              ? `O mínimo passa a ${strategy
                  .shortDays!.map(
                    (day) =>
                      `${coverage![day.weekday]} ${coverage![day.weekday] === 1 ? "pessoa" : "pessoas"} na ${dayWords([day.weekday])}`,
                  )
                  .join(", ")}.`
              : `Cada pessoa passa a trabalhar ${workDays} dias por semana, com a folga fixa na escala.`}{" "}
          Nada muda antes da data de início, e as semanas já enviadas ficam como estão.
        </p>
        <label className="field compact">
          <span>A partir de</span>
          <select value={start} onChange={(event) => setFrom(event.target.value)}>
            {mondays.map((date) => (
              <option key={date} value={date}>
                segunda, {fmt(date, { day: "2-digit", month: "long" })}
              </option>
            ))}
          </select>
        </label>
        <div className="cov-confirm-actions">
          <button type="button" className="button secondary small" onClick={() => setPending(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="button primary small"
            disabled={busy || !start}
            onClick={() =>
              run(
                () =>
                  changeModel(
                    data,
                    moreDaysRuleChange(data, monday, workDays, start, coverage),
                  ),
                strategy.kind === "fewer"
                  ? "Mínimos ajustados a partir da data escolhida."
                  : "Nova regra de folgas salva a partir da data escolhida.",
              )
            }
          >
            {busy ? "Salvando…" : "Confirmar"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <section
      className={`coverage-options ${compact ? "compact" : ""}`}
      aria-label="Como cobrir a falta de gente"
    >
      {!bare && (
        <header className="cov-head">
          <h4>
            {advice.status === "enough"
              ? "Cobertura da escala"
              : "Como ter o mínimo todos os dias"}
          </h4>
          <PlanBadge feature="coverageAdvisor" />
        </header>
      )}
      {advice.status !== "enough" && (
        <div className="cov-days" role="list" aria-label="Pessoas por dia: na escala e no mínimo">
          {advice.openDays.map((day) => {
            const gap = advice.need[day] - advice.scheduled[day];
            return (
              <div
                role="listitem"
                key={day}
                className={gap > 0 ? "short" : ""}
                aria-label={`${shortDays[day]}: ${advice.scheduled[day]} de ${advice.need[day]}`}
              >
                <span>{shortDays[day]}</span>
                <strong>
                  {advice.scheduled[day]}
                  <small>/{advice.need[day]}</small>
                </strong>
              </div>
            );
          })}
        </div>
      )}
      {recommended && (
        <article
          className="cov-card chosen"
          aria-label={`Sugerido: ${recommended.title}`}
        >
          <h5>
            {(() => {
              const Icon = ICONS[recommended.kind];
              return <Icon size={17} />;
            })()}
            <span>{recommended.title}</span>
            <span className="cov-pick">
              <Check size={12} strokeWidth={3} /> Sugerido
            </span>
          </h5>
          <p>{recommended.summary}</p>
          <StrategyFacts strategy={recommended} />
          {recommended.cautions.map((caution) => (
            <p className="cov-caution-line" key={caution}>
              {caution}
            </p>
          ))}
          {action(recommended)}
          {confirm(recommended)}
        </article>
      )}
      {others.length > 0 && (
        <div className="cov-others">
          <button
            type="button"
            className="text-button"
            aria-expanded={showOthers}
            onClick={() => setShowOthers(!showOthers)}
          >
            <ChevronDown size={15} className={showOthers ? "open" : ""} />{" "}
            {showOthers
              ? "Esconder as outras opções"
              : `Ver as outras ${others.length === 1 ? "opção" : `${others.length} opções`}`}
          </button>
          {showOthers && (
            <ul>
              {others.map((strategy) => {
                const Icon = ICONS[strategy.kind];
                return (
                  <li key={strategy.kind} className={strategy.covers ? "" : "partial"}>
                    <article className="cov-card" aria-label={strategy.title}>
                      <h5>
                        <Icon size={16} />
                        <span>{strategy.title}</span>
                        {!strategy.covers && <span className="cov-tag">não cobre tudo</span>}
                      </h5>
                      <p>{strategy.summary}</p>
                      <StrategyFacts strategy={strategy} />
                      {strategy.cautions.map((caution) => (
                        <p className="cov-caution-line" key={caution}>
                          {caution}
                        </p>
                      ))}
                      {action(strategy)}
                      {confirm(strategy)}
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {error && (
        <p className="cov-error" role="alert">
          {error}
        </p>
      )}
      {advice.cautions.length > 0 && (
        <div className="cov-list cautions" aria-label="Cuidados">
          <strong>
            <ShieldAlert size={15} /> Cuidados
          </strong>
          <ul>
            {advice.cautions.map((caution) => (
              <li key={caution}>{caution}</li>
            ))}
          </ul>
        </div>
      )}
      {advice.tips.length > 0 && !compact && (
        <div className="cov-list tips" aria-label="Dicas">
          <strong>
            <Lightbulb size={15} /> Dicas
          </strong>
          <ul>
            {advice.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
      {!advice.salaryKnown && advice.status !== "enough" && onAskSalary && (
        <button type="button" className="text-button" onClick={onAskSalary}>
          <HandCoins size={15} /> Informar o salário para ver em reais
        </button>
      )}
    </section>
  );
}
