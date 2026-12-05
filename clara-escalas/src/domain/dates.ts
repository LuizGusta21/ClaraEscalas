const DAY = 86_400_000;
export const DAY_NAMES = [
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
  "Domingo",
];
export const SHORT_DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
// Date helpers run thousands of times per screen (weeks × days × people). They
// are pure, so results are memoized; only valid inputs are cached, and invalid
// ones keep throwing exactly as before. Caches are bounded and simply restart.
const CACHE_LIMIT = 50_000;
const stamps = new Map<string, number>();
const shifted = new Map<string, string>();
const mondays = new Map<string, string>();
function remember<V>(cache: Map<string, V>, key: string, value: V): V {
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, value);
  return value;
}
/** Noon UTC of a valid civil date, or undefined. */
function stampOf(value: string): number | undefined {
  const cached = stamps.get(value);
  if (cached !== undefined) return cached;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const stamp = Date.parse(`${value}T12:00:00Z`);
  if (
    !Number.isFinite(stamp) ||
    new Date(stamp).toISOString().slice(0, 10) !== value
  )
    return undefined;
  return remember(stamps, value, stamp);
}
export function isCivilDate(value: string): boolean {
  return stampOf(value) !== undefined;
}
export function civilStamp(value: string): number {
  const stamp = stampOf(value);
  if (stamp === undefined) throw new Error("Informe uma data válida.");
  return stamp;
}
export function addDays(value: string, amount: number): string {
  const key = `${value}|${amount}`;
  const cached = shifted.get(key);
  if (cached !== undefined) return cached;
  return remember(
    shifted,
    key,
    new Date(civilStamp(value) + amount * DAY).toISOString().slice(0, 10),
  );
}
export function mondayOf(value: string): string {
  const cached = mondays.get(value);
  if (cached !== undefined) return cached;
  const day = new Date(civilStamp(value)).getUTCDay();
  return remember(mondays, value, addDays(value, -((day + 6) % 7)));
}
/** Day of the week of a civil date, Monday = 0 … Sunday = 6. */
export function weekdayOf(value: string): number {
  return (new Date(civilStamp(value)).getUTCDay() + 6) % 7;
}
export function weeksBetween(anchor: string, monday: string): number {
  return Math.round((civilStamp(monday) - civilStamp(anchor)) / (DAY * 7));
}
let todayFormatter: Intl.DateTimeFormat | undefined;
/**
 * Civil date (America/Bahia, the schedule's time zone) of an instant, such as
 * a saved ISO timestamp. Never slice the ISO text: it is in UTC, so from 21:00
 * in Brazil it already shows the next day.
 */
export function civilDateOf(instant: Date | string): string {
  // Creating an Intl formatter is far slower than using one; keep a single one.
  todayFormatter ??= new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bahia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = todayFormatter.formatToParts(
    typeof instant === "string" ? new Date(instant) : instant,
  );
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function todayCivil(): string {
  return civilDateOf(new Date());
}
export function formatDate(value: string, short = false): string {
  civilStamp(value);
  const [year, month, day] = value.split("-");
  return short ? `${day}/${month}` : `${day}/${month}/${year}`;
}
export function weekRange(monday: string): string {
  return `${formatDate(monday, true)} a ${formatDate(addDays(monday, 6))}`;
}
export function positiveModulo(value: number, size: number): number {
  return ((value % size) + size) % size;
}
export function requireMonday(date: string): void {
  if (!isCivilDate(date) || mondayOf(date) !== date)
    throw new Error("A vigência precisa começar em uma segunda-feira.");
}
