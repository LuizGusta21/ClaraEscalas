import type { RestRhythm } from "../domain/types";
import {
  buildRestPlan,
  planCoverage,
  planLongestRun,
} from "../domain/restPlan";
import { planSundayRun, sundayRunAllowed } from "../domain/sundayRules";

export interface RestChoice {
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays: number[];
  /** hybrid: "Manter carga cheia". */
  keepLoad: boolean;
}
export const DEFAULT_REST_CHOICE: RestChoice = {
  rhythm: "rotating",
  everyWeeks: 1,
  weekendDays: [6],
  keepLoad: true,
};

export interface RestOutcome {
  choice: RestChoice;
  /** Longest run of Sundays in a row someone works (Infinity: never off). */
  sundayRun: number;
  /** Longest run of work days in a row over the cycle. */
  longestRun: number;
  /** Every open day keeps its minimum in every week of the cycle. */
  meetsMinimums: boolean;
}

/** What a rest choice produces for this team; null when it cannot be built. */
export function evaluateRestChoice(
  openDays: number[],
  workDays: number,
  teamSize: number,
  choice: RestChoice,
  minimums?: number[],
): RestOutcome | null {
  try {
    const plan = buildRestPlan(
      {
        openDays,
        workDays,
        rhythm: choice.rhythm,
        everyWeeks: choice.rhythm === "fixed" ? 1 : choice.everyWeeks,
        ...(choice.rhythm === "hybrid"
          ? { weekendDays: choice.weekendDays, keepLoad: choice.keepLoad }
          : {}),
      },
      teamSize,
      minimums,
    );
    const coverage = planCoverage(plan);
    return {
      choice,
      sundayRun: planSundayRun(plan),
      longestRun: planLongestRun(plan),
      meetsMinimums: plan.openDays.every(
        (day) => coverage[day] >= (minimums?.[day] ?? 0),
      ),
    };
  } catch {
    return null;
  }
}

/**
 * Suggested rest rhythm when the business opens on Sunday. The usual default
 * (rest that rotates every week) stays when it already gives everyone a free
 * Sunday within the rule and no run longer than six days. Otherwise the first
 * option that does is suggested, usually a fixed weekday rest plus a Sunday
 * off every few weeks. The person can always choose another option.
 */
export function recommendRestChoice({
  openDays,
  workDays,
  teamSize,
  minimums,
  sundayRule,
}: {
  openDays: number[];
  workDays: number;
  teamSize: number;
  minimums?: number[];
  sundayRule: number;
}): RestOutcome | null {
  if (!openDays.includes(6) || teamSize < 1) return null;
  const hybridWeeks = Math.min(4, Math.max(2, sundayRule || 3));
  const candidates: RestChoice[] = [
    DEFAULT_REST_CHOICE,
    { ...DEFAULT_REST_CHOICE, everyWeeks: 2 },
    { ...DEFAULT_REST_CHOICE, rhythm: "hybrid", everyWeeks: hybridWeeks },
    { ...DEFAULT_REST_CHOICE, rhythm: "fixed" },
  ];
  // Lexicographic: Sunday rule, then runs of six days, then minimums, then order.
  const better = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };
  let best: RestOutcome | null = null;
  let bestScore: number[] = [];
  candidates.forEach((choice, order) => {
    const outcome = evaluateRestChoice(
      openDays,
      workDays,
      teamSize,
      choice,
      minimums,
    );
    if (!outcome) return;
    const score = [
      sundayRunAllowed(outcome.sundayRun, sundayRule) ? 0 : 1,
      outcome.longestRun <= 6 ? 0 : 1,
      outcome.meetsMinimums ? 0 : 1,
      order,
    ];
    if (!best || better(score, bestScore)) {
      best = outcome;
      bestScore = score;
    }
  });
  return best;
}

export const sameRestChoice = (a: RestChoice, b: RestChoice) =>
  a.rhythm === b.rhythm &&
  (a.rhythm === "fixed" || a.everyWeeks === b.everyWeeks) &&
  (a.rhythm !== "hybrid" ||
    (a.weekendDays.join(",") === b.weekendDays.join(",") &&
      a.keepLoad === b.keepLoad));

/** Everyday name of a rest choice, as shown in suggestions. */
export function choiceLabel(choice: RestChoice): string {
  if (choice.rhythm === "fixed") return "Folgas fixas";
  if (choice.rhythm === "rotating")
    return choice.everyWeeks === 1
      ? "Folgas que giram toda semana"
      : choice.everyWeeks === 2
        ? "Folgas que giram a cada 15 dias"
        : `Folgas que giram a cada ${choice.everyWeeks} semanas`;
  const weekend = choice.weekendDays.length === 2 ? "fim de semana" : "domingo";
  return `Folga fixa + ${weekend} livre a cada ${choice.everyWeeks} semanas`;
}
