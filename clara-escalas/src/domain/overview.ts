/**
 * Visão geral (2.10): reads several teams side by side. Read-only: it never
 * writes to any team and never mixes their schedules.
 */
import { addDays } from "./dates";
import { engineIndex, getWeek, publicationStatus } from "./engine";
import { weekOvertime } from "./overtime";
import type { AppData } from "./types";

export interface TeamGap {
  date: string;
  missing: number;
}
export interface TeamOverview {
  id: string;
  name: string;
  people: number;
  /** Open days of the next four weeks. */
  openDays: number;
  /** Days with fewer people than the minimum. */
  gaps: TeamGap[];
  overtimeMinutes: number;
  weekPublished: boolean;
  /** Day shift per date (null: closed), for the next seven days. */
  shifts: Record<string, { start: string; end: string } | null>;
}
export interface CompanyGap {
  date: string;
  from: string;
  to: string;
}

const minutesOf = (time: string): number => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
const timeOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** `monday`: the Monday of the week on screen. */
export function teamOverview(
  id: string,
  data: AppData,
  monday: string,
): TeamOverview {
  const index = engineIndex(data);
  const gaps: TeamGap[] = [];
  let openDays = 0;
  let overtimeMinutes = 0;
  const shifts: TeamOverview["shifts"] = {};
  for (let week = 0; week < 4; week++) {
    const current = getWeek(data, addDays(monday, week * 7), index);
    for (const day of current.days) {
      if (week === 0)
        shifts[day.date] = day.closed
          ? null
          : { start: day.shift.start, end: day.shift.end };
      if (day.closed) continue;
      openDays++;
      if (day.working.length < day.minimum)
        gaps.push({
          date: day.date,
          missing: day.minimum - day.working.length,
        });
    }
    overtimeMinutes += Object.values(
      weekOvertime(current, data.settings),
    ).reduce((sum, person) => sum + person.overtimeMinutes, 0);
  }
  return {
    id,
    name: data.settings.companyName,
    people: data.employees.filter((person) => person.active).length,
    openDays,
    gaps,
    overtimeMinutes,
    weekPublished: publicationStatus(data, monday).published,
    shifts,
  };
}

/**
 * Hours of a day that fall between the teams' shifts: the business is open
 * (some team works before and after) but no team's shift covers them.
 * Only for days that two or more teams work.
 */
export function companyGaps(
  teams: TeamOverview[],
  monday: string,
): CompanyGap[] {
  const found: CompanyGap[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = addDays(monday, offset);
    const spans = teams
      .map((team) => team.shifts[date])
      .filter((span): span is { start: string; end: string } => Boolean(span))
      .map((span) => [minutesOf(span.start), minutesOf(span.end)] as const)
      .filter(([start, end]) => end > start)
      .sort((a, b) => a[0] - b[0]);
    if (spans.length < 2) continue;
    let reach = spans[0][1];
    for (const [start, end] of spans.slice(1)) {
      if (start > reach)
        found.push({ date, from: timeOf(reach), to: timeOf(start) });
      reach = Math.max(reach, end);
    }
  }
  return found;
}
