import { positiveModulo, requireMonday, weeksBetween } from "./dates";
import {
  ALL_WEEKDAYS,
  nextPlanChange,
  planCoverage,
  planCycleLength,
  planRestMask,
  restInfoOf,
} from "./restPlan";
import type {
  AppData,
  Model,
  ModelVersion,
  RestDay,
  RestPlan,
  Shift,
  WeekRestInfo,
  WeeklyPattern,
} from "./types";
export const SEQUENCES: Record<"M1" | "M2", RestDay[]> = {
  M1: [1, 3, 5, 5, 5],
  M2: [1, 2, 3, 5, 5],
};
export const MODEL_LABELS: Record<Model, string> = {
  M1: "Mais sábados livres",
  M2: "Mais cobertura no sábado",
  "5X2": "5×2 · cinco dias de trabalho",
  "4X3": "4×3 · quatro dias de trabalho",
  "6X1": "6×1 · seis dias de trabalho",
  CUSTOM: "Semana personalizada",
};
export const MIN_TEAM = 2;
export const MAX_TEAM = 30;
export const MODELS: Model[] = ["M1", "M2", "5X2", "4X3", "6X1", "CUSTOM"];
export const isWeeklyModel = (mode: Model) => mode !== "M1" && mode !== "M2";
export function defaultPattern(mode: Model): WeeklyPattern {
  return {
    workDays: Array.from(
      { length: mode === "4X3" ? 4 : mode === "6X1" ? 6 : 5 },
      (_, i) => i,
    ),
    staggered: false,
  };
}
export function validatePattern(
  mode: Model,
  pattern?: WeeklyPattern,
): WeeklyPattern | undefined {
  if (!MODELS.includes(mode))
    throw new Error("Selecione um modelo de escala válido.");
  if (!isWeeklyModel(mode)) return undefined;
  const value = pattern ?? defaultPattern(mode);
  const expected =
    mode === "5X2" ? 5 : mode === "4X3" ? 4 : mode === "6X1" ? 6 : undefined;
  if (
    typeof value.staggered !== "boolean" ||
    !Array.isArray(value.workDays) ||
    value.workDays.length < 1 ||
    value.workDays.length > 6 ||
    value.workDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
    new Set(value.workDays).size !== value.workDays.length ||
    (expected !== undefined && value.workDays.length !== expected)
  )
    throw new Error(
      expected
        ? `Escolha exatamente ${expected} dias de trabalho para esta escala.`
        : "Escolha de 1 a 6 dias de trabalho, sem repetições.",
    );
  return { workDays: [...value.workDays].sort(), staggered: value.staggered };
}
export function restDays(assignment: number): number[] {
  return assignment >= 128
    ? Array.from({ length: 7 }, (_, d) => d).filter(
        (d) => ((assignment - 128) & (1 << d)) !== 0,
      )
    : [assignment];
}
export const isRestDay = (assignment: number, day: number) =>
  assignment >= 128
    ? ((assignment - 128) & (1 << day)) !== 0
    : assignment === day;
export function isClosedWeekday(
  mode: Model,
  day: number,
  pattern?: WeeklyPattern,
): boolean {
  if (!isWeeklyModel(mode)) return day === 6;
  const value = pattern ?? defaultPattern(mode);
  return !value.staggered && !value.workDays.includes(day);
}
export function rotationSequence(
  model: Model,
  count = 5,
  pattern?: WeeklyPattern,
): RestDay[] {
  if (!Number.isInteger(count) || count < MIN_TEAM || count > MAX_TEAM)
    throw new Error(
      `A equipe deve ter entre ${MIN_TEAM} e ${MAX_TEAM} pessoas.`,
    );
  const weekly = validatePattern(model, pattern);
  if (weekly)
    return Array.from({ length: count }, (_, position) => {
      const offset = weekly.staggered ? Math.floor((position * 7) / count) : 0;
      const working = weekly.workDays.map((day) => (day + offset) % 7);
      return (
        128 +
        Array.from({ length: 7 }, (_, day) =>
          working.includes(day) ? 0 : 1 << day,
        ).reduce((a, b) => a + b, 0)
      );
    });
  const saturdays = Math.min(
    count - 1,
    Math.max(1, Math.round(count * (model === "M1" ? 0.6 : 0.4))),
  );
  const weekdays: RestDay[] = model === "M1" ? [1, 3] : [1, 2, 3];
  return [
    ...Array.from(
      { length: count - saturdays },
      (_, i) => weekdays[i % weekdays.length],
    ).sort(),
    ...Array<RestDay>(saturdays).fill(5),
  ];
}
export function defaultCoverage(
  model: Model,
  count = 5,
  pattern?: WeeklyPattern,
): number[] {
  const sequence = rotationSequence(model, count, pattern);
  return Array.from({ length: 7 }, (_, day) =>
    isClosedWeekday(model, day, pattern)
      ? 0
      : Math.max(
          isWeeklyModel(model) ? 1 : 0,
          count - sequence.filter((rest) => isRestDay(rest, day)).length,
        ),
  );
}
export function employeesForWeek(data: AppData, monday: string) {
  const positions = modelForWeek(data, monday).startingPositions;
  return data.employees
    .filter((e) => Object.hasOwn(positions, e.id))
    .map((e) => ({ ...e, active: true, position: positions[e.id] }))
    .sort((a, b) => a.position - b.position);
}
export function baseDayOff(
  position: number,
  weekNumber: number,
  model: Model,
  count = 5,
  pattern?: WeeklyPattern,
): RestDay {
  return rotationSequence(model, count, pattern)[
    positiveModulo(position + (isWeeklyModel(model) ? 0 : weekNumber), count)
  ];
}
export function modelForWeek(data: AppData, monday: string): ModelVersion {
  requireMonday(monday);
  const versions = [...data.modelVersions].sort(
    (a, b) =>
      a.effectiveFrom.localeCompare(b.effectiveFrom) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
  const version =
    versions.filter((item) => item.effectiveFrom <= monday).at(-1) ??
    versions[0];
  if (!version) throw new Error("Cadastre um modelo de escala.");
  return version;
}
type VersionRules = Pick<
  ModelVersion,
  "mode" | "weeklyPattern" | "restPlan" | "startingPositions"
>;

/** Versions before 2.1 stored Monday–Friday (and Sunday) plus Saturday. */
export function legacyDayShifts(weekday: Shift, saturday: Shift): Shift[] {
  return ALL_WEEKDAYS.map((day) => ({ ...(day === 5 ? saturday : weekday) }));
}
/** The single source of the planned shift of a weekday, for old and new versions. */
export function shiftForWeekday(
  version: Pick<ModelVersion, "dayShifts" | "weekdayShift" | "saturdayShift">,
  weekday: number,
): Shift {
  return (
    version.dayShifts?.[weekday] ??
    (weekday === 5 ? version.saturdayShift : version.weekdayShift)
  );
}
export function dayShiftsOf(
  version: Pick<ModelVersion, "dayShifts" | "weekdayShift" | "saturdayShift">,
): Shift[] {
  return ALL_WEEKDAYS.map((day) => ({ ...shiftForWeekday(version, day) }));
}
/**
 * Weekly versions created before 2.1 kept a work-day pattern. They are read as
 * a fixed plan with exactly the same rest days per position.
 */
export function legacyRestPlan(
  mode: Model,
  pattern: WeeklyPattern | undefined,
  count: number,
): RestPlan {
  const weekly = validatePattern(mode, pattern)!;
  return {
    openDays: weekly.staggered ? [...ALL_WEEKDAYS] : [...weekly.workDays],
    workDays: weekly.workDays.length,
    rhythm: "fixed",
    everyWeeks: 1,
    slots: rotationSequence(mode, count, weekly).map((rest) => rest - 128),
  };
}
// Keyed by content, never by object identity: versions are mutated while a team changes.
const legacyPlanCache = new Map<string, RestPlan>();
/** The rest plan of a weekly version (stored or derived); undefined for M1/M2. */
export function effectivePlan(version: VersionRules): RestPlan | undefined {
  if (!isWeeklyModel(version.mode)) return undefined;
  if (version.restPlan) return version.restPlan;
  const count = Object.keys(version.startingPositions).length;
  const key = `${version.mode}|${JSON.stringify(version.weeklyPattern ?? null)}|${count}`;
  const cached = legacyPlanCache.get(key);
  if (cached) return cached;
  const plan = legacyRestPlan(version.mode, version.weeklyPattern, count);
  if (legacyPlanCache.size > 500) legacyPlanCache.clear();
  legacyPlanCache.set(key, plan);
  return plan;
}
export function closedOn(version: VersionRules, weekday: number): boolean {
  return version.restPlan
    ? !version.restPlan.openDays.includes(weekday)
    : isClosedWeekday(version.mode, weekday, version.weeklyPattern);
}
export function openDaysOf(version: VersionRules): number[] {
  return ALL_WEEKDAYS.filter((day) => !closedOn(version, day));
}
/** Work days per person in a regular week. */
export function workDaysOf(version: VersionRules): number {
  const plan = effectivePlan(version);
  return plan ? plan.workDays : openDaysOf(version).length - 1;
}
/** Base rest of a rotation position, `weekIndex` weeks after the anchor. */
export function restAssignmentFor(
  version: VersionRules,
  position: number,
  weekIndex: number,
): RestDay {
  const count = Object.keys(version.startingPositions).length;
  const plan = effectivePlan(version);
  if (plan) return 128 + planRestMask(plan, position, weekIndex);
  return rotationSequence(version.mode, count)[
    positiveModulo(position + weekIndex, count)
  ];
}
export function weekRestInfo(version: VersionRules): WeekRestInfo | undefined {
  const plan = effectivePlan(version);
  return plan ? restInfoOf(plan) : undefined;
}
/** Weeks until the whole team repeats the same arrangement. */
export function versionCycleLength(version: VersionRules): number {
  const plan = effectivePlan(version);
  return plan
    ? planCycleLength(plan)
    : Object.keys(version.startingPositions).length;
}
/** 1-based position of a week inside the arrangement's cycle. */
export function cycleWeekFor(
  version: VersionRules & Pick<ModelVersion, "anchorMonday">,
  monday: string,
): number {
  return (
    positiveModulo(
      weeksBetween(version.anchorMonday, monday),
      versionCycleLength(version),
    ) + 1
  );
}
/** Minimum people per day the regular arrangement provides. */
export function defaultCoverageFor(version: VersionRules): number[] {
  const plan = effectivePlan(version);
  if (plan && version.restPlan) return planCoverage(plan);
  return defaultCoverage(
    version.mode,
    Object.keys(version.startingPositions).length,
    version.weeklyPattern,
  );
}
/** When (in weeks) and to which rest days a position changes next. */
export function nextRestChange(
  version: VersionRules,
  position: number,
  weekIndex: number,
): { inWeeks: number; rest: RestDay } | null {
  const plan = effectivePlan(version);
  if (plan) {
    const next = nextPlanChange(plan, position, weekIndex);
    return next ? { inWeeks: next.inWeeks, rest: 128 + next.mask } : null;
  }
  const current = restAssignmentFor(version, position, weekIndex);
  const count = Object.keys(version.startingPositions).length;
  for (let step = 1; step <= count; step++) {
    const rest = restAssignmentFor(version, position, weekIndex + step);
    if (rest !== current) return { inWeeks: step, rest };
  }
  return null;
}
export function baseAssignments(
  data: AppData,
  monday: string,
): Record<string, RestDay> {
  const model = modelForWeek(data, monday);
  const weekIndex = weeksBetween(model.anchorMonday, monday);
  return Object.fromEntries(
    employeesForWeek(data, monday).map((employee) => [
      employee.id,
      // Legacy weekly patterns become fixed plans, so the week index has no effect.
      restAssignmentFor(model, model.startingPositions[employee.id], weekIndex),
    ]),
  );
}
