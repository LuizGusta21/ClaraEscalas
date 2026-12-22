import { idleHoursBeforeHiring } from "../../domain/hoursPanel";
import { getWeek } from "../../domain/engine";
import { modelForWeek } from "../../domain/rotation";
import { useMemo } from "react";
import {
  CircleCheck,
  Clock3,
  HandCoins,
  Info,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import type { AppData } from "../../domain/types";
import { diagnoseCapacity } from "../../domain/capacity";
import { adviseCoverageFor } from "../../domain/coveragePlan";
import { costSettings } from "../../domain/overtime";
import { shortDays, hours } from "../../components/format";
import { capacityHeadline } from "./headline";
import CoverageOptions from "./CoverageOptions";
import type { OpenSchedule } from "../schedule/answers";
import PlanCapacity from "./PlanCapacity";
import "./capacity.css";

const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;

interface Props {
  data: AppData;
  monday: string;
  onAskSalary?: () => void;
  /** Enables the actions (overtime plan, more work days, rest changes). */
  onSave?: (next: AppData, message: string) => Promise<void>;
  /** Opens Montar escala, at a part of it or trying a way out. */
  onSchedule?: OpenSchedule;
  compact?: boolean;
}

/**
 * "Sua equipe dá conta?", in the words of the rule in force: a schedule
 * composed from the answers reads its own plan back (2.15); an earlier one
 * keeps the diagnosis of its regime.
 */
export default function CapacityPanel(props: Props) {
  const version = modelForWeek(props.data, props.monday);
  return version.brief && version.restPlan?.table ? (
    <PlanCapacity {...props} version={version} />
  ) : (
    <RegimeCapacity {...props} />
  );
}

/**
 * Hiring diagnosis connected to the real roster: opening days, hours, minimums,
 * work days per person and weekly limits. Costs are estimates for management.
 */
function RegimeCapacity({
  data,
  monday,
  onAskSalary,
  onSave,
  onSchedule,
  compact = false,
}: Props) {
  const onAdjustRules = onSchedule ? () => onSchedule("hours") : undefined;
  const onOpenTeam = onSchedule ? () => onSchedule("team") : undefined;
  const diagnosis = useMemo(
    () => diagnoseCapacity(data, monday),
    [data, monday],
  );
  const advice = useMemo(() => adviseCoverageFor(data, monday), [data, monday]);
  const headline = capacityHeadline(diagnosis);
  const idle = useMemo(
    () => idleHoursBeforeHiring(getWeek(data, monday)),
    [data, monday],
  );
  const costs = costSettings(data.settings);
  const hasSalary =
    costs.defaultMonthlySalary !== undefined ||
    Object.keys(costs.salaries ?? {}).length > 0;
  const structural = diagnosis.structuralOvertime.filter(
    (person) => person.averageWeeklyOvertime > 0,
  );
  return (
    <section
      className={`capacity-panel ${compact ? "compact" : ""}`}
      aria-label="Sua equipe dá conta?"
    >
      <div className={`capacity-verdict ${headline.tone}`}>
        <span className="capacity-verdict-icon" aria-hidden="true">
          {headline.tone === "ok" ? (
            <CircleCheck size={22} />
          ) : (
            <TriangleAlert size={22} />
          )}
        </span>
        <div>
          <span className="eyebrow">Sua equipe dá conta?</span>
          <h3>{headline.title}</h3>
          <p>{headline.detail}</p>
        </div>
      </div>
      <div className="capacity-facts">
        <div>
          <span>Mínimo de pessoas</span>
          <strong>{people(diagnosis.mathMinimum)}</strong>
          <small>
            O dia mais cheio pede {diagnosis.peakMinimum}. Somando a semana são{" "}
            {diagnosis.requiredPersonDays} dias de trabalho, e cada pessoa faz{" "}
            {diagnosis.workDays}.
          </small>
        </div>
        <div>
          <span>Pelo plano atual</span>
          <strong>
            {diagnosis.verifiedPeople === null
              ? "—"
              : people(diagnosis.verifiedPeople)}
          </strong>
          <small>
            Folgas conferidas dia a dia, sem precisar de hora extra para cobrir.
            {diagnosis.weekendTurn
              ? diagnosis.weekendTurn.days.length === 2
                ? " Conta o fim de semana livre que gira."
                : " Conta o domingo livre que gira."
              : ""}
            {diagnosis.tightestDay?.reason === "unavailable"
              ? " Conta quem não pode trabalhar em alguns dias."
              : ""}
          </small>
        </div>
        <div>
          <span>Com reserva para férias e faltas</span>
          <strong>{people(diagnosis.withReserve)}</strong>
          <small>
            +{diagnosis.reservePeople} de reserva (
            {Math.round(diagnosis.reserveFraction * 100)}%). Ajuda em férias e
            faltas, mas não cobre todas.
          </small>
        </div>
      </div>
      {!compact && (
        <div
          className="capacity-days"
          role="list"
          aria-label="Pessoas por dia na semana regular"
        >
          {diagnosis.days
            .filter((day) => day.open)
            .map((day) => {
              const gap = day.minimum - day.scheduled;
              return (
                <div
                  role="listitem"
                  key={day.weekday}
                  className={gap > 0 ? "short" : ""}
                  title={`${shortDays[day.weekday]}: ${day.scheduled} trabalhando; mínimo ${day.minimum}`}
                >
                  <span>{shortDays[day.weekday]}</span>
                  <strong>
                    {day.scheduled}
                    <small>/{day.minimum}</small>
                  </strong>
                  {gap > 0 && <em>falta {gap}</em>}
                </div>
              );
            })}
        </div>
      )}
      {structural.length > 0 && (
        <div className="capacity-structural">
          <Clock3 size={16} />
          <p>
            <strong>Horas acima do limite já no horário normal: </strong>
            {structural
              .slice(0, 4)
              .map(
                (person) =>
                  `${person.name} +${hours(person.averageWeeklyOvertime)}/semana${person.limitMinutes ? ` (limite ${hours(person.limitMinutes)})` : ""}`,
              )
              .join(" · ")}
            {structural.length > 4 ? ` · +${structural.length - 4}` : ""}.
            Contratar não reduz isso; ajuste horários ou dias de trabalho.
          </p>
        </div>
      )}
      {advice.status !== "enough" && idle && (
        <div className="capacity-structural">
          <Clock3 size={16} />
          <p>
            <strong>Antes de contratar: </strong>
            {hours(idle.minutes)} já contratadas estão sem uso nesta semana (
            {idle.names.slice(0, 4).join(", ")}
            {idle.names.length > 4 ? ` +${idle.names.length - 4}` : ""}). Veja
            em Montar escala se a sua equipe de hoje já fecha a falta.
          </p>
        </div>
      )}
      {advice.status !== "enough" && (
        <CoverageOptions
          data={data}
          monday={monday}
          advice={advice}
          onSave={onSave}
          onAskSalary={onAskSalary}
          onOpenTeam={onOpenTeam}
        />
      )}
      <details className="capacity-note">
        <summary>Como esta estimativa é calculada</summary>
        <p>
          <Info size={14} /> Estimativa gerencial de planejamento sobre horas
          previstas.{" "}
          {costs.chargesPercent
            ? `Inclui encargos de ${costs.chargesPercent}%${costs.overtimeReflex ? " e o reflexo da hora extra no descanso semanal" : ""}; `
            : "Sem encargos (INSS, FGTS) nem reflexos; "}
          não inclui adicional noturno, ponto eletrônico nem regras da
          convenção. Salários e custos aparecem só para a gestão, nunca no
          relatório da equipe.
        </p>
      </details>
      {(onAdjustRules || (!hasSalary && onAskSalary)) && (
        <div className="capacity-actions">
          {onAdjustRules && (
            <button
              type="button"
              className="button secondary small"
              onClick={onAdjustRules}
            >
              <ShieldCheck size={15} /> Ajustar horários, mínimos ou folgas
            </button>
          )}
          {!hasSalary && onAskSalary && (
            <button
              type="button"
              className="button secondary small"
              onClick={onAskSalary}
            >
              <HandCoins size={15} /> Informar salário para estimar custo das
              horas extras
            </button>
          )}
        </div>
      )}
    </section>
  );
}
