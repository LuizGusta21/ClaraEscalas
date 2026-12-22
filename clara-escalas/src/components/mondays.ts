import { addDays, mondayOf, todayCivil } from "../domain/dates";

/** The next `count` Mondays after today (optionally this week's first). */
export function upcomingMondays(count = 8, includeCurrent = false): string[] {
  const current = mondayOf(todayCivil());
  const first = includeCurrent ? current : addDays(current, 7);
  return Array.from({ length: count }, (_, index) => addDays(first, index * 7));
}
