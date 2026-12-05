import { TIRING_WEEKLY_OVERTIME_HOURS } from "./laborRules";
import type { ShortfallPreference, StaffingPolicy } from "./types";

/**
 * The manager's answers about missing people (CLARA 2.5): what they prefer
 * (overtime, hiring or fewer people on calm days), how much overtime per
 * person and week they accept and whether a part-time person is an option.
 * Management only.
 */
export const SHORTFALL_OPTIONS: {
  value: ShortfallPreference;
  label: string;
  detail: string;
}[] = [
  {
    value: "overtime",
    label: "Pagar hora extra",
    detail: "Prefiro que a equipe atual cubra, mesmo pagando a mais.",
  },
  {
    value: "hire",
    label: "Contratar",
    detail: "Prefiro ter mais gente, inteira ou meio período.",
  },
  {
    value: "fewer",
    label: "Ficar com menos gente",
    detail: "Nos dias mais calmos, dá para funcionar com menos.",
  },
];

export const MAX_POLICY_OVERTIME_HOURS = 20;

export function defaultStaffingPolicy(updatedAt: string): StaffingPolicy {
  return {
    whenShort: "overtime",
    maxWeeklyOvertimeHours: TIRING_WEEKLY_OVERTIME_HOURS,
    partTimeOk: true,
    updatedAt,
  };
}

export function validateStaffingPolicy(policy: StaffingPolicy | undefined) {
  if (policy === undefined) return;
  if (!policy || typeof policy !== "object")
    throw new Error("Responda novamente como cobrir a falta de gente.");
  if (!SHORTFALL_OPTIONS.some((option) => option.value === policy.whenShort))
    throw new Error("Escolha o que fazer quando faltar gente.");
  if (
    typeof policy.maxWeeklyOvertimeHours !== "number" ||
    !Number.isFinite(policy.maxWeeklyOvertimeHours) ||
    policy.maxWeeklyOvertimeHours < 0 ||
    policy.maxWeeklyOvertimeHours > MAX_POLICY_OVERTIME_HOURS
  )
    throw new Error(
      `Informe de 0 a ${MAX_POLICY_OVERTIME_HOURS} horas extras por semana para cada pessoa.`,
    );
  if (typeof policy.partTimeOk !== "boolean")
    throw new Error("Diga se contratar meio período é uma opção.");
  if (
    typeof policy.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(policy.updatedAt))
  )
    throw new Error("Data das respostas sobre cobertura inválida.");
}
