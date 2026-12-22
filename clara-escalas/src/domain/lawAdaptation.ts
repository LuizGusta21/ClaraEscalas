/**
 * Adapting a schedule to the new working-time law (CLARA 2.12).
 *
 * Reads the regular weeks of the current rule (no one-off decisions) against
 * the law of a future Monday and, when they do not fit, builds a proposal:
 * five work days a person (unless a collective agreement allows six), the
 * day's hours shortened only when someone's regular week passes the limit,
 * and the contract hours brought down to the limit. The proposal is simulated
 * on a copy and its coverage read by the coverage advice; nothing is saved
 * until the manager confirms, and weeks already published never change.
 */
import { addDays, formatDate, mondayOf, requireMonday, todayCivil } from "./dates";
import { getLiveWeek, getWeek } from "./engine";
import { previewDayOff, type DayOffInput } from "./adjustments";
import { clockOf, liquidMinutes, shiftDuration, timeMinutes, validateShift } from "./hours";
import {
  EC141,
  evenDailyMinutes,
  legalWeekCheck,
  weekLaw,
  type LegalPerson,
  type LegalWeekCheck,
  type WeekLaw,
} from "./laborLaw";
import { changeModel, updateSettings } from "./mutations";
import { costSettings } from "./overtime";
import { optionCost } from "./planCost";
import { saveSchedule, type ScheduleChange } from "./ruleChanges";
import { membersOf, savedPlanOf, scheduleDraftOf } from "./scheduleDraft";
import { coverageCaseFor, moreDaysRuleChange } from "./coveragePlan";
import {
  adviseCoverage,
  type CoverageAdvice,
  type CoverageStrategy,
} from "./coverageAdvisor";
import { openMinutes, shiftOver, splitOf } from "./teamBrief";
import { planTeam, shortageOptions } from "./teamPlan";
import {
  dayShiftsOf,
  employeesForWeek,
  modelForWeek,
  openDaysOf,
  versionCycleLength,
  weeklyLimitFor,
  workDaysOf,
} from "./rotation";
import { standingShiftOn } from "./standingShifts";
import { transitionRun } from "./restPlan";
import { unavailableAt } from "./profileInsights";
import { weekdayPriority } from "./segments";
import { audit, newId, now as stamp } from "./shared";
import type { AppData, Model, RuleChange, Shift } from "./types";

/** Regular week: the rule, own hours and routines, without one-off decisions. */
export function regularWeek(data: AppData, monday: string) {
  return getLiveWeek({ ...data, events: [] }, monday);
}

/**
 * The worst of `weeks` regular weeks from `monday` for each person (rests
 * rotate, holidays shorten weeks): highest regular hours, most work days,
 * longest day. The limits are those of the first week.
 */
export function regularCheck(
  data: AppData,
  monday: string,
  weeks = 4,
): LegalWeekCheck {
  const checks = Array.from({ length: Math.max(1, weeks) }, (_, index) =>
    legalWeekCheck(regularWeek(data, addDays(monday, index * 7)), data.settings),
  );
  const first = checks[0];
  const limit = first.weeklyHours * 60;
  const people = first.people.map((person): LegalPerson => {
    const rows = checks
      .map((check) => check.people.find((row) => row.employeeId === person.employeeId))
      .filter((row): row is LegalPerson => Boolean(row));
    const worst = rows.reduce((top, row) =>
      row.regularMinutes > top.regularMinutes ? row : top,
    );
    return {
      ...worst,
      overMinutes: Math.max(0, worst.regularMinutes - limit),
      workDays: Math.max(...rows.map((row) => row.workDays)),
      longestDayMinutes: Math.max(...rows.map((row) => row.longestDayMinutes)),
    };
  });
  return {
    ...first,
    people,
    overHours: people.filter((person) => person.overMinutes > 0),
    extraDays: people.filter((person) => person.workDays > first.maxWorkDays),
    longDays: people.filter((person) => person.longestDayMinutes > 600),
  };
}

export interface DayTrim {
  weekday: number;
  before: Shift;
  after: Shift;
}
export interface LimitChange {
  /** Contract hours of the unit, when above the law. */
  contract?: { from: number; to: number };
  /** People with their own weekly limit above the law. */
  people: { employeeId: string; name: string; from: number; to: number }[];
}
/**
 * A rest moved at the change so nobody works seven days in a row: the person
 * rests on `date` and, when `compensateDate` is set, works that own rest day
 * of the same week instead (the five work days stay).
 */
export interface TransitionFix extends DayOffInput {
  name: string;
  /** After the move the day has fewer people than its minimum. */
  short: boolean;
}
export interface LawPlan {
  /** Rule change from the chosen Monday (null: the rule already fits or composed). */
  change: RuleChange | null;
  /** Recomposed schedule when the rule in force was built from the answers (2.15). */
  composedSchedule?: ScheduleChange;
  /** Rests moved in the first weeks of the new rule (saved with it). */
  firstWeek: TransitionFix[];
  workDays: number;
  /** Days whose hours get shorter (exit earlier). */
  trims: DayTrim[];
  limits: LimitChange;
  /** Regular weeks with the plan, read against the law (simulation). */
  check: LegalWeekCheck;
  /** Coverage with the plan (read-only advice). */
  advice: CoverageAdvice;
}
export interface LawAdaptation {
  monday: string;
  law: WeekLaw;
  mode: Model;
  /** True when the rule in force is a composed schedule (2.15). */
  composed?: boolean;
  workDays: number;
  openDays: number[];
  /** Regular weeks with the current rule, read against the law. */
  now: LegalWeekCheck;
  /** The current rule fits the law (days, regular hours and contract). */
  fits: boolean;
  plan: LawPlan | null;
  /** Calm days whose closing lets the current team cover the other days. */
  closeOne: { weekday: number; people: number }[];
  /** People whose own hours still pass the limit with the plan. */
  ownHours: { employeeId: string; name: string; regularMinutes: number }[];
  /** A unit day longer than one journey: two shifts keep it open. */
  longOpening: { weekday: number; shift: Shift }[];
  /**
   * People who would still work 7 days in a row when the new rests start
   * (the old week's rest and the new one fall far apart). A one-off day off
   * early in that week solves it.
   */
  transition: { employeeId: string; name: string; date: string }[];
}

/**
 * 7-day streaks and short rests of the first two weeks from `monday`, on the
 * real schedule (published weeks, absences and calls included).
 */
function transitionOf(data: AppData, monday: string) {
  let streaks = 0;
  const people: LawAdaptation["transition"] = [];
  for (let offset = 0; offset < 2; offset++) {
    const week = getWeek(data, addDays(monday, offset * 7));
    for (const issue of week.issues) {
      if (issue.code !== "consecutive_days" && issue.code !== "rest_interval") continue;
      streaks++;
      if (
        issue.code === "consecutive_days" &&
        issue.employeeId &&
        !people.some((person) => person.employeeId === issue.employeeId)
      )
        people.push({
          employeeId: issue.employeeId,
          name: week.employees.find((employee) => employee.id === issue.employeeId)?.name ?? "Pessoa",
          date: issue.date ?? monday,
        });
    }
  }
  return { streaks, people };
}

/**
 * How each person ends the week before `monday` (real schedule): the work
 * days in a row up to Sunday and the rest days of that week (bitmask).
 */
function weekEndBefore(data: AppData, monday: string) {
  const people = new Map<string, { tail: number; rest: number }>();
  try {
    const week = getWeek(data, addDays(monday, -7));
    for (const employee of week.employees) {
      let tail = 0;
      while (tail < 7 && week.days[6 - tail].working.includes(employee.id)) tail++;
      const rest = week.days.reduce(
        (mask, day, weekday) =>
          !day.closed && day.off.includes(employee.id) ? mask | (1 << weekday) : mask,
        0,
      );
      people.set(employee.id, { tail, rest });
    }
  } catch {
    // No week before the start of the schedule: nobody brings a streak.
  }
  return people;
}

const firstRestOf = (mask: number) => {
  for (let day = 0; day < 7; day++) if (mask & (1 << day)) return day;
  return 7;
};

/**
 * Which rest each position starts the new rule with (the rule anchored on
 * the change week: position p rests `order[p]` there). For fixed rests,
 * first the rests stay on the days each person cannot work (`unavailable`,
 * open days: the plan placed them there, CLARA 2.14, and moving them would
 * cost a work day every week); then the fewest people passing six days in a
 * row at the change (`tails`: work days each position ends the old week
 * with); then the most people keeping a rest day they had (`keep`). Rotating
 * rests keep a cycle no harsher than the original order. Deterministic and
 * bounded.
 */
export function startOrder(
  slots: readonly number[],
  rotating: boolean,
  tails: readonly (number | undefined)[],
  keep: readonly (number | undefined)[] = [],
  unavailable: readonly (readonly number[] | undefined)[] = [],
): number[] {
  const count = slots.length;
  if (count < 2) return [...slots];
  // One rest off an unavailable day weighs more than every streak together.
  const misaligned = (position: number, mask: number) =>
    rotating
      ? 0
      : (unavailable[position] ?? []).filter((day) => !(mask & (1 << day)))
          .length;
  const cost = (position: number, mask: number) =>
    misaligned(position, mask) * (count + 1) ** 2 +
    ((tails[position] ?? 0) + firstRestOf(mask) > 6 ? count + 1 : 0) +
    (keep[position] && !(keep[position]! & mask) ? 1 : 0);
  const total = (order: readonly number[]) =>
    order.reduce((sum, mask, position) => sum + cost(position, mask), 0);
  const harshest = rotating
    ? Math.max(...slots.map((mask, index) => transitionRun(mask, slots[(index + 1) % count])))
    : 7;
  const fits = (a: number, b: number) => !rotating || transitionRun(a, b) <= harshest;
  // Every phase of the original cycle is valid: the best one is the start.
  let best = [...slots];
  let bestCost = total(best);
  for (let shift = 1; shift < count && bestCost > 0; shift++) {
    const order = slots.map((_, position) => slots[(position + shift) % count]);
    const value = total(order);
    if (value < bestCost) [best, bestCost] = [order, value];
  }
  const used = Array<boolean>(count).fill(false);
  const order: number[] = [];
  let steps = 0;
  const search = (position: number, spent: number): void => {
    if (spent >= bestCost || ++steps > 20_000) return;
    if (position === count) {
      if (fits(order[count - 1], order[0])) [best, bestCost] = [[...order], spent];
      return;
    }
    const tried = new Set<number>();
    const options = slots
      .map((mask, index) => ({ mask, index }))
      .filter((option) => !used[option.index])
      .sort((a, b) => cost(position, a.mask) - cost(position, b.mask) || a.index - b.index);
    for (const { mask, index } of options) {
      if (tried.has(mask) || (position > 0 && !fits(order[position - 1], mask))) continue;
      tried.add(mask);
      used[index] = true;
      order.push(mask);
      search(position + 1, spent + cost(position, mask));
      order.pop();
      used[index] = false;
      if (bestCost === 0) return;
    }
  };
  if (bestCost > 0) search(0, 0);
  return best;
}

/** The new rests started where the change makes the fewest 7-day streaks. */
function startedRests(data: AppData, rests: RuleChange, monday: string): RuleChange {
  const plan = rests.restPlan;
  if (!plan || plan.rhythm === "hybrid") return rests;
  const end = weekEndBefore(data, monday);
  const cannot = unavailableAt(data, monday);
  const tails: number[] = [];
  const keep: number[] = [];
  const unavailable: number[][] = [];
  for (const [id, position] of Object.entries(modelForWeek(data, monday).startingPositions)) {
    tails[position] = end.get(id)?.tail ?? 0;
    keep[position] = plan.rhythm === "fixed" ? (end.get(id)?.rest ?? 0) : 0;
    unavailable[position] = (cannot.get(id) ?? []).filter((day) => plan.openDays.includes(day));
  }
  return {
    ...rests,
    anchorMonday: monday,
    restPlan: {
      ...plan,
      slots: startOrder(plan.slots, plan.rhythm === "rotating", tails, keep, unavailable),
    },
  };
}

const withDayOff = (data: AppData, input: DayOffInput, id: string, createdAt: string): AppData => ({
  ...data,
  events: [
    ...data.events,
    {
      id,
      kind: "dayoff",
      date: input.date,
      employeeId: input.employeeId,
      ...(input.compensateDate ? { compensateDate: input.compensateDate } : {}),
      createdAt,
      reason: input.reason ?? "",
    },
  ],
});

/**
 * Rests moved at the change for whoever would still work seven days in a
 * row: the person rests on the seventh day and works their next own rest day
 * of that week instead. A move is kept only when it is valid and creates no
 * other alert, and the moves only when the streaks really go down; whoever
 * is left is shown to the manager.
 */
function transitionFixes(next: AppData, monday: string) {
  const before = transitionOf(next, monday);
  if (!before.people.length) return { fixes: [] as TransitionFix[], left: before.people };
  let data = next;
  const fixes: TransitionFix[] = [];
  for (const person of before.people) {
    const week = getLiveWeek(data, mondayOf(person.date));
    const index = week.days.findIndex((day) => day.date === person.date);
    const later = week.days
      .slice(index + 1)
      .find(
        (day) =>
          !day.closed &&
          day.off.includes(person.employeeId) &&
          !day.dayOff?.includes(person.employeeId),
      );
    const input: DayOffInput = {
      date: person.date,
      employeeId: person.employeeId,
      ...(later ? { compensateDate: later.date } : {}),
      reason: `Virada para a ${EC141.label}: evita sete dias seguidos`,
    };
    try {
      const preview = previewDayOff(data, input);
      if (preview.blocked || preview.newWarnings.length) continue;
      const day = preview.after.days[index];
      fixes.push({ ...input, name: person.name, short: day.working.length < day.minimum });
      data = withDayOff(data, input, `law-fix-${fixes.length}`, "");
    } catch {
      // The day cannot take the move: the manager sees the person below.
    }
  }
  const after = fixes.length ? transitionOf(data, monday) : before;
  return after.streaks < before.streaks
    ? { fixes, left: after.people }
    : { fixes: [] as TransitionFix[], left: before.people };
}

const hasOwnHours = (data: AppData, id: string, date: string) =>
  standingShiftOn(data.settings.standingShifts, id, date) !== undefined;

/** The day's hours shortened at the end to `net` minutes (null if impossible). */
export function trimShift(shift: Shift, net: number): Shift | null {
  const current = liquidMinutes(shift);
  if (current <= net) return shift;
  const cut = current - net;
  const trimmed: Shift = {
    ...shift,
    end: clockOf(timeMinutes(shift.end) - cut),
  };
  try {
    validateShift(trimmed);
  } catch {
    return null;
  }
  return shiftDuration(trimmed) < shiftDuration(shift) ? trimmed : null;
}

/** Honest coverage advice for a 2.15 composed schedule (respects turns and hour ceilings). */
function composedCoverageAdvice(
  simulated: AppData,
  monday: string,
  base: CoverageAdvice,
): CoverageAdvice {
  const version = modelForWeek(simulated, monday);
  const kept = savedPlanOf(simulated, version, monday);
  if (!kept) return base;
  const teamPlan = planTeam(kept.brief, kept.context, kept.saved);
  const missing = teamPlan.report.missingPerWeek;
  const regularCeilings = teamPlan.ceilings.filter(
    (days, index) => days > 0 && !teamPlan.input.people[index].relief,
  );
  const effectiveDays = regularCeilings.length
    ? Math.min(base.workDays, ...regularCeilings)
    : base.workDays;
  if (missing <= 1e-6)
    return {
      ...base,
      status: "enough",
      headline: "A equipe cobre todos os dias com a nova jornada",
      missingNow: 0,
      structuralMissing: 0,
      recommended: "keep",
      workDays: effectiveDays,
    };
  const costs = costSettings(simulated.settings);
  const options = shortageOptions(teamPlan, {
    maxWorkDays: weekLaw(monday, simulated.settings).maxWorkDays,
    maxTeam: 30,
  });
  const strategies: CoverageStrategy[] = [];
  for (const option of options) {
    const cost = optionCost(option, costs);
    const baseStrategy = {
      covers: option.missingPerWeek <= 1e-6,
      coveredDays: teamPlan.input.openDays.filter(
        (day) => !option.plan.report.missing.some((row) => row[day] > 0),
      ).length,
      openDays: teamPlan.input.openDays.length,
      missingPerWeek: option.missingPerWeek,
      overtimeHoursPerWeek: 0,
      overtimeHoursPerMonth: 0,
      maxPersonOvertimeHoursPerWeek: 0,
      people: [],
      newPeople: option.added.length,
      costPerMonth: cost.perMonth,
      salaryShare: cost.share,
      withinPolicy: true,
      cautions: [],
    };
    if (option.id === "relief")
      strategies.push({
        ...baseStrategy,
        kind: "part-time",
        title: option.added.length
          ? "Contratar um folguista"
          : "Aumentar os dias do folguista",
        summary: "Cobre os dias que faltam sem aumentar o quadro fixo.",
      });
    else if (option.id === "hire")
      strategies.push({
        ...baseStrategy,
        kind: "hire",
        title: `Contratar +${option.added.length} ${option.added.length === 1 ? "pessoa" : "pessoas"}`,
        summary: "Completa todos os turnos dentro da nova jornada.",
      });
    else if (option.id === "fewer")
      strategies.push({
        ...baseStrategy,
        kind: "fewer",
        title: "Aceitar menos gente nos dias calmos",
        summary: "Reduz o mínimo nos dias com falta sem contratar.",
        covers: false,
      });
  }
  const covering = strategies
    .filter((strategy) => strategy.covers)
    .sort((a, b) => a.salaryShare - b.salaryShare);
  const recommended =
    covering[0]?.kind ?? strategies[0]?.kind ?? base.recommended;
  const formatted = Number.isInteger(missing)
    ? String(missing)
    : missing.toFixed(1).replace(".", ",");
  return {
    ...base,
    status: "short",
    headline: `Faltam ${formatted} pessoas-dia por semana com a nova jornada`,
    missingNow: missing,
    structuralMissing: missing,
    workDays: effectiveDays,
    strategies: strategies.length ? strategies : base.strategies,
    recommended,
  };
}

/**
 * The adaptation of the rule of `monday` (a future Monday) to the law of that
 * week. `weeks` regular weeks are read (default: the rest cycle, 2 to 6).
 */
export function lawAdaptation(
  data: AppData,
  monday: string,
  weeks?: number,
): LawAdaptation {
  requireMonday(monday);
  if (monday <= mondayOf(todayCivil()))
    throw new Error("Escolha uma segunda-feira futura para a mudança.");
  const law = weekLaw(monday, data.settings);
  const version = modelForWeek(data, monday);
  const workDays = workDaysOf(version);
  const openDays = openDaysOf(version);
  const span = weeks ?? Math.max(2, Math.min(6, versionCycleLength(version)));
  const now = regularCheck(data, monday, span);
  const employees = employeesForWeek(data, monday);
  const limit = law.weeklyHours;
  const contractLimit = weeklyLimitFor(data, version);
  const personalLimitOf = (employee: { id: string; maxWeeklyHours?: number }) =>
    version.weeklyLimits && Object.hasOwn(version.weeklyLimits, employee.id)
      ? (version.weeklyLimits[employee.id] ?? undefined)
      : employee.maxWeeklyHours;
  const limits: LimitChange = {
    ...(contractLimit !== undefined && contractLimit > limit
      ? { contract: { from: contractLimit, to: limit } }
      : {}),
    people: employees
      .filter((employee) => (personalLimitOf(employee) ?? 0) > limit)
      .map((employee) => ({
        employeeId: employee.id,
        name: employee.name,
        from: personalLimitOf(employee)!,
        to: limit,
      })),
  };
  const daysFit = workDays <= law.maxWorkDays && now.extraDays.length === 0;
  const hoursFit = now.overHours.length === 0;
  const limitsFit = !limits.contract && !limits.people.length;
  const fits = daysFit && hoursFit && limitsFit;

  const composed = Boolean(version.brief);
  const longOpening: LawAdaptation["longOpening"] = [];
  let transition: LawAdaptation["transition"] = [];
  let plan: LawPlan | null = null;
  let simulated = data;
  if (!fits && composed) {
    const targetDays = Math.min(workDays, law.maxWorkDays);
    const draft = scheduleDraftOf(version);
    const peopleRules = draft.brief.people
      ? Object.fromEntries(
          Object.entries(draft.brief.people).map(([id, rule]) => [
            id,
            rule.workDays !== undefined && rule.workDays > law.maxWorkDays
              ? { ...rule, workDays: law.maxWorkDays }
              : rule,
          ]),
        )
      : undefined;
    const baseMembers = membersOf(data, monday);
    const cappedMembers = baseMembers.map((member) => ({
      ...member,
      ...(member.maxWeeklyHours !== undefined
        ? { maxWeeklyHours: Math.min(member.maxWeeklyHours, limit) }
        : {}),
    }));
    // Simulate with the new legal weekly cap so the composer chooses a lawful
    // table, without mutating member limits when the user unchecks `limits`.
    const simBase: AppData =
      contractLimit !== undefined && contractLimit > limit
        ? {
            ...data,
            settings: { ...data.settings, contractWeeklyHours: limit },
          }
        : data;
    const makeSchedule = (
      open: typeof draft.brief.open,
      people: typeof baseMembers,
      contractWeeklyHours?: number,
    ): ScheduleChange => ({
      ...draft,
      brief: {
        ...draft.brief,
        open,
        workDays: targetDays,
        ...(peopleRules ? { people: peopleRules } : {}),
      },
      people,
      effectiveFrom: monday,
      ...(contractWeeklyHours !== undefined ? { contractWeeklyHours } : {}),
    });
    const missingOf = (candidate: AppData) => {
      const kept = savedPlanOf(candidate, modelForWeek(candidate, monday), monday);
      return kept
        ? planTeam(kept.brief, kept.context, kept.saved).report.missingPerWeek
        : Infinity;
    };
    const untrimmedSimInput = makeSchedule(
      draft.brief.open,
      cappedMembers,
      limit,
    );
    let chosenOpen = draft.brief.open;
    let trims: DayTrim[] = [];
    let check = now;
    let firstWeek: TransitionFix[] = [];
    let activeSchedule: ScheduleChange | undefined;
    simulated = saveSchedule(simBase, untrimmedSimInput);
    activeSchedule = makeSchedule(draft.brief.open, baseMembers);
    check = regularCheck(simulated, monday, span);
    // On single-turn composed schedules (e.g. 5×8h24=42h moving to 40h in
    // Dec 2027), try trimming daily closing hours to evenDailyMinutes so
    // everyone can keep targetDays without artificial shortage.
    if (
      splitOf(draft.brief) === 1 &&
      (check.overHours.length > 0 || missingOf(simulated) > 1e-6)
    ) {
      const target = evenDailyMinutes(limit, targetDays);
      const candidateTrims: DayTrim[] = [];
      const trimmedOpen = draft.brief.open.map((hours, weekday) => {
        if (!hours) return null;
        const shift = shiftOver(
          timeMinutes(hours.start),
          openMinutes(hours),
          draft.brief.breakMinutes,
        );
        if (liquidMinutes(shift) <= target) return hours;
        const trimmed = trimShift(shift, target);
        if (!trimmed) return hours;
        candidateTrims.push({ weekday, before: shift, after: trimmed });
        if (shiftDuration(shift) > target + shift.breakMinutes + 60)
          longOpening.push({ weekday, shift });
        return { start: trimmed.start, end: trimmed.end };
      });
      if (candidateTrims.length > 0) {
        try {
          const trimmedSim = saveSchedule(
            simBase,
            makeSchedule(trimmedOpen, cappedMembers, limit),
          );
          const trimmedCheck = regularCheck(trimmedSim, monday, span);
          if (
            trimmedCheck.overHours.length <= check.overHours.length &&
            (trimmedCheck.overHours.length < check.overHours.length ||
              missingOf(trimmedSim) < missingOf(simulated) - 1e-6)
          ) {
            simulated = trimmedSim;
            check = trimmedCheck;
            chosenOpen = trimmedOpen;
            trims = candidateTrims;
            activeSchedule = makeSchedule(chosenOpen, baseMembers);
          }
        } catch {
          // Keep untrimmed simulation if trimming fails brief validation.
        }
      }
    }
    ({ fixes: firstWeek, left: transition } = transitionFixes(
      simulated,
      monday,
    ));
    plan = {
      change: null,
      ...(activeSchedule ? { composedSchedule: activeSchedule } : {}),
      firstWeek,
      workDays: targetDays,
      trims,
      limits,
      check,
      advice: composedCoverageAdvice(
        simulated,
        monday,
        adviseCoverage(coverageCaseFor(simulated, monday)),
      ),
    };
  } else if (!fits) {
    const targetDays = Math.min(workDays, law.maxWorkDays);
    // New rests start where the change makes the fewest 7-day streaks.
    const rests = daysFit
      ? null
      : startedRests(data, moreDaysRuleChange(data, monday, targetDays, monday), monday);
    const baseChange = (shifts: Shift[]): RuleChange =>
      rests
        ? { ...rests, dayShifts: shifts.map((shift) => ({ ...shift })) }
        : {
            mode: version.mode,
            effectiveFrom: monday,
            anchorMonday: version.anchorMonday,
            dayShifts: shifts.map((shift) => ({ ...shift })),
            coverage: [...version.coverage],
          };
    const original = dayShiftsOf(version);
    let shifts = original;
    // Same work days: the rule changes only if its hours get shorter.
    let change: RuleChange | null = daysFit ? null : baseChange(shifts);
    simulated = change ? changeModel(data, change) : data;
    let check = change ? regularCheck(simulated, monday, span) : now;
    const ruleOver = (result: LegalWeekCheck) =>
      result.overHours.filter((person) => !hasOwnHours(data, person.employeeId, monday));
    const trims: DayTrim[] = [];
    if (ruleOver(check).length) {
      const days = Math.max(1, ...ruleOver(check).map((person) => person.workDays));
      const target = evenDailyMinutes(limit, days);
      shifts = original.map((shift, weekday) => {
        if (!openDays.includes(weekday) || liquidMinutes(shift) <= target) return shift;
        const trimmed = trimShift(shift, target);
        if (!trimmed) return shift;
        trims.push({ weekday, before: shift, after: trimmed });
        if (shiftDuration(shift) > target + shift.breakMinutes + 60)
          longOpening.push({ weekday, shift });
        return trimmed;
      });
      if (trims.length) {
        change = baseChange(shifts);
        simulated = changeModel(data, change);
        check = regularCheck(simulated, monday, span);
      }
    }
    // Whoever would still work seven days in a row at the change.
    let firstWeek: TransitionFix[] = [];
    if (rests && change) ({ fixes: firstWeek, left: transition } = transitionFixes(simulated, monday));
    plan = {
      change,
      firstWeek,
      workDays: targetDays,
      trims,
      limits,
      check,
      advice: adviseCoverage(coverageCaseFor(simulated, monday)),
    };
  }

  // Closing one calm day: the same team, the same work days, one day less.
  const advice = plan?.advice ?? adviseCoverage(coverageCaseFor(data, monday));
  const closeOne: LawAdaptation["closeOne"] = [];
  if (advice.status !== "enough" && advice.openDays.length - 1 >= advice.workDays) {
    const priority =
      weekdayPriority(data.settings.demandProfile, data.settings.businessSegment) ?? [];
    for (const day of advice.openDays) {
      const need = advice.need.map((value, weekday) => (weekday === day ? 0 : value));
      const sum = need.reduce((total, value) => total + value, 0);
      const people = Math.max(...need, Math.ceil(sum / Math.max(1, advice.workDays)), 1);
      if (people <= advice.teamSize) closeOne.push({ weekday: day, people });
    }
    closeOne.sort(
      (a, b) => (priority[a.weekday] ?? 0) - (priority[b.weekday] ?? 0) || a.weekday - b.weekday,
    );
    closeOne.splice(2);
  }
  const finalCheck = plan?.check ?? now;
  return {
    monday,
    law,
    mode: version.mode,
    ...(composed ? { composed: true } : {}),
    workDays,
    openDays,
    now,
    fits,
    plan,
    closeOne,
    ownHours: finalCheck.overHours
      .filter((person) => hasOwnHours(data, person.employeeId, monday))
      .map((person) => ({
        employeeId: person.employeeId,
        name: person.name,
        regularMinutes: person.regularMinutes,
      })),
    longOpening,
    transition,
  };
}

/**
 * Saves the plan: the rule change from its Monday and, when `limits` is
 * true, the contract hours and personal limits brought down to the law.
 * Weeks already published keep what was sent.
 */
export function applyLawPlan(
  data: AppData,
  adaptation: LawAdaptation,
  options: { limits: boolean },
): AppData {
  const plan = adaptation.plan;
  if (!plan) throw new Error("A escala já cabe na nova jornada.");
  const { contract, people } = plan.limits;
  const limit = adaptation.law.weeklyHours;
  let next = data;
  if (plan.composedSchedule) {
    // Versioned limits: save the future rule first so earlier unpublished weeks
    // keep their prior contract/personal limits, then update global contract
    // (keeping earlier versions stamped) so monthlyDivisor follows the new limit.
    const schedule: ScheduleChange = options.limits
      ? {
          ...plan.composedSchedule,
          ...(contract ? { contractWeeklyHours: contract.to } : {}),
          people: plan.composedSchedule.people.map((member) => ({
            ...member,
            ...(member.maxWeeklyHours !== undefined
              ? { maxWeeklyHours: Math.min(member.maxWeeklyHours, limit) }
              : {}),
          })),
        }
      : plan.composedSchedule;
    next = saveSchedule(next, schedule);
    if (options.limits && contract)
      next = updateSettings(
        next,
        { contractWeeklyHours: contract.to },
        undefined,
        undefined,
        { preserveVersionLimits: true },
      );
  } else {
    const change: RuleChange | null = plan.change
      ? {
          ...plan.change,
          ...(options.limits && contract
            ? { contractWeeklyHours: contract.to }
            : {}),
        }
      : null;
    next = change ? changeModel(data, change) : data;
    if (options.limits && (contract || people.length)) {
      if (change && people.length) {
        for (const version of next.modelVersions) {
          if (version.effectiveFrom < adaptation.monday && !version.weeklyLimits) {
            version.weeklyLimits = Object.fromEntries(
              Object.keys(version.startingPositions).map((empId) => [
                empId,
                data.employees.find((entry) => entry.id === empId)
                  ?.maxWeeklyHours ?? null,
              ]),
            );
          } else if (version.effectiveFrom === adaptation.monday) {
            version.weeklyLimits = Object.fromEntries(
              Object.keys(version.startingPositions).map((empId) => {
                const changed = people.find((p) => p.employeeId === empId);
                return [
                  empId,
                  changed
                    ? changed.to
                    : (data.employees.find((entry) => entry.id === empId)
                        ?.maxWeeklyHours ?? null),
                ];
              }),
            );
          }
        }
      }
      next = updateSettings(
        next,
        contract ? { contractWeeklyHours: contract.to } : {},
        undefined,
        people.length && !change
          ? Object.fromEntries(
              people.map((person) => [person.employeeId, person.to]),
            )
          : undefined,
        ...(change ? [{ preserveVersionLimits: true }] : []),
      );
    }
  }
  for (const fix of plan.firstWeek) {
    const preview = previewDayOff(next, fix);
    if (preview.blocked || preview.newWarnings.length)
      throw new Error("A escala mudou desde a proposta. Abra a adaptação de novo.");
    next = withDayOff(next, fix, newId(), stamp());
  }
  if (next === data) throw new Error("Nada para aplicar.");
  audit(
    next,
    "law_adaptation",
    `Adaptação à ${EC141.label} a partir de ${formatDate(adaptation.monday)}: até ${adaptation.law.weeklyHours} h e ${plan.workDays} dias de trabalho por pessoa.${plan.firstWeek.length ? ` Na virada, folga movida para ${plan.firstWeek.map((fix) => `${fix.name} (${formatDate(fix.date)})`).join(", ")}.` : ""}`,
  );
  return next;
}
