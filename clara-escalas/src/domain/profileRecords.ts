import { estimateDemand } from "./planning";
import type { DemandProfile } from "./demandProfile";
import type { AppData } from "./types";

/**
 * Registered movement (Planejar equipe → Movimento) against the profile: the
 * weekday with the highest average, when every open weekday has records.
 */
export function recordsAgainstProfile(
  data: AppData,
  profile: DemandProfile,
): {
  records: number;
  busiest: number[];
  matches: boolean;
} | null {
  const planning = data.settings.planning;
  if (!planning || planning.observations.length < 7) return null;
  try {
    const estimate = estimateDemand(planning);
    const open = estimate.days.filter((day) => day.open);
    if (!open.length || open.some((day) => day.samples === 0)) return null;
    const busiest = estimate.busiestDays;
    if (!busiest.length) return null;
    return {
      records: planning.observations.length,
      busiest,
      matches: busiest.some((day) => profile.weekdays[day] === 1),
    };
  } catch {
    return null;
  }
}
