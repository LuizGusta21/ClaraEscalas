import { addDays, civilStamp, isCivilDate, weekdayOf } from "./dates";
import { SHORT_DAYS } from "./dates";
import type { Holiday } from "./types";

/**
 * How busy the business usually is, as the manager describes it in a short
 * questionnaire: which weekdays, parts of the month and months of the year are
 * busier or calmer, and how many people each kind of day asks for.
 *
 * It is a perception, not measured data. Screens present it as "pelo que você
 * contou" and never mix it with registered movement (settings.planning).
 * Every value is a plain level, so the profile is quick to answer and easy to
 * check; the arithmetic below stays small and explainable.
 */

/** -1: calmer than usual · 0: usual · 1: busier than usual. */
export type ProfileLevel = -1 | 0 | 1;
/** 1–5 movement intensity scale, kept alongside the 3-level profile. */
export type WeekdayIntensity = 1 | 2 | 3 | 4 | 5;
export type DayKind = "calm" | "normal" | "busy" | "peak";

export interface DemandProfile {
  /** Monday … Sunday. */
  weekdays: ProfileLevel[];
  /** Optional 1–5 intensity scale (Monday … Sunday) to restore levels 1 & 5 losslessly. */
  weekdayScale?: WeekdayIntensity[];
  /** Days 1–10, 11–20 and 21 to the last day of the month. */
  monthParts: ProfileLevel[];
  /** January … December. */
  months: ProfileLevel[];
  /** The day before a holiday is usually busier. */
  holidayEves: boolean;
  /** People a calm, a normal and a busy day ask for (calm ≤ normal ≤ busy). */
  calmPeople: number;
  normalPeople: number;
  busyPeople: number;
  /** Free note for the manager only (never in team reports). */
  note?: string;
  updatedAt: string;
}

export const PROFILE_MAX_PEOPLE = 30;
export const PROFILE_NOTE_LIMIT = 500;

export const MONTH_PARTS = [
  { label: "Começo do mês", range: "dias 1 a 10", short: "começo" },
  { label: "Meio do mês", range: "dias 11 a 20", short: "meio" },
  { label: "Fim do mês", range: "dia 21 ao último", short: "fim" },
] as const;
export const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
export const MONTH_SHORT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];
export const DAY_KIND_LABELS: Record<DayKind, string> = {
  calm: "calmo",
  normal: "normal",
  busy: "cheio",
  peak: "pico",
};
const WEEKDAY_WORDS = [
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
  "domingo",
];

const isLevel = (value: unknown): value is ProfileLevel =>
  value === -1 || value === 0 || value === 1;
function levels(value: unknown, length: number): boolean {
  return (
    Array.isArray(value) && value.length === length && value.every(isLevel)
  );
}
function people(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= PROFILE_MAX_PEOPLE
  );
}

export function validateDemandProfile(
  profile: DemandProfile | undefined,
): void {
  if (profile === undefined) return;
  if (!profile || typeof profile !== "object")
    throw new Error("Responda às perguntas do movimento novamente.");
  if (
    !levels(profile.weekdays, 7) ||
    !levels(profile.monthParts, 3) ||
    !levels(profile.months, 12)
  )
    throw new Error(
      "Marque cada dia, época do mês e mês como mais calmo, normal ou mais cheio.",
    );
  if (
    profile.weekdayScale !== undefined &&
    (!Array.isArray(profile.weekdayScale) ||
      profile.weekdayScale.length !== 7 ||
      profile.weekdayScale.some(
        (value) => !Number.isInteger(value) || value < 1 || value > 5,
      ))
  )
    throw new Error("A escala de movimento da semana vai de 1 a 5.");
  if (typeof profile.holidayEves !== "boolean")
    throw new Error("Diga se a véspera de feriado costuma ser mais cheia.");
  if (
    !people(profile.calmPeople) ||
    !people(profile.normalPeople) ||
    !people(profile.busyPeople)
  )
    throw new Error(
      `Informe de 1 a ${PROFILE_MAX_PEOPLE} pessoas para cada tipo de dia.`,
    );
  if (
    profile.calmPeople > profile.normalPeople ||
    profile.normalPeople > profile.busyPeople
  )
    throw new Error(
      "Um dia calmo pede no máximo a gente de um dia normal, e um dia cheio pede pelo menos essa quantidade.",
    );
  if (
    profile.note !== undefined &&
    (typeof profile.note !== "string" ||
      profile.note.length > PROFILE_NOTE_LIMIT)
  )
    throw new Error(
      `Use uma anotação de até ${PROFILE_NOTE_LIMIT} caracteres.`,
    );
  if (
    typeof profile.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(profile.updatedAt))
  )
    throw new Error("Data do perfil de movimento inválida.");
}

/**
 * Starting answers read from the minimums already saved: the people counts
 * come from the lowest, middle and highest open day, and each open weekday
 * starts as the busiest kind whose count fits its minimum. Answering nothing
 * therefore never asks for more people than the rules already do. Parts of
 * the month and months start as usual. Only a starting point that the
 * manager confirms or changes.
 */
export function startingProfile(
  coverage: readonly number[],
  openDays: readonly number[],
  updatedAt: string,
): DemandProfile {
  const minimum = (day: number) =>
    Math.max(1, Math.min(PROFILE_MAX_PEOPLE, coverage[day] ?? 1));
  const values = openDays.map(minimum).sort((a, b) => a - b);
  const calm = values[0] ?? 1;
  const normal = values[Math.floor((values.length - 1) / 2)] ?? calm;
  const highest = values.at(-1) ?? normal;
  const busy = Math.min(
    PROFILE_MAX_PEOPLE,
    highest > normal ? highest : normal + 1,
  );
  const normalPeople = Math.max(calm, normal);
  const busyPeople = Math.max(normal, busy);
  return {
    weekdays: Array.from({ length: 7 }, (_, day): ProfileLevel => {
      if (!openDays.includes(day)) return 0;
      const value = minimum(day);
      return value >= busyPeople ? 1 : value >= normalPeople ? 0 : -1;
    }),
    monthParts: [0, 0, 0],
    months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    holidayEves: false,
    calmPeople: calm,
    normalPeople,
    busyPeople,
    updatedAt,
  };
}

/** 0: days 1–10 · 1: days 11–20 · 2: day 21 to the end of the month. */
export function monthPartOf(date: string): 0 | 1 | 2 {
  civilStamp(date);
  const day = Number(date.slice(8, 10));
  return day <= 10 ? 0 : day <= 20 ? 1 : 2;
}

/**
 * Dates whose next day is a holiday. Closed holidays count too: the day
 * before a closed day is often the busiest of the week.
 */
export function holidayEveDates(holidays: readonly Holiday[]): Set<string> {
  const dates = new Set(holidays.map((holiday) => holiday.date));
  const eves = new Set<string>();
  for (const date of dates) {
    if (!isCivilDate(date)) continue;
    const eve = addDays(date, -1);
    if (!dates.has(eve)) eves.add(eve);
  }
  return eves;
}

/**
 * Busy score of a date: the sum of its weekday, part of the month, month and
 * holiday-eve levels. Kinds cap the sum, so a busy weekday in a busy month is
 * a peak, but nothing grows without limit and nothing falls below a calm day.
 */
export function dayScore(
  profile: DemandProfile,
  date: string,
  eve = false,
): number {
  const month = Number(date.slice(5, 7)) - 1;
  return (
    profile.weekdays[weekdayOf(date)] +
    profile.monthParts[monthPartOf(date)] +
    profile.months[month] +
    (eve && profile.holidayEves ? 1 : 0)
  );
}
export const kindOfScore = (score: number): DayKind =>
  score <= -1 ? "calm" : score === 0 ? "normal" : score === 1 ? "busy" : "peak";
export function dayKind(
  profile: DemandProfile,
  date: string,
  eve = false,
): DayKind {
  return kindOfScore(dayScore(profile, date, eve));
}

/** A peak is one busy step above a busy day: busy + (busy − normal). */
export function peakPeople(profile: DemandProfile): number {
  return Math.min(
    PROFILE_MAX_PEOPLE * 2,
    profile.busyPeople + Math.max(0, profile.busyPeople - profile.normalPeople),
  );
}
export function peopleFor(profile: DemandProfile, kind: DayKind): number {
  return kind === "calm"
    ? profile.calmPeople
    : kind === "normal"
      ? profile.normalPeople
      : kind === "busy"
        ? profile.busyPeople
        : peakPeople(profile);
}
/** People a date asks for, by the profile. */
export function needOn(
  profile: DemandProfile,
  date: string,
  eve = false,
): number {
  return peopleFor(profile, dayKind(profile, date, eve));
}
/** Kind of a weekday in a usual week: only the weekday level counts. */
export function weekdayKind(profile: DemandProfile, weekday: number): DayKind {
  return kindOfScore(profile.weekdays[weekday]);
}
export function weekdayNeed(profile: DemandProfile, weekday: number): number {
  return peopleFor(profile, weekdayKind(profile, weekday));
}

/** True when at least one answer differs from "normal". */
export function profileHasShape(profile: DemandProfile): boolean {
  return (
    [...profile.weekdays, ...profile.monthParts, ...profile.months].some(
      (level) => level !== 0,
    ) || profile.holidayEves
  );
}

function list(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
}
const capitalize = (text: string) =>
  text ? text[0].toUpperCase() + text.slice(1) : text;

/**
 * Plain sentences that describe the profile, in the manager's own terms.
 * Closed weekdays are left out.
 */
export function profileFacts(
  profile: DemandProfile,
  openDays: readonly number[],
): string[] {
  const facts: string[] = [];
  const days = (level: ProfileLevel) =>
    openDays
      .filter((day) => profile.weekdays[day] === level)
      .map((day) => WEEKDAY_WORDS[day]);
  const busyDays = days(1);
  const calmDays = days(-1);
  if (busyDays.length)
    facts.push(
      `${capitalize(list(busyDays))} ${busyDays.length === 1 ? "é o dia mais cheio" : "são os dias mais cheios"} da semana.`,
    );
  if (calmDays.length)
    facts.push(
      `${capitalize(list(calmDays))} ${calmDays.length === 1 ? "é o dia mais calmo" : "são os dias mais calmos"}.`,
    );
  const parts = (level: ProfileLevel) =>
    MONTH_PARTS.filter((_, index) => profile.monthParts[index] === level).map(
      (part) => part.short,
    );
  const busyParts = parts(1);
  const calmParts = parts(-1);
  if (busyParts.length)
    facts.push(
      `${capitalize(list(busyParts))} do mês ${busyParts.length === 1 ? "é mais cheio" : "são mais cheios"}.`,
    );
  if (calmParts.length)
    facts.push(
      `${capitalize(list(calmParts))} do mês ${calmParts.length === 1 ? "é mais calmo" : "são mais calmos"}.`,
    );
  const months = (level: ProfileLevel) =>
    MONTH_NAMES.filter((_, index) => profile.months[index] === level);
  const busyMonths = months(1);
  const calmMonths = months(-1);
  if (busyMonths.length)
    facts.push(
      `${capitalize(list(busyMonths))}: ${busyMonths.length === 1 ? "mês mais cheio" : "meses mais cheios"}.`,
    );
  if (calmMonths.length)
    facts.push(
      `${capitalize(list(calmMonths))}: ${calmMonths.length === 1 ? "mês mais calmo" : "meses mais calmos"}.`,
    );
  if (profile.holidayEves)
    facts.push("Véspera de feriado costuma ser mais cheia.");
  if (!facts.length)
    facts.push("O movimento é parecido em todos os dias, meses e épocas.");
  return facts;
}

/** Short weekday list ("Seg, Sex"), used in compact labels. */
export function shortDayList(days: readonly number[]): string {
  return days.map((day) => SHORT_DAYS[day]).join(", ");
}
