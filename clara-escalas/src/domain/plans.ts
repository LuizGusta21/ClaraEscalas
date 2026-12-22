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
  | "staffingPlanner"
  | "advancedSuggestions";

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
  // 2.13: costs, 52-week scenarios and the movement profile on Sugestões.
  // Risks (coverage, rest, working hours) stay free, whatever the package.
  advancedSuggestions: "premium",
};

const ORDER: PlanTier[] = ["essencial", "profissional", "premium"];

/** Whether a package includes a feature (always true in the test phase). */
export function canUse(
  feature: Feature,
  tier: PlanTier = "essencial",
  unlocked: boolean = TEST_PHASE_ALL_UNLOCKED,
): boolean {
  if (unlocked) return true;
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

/**
 * Help from a person (setup and guidance), the first paid service the
 * commercial strategy names (docs/ESTRATEGIA_COMERCIAL.md). Off until a real
 * channel exists: fill it in and Sugestões shows one card with this contact.
 * Never point it at a placeholder.
 */
export interface ExpertHelp {
  title: string;
  description: string;
  /** Button text, e.g. "Conversar no WhatsApp". */
  label: string;
  /** https: or mailto: only. */
  href: string;
}
export const EXPERT_HELP: ExpertHelp | null = null;

/** The help to show, or null when it is off or its link is not safe. */
export function expertHelpOffer(help: ExpertHelp | null): ExpertHelp | null {
  if (!help?.title.trim() || !help.label.trim()) return null;
  try {
    const url = new URL(help.href);
    return url.protocol === "https:" || url.protocol === "mailto:"
      ? help
      : null;
  } catch {
    return null;
  }
}
