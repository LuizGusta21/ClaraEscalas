/**
 * Planejar equipe and the saved schedule (CLARA 2.15). The study of that page
 * starts from what the schedule already answers (opening hours, people at the
 * same time, days and hours of each person) instead of asking again, and what
 * it finds goes back to Montar escala as a suggestion. Nothing here saves.
 */
import { addDays } from "./dates";
import { neededAt } from "./dayTurns";
import {
  clockOf,
  liquidMinutes,
  shiftDuration,
  timeMinutes,
} from "./hours";
import { legalWeeklyHoursOn, weekLaw } from "./laborLaw";
import type { BusinessSector, DemandDayEstimate } from "./planning";
import {
  closedOn,
  modelForWeek,
  openDaysOf,
  shiftForWeekday,
} from "./rotation";
import {
  defaultStaffingInput,
  validateStaffingInput,
  type StaffingInput,
  type StaffingPeriod,
} from "./staffing";
import { briefFromVersion, MOST_PEOPLE, splitOf } from "./teamBrief";
import type { AppData, ModelVersion, OpenHours, Shift } from "./types";

const DAY = 1440;
const SLOT = 30;
const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/** Shifts of a weekday in the saved schedule, one per turn that happens. */
export function shiftsOn(version: ModelVersion, weekday: number): Shift[] {
  if (closedOn(version, weekday)) return [];
  const turns = (version.turns ?? []).flatMap((turn) => {
    const shift = turn.shifts[weekday];
    return shift ? [shift] : [];
  });
  return turns.length ? turns : [shiftForWeekday(version, weekday)];
}

interface Stretch {
  /** Minutes from Monday 00:00 of a week that repeats. */
  from: number;
  to: number;
  posts: number;
}
/** People the schedule asks for along a weekday, in half hours. */
function stretchesOf(version: ModelVersion, weekday: number): Stretch[] {
  const shifts = shiftsOn(version, weekday);
  if (!shifts.length) return [];
  const turns = (version.turns ?? []).flatMap((turn) => {
    const shift = turn.shifts[weekday];
    return shift
      ? [{ label: turn.label, shift, minimum: turn.need[weekday], people: [] }]
      : [];
  });
  const need = neededAt({
    closed: false,
    shift: shifts[0],
    minimum: version.coverage[weekday] ?? 0,
    working: [],
    ...(turns.length > 1 ? { turns } : {}),
  });
  const starts = shifts.map((shift) => timeMinutes(shift.start));
  const ends = shifts.map((shift, index) => starts[index] + shiftDuration(shift));
  const from = Math.floor(Math.min(...starts) / SLOT) * SLOT;
  const to = Math.ceil(Math.max(...ends) / SLOT) * SLOT;
  const list: Stretch[] = [];
  for (let at = from; at < to; at += SLOT) {
    // Any minute of the half hour: a shop that opens at 7:15 needs it all.
    const posts = Math.max(
      ...[0, 5, 10, 15, 20, 25, 29].map((minute) => need(at + minute)),
    );
    if (!posts) continue;
    const last = list.at(-1);
    if (last && last.to === at && last.posts === posts) last.to = at + SLOT;
    else list.push({ from: at, to: at + SLOT, posts });
  }
  return list;
}

/** The opening hours and people of the saved schedule, as periods of a study. */
function periodsFromSchedule(version: ModelVersion): StaffingInput["days"] {
  const byDay = WEEK.map(() => [] as Stretch[]);
  for (const weekday of WEEK) {
    const list = stretchesOf(version, weekday);
    const allDay =
      list.length > 0 && list.at(-1)!.to - list[0].from >= DAY;
    for (const part of list) {
      // Around the clock, the night belongs to the civil day it falls on.
      const pieces =
        allDay && part.from < DAY && part.to > DAY
          ? [
              { ...part, to: DAY },
              { ...part, from: DAY },
            ]
          : [part];
      for (const piece of pieces) {
        const next = piece.from >= DAY;
        const targetDay = (weekday + (next ? 1 : 0)) % 7;
        // Never leak a 24h Saturday's post-midnight tail into a closed Sunday.
        if (next && closedOn(version, targetDay)) continue;
        const shift = next ? DAY : 0;
        byDay[targetDay].push({
          from: piece.from - shift,
          to: piece.to - shift,
          posts: piece.posts,
        });
      }
    }
  }
  return byDay.map((list, weekday) => {
    const joined: Stretch[] = [];
    for (const part of [...list].sort((a, b) => a.from - b.from)) {
      const last = joined.at(-1);
      if (last && last.to === part.from && last.posts === part.posts)
        last.to = part.to;
      else joined.push({ ...part });
    }
    return {
      weekday,
      periods: joined.map(
        ({ from, to, posts }): StaffingPeriod => ({
          start: clockOf(from),
          end: to === DAY ? "24:00" : clockOf(to),
          posts: Math.min(MOST_PEOPLE, posts),
        }),
      ),
    };
  });
}

const halves = (value: number) => Math.round(value * 2) / 2;

/**
 * The study with everything the schedule of a week already answers. What the
 * study cannot say (a day nobody is needed, too many changes in one day) falls
 * back to the usual example, so the page always opens with something to try.
 */
export function studyFromSchedule(
  data: AppData,
  monday: string,
): StaffingInput {
  const version = modelForWeek(data, monday);
  const brief = briefFromVersion(version);
  const base = defaultStaffingInput();
  const longest = WEEK.flatMap((day) => shiftsOn(version, day)).sort(
    (a, b) => liquidMinutes(b) - liquidMinutes(a),
  )[0];
  const legal = legalWeeklyHoursOn(addDays(monday, 6));
  const study: StaffingInput = {
    ...base,
    days: periodsFromSchedule(version),
    weeklyHoursPerPerson: Math.max(
      1,
      halves(Math.min(data.settings.contractWeeklyHours ?? legal, legal)),
    ),
    maxDaysPerWeek: Math.max(
      1,
      Math.min(brief.workDays, weekLaw(monday, data.settings).maxWorkDays),
    ),
    ...(longest
      ? {
          maxDailyHours: Math.max(
            1,
            Math.min(12, Math.ceil(liquidMinutes(longest) / SLOT) / 2),
          ),
          // The study only knows breaks somebody else has to cover.
          breakMinutes:
            longest.breakMinutes < SLOT
              ? 0
              : Math.min(120, Math.round(longest.breakMinutes / SLOT) * SLOT),
        }
      : {}),
  };
  try {
    validateStaffingInput(study);
    return study;
  } catch {
    return base;
  }
}

/** Same opening hours and people, whatever the other limits. */
export const sameStudyHours = (
  a: Pick<StaffingInput, "days">,
  b: Pick<StaffingInput, "days">,
): boolean => JSON.stringify(a.days) === JSON.stringify(b.days);

/**
 * A study as answers of the schedule: hours and people of each weekday. Null
 * when a day has a gap or changes the number of people along the way, which
 * the schedule answers in another way (turns with more or fewer people).
 */
export function answersFromStudy(
  study: Pick<StaffingInput, "days">,
): { open: (OpenHours | null)[]; need: number[] } | null {
  const open: (OpenHours | null)[] = WEEK.map(() => null);
  const need = WEEK.map(() => 0);
  for (const { weekday, periods } of study.days) {
    if (!periods.length) continue;
    const parts = [...periods].sort((a, b) => a.start.localeCompare(b.start));
    for (const [index, part] of parts.entries())
      if (
        part.posts !== parts[0].posts ||
        (index > 0 && parts[index - 1].end !== part.start)
      )
        return null;
    const end = parts.at(-1)!.end;
    open[weekday] = {
      start: parts[0].start,
      end: end === "24:00" ? "00:00" : end,
    };
    need[weekday] = parts[0].posts;
  }
  return open.some(Boolean) ? { open, need } : null;
}

/** A question of the "e se…?" row: what it says and the hours it gives. */
export interface StudyIdea {
  id: string;
  label: string;
  days: StaffingInput["days"];
}
const minutesOf = (clock: string) => (clock === "24:00" ? DAY : timeMinutes(clock));
/** Small changes of the study's own hours, one click each. */
export function studyIdeas(
  study: Pick<StaffingInput, "days">,
  dayName: (weekday: number) => string,
): StudyIdea[] {
  const open = study.days.filter((day) => day.periods.length);
  if (!open.length) return [];
  const usual = [...open].sort(
    (a, b) =>
      open.filter((day) => sameHours(day, b)).length -
        open.filter((day) => sameHours(day, a)).length || a.weekday - b.weekday,
  )[0];
  const change = (
    edit: (day: StaffingInput["days"][number]) => StaffingPeriod[],
  ) =>
    study.days.map((day) => ({
      ...day,
      periods: structuredClone(edit(day)),
    }));
  const ideas: StudyIdea[] = study.days
    .filter((day) => !day.periods.length)
    .slice(-2)
    .map((closed) => ({
      id: `open-${closed.weekday}`,
      label: `Abrir também ${dayName(closed.weekday)}`,
      days: change((day) =>
        day.weekday === closed.weekday ? usual.periods : day.periods,
      ),
    }));
  const allDay = open.every(
    (day) =>
      day.periods.reduce(
        (sum, period) =>
          sum +
          ((minutesOf(period.end) - minutesOf(period.start) + DAY) % DAY ||
            DAY),
        0,
      ) >= DAY,
  );
  if (
    open.every((day) => {
      const last = day.periods.at(-1)!;
      return (
        minutesOf(last.end) > minutesOf(last.start) &&
        minutesOf(last.end) <= DAY - 60
      );
    })
  )
    ideas.push({
      id: "later",
      label: "Fechar 1 hora mais tarde",
      days: change(({ periods }) =>
        periods.map((period, index) => {
          if (index < periods.length - 1) return period;
          const end = minutesOf(period.end) + 60;
          return { ...period, end: end === DAY ? "24:00" : clockOf(end) };
        }),
      ),
    });
  if (open.every((day) => day.periods.every((p) => p.posts < MOST_PEOPLE)))
    ideas.push({
      id: "more",
      label: "Ter mais 1 pessoa junto",
      days: change(({ periods }) =>
        periods.map((period) => ({ ...period, posts: period.posts + 1 })),
      ),
    });
  if (!allDay)
    ideas.push({
      id: "all-day",
      label: "Funcionar 24 horas",
      days: change(({ periods }) =>
        periods.length
          ? [
              {
                start: "00:00",
                end: "24:00",
                posts: Math.max(...periods.map((period) => period.posts)),
              },
            ]
          : [],
      ),
    });
  return ideas;
}
const sameHours = (
  a: StaffingInput["days"][number],
  b: StaffingInput["days"][number],
) => JSON.stringify(a.periods) === JSON.stringify(b.periods);

/**
 * People at the same time the recorded movement asks for. The estimate counts
 * everybody who works on the day; where the day has turns, they share it. Days
 * without records keep the need of the schedule.
 */
export function needFromMovement(
  days: readonly DemandDayEstimate[],
  version: ModelVersion,
): number[] {
  const brief = briefFromVersion(version);
  const { atOnce } = brief;
  const split = splitOf(brief);
  const measured = days.filter(
    (day) =>
      !closedOn(version, day.weekday) && day.open && day.recommendedStaff !== null,
  );
  if (!measured.length)
    throw new Error(
      "Registre movimento em pelo menos um dia de funcionamento antes de levar a estimativa para a escala.",
    );
  const need = [...atOnce];
  // Sequential turns (2 or 3) divide daily headcount across non-overlapping
  // periods; single, staggered, and half-days overlap to deliver `atOnce`.
  const divisor = (weekday: number) =>
    split === 1 || split === "staggered"
      ? 1
      : Math.max(1, shiftsOn(version, weekday).length);
  for (const day of measured)
    need[day.weekday] = Math.max(
      1,
      Math.ceil(day.recommendedStaff! / divisor(day.weekday) - 1e-9),
    );
  if (need.some((people) => people > MOST_PEOPLE))
    throw new Error(
      `A estimativa passa de ${MOST_PEOPLE} pessoas ao mesmo tempo, o limite deste aplicativo. Confira os minutos por atendimento e os registros.`,
    );
  return need;
}

/** Net hours one person gives on a usual day of the schedule. */
export function usualNetHours(version: ModelVersion): number {
  const minutes = openDaysOf(version)
    .flatMap((day) => shiftsOn(version, day).slice(0, 1))
    .map(liquidMinutes)
    .sort((a, b) => a - b);
  const middle = minutes[Math.floor(minutes.length / 2)] ?? 7 * 60;
  return Math.round(Math.min(16 * 60, middle) / 6) / 10;
}

/** The advice of Planejar equipe for each type of business of the signup. */
const SECTORS: Record<string, BusinessSector> = {
  loterica: "lottery",
  padaria: "food",
  mercado: "retail",
  restaurante: "food",
  bar: "food",
  farmacia: "retail",
  varejo: "retail",
  industria: "industry",
  rural: "dairy",
};
/** Undefined when the business was never told: then the page asks. */
export const sectorOf = (segment: string | undefined) =>
  segment ? (SECTORS[segment] ?? "other") : undefined;
