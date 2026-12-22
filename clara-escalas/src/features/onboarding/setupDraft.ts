/**
 * Everything answered in the signup, in one object (CLARA 2.15). It survives a
 * reload of the tab and becomes the input of `createWorkspace` at the end.
 */
import { mondayOf, todayCivil } from "../../domain/dates";
import { profileOfAnswer } from "../../domain/demandAnswer";
import type { ProfileLevel } from "../../domain/demandProfile";
import { ruleOfPlan } from "../../domain/planShape";
import { segmentOf } from "../../domain/segments";
import type { SetupInput } from "../../domain/setup";
import type { TeamPlan } from "../../domain/teamPlan";
import {
  briefOf,
  nameOf,
  startingAnswers,
  teamWeeklyHours,
  type ScheduleAnswers,
} from "../schedule/answers";
import {
  startingHolidays,
  type HolidayAnswers,
} from "../schedule/holidayAnswers";
import type { TeamStarter } from "./teamStarter";

export interface SeasonAnswer {
  monthParts: ProfileLevel[];
  months: ProfileLevel[];
  holidayEves: boolean;
}
export interface SetupDraft {
  step: number;
  /** Farthest step reached: the ones before it can be opened again. */
  reached: number;
  companyName: string;
  segment: string;
  answers: ScheduleAnswers;
  holidays: HolidayAnswers;
  /** Month and year, only when the manager opened that part. */
  season: SeasonAnswer | null;
  startDate: string;
  /** Parts the manager changed: a new type of business leaves them alone. */
  changed: {
    hours?: boolean;
    levels?: boolean;
    holidays?: boolean;
    /** The size or the people of the team; until then it follows the ideal. */
    people?: boolean;
  };
}

export function startingDraft(starter?: TeamStarter): SetupDraft {
  const segment = segmentOf(starter?.segment);
  const answers = startingAnswers(segment);
  const holidays = startingHolidays(segment);
  return {
    step: 0,
    reached: 0,
    companyName: starter?.companyName ?? "",
    segment: segment?.id ?? "",
    answers: starter
      ? {
          ...answers,
          open: starter.open,
          breakMinutes: starter.breakMinutes,
          split: starter.split,
          workDays: starter.workDays,
          weeklyHours: starter.weeklyHours,
          sixDays: starter.sixDays,
          sundayWeeks: starter.sundayWeeks ?? answers.sundayWeeks,
        }
      : answers,
    holidays: starter
      ? {
          scope: starter.holidayScope ?? holidays.scope,
          policy: starter.holidayPolicy ?? holidays.policy,
          added: [],
        }
      : holidays,
    season: null,
    startDate: mondayOf(todayCivil()),
    changed: starter
      ? { hours: true, holidays: Boolean(starter.holidayPolicy) }
      : {},
  };
}

/** Another type of business fills in again only what was not touched. */
export function withSegment(draft: SetupDraft, id: string): SetupDraft {
  const segment = segmentOf(id);
  const start = startingAnswers(segment);
  const { changed, answers } = draft;
  return {
    ...draft,
    segment: segment?.id ?? "",
    answers: {
      ...answers,
      ...(changed.hours
        ? {}
        : {
            open: start.open,
            split: start.split,
            turnHours: undefined,
            turnDelta: undefined,
          }),
      ...(changed.levels
        ? {}
        : {
            demand: {
              ...answers.demand,
              levels: start.demand.levels,
              scale: start.demand.scale,
            },
          }),
    },
    holidays: changed.holidays ? draft.holidays : startingHolidays(segment),
    season: null,
  };
}

const KEY = "clara.setup.draft";
const VERSION = 2;
/** Kept only in this tab, and only until the signup ends. */
export function keepDraft(draft: SetupDraft, scope: string): void {
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ version: VERSION, scope, draft }),
    );
  } catch {
    /* A reload just starts again. */
  }
}
export function keptDraft(scope: string): SetupDraft | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as {
      version: number;
      scope: string;
      draft: SetupDraft;
    } | null;
    if (saved?.version !== VERSION || saved.scope !== scope) return undefined;
    const { draft } = saved;
    // Reading it once proves the shape; anything else starts from zero.
    briefOf(draft.answers);
    return Array.isArray(draft.holidays.added) &&
      typeof draft.companyName === "string" &&
      draft.step >= 0 &&
      draft.step <= draft.reached
      ? // A start in the past would create weeks that already ended.
        {
          ...draft,
          startDate: maxDate(draft.startDate, mondayOf(todayCivil())),
        }
      : undefined;
  } catch {
    return undefined;
  }
}
const maxDate = (a: string, b: string) => (a > b ? a : b);
export function dropDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* Nothing was kept. */
  }
}

const QUIET_SEASON: SeasonAnswer = {
  monthParts: [0, 0, 0],
  months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  holidayEves: false,
};
/** The answers, ready to create the workspace with this schedule. */
export function setupInputOf(draft: SetupDraft, plan: TeamPlan): SetupInput {
  const { answers, holidays, startDate } = draft;
  const rule = ruleOfPlan(plan, startDate);
  const weeklyHours = teamWeeklyHours(answers, startDate);
  const { mode, optional, except } = holidays.policy;
  const personRoutines = answers.people.flatMap((person) =>
    person.lunch
      ? [
          {
            employeeId: person.id,
            effectiveFrom: startDate,
            lunch: { ...person.lunch },
          },
        ]
      : [],
  );
  return {
    experienceLevel: "essential",
    companyName: draft.companyName,
    names: answers.people.map(nameOf),
    mode: rule.mode,
    startDate,
    slotEmployees: answers.people.map((_, index) => index),
    weekdayShift: rule.dayShifts![0],
    saturdayShift: rule.dayShifts![5],
    rule,
    contractWeeklyHours: weeklyHours,
    employeeWeeklyHours: answers.people.map((person) => person.weeklyHours),
    holidayScope: holidays.scope,
    holidayPolicy: { mode, optional, ...(except?.length ? { except } : {}) },
    holidays: holidays.added,
    ...(answers.open[6] ? { sundayRestWeeks: answers.sundayWeeks } : {}),
    ...(draft.segment ? { businessSegment: draft.segment } : {}),
    demandProfile: profileOfAnswer(
      answers.demand,
      plan.brief,
      draft.season ?? QUIET_SEASON,
      new Date().toISOString(),
      weeklyHours * 60,
    ),
    ...(answers.sixDays ? { sixDaysAgreement: true } : {}),
    ...(personRoutines.length ? { personRoutines } : {}),
  };
}
