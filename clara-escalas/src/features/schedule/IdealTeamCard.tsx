import { CheckCircle2, Lightbulb, Sparkles, TriangleAlert } from "lucide-react";
import { liquidMinutes, timeMinutes } from "../../domain/hours";
import {
  divideDay,
  openMinutes,
  peoplePerDay,
  shiftOver,
  splitOf,
  staggeredEdge,
  usualHours,
} from "../../domain/teamBrief";
import type { IdealTeam, TeamPlan } from "../../domain/teamPlan";
import type { TeamBrief } from "../../domain/types";
import { daysText, decimal, hoursText, peopleText } from "./scheduleText";
import "./schedule.css";

export interface CurrentTeamInfo {
  total: number;
  regular: number;
  relief: number;
  plan?: TeamPlan | null;
  pending?: boolean;
}

function teamSummaryText(current: CurrentTeamInfo): string {
  if (current.relief > 0 && current.regular > 0)
    return `${peopleText(current.regular)} + ${current.relief} folguista${current.relief > 1 ? "s" : ""}`;
  return peopleText(current.total);
}

/** Where the days of work of a week come from: "3 pessoas × 6 dias". */
function needText(brief: TeamBrief, perDay: readonly number[]): string {
  const days = brief.open.flatMap((hours, day) => (hours ? [day] : []));
  const split = splitOf(brief);
  const values = new Set(days.map((day) => brief.atOnce[day]));
  const baseSum = days.reduce((total, day) => total + brief.atOnce[day], 0);
  const allMultiplied =
    typeof split === "number" &&
    split > 1 &&
    days.every((day) => perDay[day] === brief.atOnce[day] * split);
  if (values.size > 1 || brief.turnDelta?.some((delta) => delta !== 0)) {
    if (allMultiplied)
      return `${baseSum} nos ${days.length} dias × ${split} turnos`;
    if (typeof split === "number" && split > 1)
      return `somando os ${split} turnos nos ${days.length} dias`;
    if (split === "staggered")
      return `somando os ${days.length} dias (entradas escalonadas)`;
    return `somando a gente de cada um dos ${days.length} dias`;
  }
  const turns = allMultiplied ? ` × ${split} turnos` : "";
  return `${peopleText(brief.atOnce[days[0]])}${turns} × ${days.length === 1 ? "1 dia" : `${days.length} dias`}`;
}

/**
 * The team the demand asks for, with the sum that leads to it. Every number
 * was checked by composing the schedule, not only by the division.
 */
export default function IdealTeamCard({
  ideal,
  pending,
  error,
  brief,
  weeklyHours,
  currentTeam,
  onUseStaggered,
}: {
  ideal: IdealTeam | null;
  pending: boolean;
  error?: string;
  /** The answers so far; null while the number of people is not there. */
  brief: TeamBrief | null;
  weeklyHours: number;
  /** The team the manager already has today, to compare against the ideal. */
  currentTeam?: CurrentTeamInfo;
  /** Lets the manager switch from short sequential turns to staggered entries. */
  onUseStaggered?: () => void;
}) {
  if (!brief)
    return (
      <aside className="sb-ideal waiting">
        <Sparkles size={20} aria-hidden="true" />
        <p>
          Diga quantas pessoas um dia pede, e a Clara calcula aqui o quadro de
          funcionários ideal para a sua demanda.
        </p>
      </aside>
    );
  if (error || (!ideal && !pending))
    return (
      <aside className="sb-ideal waiting">
        <Sparkles size={20} aria-hidden="true" />
        <p>
          {error ||
            "Essa demanda pede mais de 30 pessoas, o limite de uma equipe. Peça menos gente por dia ou separe em duas equipes."}
        </p>
      </aside>
    );
  if (!ideal)
    return (
      <aside className="sb-ideal waiting" aria-busy="true">
        <Sparkles size={20} aria-hidden="true" />
        <p>Calculando o quadro ideal…</p>
      </aside>
    );
  const weeklyMinutes = weeklyHours * 60;
  const { turns } = divideDay(brief, weeklyMinutes);
  const perDay = peoplePerDay(turns);
  const usual = usualHours(brief)!;
  const usualDay = brief.open.findIndex(
    (hours) => hours?.start === usual.start && hours.end === usual.end,
  );
  const longest = Math.max(
    ...turns.map((turn) =>
      turn.shifts[usualDay] ? liquidMinutes(turn.shifts[usualDay]) : 0,
    ),
  );
  const openDays = brief.open.filter(Boolean).length;
  const byHours = ideal.daysPerPerson < Math.min(brief.workDays, openDays);
  const exact = ideal.neededPerWeek / ideal.daysPerPerson;
  const rounded = Math.ceil(exact - 1e-9);
  const relief = ideal.withRelief;
  const split = splitOf(brief);
  const edge = staggeredEdge(brief, weeklyMinutes);
  const usualMinutes = openMinutes(usual);
  const maxAtOnce = Math.max(...brief.atOnce);
  const staggeredFromTwo =
    typeof split === "number" &&
    split > 1 &&
    edge >= 15 &&
    edge <= 180 &&
    maxAtOnce >= 2;
  const staggeredFromOne =
    split === 1 &&
    byHours &&
    edge >= 15 &&
    edge <= 180 &&
    maxAtOnce >= 2;
  const staggeredNet =
    staggeredFromTwo || staggeredFromOne
      ? liquidMinutes(
          shiftOver(
            timeMinutes(usual.start),
            usualMinutes - edge,
            brief.breakMinutes,
          ),
        )
      : 0;
  const currentPlan = currentTeam?.plan ?? null;
  const teamLabel = currentTeam ? teamSummaryText(currentTeam) : "";
  const compare =
    currentTeam && currentTeam.total > 0
      ? currentPlan && !currentTeam.pending
        ? currentPlan.status === "exact"
          ? {
              tone: "ok" as const,
              title: `Sua equipe de hoje (${teamLabel}) já cobre toda a demanda.`,
              detail:
                currentPlan.sparePerWeek >= 1
                  ? `Ainda sobram cerca de ${decimal(currentPlan.sparePerWeek)} dias de trabalho por semana para reforçar dias cheios ou dar mais folga.`
                  : "Na etapa final você confere as folgas distribuídas semana a semana.",
            }
          : {
              tone: "warn" as const,
              title: `Com sua equipe de hoje (${teamLabel}), faltam ${decimal(currentPlan.report.missingPerWeek)} dias por semana.`,
              detail:
                "Você pode continuar assim mesmo: na tela final a Clara monta a melhor escala possível e mostra como fechar a conta.",
            }
        : currentTeam.total >= ideal.people
          ? {
              tone: "ok" as const,
              title: `Sua equipe de hoje (${teamLabel}) tem tamanho suficiente para essa demanda.`,
              detail: "Conferindo as folgas e os domingos da sua equipe…",
            }
          : {
              tone: "warn" as const,
              title: `Sua equipe de hoje tem ${teamLabel}; o quadro ideal sem falta é de ${peopleText(ideal.people)}.`,
              detail: "Conferindo o melhor encaixe possível para a sua equipe…",
            }
      : null;
  return (
    <aside
      className={`sb-ideal aura ${pending ? "pending" : ""}`}
      aria-live="polite"
      aria-busy={pending}
    >
      <p className="sb-ideal-kicker">
        <Sparkles size={18} aria-hidden="true" /> Quadro ideal para a sua
        demanda
      </p>
      <p className="sb-ideal-number">
        <strong>{ideal.people}</strong> pessoas
      </p>
      {relief && (
        <p className="sb-ideal-or">
          ou <strong>{relief.people} pessoas</strong> e{" "}
          <strong>1 folguista</strong> de {daysText(relief.reliefDays)} por
          semana
        </p>
      )}
      {compare && (
        <div className={`sb-ideal-compare ${compare.tone}`}>
          {compare.tone === "ok" ? (
            <CheckCircle2 size={18} aria-hidden="true" />
          ) : (
            <TriangleAlert size={18} aria-hidden="true" />
          )}
          <div>
            <strong>{compare.title}</strong>
            <p>{compare.detail}</p>
          </div>
        </div>
      )}
      <ol className="sb-sum" aria-label="Como a Clara chegou a esse número">
        <li>
          <strong>{ideal.neededPerWeek}</strong>
          <span>dias de trabalho por semana</span>
          <small>{needText(brief, perDay)}</small>
        </li>
        <li>
          <strong>{ideal.daysPerPerson}</strong>
          <span>
            {ideal.daysPerPerson === 1 ? "dia" : "dias"} por semana, no máximo,
            cada pessoa
          </span>
          <small>
            {byHours
              ? `${hoursText(longest)} por dia, até ${decimal(weeklyHours)} h por semana`
              : typeof split === "number" && split > 1
                ? `${brief.workDays} de trabalho (${hoursText(longest)} por turno), ${7 - brief.workDays} de folga`
                : `${brief.workDays} de trabalho, ${7 - brief.workDays} de folga`}
          </small>
        </li>
        <li className="total">
          <strong>{ideal.people}</strong>
          <span>pessoas</span>
          <small>
            {rounded === ideal.people
              ? `${ideal.neededPerWeek} ÷ ${ideal.daysPerPerson} = ${decimal(exact)}`
              : `a conta dá ${decimal(exact)}; com os domingos livres são ${ideal.people}`}
          </small>
        </li>
      </ol>
      {staggeredFromTwo && (
        <div className="sb-tip">
          <Lightbulb size={18} aria-hidden="true" />
          <p>
            Você está usando <strong>{split} turnos</strong> ({hoursText(longest)}{" "}
            por turno), então a conta soma duas equipes por dia. Com{" "}
            <strong>entradas escalonadas</strong>, cada pessoa faz jornada cheia (
            {hoursText(staggeredNet)} por dia) e o quadro cai praticamente pela
            metade.
            {onUseStaggered && (
              <>
                {" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={onUseStaggered}
                >
                  Usar entradas escalonadas
                </button>
              </>
            )}
          </p>
        </div>
      )}
      {staggeredFromOne && (
        <div className="sb-tip">
          <Lightbulb size={18} aria-hidden="true" />
          <p>
            Com {hoursText(longest)} por dia, cada pessoa trabalha até{" "}
            {daysText(ideal.daysPerPerson)} para caber em {decimal(weeklyHours)}{" "}
            h/semana. Se quiser trabalhar {daysText(brief.workDays)} por pessoa
            com menos gente, você pode testar entradas escalonadas ({hoursText(staggeredNet)}{" "}
            por dia).
            {onUseStaggered && (
              <>
                {" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={onUseStaggered}
                >
                  Testar entradas escalonadas
                </button>
              </>
            )}
          </p>
        </div>
      )}
    </aside>
  );
}
