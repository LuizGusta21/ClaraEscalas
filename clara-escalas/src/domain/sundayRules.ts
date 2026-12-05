import { planCycleLength, planRestMask } from "./restPlan";
import type { AppSettings, RestPlan } from "./types";

/**
 * Sundays for businesses that open on Sunday.
 *
 * A rule of W weeks means: in any W consecutive weeks, each person has at
 * least one Sunday without work. So at most W − 1 Sundays in a row may be
 * worked. Closed Sundays and Sundays away from work (absence, vacation) count
 * as Sundays without work. This module only reads the schedule: it never
 * changes weeks, publications or alerts of the engine.
 */
export const DEFAULT_SUNDAY_REST_WEEKS = 3;

export interface SundayRuleOption {
  weeks: number;
  label: string;
  hint: string;
}
export const SUNDAY_RULES: readonly SundayRuleOption[] = [
  {
    weeks: 3,
    label: "1 domingo livre a cada 3 semanas",
    hint: "Regra do comércio (Lei 10.101/2000, art. 6º).",
  },
  {
    weeks: 2,
    label: "1 domingo livre a cada 2 semanas",
    hint: "Domingo sim, domingo não. A CLT (art. 386) prevê este revezamento quinzenal para mulheres.",
  },
  {
    weeks: 7,
    label: "1 domingo livre a cada 7 semanas",
    hint: "Demais atividades autorizadas a funcionar no domingo (Portaria MTP 671/2021).",
  },
  {
    weeks: 0,
    label: "Não acompanhar",
    hint: "Os domingos continuam visíveis, sem avisos.",
  },
];
export const SUNDAY_RULE_WEEKS = SUNDAY_RULES.map((rule) => rule.weeks);

export function sundayRuleWeeks(
  settings: Pick<AppSettings, "sundayRestWeeks">,
): number {
  return settings.sundayRestWeeks ?? DEFAULT_SUNDAY_REST_WEEKS;
}
export function validateSundayRule(value: number | undefined): void {
  if (value !== undefined && !SUNDAY_RULE_WEEKS.includes(value))
    throw new Error(
      "Escolha a regra de domingo livre: a cada 2, 3 ou 7 semanas, ou não acompanhar.",
    );
}
export function sundayRuleLabel(weeks: number): string {
  return (
    SUNDAY_RULES.find((rule) => rule.weeks === weeks)?.label ??
    `1 domingo livre a cada ${weeks} semanas`
  );
}

/**
 * Longest run of Sundays in a row that some position works over the plan's
 * cycle (the cycle repeats, so runs wrap around). 0 when the business closes
 * on Sunday or everyone rests every Sunday; Infinity when a position never has
 * a Sunday off.
 */
export function planSundayRun(plan: RestPlan): number {
  if (!plan.openDays.includes(6)) return 0;
  const cycle = planCycleLength(plan);
  let worst = 0;
  for (let position = 0; position < plan.slots.length; position++) {
    const free = Array.from(
      { length: cycle },
      (_, week) => (planRestMask(plan, position, week) & (1 << 6)) !== 0,
    );
    if (!free.includes(true)) return Infinity;
    let run = 0;
    for (let step = 0; step < cycle * 2; step++) {
      run = free[step % cycle] ? 0 : run + 1;
      worst = Math.max(worst, run);
    }
  }
  return worst;
}

/** Everyday wording for a run of worked Sundays: frequency, not percentage. */
export function sundayEveryLabel(run: number): string {
  if (run === Infinity) return "alguém nunca folga no domingo";
  if (run === 0) return "folga todo domingo";
  return run === 1
    ? "1 domingo livre a cada 2 semanas"
    : `1 domingo livre a cada ${run + 1} semanas`;
}

/** True when the run respects a rule of `weeks` (0 = not followed). */
export const sundayRunAllowed = (run: number, weeks: number) =>
  weeks === 0 || run < weeks;
