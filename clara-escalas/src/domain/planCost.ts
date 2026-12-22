import { employerCost } from "./overtime";
import { chargesFactor } from "./laborRules";
import type { PlanOption } from "./teamPlan";
import type { CostSettings } from "./types";

/**
 * What a way out of a shortage adds to the month (CLARA 2.15), as a management
 * estimate. Whoever is hired with the rule of the team costs a whole salary,
 * whatever hours the schedule uses of it; the folguista costs the share of the
 * salary of the hours worked. The other ways keep the team and its contracts,
 * so they add nothing. Charges and benefits follow the cost settings.
 */
export interface OptionCost {
  /** In salaries, with charges when they are configured. Zero: no new cost. */
  share: number;
  /** In BRL a month; null when no salary was informed. */
  perMonth: number | null;
}

/** The salary an estimate uses for someone who is not in the team yet. */
export function referenceSalary(costs: CostSettings): number | undefined {
  if (costs.defaultMonthlySalary !== undefined)
    return costs.defaultMonthlySalary;
  const values = Object.values(costs.salaries ?? {});
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : undefined;
}

/** Part of a contract each person to be added works, 1 for a whole one. */
export function addedContracts(option: PlanOption): number[] {
  const { report, weeklyMinutes } = option.plan;
  const first = report.people.length - option.added.length;
  return option.added.map(({ rule }, index) => {
    if (!rule?.relief) return 1;
    const person = first + index;
    return Math.min(
      1,
      report.people[person].averageMinutes / weeklyMinutes[person],
    );
  });
}

export function optionCost(option: PlanOption, costs: CostSettings): OptionCost {
  const contracts =
    addedContracts(option).reduce((sum, part) => sum + part, 0) +
    (option.extraShare ?? 0);
  if (!contracts) return { share: 0, perMonth: 0 };
  const salary = referenceSalary(costs);
  return {
    share: contracts * chargesFactor(costs.chargesPercent),
    perMonth:
      salary === undefined ? null : contracts * employerCost(salary, costs),
  };
}
