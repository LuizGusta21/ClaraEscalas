/**
 * How the manager answers "how many people do you need?" (CLARA 2.15).
 *
 * It is asked once, in one place: each day sits on a familiar 1–5 demand scale
 * (1 = muito calmo, 2 = calmo, 3 = normal, 4 = cheio, 5 = muito cheio), and
 * each active level maps to how many people need to work at the same time.
 * Who needs arbitrary per-day numbers can switch to day-by-day mode. Either
 * way the result is one number per day (`TeamBrief.atOnce`), and `levels`
 * stays synced to −1/0/+1 for the movement profile.
 */
import {
  PROFILE_MAX_PEOPLE,
  startingProfile,
  type DemandProfile,
  type ProfileLevel,
} from "./demandProfile";
import { divideDay, MOST_PEOPLE, peoplePerDay } from "./teamBrief";
import type { TeamBrief } from "./types";

/** Familiar 1–5 movement intensity scale. */
export type DemandIntensity = 1 | 2 | 3 | 4 | 5;
export type DayKindOfNeed = "veryCalm" | "calm" | "normal" | "busy" | "peak";

export const INTENSITY_TO_LEVEL: Record<DemandIntensity, ProfileLevel> = {
  1: -1,
  2: -1,
  3: 0,
  4: 1,
  5: 1,
};
export const LEVEL_TO_INTENSITY: Record<ProfileLevel, DemandIntensity> = {
  [-1]: 2,
  0: 3,
  1: 4,
};
export const INTENSITY_KIND: Record<DemandIntensity, DayKindOfNeed> = {
  1: "veryCalm",
  2: "calm",
  3: "normal",
  4: "busy",
  5: "peak",
};
export const KIND_INTENSITY: Record<DayKindOfNeed, DemandIntensity> = {
  veryCalm: 1,
  calm: 2,
  normal: 3,
  busy: 4,
  peak: 5,
};
const KIND_ORDER: readonly DayKindOfNeed[] = [
  "veryCalm",
  "calm",
  "normal",
  "busy",
  "peak",
];

export interface DemandAnswer {
  /** Monday … Sunday: calmer (−1), normal (0) or busier (1), synced with `scale`. */
  levels: ProfileLevel[];
  /** Monday … Sunday on the 1–5 scale; derived from `levels` when absent. */
  scale?: DemandIntensity[];
  /** People at the same time on a level-3 (normal) day; null until answered. */
  normal: number | null;
  /** Level 1 (muito calmo); derived from `calm` when absent. */
  veryCalm?: number;
  /** Level 2 (calmo). */
  calm: number;
  /** Level 4 (cheio). */
  busy: number;
  /** Level 5 (muito cheio); derived from `busy` when absent. */
  peak?: number;
  /** One number per day, when the 1–5 levels are not enough. */
  byDay?: number[];
}

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const clamp = (value: number) =>
  Math.max(1, Math.min(MOST_PEOPLE, Math.round(value)));
type Open = TeamBrief["open"];
const openDaysIn = (open: Open) => WEEK.filter((day) => open[day]);

export const scaleOfAnswer = (
  answer: Pick<DemandAnswer, "levels" | "scale">,
): DemandIntensity[] =>
  answer.scale?.length === 7
    ? answer.scale
    : answer.levels.map((level) => LEVEL_TO_INTENSITY[level]);

export function peopleForKind(
  answer: DemandAnswer,
  kind: DayKindOfNeed,
): number {
  const normal = answer.normal ?? 1;
  switch (kind) {
    case "veryCalm":
      return answer.veryCalm ?? clamp(answer.calm - 1);
    case "calm":
      return answer.calm;
    case "normal":
      return normal;
    case "busy":
      return answer.busy;
    case "peak":
      return (
        answer.peak ??
        clamp(answer.busy + Math.max(1, answer.busy - normal))
      );
  }
}

export const emptyAnswer = (
  levels: readonly ProfileLevel[] = [0, 0, 0, 0, 0, 0, 0],
): DemandAnswer => ({
  levels: [...levels],
  scale: levels.map((level) => LEVEL_TO_INTENSITY[level]),
  normal: null,
  calm: 1,
  busy: 2,
});

/** People at the same time on each day; zero on the closed ones. */
export function needOfAnswer(answer: DemandAnswer, open: Open): number[] {
  const scale = scaleOfAnswer(answer);
  return WEEK.map((day) => {
    if (!open[day]) return 0;
    if (answer.byDay) return clamp(answer.byDay[day] || answer.normal || 1);
    if (answer.normal === null) return 0;
    return peopleForKind(answer, INTENSITY_KIND[scale[day]]);
  });
}

/**
 * One intensity level with another headcount. Levels stay monotonic
 * (`veryCalm ≤ calm ≤ normal ≤ busy ≤ peak`): neighbours follow.
 */
export function withPeople(
  answer: DemandAnswer,
  kind: DayKindOfNeed,
  value: number,
): DemandAnswer {
  const people = clamp(value);
  if (answer.normal === null) {
    const offset = KIND_INTENSITY[kind] - 3;
    const baseNormal = clamp(people - offset);
    const values: Record<DayKindOfNeed, number> = {
      veryCalm: clamp(baseNormal - 2),
      calm: clamp(baseNormal - 1),
      normal: baseNormal,
      busy: clamp(baseNormal + 1),
      peak: clamp(baseNormal + 2),
    };
    values[kind] = people;
    const order: DayKindOfNeed[] = [
      "veryCalm",
      "calm",
      "normal",
      "busy",
      "peak",
    ];
    const index = order.indexOf(kind);
    for (let i = index - 1; i >= 0; i--)
      values[order[i]] = Math.min(values[order[i]], values[order[i + 1]]);
    for (let i = index + 1; i < order.length; i++)
      values[order[i]] = Math.max(values[order[i]], values[order[i - 1]]);
    return { ...answer, ...values };
  }
  const { byDay: _byDay, ...rest } = answer;
  void _byDay;
  // Changing the normal baseline shifts every level together so re-tapping
  // (e.g. 2 → 4 or 5 → 2) never flattens busy/calm onto the same number.
  if (kind === "normal") {
    const delta = people - answer.normal;
    if (delta === 0) return rest;
    const prevCalm = answer.calm;
    const prevVeryCalm = peopleForKind(answer, "veryCalm");
    const prevBusy = answer.busy;
    const prevPeak = peopleForKind(answer, "peak");
    const calm =
      people <= 1
        ? 1
        : clamp(Math.min(people - 1, Math.max(1, prevCalm + delta)));
    const veryCalm =
      calm <= 1
        ? 1
        : clamp(Math.min(calm - 1, Math.max(1, prevVeryCalm + delta)));
    const busy = clamp(Math.max(people + 1, prevBusy + delta));
    const peak = clamp(Math.max(busy + 1, prevPeak + delta));
    return {
      ...rest,
      veryCalm,
      calm,
      normal: people,
      busy,
      peak,
    };
  }
  const counts: Record<DayKindOfNeed, number> = {
    veryCalm: peopleForKind(answer, "veryCalm"),
    calm: answer.calm,
    normal: answer.normal,
    busy: answer.busy,
    peak: peopleForKind(answer, "peak"),
  };
  counts[kind] = people;
  const index = KIND_ORDER.indexOf(kind);
  for (let i = index + 1; i < KIND_ORDER.length; i++)
    counts[KIND_ORDER[i]] = Math.max(
      counts[KIND_ORDER[i]],
      counts[KIND_ORDER[i - 1]],
    );
  for (let i = index - 1; i >= 0; i--)
    counts[KIND_ORDER[i]] = Math.min(
      counts[KIND_ORDER[i]],
      counts[KIND_ORDER[i + 1]],
    );
  return {
    ...rest,
    veryCalm: counts.veryCalm,
    calm: counts.calm,
    normal: counts.normal,
    busy: counts.busy,
    peak: counts.peak,
  };
}

/** Sets one weekday directly to a 1–5 intensity, keeping `levels` synced. */
export function setDayScale(
  answer: DemandAnswer,
  day: number,
  intensity: DemandIntensity,
): DemandAnswer {
  const nextScale = scaleOfAnswer(answer).map((value, index) =>
    index === day ? intensity : value,
  );
  return {
    ...answer,
    scale: nextScale,
    levels: nextScale.map((value) => INTENSITY_TO_LEVEL[value]),
  };
}

/** Sets all seven weekdays at once on the 1–5 scale (for quick presets). */
export function setAllScales(
  answer: DemandAnswer,
  scales: readonly DemandIntensity[],
): DemandAnswer {
  const nextScale = WEEK.map((day) => scales[day] ?? 3);
  return {
    ...answer,
    scale: nextScale,
    levels: nextScale.map((value) => INTENSITY_TO_LEVEL[value]),
  };
}

const NEXT_INTENSITY: Record<DemandIntensity, DemandIntensity> = {
  1: 2,
  2: 3,
  3: 4,
  4: 5,
  5: 1,
};
/** A tap on a day cycles through the 1–5 scale. */
export function tapDay(answer: DemandAnswer, day: number): DemandAnswer {
  const current = scaleOfAnswer(answer)[day];
  return setDayScale(answer, day, NEXT_INTENSITY[current]);
}

/** Intensity levels in use on open days, in ascending order (1 → 5). */
export const kindsInUse = (
  answer: DemandAnswer,
  open: Open,
): DayKindOfNeed[] => {
  const used = new Set(openDaysIn(open).map((day) => scaleOfAnswer(answer)[day]));
  const kinds = ([1, 2, 3, 4, 5] as const)
    .filter((intensity) => used.has(intensity))
    .map((intensity) => INTENSITY_KIND[intensity]);
  return kinds.length ? kinds : ["normal"];
};

/** The answer day by day, starting from what is already there. */
export function answerDayByDay(answer: DemandAnswer, open: Open): DemandAnswer {
  return { ...answer, byDay: needOfAnswer(answer, open) };
}

/**
 * The answer that gives these numbers, to open a saved schedule. The kinds of
 * day the manager marked are kept when they explain the numbers; otherwise up
 * to five distinct values map cleanly onto the 1–5 scale, and more than five
 * open day-by-day mode.
 */
export function answerFromNeed(
  atOnce: readonly number[],
  open: Open,
  marked?: readonly ProfileLevel[],
  savedScale?: readonly DemandIntensity[],
): DemandAnswer {
  const days = openDaysIn(open);
  const values = days.map((day) => atOnce[day]);
  // If a saved 1–5 scale explains the exact headcounts cleanly, restore it
  // losslessly so levels 1 (muito calmo) and 5 (muito cheio) never collapse.
  if (savedScale?.length === 7 && days.length > 0) {
    const byIntensity = new Map<DemandIntensity, Set<number>>();
    for (const day of days) {
      const intensity = savedScale[day];
      const set = byIntensity.get(intensity) ?? new Set<number>();
      set.add(atOnce[day]);
      byIntensity.set(intensity, set);
    }
    const clean = [...byIntensity.values()].every((set) => set.size === 1);
    if (clean) {
      const present = ([1, 2, 3, 4, 5] as const)
        .filter((intensity) => byIntensity.has(intensity))
        .map((intensity) => ({
          intensity,
          people: [...byIntensity.get(intensity)!][0],
        }));
      const monotonic = present.every(
        (entry, index) => index === 0 || entry.people >= present[index - 1].people,
      );
      if (monotonic && present.length > 0) {
        const known = new Map(
          present.map((entry) => [entry.intensity, entry.people]),
        );
        // Fill missing intensities strictly inside [prevKnown, nextKnown] so
        // monotonicity holds for any subset (e.g. only 1 & 5, or all 5s).
        const resolved: Record<DemandIntensity, number> = {
          1: 1,
          2: 1,
          3: 1,
          4: 1,
          5: 1,
        };
        const slots: readonly DemandIntensity[] = [1, 2, 3, 4, 5];
        for (const slot of slots) {
          if (known.has(slot)) {
            resolved[slot] = known.get(slot)!;
            continue;
          }
          const lower = [...present]
            .reverse()
            .find((entry) => entry.intensity < slot);
          const upper = present.find((entry) => entry.intensity > slot);
          if (lower && upper) {
            const guess = lower.people + (slot - lower.intensity);
            resolved[slot] = clamp(
              Math.max(lower.people, Math.min(upper.people, guess)),
            );
          } else if (lower) {
            resolved[slot] = clamp(lower.people + (slot - lower.intensity));
          } else if (upper) {
            resolved[slot] = clamp(
              Math.min(upper.people, upper.people - (upper.intensity - slot)),
            );
          }
        }
        const scale = WEEK.map((day): DemandIntensity =>
          open[day] ? savedScale[day] : 3,
        );
        return {
          levels: scale.map((intensity) => INTENSITY_TO_LEVEL[intensity]),
          scale,
          veryCalm: resolved[1],
          calm: resolved[2],
          normal: resolved[3],
          busy: resolved[4],
          peak: resolved[5],
        };
      }
    }
  }
  const people = (level: ProfileLevel, levels: readonly ProfileLevel[]) => [
    ...new Set(
      days.filter((day) => levels[day] === level).map((day) => atOnce[day]),
    ),
  ];
  const read = (levels: ProfileLevel[]): DemandAnswer | null => {
    const kinds = ([-1, 0, 1] as const).map((level) => people(level, levels));
    if (kinds.some((numbers) => numbers.length > 1)) return null;
    const [calm, normal, busy] = kinds.map((numbers) => numbers[0]);
    const usual = normal ?? busy ?? calm;
    if (usual === undefined) return null;
    const resolvedNormal =
      normal ?? (calm !== undefined && busy !== undefined ? calm : usual);
    const resolvedCalm = calm ?? clamp(usual - 1);
    const resolvedBusy = busy ?? clamp(usual + 1);
    const answer: DemandAnswer = {
      levels,
      scale: levels.map((level) => LEVEL_TO_INTENSITY[level]),
      normal: resolvedNormal,
      veryCalm: clamp(resolvedCalm - 1),
      calm: resolvedCalm,
      busy: resolvedBusy,
      peak: clamp(resolvedBusy + Math.max(1, resolvedBusy - resolvedNormal)),
    };
    return answer.calm <= answer.normal! && answer.normal! <= answer.busy
      ? answer
      : null;
  };
  const kept =
    marked &&
    read(marked.map((level, day): ProfileLevel => (open[day] ? level : 0)));
  if (kept) return kept;
  const distinct = [...new Set(values)].sort((a, b) => a - b);
  const count = (value: number) =>
    values.filter((entry) => entry === value).length;
  const normal =
    distinct.length === 3
      ? distinct[1]
      : [...distinct].sort((a, b) => count(b) - count(a) || a - b)[0];
  const levels = WEEK.map((day): ProfileLevel =>
    !open[day] || atOnce[day] === normal ? 0 : atOnce[day] < normal ? -1 : 1,
  );
  const inferred = read(levels);
  if (inferred) return inferred;
  // Up to 5 distinct values map onto the 1–5 scale cleanly.
  if (distinct.length >= 4 && distinct.length <= 5) {
    const slots: DemandIntensity[] =
      distinct.length === 4 ? [2, 3, 4, 5] : [1, 2, 3, 4, 5];
    const byValue = new Map(
      distinct.map((value, index) => [value, slots[index]]),
    );
    const scale = WEEK.map((day): DemandIntensity =>
      open[day] ? (byValue.get(atOnce[day]) ?? 3) : 3,
    );
    const at = (intensity: DemandIntensity, fallback: number) =>
      distinct[slots.indexOf(intensity)] ?? fallback;
    const n = at(3, distinct[1]);
    const c = at(2, distinct[0]);
    const b = at(4, distinct.at(-2) ?? n);
    const p = at(5, distinct.at(-1) ?? b);
    const vc = at(1, clamp(c - 1));
    return {
      levels: scale.map((value) => INTENSITY_TO_LEVEL[value]),
      scale,
      veryCalm: vc,
      calm: c,
      normal: n,
      busy: b,
      peak: p,
    };
  }
  return {
    levels,
    scale: levels.map((level) => LEVEL_TO_INTENSITY[level]),
    normal: normal ?? 1,
    calm: distinct[0] ?? 1,
    busy: distinct.at(-1) ?? 1,
    byDay: WEEK.map((day) => (open[day] ? atOnce[day] : 0)),
  };
}

/**
 * The movement profile of these answers, for the suggestions. Its counts are
 * people a day, so with more than one turn they add up; the months and the
 * parts of the month stay as they were answered before.
 */
export function profileOfAnswer(
  answer: DemandAnswer,
  brief: TeamBrief,
  previous: Pick<DemandProfile, "monthParts" | "months" | "holidayEves"> & {
    note?: string;
  },
  updatedAt: string,
  weeklyMinutes?: number,
): DemandProfile {
  const openDays = openDaysIn(brief.open);
  const { turns, commonDays } = divideDay(brief, weeklyMinutes);
  const usual =
    openDays.find((day) => !commonDays.includes(day)) ?? openDays[0];
  const perDay = (people: number) =>
    Math.min(
      PROFILE_MAX_PEOPLE,
      Math.max(
        1,
        peoplePerDay(
          divideDay(
            {
              ...brief,
              atOnce: brief.open.map((hours) => (hours ? people : 0)),
            },
            weeklyMinutes,
          ).turns,
        )[usual],
      ),
    );
  const base = {
    monthParts: [...previous.monthParts],
    months: [...previous.months],
    holidayEves: previous.holidayEves,
    ...(previous.note ? { note: previous.note } : {}),
    updatedAt,
  };
  const weekdayScale = scaleOfAnswer(answer).map(
    (intensity, day): DemandIntensity => (brief.open[day] ? intensity : 3),
  );
  if (answer.byDay || answer.normal === null)
    return {
      ...startingProfile(peoplePerDay(turns), openDays, updatedAt),
      ...base,
    };
  const openScales = openDays.map((day) => weekdayScale[day]);
  const calmBase =
    !openScales.includes(2) && openScales.includes(1)
      ? peopleForKind(answer, "veryCalm")
      : answer.calm;
  const busyBase =
    !openScales.includes(4) && openScales.includes(5)
      ? peopleForKind(answer, "peak")
      : answer.busy;
  return {
    weekdays: answer.levels.map((level, day): ProfileLevel =>
      brief.open[day] ? level : 0,
    ),
    weekdayScale,
    calmPeople: perDay(calmBase),
    normalPeople: perDay(answer.normal),
    busyPeople: perDay(busyBase),
    ...base,
  };
}
