/**
 * What another team of the same company starts from (CLARA 2.15): opening
 * hours, lunch, weekly hours and holidays are usually the same, so the signup
 * of the second team brings them filled in and only asks what is really new.
 */
import { modelForWeek } from "../../domain/rotation";
import { mondayOf, todayCivil } from "../../domain/dates";
import { briefFromVersion } from "../../domain/teamBrief";
import type { AppData, HolidayPolicy, HolidayScope } from "../../domain/types";
import type { OpenHours, TeamBrief } from "../../domain/types";

export interface TeamStarter {
  companyName: string;
  segment?: string;
  open: (OpenHours | null)[];
  breakMinutes: number;
  split?: TeamBrief["split"];
  workDays: number;
  weeklyHours?: number;
  sixDays: boolean;
  sundayWeeks?: number;
  holidayScope?: HolidayScope;
  holidayPolicy?: HolidayPolicy;
}
const KEY = "clara.team.start";

export function rememberTeam(data: AppData): void {
  try {
    const { settings } = data;
    const brief = briefFromVersion(modelForWeek(data, mondayOf(todayCivil())));
    const starter: TeamStarter = {
      companyName: settings.companyName,
      segment: settings.businessSegment,
      open: brief.open,
      breakMinutes: brief.breakMinutes,
      split: brief.split,
      workDays: brief.workDays,
      weeklyHours: settings.contractWeeklyHours,
      sixDays: Boolean(settings.laborAgreement?.sixDays),
      sundayWeeks: settings.sundayRestWeeks,
      holidayScope: settings.holidayScope,
      holidayPolicy: settings.holidayPolicy,
    };
    sessionStorage.setItem(KEY, JSON.stringify(starter));
  } catch {
    /* The new team just starts from zero. */
  }
}
export function rememberedTeam(): TeamStarter | undefined {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(KEY) ?? "null",
    ) as TeamStarter | null;
    return saved && Array.isArray(saved.open) && saved.open.length === 7
      ? saved
      : undefined;
  } catch {
    return undefined;
  }
}
