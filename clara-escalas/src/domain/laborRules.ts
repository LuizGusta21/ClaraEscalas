/**
 * Brazilian labour references used by the coverage advice (CLARA 2.5).
 *
 * They are informative limits for planning, written in plain language on
 * screen. The app warns and suggests; it never certifies compliance with the
 * CLT, collective agreements (CCT/ACT) or payroll rules.
 */

/** Overtime hours a person may add to a working day (CLT, art. 59). */
export const MAX_DAILY_OVERTIME_HOURS = 2;
/** Usual net daily journey (CF, art. 7º, XIII). */
export const STANDARD_DAILY_HOURS = 8;
/** Usual weekly journey (CF, art. 7º, XIII). */
export const STANDARD_WEEKLY_HOURS = 44;
/** Paid weekly rest: one day of 24 consecutive hours (CLT, art. 67). */
export const WEEKLY_REST_DAYS = 1;
/** Rest after the 7th day in a row is paid in double (TST, OJ 410 SDI-1). */
export const MAX_CONSECUTIVE_WORK_DAYS = 6;
/** Rest between two journeys (CLT, art. 66). */
export const REST_BETWEEN_SHIFTS_HOURS = 11;
/** Part-time contract without overtime: up to 30 h a week (CLT, art. 58-A). */
export const PART_TIME_MAX_WEEKLY_HOURS = 30;
/**
 * Habitual overtime also raises the paid weekly rest (TST, Súmula 172). The
 * share is about Sundays and holidays ÷ working days of the month; 1/6 is
 * the usual figure for a six-day working week.
 */
export const DSR_REFLEX = 1 / 6;
/** Overtime above this, per person and week, is flagged as tiring. */
export const TIRING_WEEKLY_OVERTIME_HOURS = 10;

export interface ChargePreset {
  id: "none" | "simples" | "presumido" | "custom";
  label: string;
  percent: number;
  detail: string;
}
/**
 * Approximate employer cost on top of the salary, rounded:
 * - 13th salary 8,33% + vacations and one third 11,11% = 19,44% of provisions;
 * - FGTS 8% over salary and provisions ≈ 9,56%;
 * - Simples Nacional (annexes I–III): employer social security inside the DAS
 *   → about 29%;
 * - Lucro presumido or real: plus INSS 20%, RAT ≈ 2% and third parties 5,8%
 *   over salary and provisions ≈ 33,2% → about 62%.
 * Estimates to confirm with the accountant.
 */
export const CHARGE_PRESETS: readonly ChargePreset[] = [
  {
    id: "none",
    label: "Só o salário",
    percent: 0,
    detail: "Conta sem encargos. Mais simples, porém abaixo do custo real.",
  },
  {
    id: "simples",
    label: "Simples Nacional",
    percent: 29,
    detail: "Cerca de 29%: FGTS, férias com 1/3 e 13º.",
  },
  {
    id: "presumido",
    label: "Lucro presumido ou real",
    percent: 62,
    detail: "Cerca de 62%: também INSS patronal, RAT e terceiros.",
  },
];

/** The preset that matches the saved percentage, or "custom". */
export function chargePresetOf(percent: number | undefined): ChargePreset["id"] {
  if (!percent) return "none";
  return CHARGE_PRESETS.find((preset) => preset.percent === percent)?.id ?? "custom";
}

/** Multiplier of the employer cost of base pay. */
export const chargesFactor = (chargesPercent: number | undefined) =>
  1 + Math.max(0, chargesPercent ?? 0) / 100;
