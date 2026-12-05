import type { DayNeed } from "../domain/profileInsights";
import type { FitAnalysis } from "../domain/profileFit";
import { DAY_KIND_LABELS } from "../domain/demandProfile";
import { DAY_NAMES } from "../domain/dates";
import { fmt } from "../components/format";

const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;

export interface WeekInsightChoice {
  id: string;
  title: string;
  detail: string;
  action:
    | { kind: "profile"; label: string }
    | { kind: "call"; label: string; date: string }
    | { kind: "suggestions"; label: string };
}

/**
 * The single most useful suggestion for the week on screen, in order: tell
 * the movement (no profile yet); a day of this week, from `today` on, with
 * fewer people than the profile asks for although the minimum is met
 * (minimum gaps already have their own alert); a better arrangement of rest
 * days.
 */
export function chooseWeekInsight(
  hasProfile: boolean,
  needs: readonly DayNeed[],
  analysis: FitAnalysis | null,
  today: string,
): WeekInsightChoice | null {
  if (!hasProfile)
    return {
      id: "profile",
      title: "Conte como é o seu movimento",
      detail:
        "Cinco perguntas rápidas. A Clara passa a mostrar os dias cheios, onde pôr mais gente e se vale mais hora extra ou contratar.",
      action: { kind: "profile", label: "Responder · 1 minuto" },
    };
  const gaps = needs
    .filter(
      (day) =>
        day.date >= today &&
        day.working >= day.minimum &&
        day.working < day.need,
    )
    .sort(
      (a, b) =>
        b.need - b.working - (a.need - a.working) ||
        a.date.localeCompare(b.date),
    );
  const gap = gaps[0];
  if (gap) {
    const day = DAY_NAMES[gap.weekday].split("-")[0];
    return {
      id: `gap-${gap.date}`,
      title: `${day}, ${fmt(gap.date, { day: "numeric", month: "long" })}: dia ${DAY_KIND_LABELS[gap.kind]}`,
      detail: `Pelo seu movimento, pede ${people(gap.need)}; ${gap.working === 1 ? "trabalha" : "trabalham"} ${gap.working}.${gaps.length === 2 ? " Outro dia da semana também pede reforço." : gaps.length > 2 ? ` Outros ${gaps.length - 1} dias da semana também pedem reforço.` : ""}`,
      action: { kind: "call", label: "Reforçar este dia", date: gap.date },
    };
  }
  const rebalance = analysis?.rebalance;
  if (rebalance && rebalance.moves.length) {
    const moves = `${rebalance.moves.length} ${rebalance.moves.length === 1 ? "mudança de folga" : "mudanças de folga"}`;
    const gained = rebalance.after.enough - rebalance.before.enough;
    const served = Math.round(
      rebalance.before.shortDays - rebalance.after.shortDays,
    );
    return {
      id: `rebalance-${rebalance.moves.length}-${gained}-${served}`,
      title: "Dá para pôr mais gente nos dias cheios",
      detail:
        gained > 0
          ? `Com ${moves}, ${gained} ${gained === 1 ? "dia a mais" : "dias a mais"} no próximo ano ${gained === 1 ? "fica" : "ficam"} com a gente que o seu movimento pede.`
          : `Com ${moves}, os dias cheios do próximo ano ganham ${served} ${served === 1 ? "reforço" : "reforços"} sem custo.`,
      action: { kind: "suggestions", label: "Ver a sugestão" },
    };
  }
  return null;
}
