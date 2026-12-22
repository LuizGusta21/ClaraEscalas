import {
  currentRestDays,
  reorganizeAvoidAt,
  rulePlanOf,
  unavailableAt,
} from "./profileInsights";
import { addDays, mondayOf, todayCivil, weeksBetween } from "./dates";
import { missingPeople } from "./dayTurns";
import { getLiveWeek } from "./engine";
import { liquidMinutes } from "./hours";
import { costSettings, overtimeCost, weekOvertime } from "./overtime";
import {
  closedOn,
  dayShiftsOf,
  employeesForWeek,
  fullCycleWeeks,
  isRestDay,
  modelForWeek,
  openDaysOf,
  restAssignmentFor,
  shiftForWeekday,
  weeklyLimitFor,
  workDaysOf,
} from "./rotation";
import { buildRestPlan, ruleDraft } from "./restPlan";
import {
  adviseCoverage,
  type CoverageAdvice,
  type CoverageCase,
} from "./coverageAdvisor";
import { weekdayPriority } from "./segments";
import { sundayRuleWeeks } from "./sundayRules";
import { suggestOvertimeCover } from "./capacity";
import { applyExtraDuties, previewExtraDuties } from "./adjustments";
import { weekLaw } from "./laborLaw";
import type { AppData, Model, RuleChange } from "./types";

/**
 * Bridge between saved data and the coverage advice (CLARA 2.5), and the two
 * actions the advice can start: more work days per person (a rule change with
 * a start Monday) and planned overtime calls for the coming weeks (auditable,
 * reversible extra events, only for weeks they fully cover).
 */

/** The rule of a week read as a coverage case: team, need, hours, rests. */
export function coverageCaseFor(data: AppData, monday: string): CoverageCase {
  const version = modelForWeek(data, monday);
  const employees = employeesForWeek(data, monday);
  const openDays = openDaysOf(version);
  const rulePlan = rulePlanOf(version);
  const weekIndex = weeksBetween(version.anchorMonday, monday);
  // The whole cycle (2.14: it was cut at 12 weeks).
  const cycle = fullCycleWeeks(version);
  const unavailable = unavailableAt(data, monday);
  const contract = weeklyLimitFor(data, version);
  const policy = data.settings.staffingPolicy;
  // Today's fixed rests: a reorganization keeps them unless a minimum needs it.
  const keep = currentRestDays(version);
  return {
    people: employees.map((employee) => {
      const hours = weeklyLimitFor(data, version, employee.id);
      const keepRest = keep?.[version.startingPositions[employee.id]];
      return {
        id: employee.id,
        name: employee.name,
        ...(hours !== undefined
          ? { weeklyLimitMinutes: Math.round(hours * 60) }
          : {}),
        unavailable: unavailable.get(employee.id) ?? [],
        preferred:
          data.settings.planning?.preferences.find(
            (row) => row.employeeId === employee.id,
          )?.preferredOffDays ?? [],
        ...(keepRest?.length ? { keepRest: [...keepRest] } : {}),
      };
    }),
    openDays,
    workDays: workDaysOf(version),
    need: Array.from({ length: 7 }, (_, day) =>
      closedOn(version, day) ? 0 : (version.coverage[day] ?? 0),
    ),
    shiftMinutes: Array.from({ length: 7 }, (_, day) =>
      openDays.includes(day) ? liquidMinutes(shiftForWeekday(version, day)) : 0,
    ),
    restWeeks: Array.from({ length: cycle }, (_, week) =>
      employees.map((employee) => {
        const assignment = restAssignmentFor(
          version,
          version.startingPositions[employee.id],
          weekIndex + week,
        );
        return openDays.filter((day) => isRestDay(assignment, day));
      }),
    ),
    ...(data.settings.dailyHoursLimit !== undefined
      ? { dailyLimitMinutes: Math.round(data.settings.dailyHoursLimit * 60) }
      : {}),
    ...(contract !== undefined
      ? { contractWeeklyMinutes: Math.round(contract * 60) }
      : {}),
    costs: costSettings(data.settings),
    ...(policy
      ? {
          policy: {
            whenShort: policy.whenShort,
            maxWeeklyOvertimeHours: policy.maxWeeklyOvertimeHours,
            partTimeOk: policy.partTimeOk,
          },
        }
      : {}),
    priority: weekdayPriority(
      data.settings.demandProfile,
      data.settings.businessSegment,
    ),
    restRule: {
      rhythm: rulePlan.rhythm,
      everyWeeks: rulePlan.everyWeeks,
      ...(rulePlan.weekendDays ? { weekendDays: [...rulePlan.weekendDays] } : {}),
      ...(rulePlan.turnSlots ? { keepLoad: true } : {}),
    },
    ...(openDays.includes(6) ? { sundayRule: sundayRuleWeeks(data.settings) } : {}),
    law: (({ ec141, weeklyHours, maxWorkDays, agreement }) => ({
      ec141,
      weeklyHours,
      maxWorkDays,
      agreement,
    }))(weekLaw(monday, data.settings)),
  };
}

export const adviseCoverageFor = (
  data: AppData,
  monday: string,
): CoverageAdvice => adviseCoverage(coverageCaseFor(data, monday));

const modeFor = (workDays: number): Model =>
  workDays === 6
    ? "6X1"
    : workDays === 5
      ? "5X2"
      : workDays === 4
        ? "4X3"
        : "CUSTOM";

/**
 * The rule of `monday` with `workDays` work days per person, from
 * `effectiveFrom` on: same open days and hours, the same minimums (or
 * `coverage`, when the manager accepts fewer people); rests rebuilt to meet
 * the minimums, calm days first. Rotations 01/02 become the equivalent weekly
 * regime that rotates every week. With the same work days it reorganizes the
 * rest days only. The plan is the one the advice evaluated
 * (checkArrangement): with fixed rests, a rest goes first to a day the person
 * cannot work, and only the rests a minimum needs change day.
 */
export function moreDaysRuleChange(
  data: AppData,
  monday: string,
  workDays: number,
  effectiveFrom: string,
  coverage?: number[],
): RuleChange {
  const version = modelForWeek(data, monday);
  const minimums = coverage ?? version.coverage;
  const count = Object.keys(version.startingPositions).length;
  const plan = rulePlanOf(version);
  const openDays = [...plan.openDays];
  if (workDays < 1 || workDays > 6 || workDays > openDays.length)
    throw new Error("Escolha de 1 a 6 dias de trabalho, até os dias abertos.");
  // Same rhythm (the hybrid while it stays valid), the same draft, minimums,
  // priority and per-person days the advice evaluates.
  const draft = ruleDraft(
    { ...plan, keepLoad: Boolean(plan.turnSlots) },
    openDays,
    workDays,
  );
  const restPlan = buildRestPlan(
    draft,
    count,
    minimums.map((value, day) => (openDays.includes(day) ? value : 0)),
    [],
    weekdayPriority(
      data.settings.demandProfile,
      data.settings.businessSegment,
    ) ?? [],
    reorganizeAvoidAt(data, monday, version),
  );
  return {
    mode: modeFor(workDays),
    effectiveFrom,
    anchorMonday: version.anchorMonday,
    dayShifts: dayShiftsOf(version),
    coverage: [...minimums],
    restPlan,
  };
}

/** Minimums lowered to what the best arrangement delivers ("fewer people"). */
export function acceptedMinimums(
  data: AppData,
  monday: string,
  shortDays: readonly { weekday: number; missing: number }[],
): number[] {
  const version = modelForWeek(data, monday);
  return version.coverage.map((value, weekday) => {
    const short = shortDays.find((day) => day.weekday === weekday);
    return short ? Math.max(1, value - short.missing) : value;
  });
}

export interface CallPlanWeek {
  monday: string;
  calls: { date: string; employeeId: string; turn?: number }[];
  /** People still missing after the calls (sum over the week's days). */
  uncovered: number;
  /** Why the week is left out (published, or calls do not cover it). */
  skipped?: "published" | "partial";
}
/** Someone who would work more days than EC 141/2026 allows without an agreement. */
export interface CallPlanLawNote {
  monday: string;
  employeeId: string;
  name: string;
  workDays: number;
}
export interface CallPlan {
  weeks: CallPlanWeek[];
  calls: number;
  overtimeMinutes: number;
  /** Estimated cost in BRL; null when a called person has no salary. */
  cost: number | null;
  /**
   * Weeks and people the calls take beyond the work days of the law (EC
   * 141/2026, no agreement informed). Saving them needs `acknowledgeLaw`.
   */
  lawNotes: CallPlanLawNote[];
  /** Work days a week the law allows (with lawNotes). */
  lawWorkDays?: number;
}

/**
 * Overtime calls that close the gaps of the next `count` weeks, from
 * `fromMonday`. Each week uses suggestOvertimeCover (only people on a rest
 * day, never absent, no 7th day in a row, 11 h between shifts, calls within
 * the law's weekly work days first) on top of the calls planned for the weeks
 * before. Weeks that are published without a revision, or that calls cannot
 * fully cover, are listed and left out. Calls beyond the work days of EC
 * 141/2026 are listed in lawNotes: the manager decides, aware of them.
 */
export function planCoverCalls(
  data: AppData,
  fromMonday: string,
  count = 4,
): CallPlan {
  const costs = costSettings(data.settings);
  let simulated: AppData = { ...data, events: [...data.events] };
  const weeks: CallPlanWeek[] = [];
  const lawNotes: CallPlanLawNote[] = [];
  let lawWorkDays: number | undefined;
  let calls = 0;
  let overtimeMinutes = 0;
  let cost: number | null = 0;
  for (let offset = 0; offset < count; offset++) {
    const monday = addDays(fromMonday, offset * 7);
    const before = getLiveWeek(simulated, monday);
    const missing = before.days.reduce(
      (sum, day) => sum + missingPeople(day),
      0,
    );
    if (missing === 0) continue;
    const result = suggestOvertimeCover(simulated, monday);
    if (result.blocked) {
      weeks.push({ monday, calls: [], uncovered: missing, skipped: "published" });
      continue;
    }
    const uncovered = result.uncovered.reduce(
      (sum, day) => sum + day.missing,
      0,
    );
    if (uncovered > 0 || !result.suggestions.length) {
      weeks.push({
        monday,
        calls: result.suggestions,
        uncovered,
        skipped: "partial",
      });
      continue;
    }
    const next: AppData = {
      ...simulated,
      events: [
        ...simulated.events,
        ...result.suggestions.map((call, index) => ({
          id: `plan-${monday}-${index}`,
          kind: "extra" as const,
          date: call.date,
          employeeId: call.employeeId,
          ...(call.turn !== undefined ? { turn: call.turn } : {}),
          createdAt: "2026-01-01T00:00:00.000Z",
          reason: "Prévia do plano de hora extra",
        })),
      ],
    };
    const plain = weekOvertime(before, data.settings, simulated.events);
    const called = weekOvertime(
      getLiveWeek(next, monday),
      data.settings,
      next.events,
    );
    for (const employee of before.employees) {
      const a = plain[employee.id];
      const b = called[employee.id];
      overtimeMinutes += b.overtimeMinutes - a.overtimeMinutes;
      if (cost === null || b.overtimeMinutes === a.overtimeMinutes) continue;
      const after = overtimeCost(
        b.normalOvertimeMinutes,
        b.premiumOvertimeMinutes,
        costs,
        employee.id,
      );
      const earlier = overtimeCost(
        a.normalOvertimeMinutes,
        a.premiumOvertimeMinutes,
        costs,
        employee.id,
      );
      cost = after === null || earlier === null ? null : cost + after - earlier;
    }
    calls += result.suggestions.length;
    weeks.push({
      monday,
      calls: result.suggestions.map(({ date, employeeId, turn }) => ({
        date,
        employeeId,
        ...(turn !== undefined ? { turn } : {}),
      })),
      uncovered: 0,
    });
    for (const call of result.suggestions) {
      if (!call.beyondLaw) continue;
      lawWorkDays = weekLaw(monday, data.settings).maxWorkDays;
      const known = lawNotes.find(
        (note) => note.monday === monday && note.employeeId === call.employeeId,
      );
      if (known) known.workDays = Math.max(known.workDays, call.workDays ?? 0);
      else
        lawNotes.push({
          monday,
          employeeId: call.employeeId,
          name:
            before.employees.find((employee) => employee.id === call.employeeId)
              ?.name ?? "Pessoa",
          workDays: call.workDays ?? 0,
        });
    }
    simulated = next;
  }
  return {
    weeks,
    calls,
    overtimeMinutes,
    cost,
    lawNotes,
    ...(lawWorkDays !== undefined ? { lawWorkDays } : {}),
  };
}

/** First Monday whose days were not worked yet, from the week on screen on. */
export function coverCallStart(monday: string, today = todayCivil()): string {
  const thisMonday = mondayOf(today);
  const next = today === thisMonday ? thisMonday : addDays(thisMonday, 7);
  return monday > next ? monday : next;
}

/**
 * Records the planned calls of the weeks they fully cover. When the plan
 * takes someone beyond the work days of EC 141/2026, the manager must say
 * they are aware (`acknowledgeLaw`): the app warns and never decides for them.
 */
export function applyCoverCalls(
  data: AppData,
  plan: CallPlan,
  options: { acknowledgeLaw?: boolean } = {},
): AppData {
  if (plan.lawNotes.length && !options.acknowledgeLaw)
    throw new Error(
      "Confirme que você está ciente das semanas com mais dias de trabalho do que a EC 141/2026 permite sem acordo ou convenção coletiva.",
    );
  let next = data;
  for (const week of plan.weeks) {
    if (week.skipped || !week.calls.length) continue;
    const preview = previewExtraDuties(next, week.calls);
    if (preview.blocked)
      throw new Error(
        preview.issues.find((issue) => issue.severity === "error")?.message ??
          "A escala mudou desde a prévia. Confira novamente.",
      );
    next = applyExtraDuties(next, preview, { acknowledgeWarnings: true });
  }
  return next;
}
