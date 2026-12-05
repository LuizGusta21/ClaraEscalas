/**
 * Commercial packages (CLARA 2.5): which features belong to which package.
 *
 * No billing, account or licence exists yet. During the test phase every
 * feature is unlocked; screens only show a small label saying which package
 * a feature will belong to, so the gating can be switched on later in one
 * place without touching the screens.
 */
export type PlanTier = "essencial" | "profissional" | "premium";

export const PLAN_LABELS: Record<PlanTier, string> = {
  essencial: "Essencial",
  profissional: "Profissional",
  premium: "Premium",
};

/** While true, every feature is available to everyone. */
export const TEST_PHASE_ALL_UNLOCKED = true;

export type Feature =
  | "schedule"
  | "report"
  | "movementProfile"
  | "segmentPatterns"
  | "coverageAdvisor"
  | "overtimeCost"
  | "overtimePlanner"
  | "moreWorkDays"
  | "partTimeCover"
  | "staffingPlanner";

export const FEATURE_TIERS: Record<Feature, PlanTier> = {
  schedule: "essencial",
  report: "essencial",
  movementProfile: "profissional",
  segmentPatterns: "profissional",
  staffingPlanner: "profissional",
  coverageAdvisor: "premium",
  overtimeCost: "premium",
  overtimePlanner: "premium",
  moreWorkDays: "premium",
  partTimeCover: "premium",
};

const ORDER: PlanTier[] = ["essencial", "profissional", "premium"];

/** Whether a package includes a feature (always true in the test phase). */
export function canUse(feature: Feature, tier: PlanTier = "essencial"): boolean {
  if (TEST_PHASE_ALL_UNLOCKED) return true;
  return ORDER.indexOf(tier) >= ORDER.indexOf(FEATURE_TIERS[feature]);
}

/** Label for paid features ("Premium · liberado no teste"); null when free. */
export function featureLabel(feature: Feature): string | null {
  const tier = FEATURE_TIERS[feature];
  if (tier === "essencial") return null;
  return TEST_PHASE_ALL_UNLOCKED
    ? `${PLAN_LABELS[tier]} · liberado no teste`
    : PLAN_LABELS[tier];
}
