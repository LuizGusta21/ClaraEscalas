/**
 * Small readings of a composed plan (CLARA 2.15). The screens that show one use
 * these without loading the composer, which works in the background.
 */
import type { TeamPlan } from "./teamPlan";
import type { RuleChange } from "./types";

/** What each suggestion gives more weight to, in the order they are offered. */
export const SUGGESTION_STYLES = ["balanced", "together", "weekends"] as const;
export type SuggestionStyle = (typeof SUGGESTION_STYLES)[number];
export const styleOfVariant = (variant: number): SuggestionStyle =>
  SUGGESTION_STYLES[Math.max(0, variant) % SUGGESTION_STYLES.length];

/** The rule change that saves a plan from a Monday on. */
export function ruleOfPlan(plan: TeamPlan, effectiveFrom: string): RuleChange {
  return {
    mode: plan.mode,
    effectiveFrom,
    anchorMonday: effectiveFrom,
    dayShifts: plan.dayShifts,
    coverage: plan.coverage,
    restPlan: plan.restPlan,
    brief: plan.brief,
    ...(plan.turns.length > 1 ? { turns: plan.turns } : {}),
  };
}
