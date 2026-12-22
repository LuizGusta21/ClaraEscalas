/**
 * From the manager's answers to a schedule (CLARA 2.15).
 *
 * `planTeam` is the only way a composed schedule is made: the signup, the rule
 * editor and the changes of team all call it, and what it returns is what gets
 * saved. The answers (TeamBrief) rule; hours, coverage and rests are their
 * result, so no screen can show a number that another one contradicts.
 */
import {
  composeSchedule,
  reportComposition,
  weeklyCeilings,
  type ComposerInput,
  type ComposerPerson,
  type Composition,
  type CompositionReport,
} from "./composer";
import { legalWeeklyHoursOn } from "./laborLaw";
import {
  dayShiftsFor,
  divideDay,
  evenTurns,
  MOST_PEOPLE,
  openMinutes,
  peoplePerDay,
  shiftOver,
  splitOf,
  staggeredEdge,
  turnClashes,
  turnLabels,
  turnMinutes,
  usualHours,
  validateBrief,
  type DayDivision,
} from "./teamBrief";
import { addDays } from "./dates";
import { liquidMinutes, shiftDuration, timeMinutes } from "./hours";
import { lunchFits } from "./personRoutines";
import { daysOfMask, HYBRID_PERIODS, ROTATING_PERIODS } from "./restPlan";
import type {
  Model,
  PersonRule,
  RestPlan,
  RestRhythm,
  ScheduleTurn,
  Shift,
  SurplusChoice,
  TeamBrief,
} from "./types";

export interface PlanMember {
  id: string;
  name: string;
  /** Own weekly limit, when it is not the team's. */
  maxWeeklyHours?: number;
  /** Own lunch time and duration, when different from the team's. */
  lunch?: { start: string; minutes: number };
  /** Weekdays the person cannot work (saved availability). */
  unavailableDays?: readonly number[];
  preferredOffDays?: readonly number[];
}
export interface PlanContext {
  /** In the order of the places of the rotation. */
  members: readonly PlanMember[];
  /** Monday the schedule starts: the weekly limit in force then applies. */
  startDate: string;
  /** Weekly hours of the contract; the law is the ceiling. */
  weeklyHours?: number;
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays?: readonly number[];
  /** One free Sunday at least every N weeks (0: not followed). */
  sundayWeeks: number;
  /** Weekday demand level (−1 calmer … 1 busier). */
  priority?: readonly number[];
  /** Last rest weekday of each member in the week before the start. */
  lastRests?: readonly (number | undefined)[];
  /** Only the coverage matters: skips the refinement (quick checks). */
  draft?: boolean;
}
export interface TeamPlan {
  brief: TeamBrief;
  context: PlanContext;
  mode: Model;
  turns: ScheduleTurn[];
  commonDays: number[];
  /** People each weekday needs, all turns together. */
  coverage: number[];
  dayShifts: Shift[];
  restPlan: RestPlan;
  /** Most work days a week each member can give (days and hours). */
  ceilings: number[];
  /** Weekly limit used for each member, in minutes. */
  weeklyMinutes: number[];
  input: ComposerInput;
  report: CompositionReport;
  /** exact: nothing missing. short: someone is missing in some week. */
  status: "exact" | "short";
  /** People-days a week the team could still give. */
  sparePerWeek: number;
  /**
   * People who would go longer than the Sunday rule without a free Sunday:
   * only possible with rests that never change, which free the same ones.
   */
  sundayLate: string[];
}

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);
export const openDaysOfBrief = (brief: Pick<TeamBrief, "open">): number[] =>
  WEEK.filter((day) => brief.open[day]);

/** Closest name for a regime of so many work days. */
export const modeForDays = (days: number): Model =>
  days === 5 ? "5X2" : days === 4 ? "4X3" : days === 6 ? "6X1" : "CUSTOM";

/** Weekly limit of a member: own, or the contract; never above the law. */
export function weeklyLimitOf(
  member: Pick<PlanMember, "maxWeeklyHours">,
  context: Pick<PlanContext, "weeklyHours" | "startDate">,
): number {
  const legal = legalWeeklyHoursOn(addDays(context.startDate, 6));
  return Math.min(member.maxWeeklyHours ?? context.weeklyHours ?? legal, legal);
}

/** Shortest half day worth coming to work for. */
const SHORTEST_HALF_DAY = 180;
/** Reduced hours split a whole shift in two: only with one shift a day. */
export function halfDaysPossible(brief: TeamBrief): boolean {
  const usual = usualHours(brief);
  return (
    splitOf(brief) === 1 &&
    usual !== null &&
    openMinutes(usual) >= 2 * SHORTEST_HALF_DAY
  );
}

/**
 * Whole days, mornings and afternoons that keep the same people at any time
 * and give everyone the days of the regime: with `c` people on a day that
 * needs `n`, 2n − c stay all day and c − n come for each half.
 */
function halfDayDivision(
  brief: TeamBrief,
  base: DayDivision,
  peopleDays: number,
  count: number,
): DayDivision {
  const need = base.turns[0].need;
  const people = [...need];
  const eligible = WEEK.map((day) => {
    const hours = brief.open[day];
    return Boolean(hours && openMinutes(hours) >= 2 * SHORTEST_HALF_DAY);
  });
  const most = need.map((value, day) =>
    eligible[day] ? Math.min(2 * value, count) : value,
  );
  for (let left = peopleDays - sum(need); left > 0; left--) {
    let chosen = -1;
    for (const day of WEEK)
      if (
        people[day] < most[day] &&
        (chosen < 0 ||
          people[day] / need[day] < people[chosen] / need[chosen] - 1e-9)
      )
        chosen = day;
    if (chosen < 0) break;
    people[chosen]++;
  }
  if (people.every((value, day) => value === need[day])) return base;
  const halves = brief.open.map((hours, day) =>
    hours && people[day] > need[day] ? evenTurns(hours, 2) : null,
  );
  const labels = turnLabels(evenTurns(usualHours(brief)!, 2));
  return {
    commonDays: WEEK.filter((day) => brief.open[day] && !halves[day]),
    turns: [
      {
        label: "Dia todo",
        shifts: base.turns[0].shifts,
        need: need.map((value, day) => 2 * value - people[day]),
      },
      ...labels.map((label, half) => ({
        label,
        shifts: halves.map((parts) =>
          parts
            ? shiftOver(
                timeMinutes(parts[half].start),
                openMinutes(parts[half]),
                brief.breakMinutes,
              )
            : null,
        ),
        need: need.map((value, day) => people[day] - value),
      })),
    ],
  };
}

/** Net minutes of each turn on each weekday with one person's own lunch. */
function memberTurnMinutes(
  turns: readonly ScheduleTurn[],
  lunch: { start: string; minutes: number } | undefined,
): number[][] | undefined {
  if (!lunch) return undefined;
  let differs = false;
  const rows = turns.map((turn) =>
    turn.shifts.map((shift) => {
      if (!shift) return 0;
      const teamNet = liquidMinutes(shift);
      if (!lunchFits(shift, lunch)) return teamNet;
      const ownNet = shiftDuration(shift) - lunch.minutes;
      if (ownNet !== teamNet) differs = true;
      return ownNet;
    }),
  );
  return differs ? rows : undefined;
}

/** Rule of a member, ready for the composer. */
function composerPerson(
  member: PlanMember,
  brief: TeamBrief,
  weeklyMinutes: number,
  pinned: boolean,
  turns: readonly ScheduleTurn[],
): ComposerPerson {
  const rule: PersonRule = brief.people?.[member.id] ?? {};
  const minutes = memberTurnMinutes(turns, member.lunch);
  return {
    days: rule.workDays ?? brief.workDays,
    weeklyMinutes,
    ...(member.unavailableDays?.length
      ? { blockedDays: member.unavailableDays }
      : {}),
    ...(rule.restDays?.length ? { restDays: rule.restDays } : {}),
    ...(member.preferredOffDays?.length
      ? { preferredOff: member.preferredOffDays }
      : {}),
    ...(rule.relief ? { relief: true } : {}),
    ...(pinned && rule.turn !== undefined ? { turns: [rule.turn] } : {}),
    ...(minutes ? { minutes } : {}),
  };
}

/** A rhythm the open days allow: no free weekend turn without a weekend. */
function usableRhythm(
  context: PlanContext,
  openDays: readonly number[],
): Pick<RestPlan, "rhythm" | "everyWeeks" | "weekendDays"> {
  const weekendDays = (context.weekendDays ?? [6]).filter((day) =>
    openDays.includes(day),
  );
  if (context.rhythm === "hybrid" && weekendDays.length) {
    const allowed: readonly number[] = HYBRID_PERIODS;
    const everyWeeks = allowed.includes(context.everyWeeks)
      ? context.everyWeeks
      : Math.min(4, Math.max(2, Math.round(context.everyWeeks || 2)));
    return {
      rhythm: "hybrid",
      everyWeeks,
      weekendDays,
    };
  }
  if (context.rhythm === "rotating") {
    const allowed: readonly number[] = ROTATING_PERIODS;
    const everyWeeks = allowed.includes(context.everyWeeks)
      ? context.everyWeeks
      : context.everyWeeks <= 1
        ? 1
        : context.everyWeeks <= 3
          ? 2
          : 4;
    return { rhythm: "rotating", everyWeeks };
  }
  return { rhythm: "fixed", everyWeeks: 1 };
}

/**
 * Where the cycle starts: the week that best follows the rests people had in
 * the week before, so the change of rule does not chain more than six days.
 */
function startingBlock(
  table: number[][],
  lastRests: readonly (number | undefined)[] | undefined,
  step: number,
): number {
  // A list that travelled as JSON (the planning worker) has nulls in the gaps.
  if (!lastRests?.some((day) => day != null)) return 0;
  let best = 0;
  let least = Infinity;
  for (let block = 0; block < table.length; block += step) {
    const excess = table[block].reduce((total, mask, position) => {
      const last = lastRests[position];
      if (last == null) return total;
      const first = daysOfMask(mask)[0] ?? 7;
      return total + Math.max(0, first - last);
    }, 0);
    if (excess < least) {
      least = excess;
      best = block;
    }
  }
  return best;
}
const turnedBy = <T>(rows: T[], start: number): T[] => [
  ...rows.slice(start),
  ...rows.slice(0, start),
];

/**
 * The schedule of these answers. With `saved` it reads back a table made
 * before, with its numbers, instead of composing another one.
 */
export function planTeam(
  brief: TeamBrief,
  context: PlanContext,
  saved?: Composition,
): TeamPlan {
  const teamMinutes = Math.round(weeklyLimitOf({}, context) * 60);
  validateBrief(brief, teamMinutes);
  const { members } = context;
  if (!members.length) throw new Error("Inclua as pessoas da equipe.");
  const openDays = openDaysOfBrief(brief);
  const weeklyMinutes = members.map((member) =>
    Math.round(weeklyLimitOf(member, context) * 60),
  );
  const base = divideDay(brief, teamMinutes);
  if (Math.max(...peoplePerDay(base.turns)) > MOST_PEOPLE)
    throw new Error(
      `Somando os turnos, um dia passa de ${MOST_PEOPLE} pessoas, o limite de cada equipe. Peça menos gente por turno ou separe em duas equipes.`,
    );
  const halfDays =
    brief.surplus === "half-days" &&
    base.turns.length === 1 &&
    halfDaysPossible(brief);
  const inputFor = (division: DayDivision): ComposerInput => {
    const rhythm = usableRhythm(context, openDays);
    return {
      openDays,
      need: division.turns.map((turn) => turn.need),
      people: members.map((member, index) =>
        composerPerson(
          member,
          brief,
          weeklyMinutes[index],
          division.turns.length > 1 && !halfDays,
          division.turns,
        ),
      ),
      surplus: brief.surplus === "reinforce" ? "reinforce" : "exact",
      rhythm: rhythm.rhythm,
      everyWeeks: rhythm.everyWeeks,
      ...(rhythm.weekendDays ? { weekendDays: rhythm.weekendDays } : {}),
      ...(context.priority ? { priority: context.priority } : {}),
      sundayWeeks: context.sundayWeeks,
      commonDays: division.commonDays,
      ...(division.turns.length > 1
        ? { clash: turnClashes(division.turns) }
        : {}),
      minutes: turnMinutes(division.turns),
      ...(halfDays ? { turnsRotate: true } : {}),
      variant: brief.variant ?? 0,
      ...(context.draft ? { draft: true } : {}),
    };
  };
  const baseInput = inputFor(base);
  const regular = members.filter(
    (member) => !brief.people?.[member.id]?.relief,
  );
  const division = halfDays
    ? halfDayDivision(
        brief,
        base,
        // Half days weigh less, so the days of the regime are the ceiling.
        sum(
          baseInput.people.map((person) =>
            person.relief
              ? 0
              : Math.min(
                  person.days,
                  openDays.filter(
                    (day) =>
                      !person.restDays?.includes(day) &&
                      !person.blockedDays?.includes(day),
                  ).length,
                ),
          ),
        ),
        regular.length,
      )
    : base;
  const input = halfDays && division.turns.length > 1 ? inputFor(division) : baseInput;
  const composition = saved ?? composeSchedule(input);
  const step = input.rhythm === "hybrid" ? input.everyWeeks : 1;
  const start = saved
    ? 0
    : startingBlock(composition.table, context.lastRests, step);
  const table = turnedBy(composition.table, start);
  const turnTable =
    composition.turnTable && turnedBy(composition.turnTable, start);
  const aligned: Composition = {
    table,
    ...(turnTable ? { turnTable } : {}),
  };
  const report = reportComposition(input, aligned);
  const ceilings = weeklyCeilings(input);
  const { sundayWeeks } = context;
  const workDays = Math.min(brief.workDays, openDays.length);
  const regularWorked = report.people.reduce(
    (total, person, index) =>
      input.people[index].relief ? total : total + person.averageDays,
    0,
  );
  return {
    brief,
    context,
    mode: modeForDays(workDays),
    turns: division.turns,
    commonDays: division.commonDays,
    coverage: peoplePerDay(division.turns),
    dayShifts: dayShiftsFor(division.turns),
    restPlan: {
      openDays,
      workDays,
      rhythm: input.rhythm,
      everyWeeks: input.everyWeeks,
      slots: [...table[0]],
      ...(input.weekendDays ? { weekendDays: [...input.weekendDays] } : {}),
      table,
      ...(turnTable ? { turnTable } : {}),
    },
    ceilings,
    weeklyMinutes,
    input,
    report,
    status: report.missingPerWeek > 1e-9 ? "short" : "exact",
    sparePerWeek: Math.max(
      0,
      sum(ceilings.filter((_, index) => !input.people[index].relief)) -
        regularWorked,
    ),
    sundayLate:
      sundayWeeks > 0 && openDays.includes(6)
        ? members.flatMap((member, index) =>
            report.people[index].sundayStreak >= sundayWeeks ? [member.id] : [],
          )
        : [],
  };
}

/** Anonymous people with the rule of the team, for "how many" questions. */
const anonymous = (count: number): PlanMember[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `?${index + 1}`,
    name: `Pessoa ${index + 1}`,
  }));

export interface IdealTeam {
  /** People, all with the rule of the team, that cover every day. */
  people: number;
  /** People-days a week the need asks for. */
  neededPerWeek: number;
  /** Work days a week each person can give. */
  daysPerPerson: number;
  /** Fewer regular people plus one relief person, when it is enough. */
  withRelief?: { people: number; reliefDays: number };
}
/** Largest team the ideal is looked for in. */
export const MOST_IDEAL = 30;

/**
 * The smallest team that covers the need, checked by composing the schedule
 * (a division alone forgets the Sundays and the weeks of the cycle). Null when
 * not even the largest team covers it.
 */
export function idealTeam(
  brief: TeamBrief,
  context: Omit<PlanContext, "members">,
): IdealTeam | null {
  const anonymousBrief: TeamBrief = { ...brief, surplus: "exact", variant: 0 };
  delete anonymousBrief.people;
  const quick = { ...context, lastRests: undefined, draft: true };
  const covers = (members: PlanMember[], people?: TeamBrief["people"]) =>
    planTeam(
      { ...anonymousBrief, ...(people ? { people } : {}) },
      { ...quick, members },
    );
  const probe = covers(anonymous(2));
  const neededPerWeek = probe.report.neededPerWeek;
  const daysPerPerson = probe.ceilings[0];
  if (!daysPerPerson) return null;
  const most = Math.max(...probe.coverage);
  const ok = (plan: TeamPlan) =>
    plan.status !== "short" && plan.sundayLate.length === 0;
  let people = Math.max(2, most, Math.ceil(neededPerWeek / daysPerPerson));
  while (people <= MOST_IDEAL && !ok(covers(anonymous(people)))) people++;
  if (people > MOST_IDEAL) return null;
  let withRelief: IdealTeam["withRelief"];
  if (people > 2) {
    const members = anonymous(people);
    const relief = members[people - 1].id;
    // One person fewer: what is left open, a relief person may cover.
    const open = Math.ceil(
      covers(anonymous(people - 1)).report.missingPerWeek - 1e-9,
    );
    for (
      let days = Math.max(1, open);
      days <= Math.min(3, daysPerPerson - 1) && !withRelief;
      days++
    )
      if (ok(covers(members, { [relief]: { relief: true, workDays: days } })))
        withRelief = { people: people - 1, reliefDays: days };
  }
  return {
    people,
    neededPerWeek,
    daysPerPerson,
    ...(withRelief ? { withRelief } : {}),
  };
}

/** Hours a week without anyone, so days of different lengths compare. */
export function missingHours(plan: TeamPlan): number {
  const { byTurn } = plan.report;
  let minutes = 0;
  byTurn.forEach((block) =>
    block.forEach((days, turn) =>
      days.forEach((working, day) => {
        minutes +=
          Math.max(0, plan.input.need[turn][day] - working) *
          (plan.input.minutes?.[turn][day] ?? 0);
      }),
    ),
  );
  return minutes / 60 / byTurn.length;
}

export type PlanOptionId =
  "relief" | "hire" | "staggered" | "two-turns" | "one-more-day" | "fewer";
/** One way out of a shortage, already checked by composing the result. */
export interface PlanOption {
  id: PlanOptionId;
  brief: TeamBrief;
  /** People to add, with the rule each one gets. */
  added: { rule?: PersonRule }[];
  /** relief: days a week of the relief person. */
  reliefDays?: number;
  /** relief: incremental contract share added when raising an existing relief person's days. */
  extraShare?: number;
  /** fewer: people taken off each weekday. */
  lowered?: number[];
  /** People missing a week after applying it. */
  missingPerWeek: number;
  /** The schedule the option gives, as it was checked. */
  plan: TeamPlan;
}
export const NEW_MEMBER = "__novo";
/** Members added to try an option; the screens give them real names. */
export const newMembers = (count: number): PlanMember[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${NEW_MEMBER}${index + 1}`,
    name: count === 1 ? "Nova pessoa" : `Nova pessoa ${index + 1}`,
  }));

/**
 * Ways to close the gaps of a short plan, in the order CLARA suggests them:
 * what the team of today can do first, then one relief person, then hiring,
 * and last asking for fewer people on the days that are short.
 */
export function shortageOptions(
  plan: TeamPlan,
  limits: { maxWorkDays: number; maxTeam: number },
): PlanOption[] {
  if (plan.status !== "short") return [];
  const { brief, context } = plan;
  const missing = plan.report.missingPerWeek;
  const shortHours = missingHours(plan);
  const options: PlanOption[] = [];
  const tryPlan = (next: TeamBrief, extra: PlanMember[] = []) =>
    planTeam(next, {
      ...context,
      members: [...context.members, ...extra],
      lastRests: undefined,
      draft: true,
    });
  const withRule = (rule: PersonRule, id: string): TeamBrief => ({
    ...brief,
    people: { ...brief.people, [id]: rule },
  });
  const add = (
    id: PlanOptionId,
    next: TeamPlan,
    extra: Partial<
      Pick<PlanOption, "added" | "reliefDays" | "extraShare" | "lowered">
    > = {},
  ) =>
    options.push({
      id,
      // The rule of a person to be added goes in `added`: they have no id yet.
      brief: extra.added ? brief : next.brief,
      added: [],
      ...extra,
      missingPerWeek: next.report.missingPerWeek,
      plan: next,
    });
  const helps = (next: TeamPlan) => missingHours(next) < shortHours - 1e-6;
  const boundByHours = plan.ceilings.some(
    (days, index) =>
      days <
      Math.min(plan.input.people[index].days, plan.input.openDays.length),
  );
  const currentSplit = splitOf(brief);
  const teamMinutes = Math.round(weeklyLimitOf({}, context) * 60);
  const edge = staggeredEdge(brief, teamMinutes);
  // Staggered supports calm 1-person days (covered by a single shift), so only
  // require at least one open day with 2+ people rather than every day >= 2.
  const canStagger = WEEK.some(
    (day) => brief.open[day] && (brief.atOnce[day] ?? 0) >= 2,
  );
  const tryStaggered = (candidate: TeamBrief) => {
    try {
      const next = tryPlan(candidate);
      if (helps(next)) add("staggered", next);
    } catch {
      // Skip staggered if the opening hours leave a gap or exceed 10h net.
    }
  };
  if (currentSplit === 1 && boundByHours) {
    if (edge >= 15 && edge <= 120 && canStagger)
      tryStaggered({ ...brief, split: "staggered" });
    // Short weekly hours fit half days: the same people at any time, each one
    // for a morning or an afternoon.
    if (halfDaysPossible(brief)) {
      const next = tryPlan({ ...brief, split: 2 });
      if (helps(next)) add("two-turns", next);
    }
  } else if (
    currentSplit === 2 &&
    edge >= 15 &&
    edge <= 180 &&
    canStagger
  ) {
    tryStaggered({
      ...brief,
      split: "staggered",
      turnHours: undefined,
      turnDelta: undefined,
    });
  }
  if (brief.workDays < limits.maxWorkDays) {
    const next = tryPlan({ ...brief, workDays: brief.workDays + 1 });
    if (helps(next)) add("one-more-day", next);
  }
  const room = limits.maxTeam - context.members.length;
  // If the team already has a relief person with room for more days, prefer
  // raising their days over hiring a second relief person.
  let solvedByExistingRelief = false;
  const maxReliefDays = Math.min(5, limits.maxWorkDays);
  for (let memberIndex = 0; memberIndex < context.members.length; memberIndex++) {
    const member = context.members[memberIndex];
    const existing = brief.people?.[member.id];
    if (!existing?.relief) continue;
    const currentDays = existing.workDays ?? brief.workDays;
    if (currentDays >= maxReliefDays) continue;
    for (let days = currentDays + 1; days <= maxReliefDays; days++) {
      const next = tryPlan(
        withRule({ ...existing, relief: true, workDays: days }, member.id),
      );
      if (next.status === "short") continue;
      const beforeMin = plan.report.people[memberIndex]?.averageMinutes ?? 0;
      const afterMin = next.report.people[memberIndex]?.averageMinutes ?? 0;
      const weeklyMin = next.weeklyMinutes[memberIndex] || 1;
      const extraShare = Math.max(0, Math.min(1, (afterMin - beforeMin) / weeklyMin));
      add("relief", next, {
        reliefDays: days,
        ...(extraShare > 0 ? { extraShare } : {}),
      });
      solvedByExistingRelief = true;
      break;
    }
    if (solvedByExistingRelief) break;
  }
  if (room > 0) {
    if (!solvedByExistingRelief) {
      const [person] = newMembers(1);
      for (
        let days = Math.max(1, Math.ceil(missing - 1e-9));
        days <= maxReliefDays;
        days++
      ) {
        const rule: PersonRule = { relief: true, workDays: days };
        const next = tryPlan(withRule(rule, person.id), [person]);
        if (next.status === "short") continue;
        add("relief", next, { added: [{ rule }], reliefDays: days });
        break;
      }
    }
    const each = Math.max(1, Math.max(...plan.ceilings));
    for (
      let count = Math.max(1, Math.ceil(missing / each - 1e-9));
      count <= Math.min(room, 15);
      count++
    ) {
      const next = tryPlan(brief, newMembers(count));
      if (next.status === "short") continue;
      add("hire", next, {
        added: Array.from({ length: count }, () => ({})),
      });
      break;
    }
  }
  // Fewer people on the days that are short, one day at a time.
  const lowered = Array<number>(7).fill(0);
  let next = brief;
  let left = plan;
  for (let step = 0; step < 40 && left.status === "short"; step++) {
    const gaps = WEEK.map((day) =>
      sum(left.report.missing.map((week) => week[day])),
    );
    const priority = context.priority ?? [];
    const day = WEEK.filter(
      (weekday) => gaps[weekday] > 0 && next.atOnce[weekday] > 1,
    ).sort(
      (a, b) =>
        (priority[a] ?? 0) - (priority[b] ?? 0) ||
        gaps[b] - gaps[a] ||
        next.atOnce[b] - next.atOnce[a],
    )[0];
    if (day === undefined) break;
    lowered[day]++;
    next = {
      ...next,
      atOnce: next.atOnce.map((people, index) =>
        index === day ? people - 1 : people,
      ),
    };
    left = tryPlan(next);
  }
  if (left.status === "exact" && lowered.some((value) => value > 0))
    add("fewer", left, { lowered });
  return options;
}

export interface SurplusOption {
  id: SurplusChoice;
  plan: TeamPlan;
}
/**
 * What to do with the days the need does not use: rest, half days or
 * reinforcement. Only the choices that really differ are returned; the first
 * one is the rule itself, exactly the people each day needs.
 */
export function surplusOptions(plan: TeamPlan): SurplusOption[] {
  const { brief, context } = plan;
  if (
    plan.sparePerWeek < 1e-6 &&
    brief.surplus === "exact" &&
    !halfDaysPossible(brief)
  )
    return [{ id: "exact", plan }];
  const wanted: SurplusChoice[] = ["exact", "half-days", "reinforce"];
  const seen = new Set<string>();
  const options: SurplusOption[] = [];
  for (const id of wanted) {
    if (id === "half-days" && !halfDaysPossible(brief)) continue;
    const option =
      id === brief.surplus
        ? plan
        : planTeam({ ...brief, surplus: id }, { ...context, draft: true });
    const avgByDay = WEEK.map((day) =>
      Math.round(
        (option.report.working.reduce((total, row) => total + row[day], 0) /
          option.report.blocks) *
          100,
      ),
    );
    const key = JSON.stringify([
      avgByDay,
      Math.round(option.report.workedPerWeek * 100),
      option.turns.length,
    ]);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ id, plan: option });
  }
  return options;
}
