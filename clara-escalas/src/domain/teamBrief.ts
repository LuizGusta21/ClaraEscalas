/**
 * The answers a composed schedule comes from (CLARA 2.15): opening hours,
 * people needed at the same time, regime and what sets each person apart.
 *
 * This module turns the opening hours into the turns of the day and checks
 * that a stored version still matches its answers. It knows nothing about who
 * works when: that is teamPlan.ts, with the composer.
 */
import { clockOf, liquidMinutes, shiftDuration, timeMinutes } from "./hours";
import { closedOn, openDaysOf, shiftForWeekday, workDaysOf } from "./rotation";
import type {
  ModelVersion,
  OpenHours,
  PersonRule,
  ScheduleTurn,
  Shift,
  TeamBrief,
} from "./types";

/** Most turns a day a schedule may have (two bits per weekday when stored). */
export const MAX_TURNS = 4;
/** Up to here one person can cover the whole opening hours, lunch included. */
export const SINGLE_TURN_MINUTES = 10 * 60;
/** Up to here two turns cover the opening hours; beyond it, three. */
export const TWO_TURNS_MINUTES = 18 * 60;
/** Net minutes in a day with the two overtime hours the CLT allows (art. 59). */
export const LONGEST_NET_DAY = 10 * 60;
/** Usual lunch of a full shift. */
export const DEFAULT_LUNCH = 60;
/** Turns start and end on round times. */
const STEP = 15;

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const round = (minutes: number, step = STEP) =>
  Math.round(minutes / step) * step;

/** Minutes the business stays open; the same start and end mean 24 hours. */
export function openMinutes(hours: OpenHours): number {
  const difference = timeMinutes(hours.end) - timeMinutes(hours.start);
  return difference <= 0 ? difference + 1440 : difference;
}
/**
 * Break of a shift by its length, counting the break itself (CLT, art. 71):
 * none up to 4 hours of work, 15 minutes up to 6 hours, then the lunch.
 */
export function breakFor(presence: number, lunch = DEFAULT_LUNCH): number {
  if (presence <= 240 || lunch <= 0) return 0;
  return presence - 15 <= 360 ? Math.min(15, lunch) : lunch;
}
export function shiftOver(
  start: number,
  presence: number,
  lunch = DEFAULT_LUNCH,
): Shift {
  return {
    start: clockOf(start),
    end: clockOf(start + presence),
    breakMinutes: breakFor(presence, lunch),
  };
}

/** Opening hours of the usual day: the most common, then the longest. */
export function usualHours(brief: Pick<TeamBrief, "open">): OpenHours | null {
  const counts = new Map<string, { hours: OpenHours; days: number }>();
  for (const hours of brief.open) {
    if (!hours) continue;
    const key = `${hours.start}-${hours.end}`;
    const entry = counts.get(key);
    if (entry) entry.days++;
    else counts.set(key, { hours, days: 1 });
  }
  return (
    [...counts.values()].sort(
      (a, b) => b.days - a.days || openMinutes(b.hours) - openMinutes(a.hours),
    )[0]?.hours ?? null
  );
}

/** How CLARA divides opening hours of this length. */
export function suggestedSplit(minutes: number): 1 | 2 | 3 {
  return minutes <= SINGLE_TURN_MINUTES
    ? 1
    : minutes <= TWO_TURNS_MINUTES
      ? 2
      : 3;
}
export function splitOf(
  brief: Pick<TeamBrief, "open" | "split">,
): NonNullable<TeamBrief["split"]> {
  if (brief.split !== undefined) return brief.split;
  const usual = usualHours(brief);
  return usual ? suggestedSplit(openMinutes(usual)) : 1;
}

/** Why one shift cannot cover these hours alone; undefined when it can. */
export function singleTurnProblem(
  hours: OpenHours,
  lunch: number,
): string | undefined {
  const presence = openMinutes(hours);
  return presence > 16 * 60 ||
    presence - breakFor(presence, lunch) > LONGEST_NET_DAY
    ? "Uma pessoa sozinha passaria de 10 horas de trabalho no dia."
    : undefined;
}

/**
 * Turns that follow each other, as equal as round times allow. A turn starts
 * on the day it is written in: a change that would fall at midnight or later
 * comes forward to 23:00 (or 23:45) while the turns stay workable, so nobody
 * has to guess which night "segunda, 00:00" means.
 */
export function evenTurns(hours: OpenHours, count: number): OpenHours[] {
  const start = timeMinutes(hours.start);
  const total = openMinutes(hours);
  const even = Array.from({ length: count + 1 }, (_, index) =>
    index === count ? total : round((total * index) / count),
  );
  const midnight = 1440 - start;
  const last = count - 1;
  const late = last > 0 && even[last] >= midnight;
  const earlier = (at: number) =>
    even.map((cut, index) =>
      index === count ? cut : round((at * index) / last),
    );
  const fits = (cuts: number[], shortest: number) =>
    cuts.slice(1).every((cut, index) => {
      const presence = cut - cuts[index];
      return (
        presence >= shortest &&
        presence - breakFor(presence) <= LONGEST_NET_DAY
      );
    });
  const cuts = !late
    ? even
    : fits(earlier(midnight - 60), 240)
      ? earlier(midnight - 60)
      : fits(earlier(midnight - STEP), 120)
        ? earlier(midnight - STEP)
        : even;
  return Array.from({ length: count }, (_, index) => ({
    start: clockOf(start + cuts[index]),
    end: clockOf(start + cuts[index + 1]),
  }));
}

/** "Manhã", "Tarde" or "Noite" by the middle of the turn, when they differ. */
export function turnLabels(turns: readonly OpenHours[]): string[] {
  const names = turns.map((turn) => {
    const middle = (timeMinutes(turn.start) + openMinutes(turn) / 2) % 1440;
    return middle < 300
      ? "Madrugada"
      : middle < 750
        ? "Manhã"
        : middle < 1110
          ? "Tarde"
          : "Noite";
  });
  return new Set(names).size === names.length
    ? names
    : turns.map((_, index) => `${index + 1}º turno`);
}

export interface DayDivision {
  /** Every turn of the week; one when the day is not divided. */
  turns: ScheduleTurn[];
  /** Weekdays covered by a single shift for everyone, in a divided week. */
  commonDays: number[];
}

/**
 * Presence of each person in the staggered split: the weekly hours over the
 * days of the regime, plus the CLT break for that net length (0 up to 4 h,
 * 15 min up to 6 h, lunch above 6 h), never longer than the opening hours.
 */
function staggeredPresence(
  minutes: number,
  lunch: number,
  weeklyMinutes: number,
  workDays: number,
): number {
  const net = Math.min(
    LONGEST_NET_DAY,
    Math.floor(weeklyMinutes / Math.max(1, workDays) / STEP) * STEP,
  );
  const rest = net <= 240 ? 0 : net <= 360 ? 15 : lunch;
  return Math.min(minutes, net + rest);
}
/** Minutes at each end of the day with only part of the people, when staggered. */
export function staggeredEdge(
  brief: Pick<TeamBrief, "open" | "breakMinutes" | "workDays">,
  weeklyMinutes: number,
): number {
  const open = brief.open.filter((hours): hours is OpenHours => Boolean(hours));
  if (!open.length) return 0;
  return Math.max(
    ...open.map((hours) => {
      const minutes = openMinutes(hours);
      return (
        minutes -
        staggeredPresence(
          minutes,
          brief.breakMinutes,
          weeklyMinutes,
          brief.workDays,
        )
      );
    }),
  );
}

/**
 * The turns the answers give. A day much shorter than the usual one (a
 * Saturday until noon) is not divided: whoever is on duty works all of it,
 * whatever the turn of the rest of the week.
 */
export function divideDay(
  brief: TeamBrief,
  weeklyMinutes = 44 * 60,
): DayDivision {
  const usual = usualHours(brief);
  if (!usual) throw new Error("Escolha pelo menos um dia de funcionamento.");
  const lunch = brief.breakMinutes;
  const split = splitOf(brief);
  const whole = (hours: OpenHours): Shift =>
    shiftOver(timeMinutes(hours.start), openMinutes(hours), lunch);
  const peopleOn = (day: number) =>
    brief.open[day] ? Math.max(0, brief.atOnce[day] ?? 0) : 0;
  const single = (label = "Dia todo"): DayDivision => ({
    turns: [
      {
        label,
        shifts: brief.open.map((hours) => (hours ? whole(hours) : null)),
        need: WEEK.map(peopleOn),
      },
    ],
    commonDays: [],
  });
  if (split === 1) return single();
  const usualMinutes = openMinutes(usual);
  const short = (hours: OpenHours) =>
    openMinutes(hours) < usualMinutes &&
    openMinutes(hours) <= SINGLE_TURN_MINUTES;
  const commonDays = WEEK.filter(
    (day) => brief.open[day] && short(brief.open[day]!),
  );
  if (split === "staggered") {
    const pair = (hours: OpenHours): [Shift, Shift] => {
      const minutes = openMinutes(hours);
      const presence = staggeredPresence(
        minutes,
        lunch,
        weeklyMinutes,
        brief.workDays,
      );
      const start = timeMinutes(hours.start);
      return [
        shiftOver(start, presence, lunch),
        shiftOver(start + minutes - presence, presence, lunch),
      ];
    };
    if (staggeredEdge(brief, weeklyMinutes) < STEP) return single();
    // A day that fits in a single shift without staggering, or asks for only
    // 1 person when one shift legally fits, stays as a whole day.
    const staggeredCommon = WEEK.filter((day) => {
      const hours = brief.open[day];
      if (!hours) return false;
      const minutes = openMinutes(hours);
      const edge =
        minutes -
        staggeredPresence(minutes, lunch, weeklyMinutes, brief.workDays);
      return (
        commonDays.includes(day) ||
        edge < STEP ||
        (peopleOn(day) === 1 && !singleTurnProblem(hours, lunch))
      );
    });
    // If every open day falls back to a whole day, do not emit a dead all-null turn.
    if (WEEK.every((day) => !brief.open[day] || staggeredCommon.includes(day)))
      return single();
    return {
      turns: [0, 1].map((turn) => ({
        label: turn === 0 ? "Abertura" : "Fechamento",
        shifts: brief.open.map((hours, day) =>
          !hours
            ? null
            : staggeredCommon.includes(day)
              ? turn === 0
                ? whole(hours)
                : null
              : pair(hours)[turn],
        ),
        need: WEEK.map((day) => {
          const people = peopleOn(day);
          if (people === 0) return 0;
          if (staggeredCommon.includes(day)) return turn === 0 ? people : 0;
          return turn === 0
            ? Math.ceil(people / 2)
            : Math.max(1, Math.floor(people / 2));
        }),
      })),
      commonDays: staggeredCommon,
    };
  }
  const chosen =
    brief.turnHours?.length === split ? brief.turnHours : undefined;
  const sameAsUsual = (hours: OpenHours) =>
    hours.start === usual.start && hours.end === usual.end;
  const parts = brief.open.map((hours, day) =>
    !hours || commonDays.includes(day)
      ? null
      : chosen && sameAsUsual(hours)
        ? chosen
        : evenTurns(hours, split),
  );
  const labels = turnLabels(chosen ?? evenTurns(usual, split));
  return {
    turns: labels.map((label, turn) => ({
      label,
      shifts: brief.open.map((hours, day) =>
        !hours
          ? null
          : commonDays.includes(day)
            ? turn === 0
              ? whole(hours)
              : null
            : whole(parts[day]![turn]),
      ),
      need: WEEK.map((day) => {
        const people = peopleOn(day);
        if (commonDays.includes(day)) return turn === 0 ? people : 0;
        return people === 0
          ? 0
          : Math.max(0, people + (brief.turnDelta?.[turn] ?? 0));
      }),
    })),
    commonDays,
  };
}

/** Net minutes of each turn on each weekday (0 when it does not happen). */
export const turnMinutes = (turns: readonly ScheduleTurn[]): number[][] =>
  turns.map((turn) =>
    turn.shifts.map((shift) => (shift ? liquidMinutes(shift) : 0)),
  );
/** People working on each weekday when every turn has who it needs. */
export const peoplePerDay = (turns: readonly ScheduleTurn[]): number[] =>
  WEEK.map((day) => turns.reduce((sum, turn) => sum + turn.need[day], 0));
/**
 * Hours that stand for the whole day where only one shift is read: the first
 * turn, or the usual day when the business is closed.
 */
export function dayShiftsFor(turns: readonly ScheduleTurn[]): Shift[] {
  const usual = turns
    .flatMap((turn) => turn.shifts)
    .find((shift) => shift !== null)!;
  return WEEK.map((day) => {
    const active = turns.find(
      (turn) => turn.shifts[day] !== null && turn.need[day] > 0,
    );
    const any = turns.find((turn) => turn.shifts[day] !== null);
    return { ...(active?.shifts[day] ?? any?.shifts[day] ?? usual) };
  });
}

/** Less than 11 hours of rest between turn `a` of a day and `b` of the next. */
export function turnClashes(turns: readonly ScheduleTurn[]): boolean[][][] {
  return WEEK.map((day) => {
    const next = (day + 1) % 7;
    return turns.map((before) =>
      turns.map((after) => {
        const first = before.shifts[day];
        const second = after.shifts[next];
        if (!first || !second) return false;
        const end = timeMinutes(first.start) + shiftDuration(first);
        return 1440 + timeMinutes(second.start) - end < 660;
      }),
    );
  });
}

/** Rule of a person, without the fields that repeat the team's. */
export function cleanPersonRule(
  rule: PersonRule,
  brief: Pick<TeamBrief, "workDays">,
): PersonRule | undefined {
  const restDays = [...new Set(rule.restDays ?? [])].sort((a, b) => a - b);
  const clean: PersonRule = {
    ...(rule.workDays !== undefined && rule.workDays !== brief.workDays
      ? { workDays: rule.workDays }
      : {}),
    ...(restDays.length ? { restDays } : {}),
    ...(rule.relief ? { relief: true } : {}),
    ...(rule.turn !== undefined ? { turn: rule.turn } : {}),
  };
  return Object.keys(clean).length ? clean : undefined;
}

/**
 * Answers that describe a version created before 2.15, to open it in the same
 * editor. Everyone worked every day of the regime then, so the days left over
 * stay as reinforcement until the manager chooses otherwise.
 */
export function briefFromVersion(version: ModelVersion): TeamBrief {
  if (version.brief) return structuredClone(version.brief);
  const openDays = openDaysOf(version);
  const lunches = openDays
    .map((day) => shiftForWeekday(version, day).breakMinutes)
    .filter((minutes) => minutes >= 30);
  return {
    open: WEEK.map((day) => {
      if (closedOn(version, day)) return null;
      const { start, end } = shiftForWeekday(version, day);
      return { start, end };
    }),
    atOnce: WEEK.map((day) =>
      closedOn(version, day) ? 0 : (version.coverage[day] ?? 0),
    ),
    workDays: Math.max(1, Math.min(6, workDaysOf(version))),
    breakMinutes: lunches.length
      ? lunches.sort(
          (a, b) =>
            lunches.filter((value) => value === b).length -
              lunches.filter((value) => value === a).length || a - b,
        )[0]
      : DEFAULT_LUNCH,
    split: 1,
    surplus: "reinforce",
  };
}

/** Most people a day may ask for; it can be more than the team has today. */
export const MOST_PEOPLE = 30;

/** Checks the answers themselves, with messages the manager can act on. */
export function validateBrief(
  brief: TeamBrief,
  weeklyMinutes = 44 * 60,
): void {
  const openDays = WEEK.filter((day) => brief.open[day]);
  if (brief.open.length !== 7 || !openDays.length)
    throw new Error("Escolha pelo menos um dia de funcionamento.");
  for (const day of openDays) openMinutes(brief.open[day]!);
  if (
    brief.atOnce.length !== 7 ||
    brief.atOnce.some(
      (people, day) =>
        !Number.isInteger(people) ||
        people < 0 ||
        people > MOST_PEOPLE ||
        (people > 0 && !brief.open[day]),
    )
  )
    throw new Error(
      `Confira quantas pessoas cada dia precisa: de zero a ${MOST_PEOPLE}, e zero nos dias fechados.`,
    );
  if (brief.atOnce.every((people) => people === 0))
    throw new Error("Diga quantas pessoas precisam estar trabalhando.");
  if (
    !Number.isInteger(brief.workDays) ||
    brief.workDays < 1 ||
    brief.workDays > 6
  )
    throw new Error(
      "Cada pessoa precisa trabalhar de 1 a 6 dias por semana e folgar pelo menos um.",
    );
  if (
    !Number.isInteger(brief.breakMinutes) ||
    brief.breakMinutes < 0 ||
    brief.breakMinutes > 240
  )
    throw new Error("O intervalo vai de zero a 4 horas.");
  const split = splitOf(brief);
  if (split === 1)
    for (const day of openDays) {
      const problem = singleTurnProblem(brief.open[day]!, brief.breakMinutes);
      if (problem)
        throw new Error(
          `${problem} Divida o dia em turnos ou abra menos horas.`,
        );
    }
  else {
    const division = divideDay(brief, weeklyMinutes);
    for (const day of openDays) {
      const active = division.turns
        .map((turn) => turn.shifts[day])
        .filter((shift): shift is Shift => shift !== null);
      for (const shift of active) {
        const presence = shiftDuration(shift);
        if (presence > 16 * 60 || liquidMinutes(shift) > LONGEST_NET_DAY)
          throw new Error(
            "Cada turno passaria de 10 horas de trabalho no dia. Divida em mais turnos ou abra menos horas.",
          );
      }
      if (
        split === "staggered" &&
        active.length === 2 &&
        shiftDuration(active[0]) + shiftDuration(active[1]) <
          openMinutes(brief.open[day]!)
      )
        throw new Error(
          "Entradas escalonadas deixam um intervalo sem ninguém no meio do dia. Divida o dia em 2 ou 3 turnos.",
        );
    }
  }
  for (const rule of Object.values(brief.people ?? {}))
    if (
      rule.workDays !== undefined &&
      (!Number.isInteger(rule.workDays) ||
        rule.workDays < 1 ||
        rule.workDays > 6)
    )
      throw new Error("Confira os dias de trabalho de cada pessoa: de 1 a 6.");
}

/**
 * A composed version stays tied to its answers: same open days, people of
 * each day equal to the need of the turns, everybody in a turn that happens.
 * Versions without answers (before 2.15) have nothing to check.
 */
export function validateComposedVersion(
  version: Pick<
    ModelVersion,
    "brief" | "turns" | "restPlan" | "coverage" | "startingPositions"
  >,
  employeeIds: ReadonlySet<string>,
): void {
  const { brief, turns, restPlan, coverage } = version;
  if (!brief && !turns) return;
  if (!restPlan?.table)
    throw new Error("A escala montada pela necessidade perdeu suas folgas.");
  if (Boolean(turns) !== Boolean(restPlan.turnTable))
    throw new Error("Confira o turno de cada pessoa da escala.");
  if (brief) {
    if (
      WEEK.some(
        (day) => Boolean(brief.open[day]) !== restPlan.openDays.includes(day),
      )
    )
      throw new Error("Os dias de funcionamento não correspondem à escala.");
    if (Object.keys(brief.people ?? {}).some((key) => !employeeIds.has(key)))
      throw new Error("Regra própria de uma pessoa que não existe na equipe.");
  }
  if (!turns) return;
  if (
    restPlan.openDays.some(
      (day) =>
        !turns[0].shifts[day] ||
        coverage[day] !==
          turns.reduce(
            (sum, turn) => sum + (turn.shifts[day] ? turn.need[day] : 0),
            0,
          ),
    )
  )
    throw new Error("As pessoas de cada turno não correspondem às do dia.");
  restPlan.table.forEach((row, block) =>
    row.forEach((mask, position) => {
      const code = restPlan.turnTable![block][position];
      for (const day of WEEK)
        if (
          !(mask & (1 << day)) &&
          !turns[(code >> (2 * day)) & 3]?.shifts[day]
        )
          throw new Error("Há uma pessoa em um turno que não existe no dia.");
    }),
  );
}
