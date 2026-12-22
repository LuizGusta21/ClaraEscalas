/**
 * The questions the screens ask the planner (CLARA 2.15). They run in a worker
 * (planWorker.ts), so a phone keeps answering the taps while a schedule is
 * composed; without workers the same function runs in the page.
 */
import {
  idealTeam,
  planTeam,
  shortageOptions,
  surplusOptions,
  type IdealTeam,
  type PlanContext,
  type PlanOption,
  type SurplusOption,
  type TeamPlan,
} from "../../domain/teamPlan";
import type { Composition } from "../../domain/composer";
import type { TeamBrief } from "../../domain/types";

export interface PlanInput {
  brief: TeamBrief;
  context: PlanContext;
  /** A saved schedule to read back, instead of composing another one. */
  saved?: Composition;
}
export interface PlanJobs {
  /** The schedule of these answers. */
  plan: { input: PlanInput; output: TeamPlan };
  /** What to do with the gaps, or with the days left over. */
  options: {
    input: PlanInput & { limits: { maxWorkDays: number; maxTeam: number } };
    output: { shortage: PlanOption[]; surplus: SurplusOption[] };
  };
  /** The smallest team that covers the need. */
  ideal: {
    input: { brief: TeamBrief; context: Omit<PlanContext, "members"> };
    output: IdealTeam | null;
  };
}
export type PlanJob = keyof PlanJobs;

// The options are asked right after the plan they are about.
let last: { key: string; plan: TeamPlan } | null = null;
function planOf({ brief, context, saved }: PlanInput): TeamPlan {
  const key = JSON.stringify([brief, context, saved ?? null]);
  if (last?.key !== key) last = { key, plan: planTeam(brief, context, saved) };
  return last.plan;
}

const run: {
  [K in PlanJob]: (input: PlanJobs[K]["input"]) => PlanJobs[K]["output"];
} = {
  plan: planOf,
  options: ({ limits, ...question }) => {
    const plan = planOf(question);
    return {
      shortage: shortageOptions(plan, limits),
      surplus: surplusOptions(plan),
    };
  },
  ideal: ({ brief, context }) => idealTeam(brief, context),
};

export const runPlanJob = <K extends PlanJob>(
  kind: K,
  input: PlanJobs[K]["input"],
): PlanJobs[K]["output"] => run[kind](input);
