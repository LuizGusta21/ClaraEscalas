/**
 * Everything the manager answers about the schedule, in one object (CLARA
 * 2.15). The signup asks in steps and the settings show it all at once, but
 * both edit the same answers with the same blocks, so nothing is asked twice
 * and no screen knows a number the other one does not.
 */
import {
  answerFromNeed,
  emptyAnswer,
  needOfAnswer,
  type DemandAnswer,
  type DemandIntensity,
} from "../../domain/demandAnswer";
import { clockOf, shiftDuration, timeMinutes } from "../../domain/hours";
import {
  EC141_WORK_DAYS,
  legalWeeklyHoursOn,
  underEc141,
} from "../../domain/laborLaw";
import { LUNCH_EDGE_MINUTES, lunchFits } from "../../domain/personRoutines";
import { addDays } from "../../domain/dates";
import { MAX_TEAM } from "../../domain/rotation";
import type { ScheduleDraft } from "../../domain/scheduleDraft";
import type { Segment } from "../../domain/segments";
import { DEFAULT_SUNDAY_REST_WEEKS } from "../../domain/sundayRules";
import {
  cleanPersonRule,
  DEFAULT_LUNCH,
  divideDay,
  evenTurns,
  openMinutes,
  singleTurnProblem,
  splitOf,
  staggeredEdge,
  usualHours,
  validateBrief,
} from "../../domain/teamBrief";
import type {
  PlanContext,
  PlanOption,
  PlanOptionId,
} from "../../domain/teamPlan";
import type {
  OpenHours,
  PersonRule,
  RestRhythm,
  Shift,
  SurplusChoice,
  TeamBrief,
} from "../../domain/types";

export interface AnsweredPerson {
  id: string;
  /** What was typed; "" while the person has no name yet. */
  name: string;
  /** Own weekly limit, when it is not the team's. */
  weeklyHours?: number;
  /** Own lunch time and duration, when different from the team's. */
  lunch?: { start: string; minutes: number };
  rule?: PersonRule;
}
export interface ScheduleAnswers {
  open: (OpenHours | null)[];
  breakMinutes: number;
  split?: TeamBrief["split"];
  turnHours?: OpenHours[];
  turnDelta?: number[];
  demand: DemandAnswer;
  /** Regime of the team: work days a week. */
  workDays: number;
  /** Weekly hours of the contract; absent: the limit of the law. */
  weeklyHours?: number;
  /** The collective agreement allows six work days a week. */
  sixDays: boolean;
  people: AnsweredPerson[];
  surplus: SurplusChoice;
  variant: number;
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays?: number[];
  sundayWeeks: number;
}
export type AnswersChange = (patch: Partial<ScheduleAnswers>) => void;

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
export const openDaysIn = (open: ScheduleAnswers["open"]) =>
  WEEK.filter((day) => open[day]);

/** Hours a new day opens with: those of the usual day, or a common shop. */
const FIRST_HOURS: OpenHours = { start: "08:00", end: "18:00" };
export const hoursForNewDay = (open: ScheduleAnswers["open"]): OpenHours => ({
  ...(usualHours({ open }) ?? FIRST_HOURS),
});

/** People of the signup carry the ids createWorkspace gives them. */
export const signupPeople: Identify = (people) =>
  people.map((person, index) => ({ ...person, id: `F${index + 1}` }));
export const emptyPeople = (count: number): AnsweredPerson[] =>
  signupPeople(Array.from({ length: count }, () => ({ name: "" })));
/** The name on screen of someone who has none yet. */
export const nameOf = (person: Pick<AnsweredPerson, "name">, index: number) =>
  person.name.trim() || `Pessoa ${index + 1}`;

/** The answers a type of business starts from; all of them can be changed. */
export function startingAnswers(segment?: Segment): ScheduleAnswers {
  const open = structuredClone(
    segment?.hours ??
      WEEK.map((day) =>
        day < 5
          ? { ...FIRST_HOURS }
          : day === 5
            ? { start: "08:00", end: "12:00" }
            : null,
      ),
  );
  const alone = open.some(
    (hours) => hours && Boolean(singleTurnProblem(hours, DEFAULT_LUNCH)),
  );
  const usual = usualHours({ open });
  // Only pin split=1 when opening hours pass 10 h gross yet still legally fit
  // one shift (e.g. Restaurante 11h with 1h lunch), so splitOf does not force 2.
  const pinSingle =
    !alone && usual !== null && openMinutes(usual) > 10 * 60;
  return {
    open,
    breakMinutes: DEFAULT_LUNCH,
    ...(pinSingle ? { split: 1 as const } : {}),
    demand: emptyAnswer(segment?.weekdays),
    workDays: 5,
    sixDays: false,
    people: [],
    surplus: "exact",
    variant: 0,
    rhythm: "rotating",
    everyWeeks: 1,
    sundayWeeks: DEFAULT_SUNDAY_REST_WEEKS,
  };
}

/** Turns the manager moved only stand while they fill the same usual day. */
function usableTurnHours(
  answers: Pick<ScheduleAnswers, "open" | "split" | "turnHours">,
): OpenHours[] | undefined {
  const { turnHours } = answers;
  const usual = usualHours(answers);
  if (!turnHours || !usual) return undefined;
  return splitOf(answers) === turnHours.length &&
    turnHours[0].start === usual.start &&
    turnHours.at(-1)!.end === usual.end
    ? turnHours
    : undefined;
}
/** Hours of each turn on the usual day, for the screens. */
export function turnHoursOf(
  answers: Pick<ScheduleAnswers, "open" | "split" | "turnHours">,
): OpenHours[] {
  const usual = usualHours(answers);
  const split = splitOf(answers);
  if (!usual || split === "staggered" || split === 1) return [];
  return usableTurnHours(answers) ?? evenTurns(usual, split);
}
/** Moves the moment one turn gives place to the next, inside the day. */
export function moveTurnChange(
  answers: Pick<ScheduleAnswers, "open" | "split" | "turnHours">,
  change: number,
  at: string,
): OpenHours[] {
  const turns = turnHoursOf(answers);
  const start = timeMinutes(turns[0].start);
  const fromStart = (value: string) =>
    (timeMinutes(value) - start + 1440) % 1440;
  const edges = [
    0,
    ...turns.slice(1).map((turn) => fromStart(turn.start)),
    openMinutes({ start: turns[0].start, end: turns.at(-1)!.end }),
  ];
  // Every turn keeps at least two hours; keep the change before midnight when
  // the opening hours allow it (overnight starts at 22:00+ cross midnight).
  const low = edges[change] + 120;
  const beforeMidnight = 1440 - start - 15;
  const keepSameDay =
    edges[change + 1] <= beforeMidnight && beforeMidnight >= low;
  const high = Math.max(
    low,
    keepSameDay
      ? Math.min(edges[change + 2] - 120, beforeMidnight)
      : edges[change + 2] - 120,
  );
  edges[change + 1] = Math.max(low, Math.min(high, fromStart(at)));
  return turns.map((_, index) => ({
    start: clockOf(start + edges[index]),
    end: clockOf(start + edges[index + 1]),
  }));
}

/** The brief of these answers: the only thing the schedule is made from. */
export function briefOf(answers: ScheduleAnswers): TeamBrief {
  const split = splitOf(answers);
  const turnHours = usableTurnHours(answers);
  const turnDelta =
    typeof split === "number" &&
    split > 1 &&
    answers.turnDelta?.length === split &&
    answers.turnDelta.some((delta) => delta !== 0)
      ? answers.turnDelta
      : undefined;
  const turns = split === "staggered" ? 2 : split;
  const people: Record<string, PersonRule> = {};
  for (const person of answers.people) {
    const { turn, ...rest } = person.rule ?? {};
    const rule = cleanPersonRule(
      { ...rest, ...(turn !== undefined && turn < turns ? { turn } : {}) },
      answers,
    );
    if (rule) people[person.id] = rule;
  }
  return {
    open: answers.open,
    atOnce: needOfAnswer(answers.demand, answers.open),
    workDays: answers.workDays,
    breakMinutes: answers.breakMinutes,
    ...(answers.split !== undefined ? { split: answers.split } : {}),
    ...(turnHours ? { turnHours } : {}),
    ...(turnDelta ? { turnDelta } : {}),
    surplus: answers.surplus,
    ...(Object.keys(people).length ? { people } : {}),
    ...(answers.variant ? { variant: answers.variant } : {}),
  };
}

/**
 * Shifts a person may realistically work across their open non-rest weekdays.
 * Unpinned workers check every active turn; when split is not yet chosen and
 * staggered fits, staggered turns are included too so Step 3 never blocks a
 * lunch meant for Step 4's staggered choice.
 */
export function candidateShiftsFor(
  person: Pick<AnsweredPerson, "rule">,
  answers: ScheduleAnswers,
  teamMinutes: number,
): Shift[] {
  const open = answers.open;
  if (!usualHours({ open })) return [];
  const restDays = new Set(person.rule?.restDays ?? []);
  const workDays = openDaysIn(open).filter((day) => !restDays.has(day));
  const days = workDays.length ? workDays : openDaysIn(open);
  const probeBrief = {
    ...briefOf(answers),
    atOnce: open.map((h) => (h ? 2 : 0)),
  };
  const divisions = [divideDay(probeBrief, teamMinutes)];
  if (answers.split === undefined) {
    const edge = staggeredEdge(
      { open, breakMinutes: answers.breakMinutes, workDays: answers.workDays },
      teamMinutes,
    );
    if (edge >= 15 && edge <= 180)
      divisions.push(
        divideDay({ ...probeBrief, split: "staggered" }, teamMinutes),
      );
  }
  const seen = new Set<string>();
  const shifts: Shift[] = [];
  for (const division of divisions) {
    const turns =
      person.rule?.turn !== undefined && division.turns[person.rule.turn]
        ? [division.turns[person.rule.turn]]
        : division.turns;
    for (const turn of turns)
      for (const day of days) {
        const shift = turn.shifts[day];
        if (!shift) continue;
        const key = `${shift.start}|${shift.end}|${shift.breakMinutes}`;
        if (seen.has(key)) continue;
        seen.add(key);
        shifts.push(shift);
      }
  }
  return shifts;
}
/** What still keeps an answer from being used: a message and where it is. */
export interface AnswerProblem {
  part: "hours" | "need" | "team";
  message: string;
  /** Id of the field, when one of them has the focus. */
  field?: string;
}
const plainName = (name: string) =>
  name
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR");
export function problemIn(
  part: AnswerProblem["part"],
  answers: ScheduleAnswers,
  startDate: string,
): AnswerProblem | null {
  if (part === "hours")
    try {
      // Only the opening hours count here; the people are another answer.
      validateBrief(
        {
          ...briefOf(answers),
          atOnce: answers.open.map((hours) => (hours ? 1 : 0)),
        },
        teamWeeklyHours(answers, startDate) * 60,
      );
      return null;
    } catch (cause) {
      return { part, message: (cause as Error).message };
    }
  if (part === "need")
    return answers.demand.normal === null
      ? {
          part,
          message:
            "Toque em quantas pessoas precisam estar trabalhando ao mesmo tempo.",
          field: "setup-need",
        }
      : null;
  const names = answers.people.map((person, index) =>
    plainName(nameOf(person, index)),
  );
  const repeated = names.findIndex(
    (name, index) => names.indexOf(name) !== index,
  );
  if (repeated >= 0)
    return {
      part,
      message: `Há duas pessoas com o nome ${nameOf(answers.people[repeated], repeated)}. Use um sobrenome para diferenciar.`,
      field: `setup-name${repeated}`,
    };
  const most = maxWorkDays(answers, startDate);
  if (
    Math.max(
      answers.workDays,
      ...answers.people.map((person) => person.rule?.workDays ?? 0),
    ) > most
  )
    return {
      part,
      message:
        "Responda se o acordo coletivo da sua categoria permite 6 dias por semana.",
    };
  // Check individual lunch start times against ALL candidate shifts of each
  // person (never falsely blocking unpinned, weekend-only, or 24h workers).
  if (answers.people.some((person) => person.lunch)) {
    const teamMins = teamWeeklyHours(answers, startDate) * 60;
    for (let index = 0; index < answers.people.length; index++) {
      const person = answers.people[index];
      if (!person.lunch) continue;
      const candidates = candidateShiftsFor(person, answers, teamMins);
      const fittingLength = candidates.filter(
        (shift) =>
          shiftDuration(shift) >=
          person.lunch!.minutes + 2 * LUNCH_EDGE_MINUTES,
      );
      if (
        fittingLength.length > 0 &&
        !fittingLength.some((shift) => lunchFits(shift, person.lunch!))
      ) {
        const best = [...fittingLength].sort(
          (a, b) => shiftDuration(b) - shiftDuration(a),
        )[0];
        const who = nameOf(person, index);
        const start = timeMinutes(best.start);
        const minAt = clockOf(start + LUNCH_EDGE_MINUTES);
        const maxAt = clockOf(
          start +
            shiftDuration(best) -
            person.lunch.minutes -
            LUNCH_EDGE_MINUTES,
        );
        return {
          part,
          message: `O horário de almoço de ${who} não cabe em nenhum turno dela (ex.: entre ${minAt} e ${maxAt}).`,
        };
      }
    }
  }
  return null;
}
export const firstProblem = (answers: ScheduleAnswers, startDate: string) =>
  (["hours", "need", "team"] as const)
    .map((part) => problemIn(part, answers, startDate))
    .find((problem) => problem !== null) ?? null;

/** Most work days a week the law allows these people from a date on. */
export const maxWorkDays = (
  answers: Pick<ScheduleAnswers, "sixDays">,
  startDate: string,
): number =>
  answers.sixDays || !underEc141(addDays(startDate, 6)) ? 6 : EC141_WORK_DAYS;
export const planLimits = (answers: ScheduleAnswers, startDate: string) => ({
  maxWorkDays: maxWorkDays(answers, startDate),
  maxTeam: MAX_TEAM,
});
/** Weekly limit of the team on a date: the contract, never above the law. */
export const teamWeeklyHours = (
  answers: Pick<ScheduleAnswers, "weeklyHours">,
  startDate: string,
) => {
  const legal = legalWeeklyHoursOn(addDays(startDate, 6));
  return Math.min(answers.weeklyHours ?? legal, legal);
};

/**
 * What the plan needs besides the brief, when there is no saved data to read
 * it from (the signup). The settings use `planContextFor`.
 */
export function signupContext(
  answers: ScheduleAnswers,
  startDate: string,
): PlanContext {
  return {
    members: answers.people.map((person, index) => ({
      id: person.id,
      name: nameOf(person, index),
      ...(person.weeklyHours !== undefined
        ? { maxWeeklyHours: person.weeklyHours }
        : {}),
      ...(person.lunch ? { lunch: { ...person.lunch } } : {}),
    })),
    startDate,
    ...(answers.weeklyHours !== undefined
      ? { weeklyHours: answers.weeklyHours }
      : {}),
    rhythm: answers.rhythm,
    everyWeeks: answers.everyWeeks,
    ...(answers.weekendDays ? { weekendDays: answers.weekendDays } : {}),
    sundayWeeks: answers.open[6] ? answers.sundayWeeks : 0,
    ...(answers.demand.levels.some((level) => level !== 0)
      ? { priority: answers.demand.levels }
      : {}),
  };
}

/**
 * Something another screen suggests to try in Montar escala: a way out of a
 * shortage, by its name, or new answers (what the recorded movement asks for).
 * It is only shown there; saving is always a decision of the manager.
 */
export interface AnswerProposal {
  /** Opening hours of each weekday (Monday … Sunday); null when closed. */
  open?: (OpenHours | null)[];
  /** People at the same time on each weekday. */
  need?: number[];
  rhythm?: RestRhythm;
  everyWeeks?: number;
  /** Where it came from, in a sentence for the top of the page. */
  why: string;
}
export type ScheduleProposal = PlanOptionId | AnswerProposal;
/** A part of Montar escala another screen may point to. */
export type EditorPart = AnswerProblem["part"] | "result";
/** Opens Montar escala, at a part of it or trying something there. */
export type OpenSchedule = (
  focus?: EditorPart,
  apply?: ScheduleProposal,
) => void;
export const isProposal = (
  value: ScheduleProposal | undefined,
): value is AnswerProposal => typeof value === "object";
const needNow = (answers: ScheduleAnswers) =>
  needOfAnswer(answers.demand, answers.open);
/** The answers after a proposal; days that stay closed ask for nobody. */
export function withProposal(
  answers: ScheduleAnswers,
  { open = answers.open, need, rhythm, everyWeeks }: AnswerProposal,
): ScheduleAnswers {
  const people = need ?? (open === answers.open ? undefined : needNow(answers));
  const alone = open.some(
    (hours) => hours && Boolean(singleTurnProblem(hours, answers.breakMinutes)),
  );
  const dropSingle = answers.split === 1 && alone;
  return {
    ...answers,
    open,
    ...(dropSingle
      ? { split: undefined, turnHours: undefined, turnDelta: undefined }
      : {}),
    variant: 0,
    ...(people
      ? {
          demand: answerFromNeed(
            open.map((hours, day) => (hours ? Math.max(1, people[day]) : 0)),
            open,
            answers.demand.levels,
            answers.demand.scale,
          ),
        }
      : {}),
    ...(rhythm
      ? {
          rhythm,
          everyWeeks: everyWeeks ?? (rhythm === "hybrid" ? 2 : 1),
          weekendDays: undefined,
        }
      : {}),
  };
}

/** Gives ids to the people just added; the screens know which ones. */
export type Identify = (
  people: (Omit<AnsweredPerson, "id"> & { id?: string })[],
) => AnsweredPerson[];

/** A name nobody in the team has: "Folguista", "Folguista 2"… */
export function freeName(
  people: readonly Pick<AnsweredPerson, "name">[],
  wanted: string,
): string {
  const taken = new Set(
    people.map((person) => person.name.trim().toLocaleLowerCase("pt-BR")),
  );
  for (let count = 1; ; count++) {
    const name = count === 1 ? wanted : `${wanted} ${count}`;
    if (!taken.has(name.toLocaleLowerCase("pt-BR"))) return name;
  }
}
/** The answers after accepting one way out of a shortage. */
export function withOption(
  answers: ScheduleAnswers,
  option: PlanOption,
  identify: Identify,
): Partial<ScheduleAnswers> {
  const { brief } = option;
  const updatedPeople =
    option.added.length === 0 && brief.people
      ? answers.people.map((person) =>
          brief.people?.[person.id]
            ? { ...person, rule: structuredClone(brief.people[person.id]) }
            : person,
        )
      : answers.people;
  const people: Parameters<Identify>[0] = [...updatedPeople];
  for (const { rule } of option.added)
    people.push({
      name: freeName(people, rule?.relief ? "Folguista" : "Nova pessoa"),
      ...(rule ? { rule } : {}),
    });
  const peopleChanged =
    option.added.length > 0 || updatedPeople !== answers.people;
  return {
    variant: 0,
    workDays: brief.workDays,
    ...(brief.split !== answers.split
      ? { split: brief.split, turnHours: undefined, turnDelta: undefined }
      : {}),
    ...(option.lowered
      ? {
          demand: answerFromNeed(
            brief.atOnce,
            answers.open,
            answers.demand.levels,
            answers.demand.scale,
          ),
        }
      : {}),
    ...(peopleChanged ? { people: identify(people) } : {}),
  };
}

/** The answers behind a saved schedule, for the settings. */
export function answersOf(
  draft: ScheduleDraft,
  saved: {
    people: readonly {
      id: string;
      name: string;
      maxWeeklyHours?: number;
      lunch?: { start: string; minutes: number };
    }[];
    weeklyHours?: number;
    sixDays: boolean;
    sundayWeeks: number;
    levels?: readonly (-1 | 0 | 1)[];
    weekdayScale?: readonly DemandIntensity[];
  },
): ScheduleAnswers {
  const { brief } = draft;
  return {
    open: structuredClone(brief.open),
    breakMinutes: brief.breakMinutes,
    ...(brief.split !== undefined ? { split: brief.split } : {}),
    ...(brief.turnHours ? { turnHours: brief.turnHours } : {}),
    ...(brief.turnDelta ? { turnDelta: brief.turnDelta } : {}),
    demand: answerFromNeed(
      brief.atOnce,
      brief.open,
      saved.levels,
      saved.weekdayScale,
    ),
    workDays: brief.workDays,
    ...(saved.weeklyHours !== undefined
      ? { weeklyHours: saved.weeklyHours }
      : {}),
    sixDays: saved.sixDays,
    people: saved.people.map((person) => ({
      id: person.id,
      name: person.name,
      ...(person.maxWeeklyHours !== undefined
        ? { weeklyHours: person.maxWeeklyHours }
        : {}),
      ...(person.lunch ? { lunch: { ...person.lunch } } : {}),
      ...(brief.people?.[person.id]
        ? { rule: structuredClone(brief.people[person.id]) }
        : {}),
    })),
    surplus: brief.surplus,
    variant: brief.variant ?? 0,
    rhythm: draft.rhythm,
    everyWeeks: draft.everyWeeks,
    ...(draft.weekendDays ? { weekendDays: draft.weekendDays } : {}),
    sundayWeeks: saved.sundayWeeks,
  };
}
