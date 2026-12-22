import { addDays, positiveModulo, weeksBetween } from "./dates";
import { getLiveWeek, latestPublication } from "./engine";
import { liquidMinutes } from "./hours";
import { hasTurns, missingPeople } from "./dayTurns";
import {
  closedOn,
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
import { checkArrangement, distributeRest, ruleDraft } from "./restPlan";
import { weekdayPriority } from "./segments";
import {
  reorganizeAvoidAt,
  rulePlanOf,
  unavailableAt,
} from "./profileInsights";
import {
  costSettings,
  employerCost,
  overtimeCost,
  overtimeOf,
  premiumDay,
  salaryOf,
  WEEKS_PER_MONTH,
  weekOvertime,
} from "./overtime";
import { MAX_CONSECUTIVE_WORK_DAYS } from "./laborRules";
import { weekLaw } from "./laborLaw";
import { sundayOverview, sundayRuleWeeks } from "./sundays";
import type { AppData, ModelVersion, ScheduleDay, Week } from "./types";

/**
 * Team capacity against the daily minimums, in a regular week (no absences,
 * holidays or one-off decisions). Each person works `k` of the open days.
 *
 * Mathematical minimum: max(highest daily minimum, ceil(Σ minimums / k)).
 * With equal work days per person, a rest distribution meeting every minimum
 * exists exactly when that bound is met (Gale–Ryser). The distribution is built
 * and checked day by day before it is called a verified plan. It does not
 * consider skills, individual contracts, absences or the position of breaks.
 *
 * The verified plan follows the rule as it is, the same arrangement the
 * coverage advice evaluates (CLARA 2.6): in the hybrid rhythm the fixed rests
 * stay off the weekend and, in the week of their turn, the positions
 * p ≡ w (mod everyWeeks) also rest on the weekend days, so the worst week has
 * ceil(team ÷ everyWeeks) people fewer on those days; people who cannot work a
 * weekday (recurring unavailability) hold a place without covering it. The
 * people the diagnosis asks for are therefore the people the advice's "hire"
 * path asks for, and the week never says "+1" next to "hire 5".
 */
export interface CapacityDay {
  weekday: number;
  open: boolean;
  minimum: number;
  /** People working with the current arrangement in a regular week. */
  scheduled: number;
  /** People working with the best distribution of the current team. */
  bestPossible: number;
  shiftMinutes: number;
}
export interface StructuralOvertime {
  employeeId: string;
  name: string;
  averageWeeklyMinutes: number;
  averageWeeklyOvertime: number;
  limitMinutes?: number;
}
export interface CapacityDiagnosis {
  monday: string;
  teamSize: number;
  workDays: number;
  openDays: number[];
  requiredPersonDays: number;
  availablePersonDays: number;
  peakMinimum: number;
  mathMinimum: number;
  extraPeople: number;
  verifiedPeople: number | null;
  reserveFraction: number;
  withReserve: number;
  reservePeople: number;
  days: CapacityDay[];
  arrangementGaps: number;
  structuralGap: number;
  redistributionHelps: boolean;
  weeklyRegime: boolean;
  structuralOvertime: StructuralOvertime[];
  /**
   * Why the verified plan asks for more people than the plain count: the day
   * that stays shortest with the best arrangement of the current team, in the
   * worst week of the cycle (free weekend turn, or people who cannot work).
   */
  tightestDay?: {
    weekday: number;
    working: number;
    minimum: number;
    reason: "weekend-turn" | "unavailable";
  };
  /** Weekend turn of the hybrid rhythm: days and period, when the rule has one. */
  weekendTurn?: { days: number[]; everyWeeks: number };
  /**
   * Set when no team of up to this many people meets every minimum with the
   * rule's work days and rest rhythm: hiring alone does not solve it.
   */
  noPlanWithin?: number;
}

function limitMinutesOf(
  data: AppData,
  version: ModelVersion,
  employeeId?: string,
): number | undefined {
  const hours = weeklyLimitFor(data, version, employeeId);
  return hours === undefined ? undefined : Math.round(hours * 60);
}
const dailyLimitOf = (data: AppData) =>
  data.settings.dailyHoursLimit === undefined
    ? undefined
    : Math.round(data.settings.dailyHoursLimit * 60);

export function diagnoseCapacity(
  data: AppData,
  monday: string,
  reserveFraction = data.settings.planning?.staffing?.reserveFraction ?? 0.15,
): CapacityDiagnosis {
  const version = modelForWeek(data, monday);
  const employees = employeesForWeek(data, monday);
  const n = employees.length;
  const openDays = openDaysOf(version);
  const k = Math.max(1, workDaysOf(version));
  const minimums = Array.from({ length: 7 }, (_, day) =>
    closedOn(version, day) ? 0 : (version.coverage[day] ?? 0),
  );
  const required = minimums.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(0, ...minimums);
  const mathMinimum = Math.max(peak, Math.ceil(required / k), 1);
  // The rule as it is, evaluated exactly as the coverage advice does
  // (checkArrangement, the plan the rule change would save): the free weekend
  // turn of the hybrid rhythm, each person's unavailable days (with fixed
  // rests, a rest goes there first) and today's rests kept where they can be.
  const rulePlan = rulePlanOf(version);
  const draft = ruleDraft(
    {
      rhythm: rulePlan.rhythm,
      everyWeeks: rulePlan.everyWeeks,
      ...(rulePlan.weekendDays ? { weekendDays: [...rulePlan.weekendDays] } : {}),
      ...(rulePlan.turnSlots ? { keepLoad: true } : {}),
    },
    openDays,
    k,
  );
  const turn =
    draft.rhythm === "hybrid"
      ? { days: [...(draft.weekendDays ?? [6])], everyWeeks: draft.everyWeeks }
      : undefined;
  const unavailable = unavailableAt(data, monday);
  const cannotWork = (employeeId: string, weekday: number) =>
    (unavailable.get(employeeId) ?? []).includes(weekday);
  const blocked = Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day)
      ? employees.filter((employee) => cannotWork(employee.id, day)).length
      : 0,
  );
  const priority =
    weekdayPriority(
      data.settings.demandProfile,
      data.settings.businessSegment,
    ) ?? [];
  const avoid = reorganizeAvoidAt(data, monday, version);
  const arrangement = (people: number) =>
    checkArrangement(draft, people, minimums, priority, avoid.slice(0, people));
  let verifiedPeople: number | null = null;
  for (
    let people = mathMinimum;
    people <= Math.max(mathMinimum, 60);
    people++
  ) {
    const ok = arrangement(people).missing.every((week) =>
      week.every((value) => value === 0),
    );
    if (ok) {
      verifiedPeople = people;
      break;
    }
  }
  const weekIndex = weeksBetween(version.anchorMonday, monday);
  // The current arrangement first, as the advice reads it: when it already
  // meets every minimum in each week of the whole cycle, nobody is missing,
  // whatever a rebuilt arrangement would do (for example, someone who cannot
  // work on Mondays already rests on Mondays).
  const adviceCycle = fullCycleWeeks(version);
  let coversNow = true;
  for (let week = 0; week < adviceCycle && coversNow; week++)
    for (const weekday of openDays) {
      const working = employees.filter(
        (employee) =>
          !isRestDay(
            restAssignmentFor(
              version,
              version.startingPositions[employee.id],
              weekIndex + week,
            ),
            weekday,
          ) && !cannotWork(employee.id, weekday),
      ).length;
      if (working < minimums[weekday]) {
        coversNow = false;
        break;
      }
    }
  if (coversNow && (verifiedPeople === null || verifiedPeople > n))
    verifiedPeople = n;
  // No team size up to the search limit meets every minimum with this rule
  // (for example 3 work days with a free weekend turn): hiring is not the way.
  const noPlanWithin =
    verifiedPeople === null ? Math.max(mathMinimum, 60) : undefined;
  // The best arrangement of this team, week by week of its cycle; this week
  // is the one at the same place of the cycle (the anchor is kept).
  const bestNow = arrangement(n);
  const thisWeek =
    bestNow.working[positiveModulo(weekIndex, bestNow.working.length)];
  const days: CapacityDay[] = Array.from({ length: 7 }, (_, weekday) => {
    const open = openDays.includes(weekday);
    const working = employees.filter(
      (employee) =>
        !isRestDay(
          restAssignmentFor(
            version,
            version.startingPositions[employee.id],
            weekIndex,
          ),
          weekday,
        ) && !cannotWork(employee.id, weekday),
    ).length;
    return {
      weekday,
      open,
      minimum: minimums[weekday],
      scheduled: open ? working : 0,
      bestPossible: open ? thisWeek[weekday] : 0,
      shiftMinutes: open ? liquidMinutes(shiftForWeekday(version, weekday)) : 0,
    };
  });
  // The day the best arrangement of this team leaves shortest, worst week.
  let tightestDay: CapacityDiagnosis["tightestDay"];
  for (const weekday of openDays) {
    const onWeekend = Boolean(turn?.days.includes(weekday));
    const working = Math.min(...bestNow.working.map((week) => week[weekday]));
    const missing = minimums[weekday] - working;
    if (
      missing > 0 &&
      (onWeekend || blocked[weekday] > 0) &&
      (!tightestDay || missing > tightestDay.minimum - tightestDay.working)
    )
      tightestDay = {
        weekday,
        working: Math.max(0, working),
        minimum: minimums[weekday],
        reason: onWeekend ? "weekend-turn" : "unavailable",
      };
  }
  const gaps = (key: "scheduled" | "bestPossible") =>
    days.reduce(
      (sum, day) => sum + (day.open ? Math.max(0, day.minimum - day[key]) : 0),
      0,
    );
  const arrangementGaps = gaps("scheduled");
  const structuralGap = gaps("bestPossible");
  const cycle = fullCycleWeeks(version);
  const dailyLimit = dailyLimitOf(data);
  const costs = costSettings(data.settings);
  const structuralOvertime = employees.map((employee) => {
    const limit = limitMinutesOf(data, version, employee.id);
    let minutes = 0,
      overtime = 0;
    for (let week = 0; week < cycle; week++) {
      const restDay = restAssignmentFor(
        version,
        version.startingPositions[employee.id],
        weekIndex + week,
      );
      const result = overtimeOf(
        days.map((day) => ({
          date: addDays(monday, day.weekday),
          weekday: day.weekday,
          minutes:
            day.open && !isRestDay(restDay, day.weekday) ? day.shiftMinutes : 0,
          premium: premiumDay({ weekday: day.weekday }, false, costs),
        })),
        limit,
        dailyLimit,
      );
      minutes += result.minutes;
      overtime += result.overtimeMinutes;
    }
    return {
      employeeId: employee.id,
      name: employee.name,
      averageWeeklyMinutes: Math.round(minutes / cycle),
      averageWeeklyOvertime: Math.round(overtime / cycle),
      limitMinutes: limit,
    };
  });
  const base = verifiedPeople ?? mathMinimum;
  const withReserve = Math.ceil(base / (1 - reserveFraction) - 1e-9);
  return {
    monday,
    teamSize: n,
    workDays: k,
    openDays,
    requiredPersonDays: required,
    availablePersonDays: n * k,
    peakMinimum: peak,
    mathMinimum,
    extraPeople:
      verifiedPeople === null
        ? Math.max(1, mathMinimum - n)
        : Math.max(0, verifiedPeople - n),
    verifiedPeople,
    ...(noPlanWithin !== undefined ? { noPlanWithin } : {}),
    reserveFraction,
    withReserve,
    reservePeople: withReserve - base,
    days,
    arrangementGaps,
    structuralGap,
    redistributionHelps: arrangementGaps > structuralGap,
    weeklyRegime: version.mode !== "M1" && version.mode !== "M2",
    structuralOvertime,
    ...(tightestDay ? { tightestDay } : {}),
    ...(turn ? { weekendTurn: turn } : {}),
  };
}

export interface ScenarioPerson {
  employeeId?: string;
  name: string;
  extraDays: number;
  weeklyMinutes: number;
  weeklyOvertime: number;
  monthlyOvertime: number;
  monthlyCost: number | null;
}
export interface StaffingScenario {
  kind: "hire" | "overtime";
  teamSize: number;
  newPeople: number;
  weeklyOvertime: number;
  monthlyOvertime: number;
  /** Base salary of the new people, per month (null without a salary). */
  hireCost: number | null;
  /** Estimated overtime cost per month (null without salaries). */
  overtimeCost: number | null;
  monthlyCost: number | null;
  uncoveredPersonDays: number;
  people: ScenarioPerson[];
}

/**
 * Two scenarios for the same minimums, compared in hours and estimated cost:
 * - overtime: the current team keeps its real rest arrangement and covers the
 *   missing person-days on rest days, always keeping at least one rest day per
 *   person in each week; averaged over the whole cycle (up to 120 weeks);
 * - hire: enough people for the minimums. Current people keep this week's rest
 *   days and the newcomers fill the gaps (one representative week).
 * Monthly values use 52/12 weeks per month. Estimates only.
 */
export function compareHireVsOvertime(
  data: AppData,
  diagnosis: CapacityDiagnosis,
): { hire: StaffingScenario; overtime: StaffingScenario } {
  const version = modelForWeek(data, diagnosis.monday);
  const employees = employeesForWeek(data, diagnosis.monday);
  const costs = costSettings(data.settings);
  const dailyLimit = dailyLimitOf(data);
  const rest = diagnosis.openDays.length - diagnosis.workDays;
  const minimums = diagnosis.days.map((day) => day.minimum);
  const closedCount = 7 - diagnosis.openDays.length;
  const weekIndex = weeksBetween(version.anchorMonday, diagnosis.monday);
  const openRest = (assignment: number) =>
    diagnosis.openDays.filter((day) => isRestDay(assignment, day));
  interface Member {
    employeeId?: string;
    name: string;
    restFor: (week: number) => number[];
  }
  const simulate = (
    kind: StaffingScenario["kind"],
    members: Member[],
    weeks: number,
    fillGaps: boolean,
  ): StaffingScenario => {
    const totals = members.map(() => ({
      minutes: 0,
      overtime: 0,
      normal: 0,
      premium: 0,
      extra: 0,
    }));
    let worstUncovered = 0;
    for (let week = 0; week < weeks; week++) {
      const rests = members.map((member) => member.restFor(week));
      const extra = members.map(() => [] as number[]);
      let uncovered = 0;
      for (const weekday of diagnosis.openDays) {
        let missing =
          minimums[weekday] -
          (members.length -
            rests.filter((days) => days.includes(weekday)).length);
        while (missing > 0 && fillGaps) {
          // Whoever rests that day, keeps at least one weekly rest day and has
          // the fewest extra minutes so far is called first.
          const candidate = members
            .map((_, index) => index)
            .filter(
              (index) =>
                rests[index].includes(weekday) &&
                extra[index].length <
                  rests[index].length - (closedCount === 0 ? 1 : 0),
            )
            .sort(
              (a, b) =>
                extra[a].reduce(
                  (sum, d) => sum + diagnosis.days[d].shiftMinutes,
                  0,
                ) -
                  extra[b].reduce(
                    (sum, d) => sum + diagnosis.days[d].shiftMinutes,
                    0,
                  ) ||
                extra[a].length - extra[b].length ||
                a - b,
            )[0];
          if (candidate === undefined) break;
          extra[candidate].push(weekday);
          missing--;
        }
        uncovered += Math.max(0, missing);
      }
      worstUncovered = Math.max(worstUncovered, uncovered);
      members.forEach((member, index) => {
        const result = overtimeOf(
          diagnosis.days.map((day) => {
            const called =
              day.open &&
              rests[index].includes(day.weekday) &&
              extra[index].includes(day.weekday);
            return {
              date: addDays(diagnosis.monday, day.weekday),
              weekday: day.weekday,
              minutes:
                day.open && (!rests[index].includes(day.weekday) || called)
                  ? day.shiftMinutes
                  : 0,
              premium: premiumDay(day, called, costs),
              // A call on a rest day takes the weekly excess first.
              ...(called ? { called: true } : {}),
            };
          }),
          limitMinutesOf(data, modelForWeek(data, diagnosis.monday), member.employeeId),
          dailyLimit,
        );
        totals[index].minutes += result.minutes;
        totals[index].overtime += result.overtimeMinutes;
        totals[index].normal += result.normalOvertimeMinutes;
        totals[index].premium += result.premiumOvertimeMinutes;
        totals[index].extra += extra[index].length;
      });
    }
    const people: ScenarioPerson[] = members.map((member, index) => {
      const total = totals[index];
      const weeklyCost = overtimeCost(
        total.normal / weeks,
        total.premium / weeks,
        costs,
        member.employeeId,
      );
      return {
        employeeId: member.employeeId,
        name: member.name,
        extraDays: total.extra / weeks,
        weeklyMinutes: Math.round(total.minutes / weeks),
        weeklyOvertime: Math.round(total.overtime / weeks),
        monthlyOvertime: Math.round((total.overtime / weeks) * WEEKS_PER_MONTH),
        monthlyCost: weeklyCost === null ? null : weeklyCost * WEEKS_PER_MONTH,
      };
    });
    const overtimeSum =
      totals.reduce((sum, total) => sum + total.overtime, 0) / weeks;
    const withOvertime = people.filter((person) => person.weeklyOvertime > 0);
    const overtimeTotal = withOvertime.some(
      (person) => person.monthlyCost === null,
    )
      ? null
      : withOvertime.reduce(
          (sum, person) => sum + (person.monthlyCost ?? 0),
          0,
        );
    const newPeople = Math.max(0, members.length - employees.length);
    const salary = salaryOf(costs);
    const hireCost =
      newPeople === 0
        ? 0
        : salary === undefined
          ? null
          : employerCost(salary, costs) * newPeople;
    return {
      kind,
      teamSize: members.length,
      newPeople,
      weeklyOvertime: Math.round(overtimeSum),
      monthlyOvertime: Math.round(overtimeSum * WEEKS_PER_MONTH),
      hireCost,
      overtimeCost: overtimeTotal,
      monthlyCost:
        hireCost === null || overtimeTotal === null
          ? null
          : hireCost + overtimeTotal,
      uncoveredPersonDays: worstUncovered,
      people,
    };
  };
  const current: Member[] = employees.map((employee) => ({
    employeeId: employee.id,
    name: employee.name,
    restFor: (week) =>
      openRest(
        restAssignmentFor(
          version,
          version.startingPositions[employee.id],
          weekIndex + week,
        ),
      ),
  }));
  const hireSize = Math.max(
    diagnosis.teamSize,
    diagnosis.verifiedPeople ?? diagnosis.mathMinimum,
  );
  const rows = distributeRest(
    diagnosis.openDays,
    rest,
    hireSize,
    minimums,
    current.map((member) => member.restFor(0)),
  );
  const hired: Member[] = rows.map((row, index) => ({
    employeeId: employees[index]?.id,
    name:
      employees[index]?.name ?? `Nova pessoa ${index - employees.length + 1}`,
    restFor: () => row,
  }));
  return {
    hire: simulate("hire", hired, 1, false),
    overtime: simulate("overtime", current, fullCycleWeeks(version), true),
  };
}

export interface CoverSuggestion {
  date: string;
  employeeId: string;
  /**
   * The call gives the person more work days in the week than EC 141/2026
   * allows without a collective agreement (CLARA 2.14): kept only when no
   * call within the law covers the day, and saved only after the manager
   * confirms they are aware.
   */
  beyondLaw?: boolean;
  /** Work days of the person in the week with the call (with beyondLaw). */
  workDays?: number;
  /** Turn the person is called for, by its place in the rule (2.15). */
  turn?: number;
}
/**
 * Concrete overtime cover for missing people in a real week. Only people on a
 * rotation rest day may be called; absent people and closed days are never used.
 * A call is rejected if it creates seven consecutive work days or a rest shorter
 * than 11 h, including the Monday after a Sunday call. Calls within the
 * weekly work days of the law come first; a call beyond them is used only
 * when nobody else can cover, and it is marked (beyondLaw): the manager, who
 * knows the agreements of the category, decides.
 */
export function suggestOvertimeCover(
  data: AppData,
  monday: string,
): {
  suggestions: CoverSuggestion[];
  uncovered: { date: string; missing: number }[];
  blocked?: string;
} {
  if (latestPublication(data, monday) && !data.revisions.includes(monday))
    return {
      suggestions: [],
      uncovered: [],
      blocked: "Abra uma revisão desta semana para planejar a cobertura.",
    };
  let simulated: AppData = { ...data, events: [...data.events] };
  const suggestions: CoverSuggestion[] = [];
  const uncovered: { date: string; missing: number }[] = [];
  const start = data.modelVersions
    .map((version) => version.effectiveFrom)
    .sort()[0];
  const restIssues = (state: AppData, employeeId: string) => {
    const weeks = [
      getLiveWeek(state, monday),
      getLiveWeek(state, addDays(monday, 7)),
    ];
    return weeks.flatMap((week, index) =>
      week.issues.filter(
        (issue) =>
          issue.employeeId === employeeId &&
          ["rest_interval", "consecutive_days"].includes(issue.code) &&
          (index === 0 || issue.date === addDays(monday, 7)),
      ),
    ).length;
  };
  // Longest run of work days from the week before to the week after. The
  // engine flags the 7th day of a run once, so a call that stretches a run
  // that already had seven days would add no new alert: runs are compared
  // directly.
  const longestRun = (state: AppData, employeeId: string) => {
    const mondays = [addDays(monday, -7), monday, addDays(monday, 7)].filter(
      (date) => date >= start,
    );
    let run = 0,
      longest = 0;
    for (const date of mondays)
      for (const day of getLiveWeek(state, date).days) {
        run = day.working.includes(employeeId) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    return longest;
  };
  // A call on Sunday never breaks the Sunday rule (the free Sunday every few
  // weeks): it may not create a breach, nor bring one forward.
  const sundayRule = sundayRuleWeeks(data.settings);
  const sundayBreach = (state: AppData, employeeId: string) =>
    sundayOverview(state, monday, {
      lookback: sundayRule,
      horizon: sundayRule,
    }).people.find((person) => person.employee.id === employeeId)?.breach;
  const initial = getLiveWeek(data, monday);
  // EC 141/2026 without an agreement: up to `lawDays` work days a week.
  const law = weekLaw(monday, data.settings);
  const lawDays = law.ec141 && !law.agreement ? law.maxWorkDays : 7;
  const workDaysIn = (week: Week, employeeId: string) =>
    week.days.filter((item) => item.working.includes(employeeId)).length;
  const { turns } = modelForWeek(data, monday);
  /** The turn that lacks more people on a day; undefined with a single one. */
  const shortTurn = (day: ScheduleDay): number | undefined => {
    if (!turns || !hasTurns(day)) return undefined;
    const lacks = (turn: { minimum: number; people: string[] }) =>
      turn.minimum - turn.people.length;
    const worst = day.turns!.reduce((a, b) => (lacks(b) > lacks(a) ? b : a));
    return turns.findIndex((turn) => turn.label === worst.label);
  };
  for (const day of initial.days) {
    if (day.closed) continue;
    let missing = missingPeople(
      getLiveWeek(simulated, monday).days[day.weekday],
    );
    while (missing > 0) {
      const current = getLiveWeek(simulated, monday);
      const turn = shortTurn(current.days[day.weekday]);
      const options = current.days[day.weekday].off
        .filter(
          (id) =>
            !current.days[day.weekday].unavailable.includes(id) &&
            !current.days[day.weekday].dayOff?.includes(id),
        )
        .map((employeeId) => {
          const candidate: AppData = {
            ...simulated,
            events: [
              ...simulated.events,
              {
                id: `cover-${day.date}-${employeeId}`,
                kind: "extra",
                date: day.date,
                employeeId,
                ...(turn !== undefined ? { turn } : {}),
                createdAt: "2026-01-01T00:00:00.000Z",
                reason: "Prévia de cobertura com hora extra",
              },
            ],
          };
          if (
            restIssues(candidate, employeeId) >
            restIssues(simulated, employeeId)
          )
            return null;
          const runAfter = longestRun(candidate, employeeId);
          if (
            runAfter > MAX_CONSECUTIVE_WORK_DAYS &&
            runAfter > longestRun(simulated, employeeId)
          )
            return null;
          if (day.weekday === 6 && sundayRule > 0) {
            const after = sundayBreach(candidate, employeeId);
            const before = sundayBreach(simulated, employeeId);
            if (after && (!before || after < before)) return null;
          }
          const after = getLiveWeek(candidate, monday);
          const overtime = weekOvertime(
            after,
            data.settings,
            candidate.events,
          )[employeeId];
          const workDays = workDaysIn(after, employeeId);
          return {
            employeeId,
            candidate,
            beyondLaw:
              workDays > lawDays && workDays > workDaysIn(initial, employeeId),
            workDays,
            overtime: overtime.overtimeMinutes,
            minutes: overtime.minutes,
            position: current.employees.find((e) => e.id === employeeId)!
              .position,
          };
        })
        .filter(
          (option): option is NonNullable<typeof option> => option !== null,
        )
        .sort(
          (a, b) =>
            Number(a.beyondLaw) - Number(b.beyondLaw) ||
            a.overtime - b.overtime ||
            a.minutes - b.minutes ||
            a.position - b.position,
        );
      const best = options[0];
      if (!best) {
        uncovered.push({ date: day.date, missing });
        break;
      }
      simulated = best.candidate;
      suggestions.push({
        date: day.date,
        employeeId: best.employeeId,
        ...(turn !== undefined ? { turn } : {}),
        ...(best.beyondLaw ? { beyondLaw: true, workDays: best.workDays } : {}),
      });
      missing--;
    }
  }
  return { suggestions, uncovered };
}
