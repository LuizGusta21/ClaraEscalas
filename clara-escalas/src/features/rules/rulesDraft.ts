import type { RestAvoid } from "../../domain/restPlan";
import type {
  Employee,
  Model,
  ModelVersion,
  RestPlan,
  RuleChange,
} from "../../domain/types";
import type { DaySchedule } from "../../components/schedule";
import {
  DEFAULT_REST_CHOICE,
  type RestChoice,
} from "../../components/restChoice";
import {
  dayShiftsOf,
  effectivePlan,
  isWeeklyModel,
  openDaysOf,
} from "../../domain/rotation";
import { buildRestPlan, closedMaskOf, daysOfMask } from "../../domain/restPlan";
import { REGIME_WORK_DAYS } from "../../domain/setup";

export interface RulesDraft {
  mode: Model;
  customWorkDays: number;
  schedule: DaySchedule;
  rest: RestChoice;
  /** Agreed fixed rest days per employee (fixed and hybrid rhythms). */
  agreements: Record<string, number[]>;
}

export const REGIME_OPTIONS: { mode: Model; title: string; text: string }[] = [
  { mode: "5X2", title: "5×2", text: "5 dias de trabalho, 2 de folga" },
  { mode: "6X1", title: "6×1", text: "6 dias de trabalho, 1 de folga" },
  { mode: "4X3", title: "4×3", text: "4 dias de trabalho, 3 de folga" },
  { mode: "CUSTOM", title: "Outro", text: "Você escolhe quantos dias" },
  {
    mode: "M2",
    title: "Rodízio 02",
    text: "Seg a sáb, domingo fechado · mais gente no sábado",
  },
  {
    mode: "M1",
    title: "Rodízio 01",
    text: "Seg a sáb, domingo fechado · mais sábados livres",
  },
];

export function workDaysOfDraft(
  draft: Pick<RulesDraft, "mode" | "customWorkDays">,
) {
  return (
    REGIME_WORK_DAYS[draft.mode] ??
    (isWeeklyModel(draft.mode) ? draft.customWorkDays : 5)
  );
}

/** Draft of the rules in force on a Monday (old versions are read as expanded). */
export function draftFromVersion(
  version: ModelVersion,
  employees: Employee[],
): RulesDraft {
  const plan = effectivePlan(version);
  const closed = plan ? closedMaskOf(plan.openDays) : 0;
  const agreements: Record<string, number[]> = {};
  if (plan && plan.rhythm !== "rotating")
    for (const employee of employees) {
      const position = version.startingPositions[employee.id];
      if (position !== undefined)
        agreements[employee.id] = daysOfMask(plan.slots[position] & ~closed);
    }
  return {
    mode: version.mode,
    customWorkDays: plan?.workDays ?? 5,
    schedule: {
      openDays: openDaysOf(version),
      dayShifts: dayShiftsOf(version),
      coverage: [...version.coverage],
    },
    rest: plan
      ? {
          rhythm: plan.rhythm,
          everyWeeks: plan.everyWeeks,
          weekendDays: plan.weekendDays ?? [6],
          // Saved hybrid rules keep their setting; a new hybrid starts on.
          keepLoad: plan.rhythm !== "hybrid" || Boolean(plan.turnSlots),
        }
      : DEFAULT_REST_CHOICE,
    agreements,
  };
}

/** Rest plan for the draft, keeping individual agreements by rotation position. */
export function planForDraft(
  draft: RulesDraft,
  positions: Record<string, number>,
  avoid: readonly (RestAvoid | undefined)[] = [],
): RestPlan | undefined {
  if (!isWeeklyModel(draft.mode)) return undefined;
  const count = Object.keys(positions).length;
  const agreed: (number[] | null)[] = Array.from({ length: count }, () => null);
  if (draft.rest.rhythm !== "rotating")
    for (const [id, days] of Object.entries(draft.agreements))
      if (positions[id] !== undefined) agreed[positions[id]] = days;
  return buildRestPlan(
    {
      openDays: draft.schedule.openDays,
      workDays: workDaysOfDraft(draft),
      rhythm: draft.rest.rhythm,
      everyWeeks: draft.rest.rhythm === "fixed" ? 1 : draft.rest.everyWeeks,
      ...(draft.rest.rhythm === "hybrid"
        ? {
            weekendDays: draft.rest.weekendDays,
            keepLoad: draft.rest.keepLoad,
          }
        : {}),
    },
    count,
    draft.schedule.coverage,
    agreed,
    [],
    avoid,
  );
}

/** Rule change for a draft. Unchanged rest settings keep the stored arrangement. */
export function ruleChangeFor(
  draft: RulesDraft,
  current: ModelVersion,
  effectiveFrom: string,
  anchorMonday: string,
  employees: Employee[],
  avoid: readonly (RestAvoid | undefined)[] = [],
): RuleChange {
  const original = draftFromVersion(current, employees);
  const sundayClosed = !isWeeklyModel(draft.mode);
  const coverage = (draft.schedule.coverage ?? current.coverage).map(
    (value, day) =>
      (sundayClosed && day === 6) || !draft.schedule.openDays.includes(day)
        ? 0
        : value,
  );
  const restChanged =
    draft.mode !== current.mode ||
    JSON.stringify(draft.schedule.openDays) !==
      JSON.stringify(original.schedule.openDays) ||
    JSON.stringify(draft.rest) !== JSON.stringify(original.rest) ||
    draft.customWorkDays !== original.customWorkDays ||
    JSON.stringify(draft.agreements) !== JSON.stringify(original.agreements) ||
    (Boolean(current.restPlan) &&
      JSON.stringify(coverage) !== JSON.stringify(current.coverage));
  return {
    mode: draft.mode,
    effectiveFrom,
    anchorMonday,
    dayShifts: draft.schedule.dayShifts,
    coverage,
    ...(isWeeklyModel(draft.mode) && restChanged
      ? { restPlan: planForDraft(draft, current.startingPositions, avoid) }
      : {}),
  };
}

/**
 * The most common minimum of the open days (ties: the larger), at least 1: the
 * "usual day" a newly opened day starts from.
 */
export function usualMinimum(
  coverage: readonly number[] | undefined,
  openDays: readonly number[],
): number {
  const counts = new Map<number, number>();
  for (const day of openDays) {
    const value = coverage?.[day] ?? 0;
    if (value > 0) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const [usual] = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || b[0] - a[0],
  )[0] ?? [1];
  return Math.max(1, usual);
}

/**
 * Minimums after a change of regime or open days. The manager's minimums stay
 * on the days that stay open; a day that opens starts from the usual minimum
 * of the other open days; closed days ask for nobody. The team never lowers
 * what the manager asked for: when the new regime cannot meet it, the week
 * and the coverage advice show the gap (CLARA 2.6).
 */
export function keptCoverage(
  previous: readonly number[] | undefined,
  previousOpen: readonly number[],
  nextOpen: readonly number[],
  teamSize: number,
): number[] {
  const usual = Math.min(teamSize, usualMinimum(previous, previousOpen));
  return Array.from({ length: 7 }, (_, day) => {
    if (!nextOpen.includes(day)) return 0;
    const kept = previousOpen.includes(day) ? (previous?.[day] ?? 0) : 0;
    return Math.max(1, Math.min(teamSize, kept > 0 ? kept : usual));
  });
}
