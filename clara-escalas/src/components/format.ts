export const dayNames = [
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
  "Domingo",
];
export const shortDays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export { MODEL_LABELS as modelNames } from "../domain/rotation";
import { restDays } from "../domain/rotation";
export const restLabel = (assignment: number | undefined) =>
  assignment === undefined
    ? "—"
    : restDays(assignment)
        .map((day) => shortDays[day])
        .join(" · ");
// Building an Intl.DateTimeFormat costs far more than formatting with one, and
// screens format hundreds of dates. Formatters and results are reused.
const formatters = new Map<string, Intl.DateTimeFormat>();
const formatted = new Map<string, string>();
export const fmt = (date: string, options?: Intl.DateTimeFormatOptions) => {
  const style = options ? JSON.stringify(options) : "";
  const key = `${style}|${date}`;
  const cached = formatted.get(key);
  if (cached !== undefined) return cached;
  let formatter = formatters.get(style);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(
      "pt-BR",
      options ?? { day: "2-digit", month: "2-digit" },
    );
    formatters.set(style, formatter);
  }
  const text = formatter.format(new Date(`${date}T12:00:00`));
  if (formatted.size >= 20_000) formatted.clear();
  formatted.set(key, text);
  return text;
};
export const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`;
/**
 * People resting on a day who are not absent. An absence (vacation, leave)
 * that falls on a rest day is shown once, as absent, never also "de folga".
 * The week keeps both lists as computed, so snapshots and fingerprints of
 * published weeks do not change.
 */
export const restingOnly = (day: {
  off: readonly string[];
  unavailable: readonly string[];
}) => day.off.filter((id) => !day.unavailable.includes(id));
