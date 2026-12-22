import { addDays, requireMonday } from "./dates";
import { getWeek, shiftOfPerson } from "./engine";
import { breakOffset, shiftDuration, timeMinutes } from "./hours";
import { validateStaffingInput, type StaffingInput } from "./staffing";
import type { AppData } from "./types";

const DAY = 1440;
const WEEK = 7 * DAY;
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Compares real, effective-dated rosters with opening hours, BEFORE unpositioned breaks.
 * Lunches with a set time (person routines, 2.12) are taken out of presence.
 * A gap is conclusive; no gap is not a certificate of sufficient coverage.
 * Unlike the hypothetical repeatable study, the preceding Sunday uses its actual roster.
 */
export function compareRosterToStaffing(
  data: AppData,
  monday: string,
  input: StaffingInput,
) {
  requireMonday(monday);
  validateStaffingInput(input);
  const required: { start: number; end: number; posts: number }[] = [];
  for (const day of input.days) {
    for (const period of day.periods) {
      const start = timeMinutes(period.start);
      let end = period.end === "24:00" ? DAY : timeMinutes(period.end);
      if (end < start) end += DAY;
      const absoluteStart = day.weekday * DAY + start;
      const absoluteEnd = day.weekday * DAY + end;
      required.push({
        start: absoluteStart,
        end: Math.min(WEEK, absoluteEnd),
        posts: period.posts,
      });
      if (absoluteEnd > WEEK)
        required.push({
          start: 0,
          end: absoluteEnd - WEEK,
          posts: period.posts,
        });
    }
  }
  const spans: { start: number; end: number; employeeId: string }[] = [];
  let breaksUnpositioned = false;
  let breaksPositioned = false;
  const firstWeek = data.modelVersions
    .map((version) => version.effectiveFrom)
    .sort()[0];
  for (const offset of [-7, 0]) {
    const date = addDays(monday, offset);
    if (date < firstWeek) continue;
    const week = getWeek(data, date);
    for (const day of week.days) {
      if (day.closed || !day.working.length) continue;
      for (const employeeId of day.working) {
        // Individual hours of the date replace the day's shift for that person.
        const shift = shiftOfPerson(day, employeeId);
        const start = (offset + day.weekday) * DAY + timeMinutes(shift.start);
        const end = start + shiftDuration(shift);
        if (end <= 0 || start >= WEEK) continue;
        const lunch = shift.breakMinutes > 0 ? breakOffset(shift) : undefined;
        if (shift.breakMinutes > 0 && lunch === undefined) breaksUnpositioned = true;
        const parts =
          lunch === undefined
            ? [[start, end]]
            : [
                [start, start + lunch],
                [start + lunch + shift.breakMinutes, end],
              ];
        if (lunch !== undefined) breaksPositioned = true;
        for (const [from, to] of parts)
          if (to > 0 && from < WEEK && to > from)
            spans.push({
              start: Math.max(0, from),
              end: Math.min(WEEK, to),
              employeeId,
            });
      }
    }
  }
  const boundaries = [
    ...new Set([
      ...Array.from({ length: 8 }, (_, i) => i * DAY),
      ...required.flatMap((span) => [span.start, span.end]),
      ...spans.flatMap((span) => [span.start, span.end]),
    ]),
  ].sort((a, b) => a - b);
  const gaps: {
    weekday: number;
    start: string;
    end: string;
    missingPosts: number;
  }[] = [];
  let uncoveredMinutes = 0;
  let peakMissingStaff = 0;
  for (let index = 0; index < boundaries.length - 1; index++) {
    const start = boundaries[index],
      end = boundaries[index + 1];
    const posts = required
      .filter((span) => span.start <= start && span.end >= end)
      .reduce((sum, span) => sum + span.posts, 0);
    if (!posts) continue;
    const available = new Set(
      spans
        .filter((span) => span.start <= start && span.end >= end)
        .map((span) => span.employeeId),
    ).size;
    const missingPosts = Math.max(0, posts - available);
    if (!missingPosts) continue;
    uncoveredMinutes += missingPosts * (end - start);
    peakMissingStaff = Math.max(peakMissingStaff, missingPosts);
    const weekday = Math.floor(start / DAY);
    const from = clock(start - weekday * DAY),
      to = clock(end - weekday * DAY);
    const previous = gaps.at(-1);
    if (
      previous?.weekday === weekday &&
      previous.end === from &&
      previous.missingPosts === missingPosts
    )
      previous.end = to;
    else gaps.push({ weekday, start: from, end: to, missingPosts });
  }
  return {
    monday,
    uncoveredPostHours: uncoveredMinutes / 60,
    peakMissingStaff,
    gaps,
    breaksUnpositioned,
    scheduledPeople: new Set(spans.map((span) => span.employeeId)).size,
    warnings: [
      "Comparação com os nomes, folgas, ausências e horários da semana selecionada. A sugestão de equipe não altera essa escala automaticamente.",
      breaksPositioned && !breaksUnpositioned
        ? "Os almoços com horário definido já saem da presença. Mesmo sem lacunas, confira funções, limites individuais e avisos da escala."
        : breaksPositioned
          ? "Os almoços com horário definido já saem da presença; os intervalos sem horário ainda contam como presença. Mesmo sem lacunas, confira pausas, funções, limites individuais e avisos da escala."
          : "A escala atual não registra a posição das pausas: esta comparação conta a presença antes dos intervalos. Mesmo sem lacunas, confira pausas, funções, limites individuais e avisos da escala.",
    ],
  };
}
