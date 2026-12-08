import { addDays, positiveModulo, weeksBetween } from "./dates";
import { getLiveWeek, latestPublication } from "./engine";
import { liquidMinutes } from "./hours";
import {
  closedOn,
  effectivePlan,
  employeesForWeek,
  isRestDay,
  isWeeklyModel,
  modelForWeek,
  openDaysOf,
  restAssignmentFor,
  shiftForWeekday,
  versionCycleLength,
  workDaysOf,
} from "./rotation";
import {
  buildRestPlan,
  distributeRest,
  planRestMask,
  restQuotas,
} from "./restPlan";
import { weekdayPriority } from "./segments";
import { restAvoidAt, unavailableAt } from "./profileInsights";
import {
  costSettings,
  employerCost,
  overtimeCost,
  overtimeOf,
  salaryOf,
  WEEKS_PER_MONTH,
  weekOvertime,
} from "./overtime";
import { MAX_CONSECUTIVE_WORK_DAYS } from "./laborRules";
import { sundayOverview, sundayRuleWeeks } from "./sundays";
import type { AppData } from "./types";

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
  employeeId?: string,
): number | undefined {
  const employee = employeeId
    ? data.employees.find((person) => person.id === employeeId)
    : undefined;
  const hours = employee?.maxWeeklyHours ?? data.settings.contractWeeklyHours;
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
  const rest = openDays.length - k;
  const minimums = Array.from({ length: 7 }, (_, day) =>
    closedOn(version, day) ? 0 : (version.coverage[day] ?? 0),
  );
  const required = minimums.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(0, ...minimums);
  const mathMinimum = Math.max(peak, Math.ceil(required / k), 1);
  // The rule as it is: the free weekend turn of the hybrid rhythm and the
  // people who cannot work a weekday (they hold a place, like the advice).
  const plan = isWeeklyModel(version.mode) ? effectivePlan(version) : undefined;
  const turn =
    plan?.rhythm === "hybrid" && plan.everyWeeks >= 1
      ? { days: [...(plan.weekendDays ?? [6])], everyWeeks: plan.everyWeeks }
      : undefined;
  const candidates = turn
    ? openDays.filter((day) => !turn.days.includes(day))
    : openDays;
  const unavailable = unavailableAt(data, monday);
  const cannotWork = (employeeId: string, weekday: number) =>
    (unavailable.get(employeeId) ?? []).includes(weekday);
  const blocked = Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day)
      ? employees.filter((employee) => cannotWork(employee.id, day)).length
      : 0,
  );
  const planNeed = minimums.map((value, day) =>
    openDays.includes(day) ? value + blocked[day] : 0,
  );
  /** People on the weekend turn in week `week` of the cycle (p ≡ week). */
  const onTurn = (count: number, week: number) => {
    if (!turn) return 0;
    let resting = 0;
    for (let position = 0; position < count; position++)
      if (positiveModulo(week - position, turn.everyWeeks) === 0) resting++;
    return resting;
  };
  // "Manter carga cheia": weekdays given back on the turn count week by week,
  // so the arrangement is built as the rule change would build it.
  const keptPlan = (people: number) =>
    plan?.turnSlots && turn
      ? buildRestPlan(
          {
            openDays,
            workDays: k,
            rhythm: "hybrid",
            everyWeeks: turn.everyWeeks,
            weekendDays: turn.days,
            keepLoad: true,
          },
          people,
          planNeed,
          [],
          weekdayPriority(
            data.settings.demandProfile,
            data.settings.businessSegment,
          ) ?? [],
          restAvoidAt(data, monday, version.startingPositions).slice(0, people),
        )
      : null;
  let verifiedPeople: number | null = null;
  for (
    let people = mathMinimum;
    people <= Math.max(mathMinimum, 60);
    people++
  ) {
    const rows = distributeRest(candidates, rest, people, planNeed);
    const worstTurn = turn ? Math.ceil(people / turn.everyWeeks) : 0;
    const kept = keptPlan(people);
    const ok = kept
      ? Array.from({ length: kept.everyWeeks }, (_, week) => week).every(
          (week) =>
            openDays.every(
              (day) =>
                kept.slots.filter(
                  (_, position) =>
                    planRestMask(kept, position, week) & (1 << day),
                ).length <=
                people - planNeed[day],
            ),
        )
      : openDays.every(
          (day) =>
            people -
              rows.filter((row) => row.includes(day)).length -
              (turn?.days.includes(day) ? worstTurn : 0) >=
            planNeed[day],
        );
    if (ok) {
      verifiedPeople = people;
      break;
    }
  }
  const weekIndex = weeksBetween(version.anchorMonday, monday);
  // The current arrangement first, as the advice reads it: when it already
  // meets every minimum in each week of the cycle (up to 12), nobody is
  // missing, whatever a rebuilt arrangement would do (for example, someone
  // who cannot work on Mondays already rests on Mondays).
  const adviceCycle = Math.max(1, Math.min(versionCycleLength(version), 12));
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
  const quotas = restQuotas(candidates, rest, n, planNeed);
  const turnNow = onTurn(n, weekIndex);
  const keptNow = keptPlan(n);
  // With "keep full load" the rests of a week come from that plan's own masks:
  // mixing them with the quotas of another arrangement would count people twice.
  const keptRests = (weekday: number, week: number) =>
    keptNow!.slots.filter(
      (_, position) => planRestMask(keptNow!, position, week) & (1 << weekday),
    ).length;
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
      bestPossible: !open
        ? 0
        : keptNow
          ? Math.max(0, n - blocked[weekday] - keptRests(weekday, weekIndex))
          : n -
            (quotas.get(weekday) ?? 0) -
            blocked[weekday] -
            (turn?.days.includes(weekday) ? turnNow : 0),
      shiftMinutes: open ? liquidMinutes(shiftForWeekday(version, weekday)) : 0,
    };
  });
  // The day the best arrangement of this team leaves shortest, worst week.
  let tightestDay: CapacityDiagnosis["tightestDay"];
  const worstTurnNow = turn ? Math.ceil(n / turn.everyWeeks) : 0;
  for (const weekday of openDays) {
    const onWeekend = Boolean(turn?.days.includes(weekday));
    const working = keptNow
      ? n -
        blocked[weekday] -
        Math.max(
          ...Array.from({ length: keptNow.everyWeeks }, (_, week) =>
            keptRests(weekday, week),
          ),
        )
      : n -
        (quotas.get(weekday) ?? 0) -
        blocked[weekday] -
        (onWeekend ? worstTurnNow : 0);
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
        reason: onWeekend && worstTurnNow > 0 ? "weekend-turn" : "unavailable",
      };
  }
  const gaps = (key: "scheduled" | "bestPossible") =>
    days.reduce(
      (sum, day) => sum + (day.open ? Math.max(0, day.minimum - day[key]) : 0),
      0,
    );
  const arrangementGaps = gaps("scheduled");
  const structuralGap = gaps("bestPossible");
  const cycle = Math.min(versionCycleLength(version), 52);
  const dailyLimit = dailyLimitOf(data);
  const structuralOvertime = employees.map((employee) => {
    const limit = limitMinutesOf(data, employee.id);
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
          premium: day.weekday === 6,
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
 *   person in each week; averaged over the arrangement cycle (up to 12 weeks);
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
          diagnosis.days.map((day) => ({
            date: addDays(diagnosis.monday, day.weekday),
            weekday: day.weekday,
            minutes:
              day.open &&
              (!rests[index].includes(day.weekday) ||
                extra[index].includes(day.weekday))
                ? day.shiftMinutes
                : 0,
            premium: day.weekday === 6,
          })),
          limitMinutesOf(data, member.employeeId),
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
    overtime: simulate(
      "overtime",
      current,
      Math.min(versionCycleLength(version), 12),
      true,
    ),
  };
}

export interface CoverSuggestion {
  date: string;
  employeeId: string;
}
/**
 * Concrete overtime cover for missing people in a real week. Only people on a
 * rotation rest day may be called; absent people and closed days are never used.
 * A call is rejected if it creates seven consecutive work days or a rest shorter
 * than 11 h, including the Monday after a Sunday call.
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
  for (const day of initial.days) {
    if (day.closed) continue;
    let missing =
      day.minimum -
      getLiveWeek(simulated, monday).days[day.weekday].working.length;
    while (missing > 0) {
      const current = getLiveWeek(simulated, monday);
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
          const overtime = weekOvertime(after, data.settings)[employeeId];
          return {
            employeeId,
            candidate,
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
      suggestions.push({ date: day.date, employeeId: best.employeeId });
      missing--;
    }
  }
  return { suggestions, uncovered };
}
