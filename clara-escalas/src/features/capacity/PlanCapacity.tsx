import { useState } from "react";
import {
  ArrowRight,
  CircleCheck,
  Clock3,
  HandCoins,
  Info,
  TriangleAlert,
} from "lucide-react";
import type { AppData, ModelVersion } from "../../domain/types";
import { coverCallStart } from "../../domain/coveragePlan";
import { salaryShareText } from "../../domain/coverageAdvisor";
import { weekLaw } from "../../domain/laborLaw";
import { costSettings, formatMoney } from "../../domain/overtime";
import { optionCost } from "../../domain/planCost";
import { MAX_TEAM } from "../../domain/rotation";
import {
  changeStart,
  lastVersion,
  savedPlanOf,
} from "../../domain/scheduleDraft";
import type { PlanOption, TeamPlan } from "../../domain/teamPlan";
import { fmt } from "../../components/format";
import { usePlanner } from "../schedule/planClient";
import { ShortageOptions } from "../schedule/PlanResult";
import type { OpenSchedule } from "../schedule/answers";
import {
  daysText,
  decimal,
  gapSentence,
  peopleText,
  spanText,
} from "../schedule/scheduleText";
import CoverCalls from "./CoverCalls";
import "./capacity.css";

/** What the days ask for against what the team can give, on the same scale. */
function DemandBars({ plan }: { plan: TeamPlan }) {
  const asked = plan.report.neededPerWeek;
  const given = plan.ceilings.reduce((sum, days) => sum + days, 0);
  const scale = Math.max(asked, given, 1);
  const rows = [
    { label: "Os dias pedem", days: asked, tone: "asked" },
    {
      label: "A equipe pode dar",
      days: given,
      tone: given < asked ? "low" : "given",
    },
  ];
  return (
    <ul className="pc-bars" aria-label="Dias de trabalho por semana">
      {rows.map((row) => (
        <li key={row.label}>
          <span>{row.label}</span>
          <span className="pc-track" aria-hidden="true">
            <i
              className={row.tone}
              style={{ width: `${(row.days / scale) * 100}%` }}
            />
          </span>
          <strong>{daysText(row.days)}</strong>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Sua equipe dá conta?" for a schedule composed from the answers (CLARA
 * 2.15). It reads the saved plan back, so it can never disagree with the week,
 * and every way out was composed before being offered. Costs are estimates for
 * management.
 */
export default function PlanCapacity({
  data,
  monday,
  version,
  onAskSalary,
  onSave,
  onSchedule,
  compact = false,
}: {
  data: AppData;
  monday: string;
  version: ModelVersion;
  onAskSalary?: () => void;
  onSave?: (next: AppData, message: string) => Promise<void>;
  onSchedule?: OpenSchedule;
  compact?: boolean;
}) {
  const [calling, setCalling] = useState(false);
  const last = lastVersion(data);
  const inForce = last.id === version.id;
  const start = changeStart(data).monday;
  const question = savedPlanOf(data, version);
  const { value: plan, error } = usePlanner("plan", question);
  const { value: options } = usePlanner(
    "options",
    question && inForce && plan?.status === "short"
      ? {
          ...question,
          limits: {
            maxWorkDays: weekLaw(start, data.settings).maxWorkDays,
            maxTeam: MAX_TEAM,
          },
        }
      : null,
  );
  const costs = costSettings(data.settings);
  const hasSalary =
    costs.defaultMonthlySalary !== undefined ||
    Object.keys(costs.salaries ?? {}).length > 0;
  if (error)
    return (
      <p role="alert" className="cov-error">
        {error}
      </p>
    );
  if (!plan) return <p role="status">Calculando…</p>;
  const short = plan.status === "short";
  const { report, input } = plan;
  const team = input.people.length;
  const reserveFraction =
    data.settings.planning?.staffing?.reserveFraction ?? 0.15;
  const reserve = Math.max(1, Math.round(team * reserveFraction));
  const costOf = (option: PlanOption) => {
    const { share, perMonth } = optionCost(option, costs);
    if (!share) return "Sem contratar ninguém";
    return perMonth === null
      ? `Custa ${salaryShareText(share)} por mês`
      : `Cerca de ${formatMoney(Math.round(perMonth))} por mês`;
  };
  return (
    <section
      className={`capacity-panel plan-capacity ${compact ? "compact" : ""}`}
      aria-label="Sua equipe dá conta?"
    >
      <div className={`capacity-verdict ${short ? "bad" : "ok"}`}>
        <span className="capacity-verdict-icon" aria-hidden="true">
          {short ? <TriangleAlert size={22} /> : <CircleCheck size={22} />}
        </span>
        <div>
          <span className="eyebrow">Sua equipe dá conta?</span>
          <h3>
            {short
              ? "Ainda falta gente em alguns dias"
              : "Sim. Todos os dias têm a gente que você pediu"}
          </h3>
          <p>
            {short
              ? gapSentence(plan)
              : `${peopleText(team)}, trabalhando ${spanText(
                  Math.min(...report.people.map((person) => person.minDays)),
                  Math.max(...report.people.map((person) => person.maxDays)),
                  daysText,
                )} por semana. Não conta faltas e férias.`}
          </p>
        </div>
      </div>
      <DemandBars plan={plan} />
      {!short && (
        <p className="pc-note">
          Para férias e faltas, uma reserva de {peopleText(reserve)} ajuda (
          {Math.round(reserveFraction * 100)}% da equipe). Um folguista também
          serve.
        </p>
      )}
      {!inForce && (
        <p className="pc-note">
          Já existe outra escala marcada para {fmt(last.effectiveFrom)}. Esta
          conta é da semana de {fmt(monday)}.
        </p>
      )}
      {short && options && options.shortage.length > 0 && onSchedule && (
        <section className="pc-ways" aria-label="Como ter gente todos os dias">
          <h4>Como ter gente todos os dias</h4>
          <ShortageOptions
            options={options.shortage}
            plan={plan}
            action="Ver como ficaria"
            note={costOf}
            onUse={(option) => onSchedule("result", option.id)}
          />
        </section>
      )}
      {short && onSave && (
        <section className="pc-calls" aria-label="Enquanto isso, hora extra">
          <Clock3 size={20} aria-hidden="true" />
          <div>
            <h4>Enquanto isso, hora extra</h4>
            <p>
              Chamar quem está de folga cobre os dias que faltam por algumas
              semanas. Não é bom como solução fixa: custa mais e cansa a equipe.
            </p>
            {calling ? (
              <CoverCalls
                data={data}
                start={coverCallStart(monday)}
                onSave={onSave}
                onClose={() => setCalling(false)}
              />
            ) : (
              <button
                type="button"
                className="button secondary small"
                onClick={() => setCalling(true)}
              >
                Planejar a hora extra das próximas 4 semanas
              </button>
            )}
          </div>
        </section>
      )}
      <details className="capacity-note">
        <summary>Como esta estimativa é calculada</summary>
        <p>
          <Info size={14} />
          <span>
            Os dias pedem {decimal(report.neededPerWeek)} dias de trabalho por
            semana, somando a gente de cada dia. Cada pessoa entra com os dias
            da regra dela, dentro do limite de horas. Os custos são estimativa
            para a gestão
            {costs.chargesPercent
              ? `, com encargos de ${costs.chargesPercent}%`
              : ", sem encargos (INSS, FGTS)"}
            , e nunca aparecem no relatório da equipe.
          </span>
        </p>
      </details>
      <div className="capacity-actions">
        {onSchedule && (
          <button
            type="button"
            className="button secondary small"
            onClick={() => onSchedule("need")}
          >
            Mudar horários, gente por dia ou folgas <ArrowRight size={15} />
          </button>
        )}
        {!hasSalary && onAskSalary && (
          <button
            type="button"
            className="button secondary small"
            onClick={onAskSalary}
          >
            <HandCoins size={15} /> Informar salário para ver em reais
          </button>
        )}
      </div>
    </section>
  );
}
