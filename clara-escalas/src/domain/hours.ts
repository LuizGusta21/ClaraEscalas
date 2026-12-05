import type { Shift } from "./types";
// At most 1,440 valid clock values exist, so the memo stays small. Invalid
// values are never cached and keep throwing.
const clockMinutes = new Map<string, number>();
export function timeMinutes(value: string): number {
  const cached = clockMinutes.get(value);
  if (cached !== undefined) return cached;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw new Error("Informe um horário válido (HH:mm).");
  const [hours, minutes] = value.split(":").map(Number);
  const total = hours * 60 + minutes;
  clockMinutes.set(value, total);
  return total;
}
export function liquidMinutes(shift: Shift): number {
  const duration = shiftDuration(shift);
  if (
    !Number.isInteger(shift.breakMinutes) ||
    shift.breakMinutes < 0 ||
    duration <= 0 ||
    shift.breakMinutes >= duration ||
    duration > 16 * 60
  ) {
    throw new Error(
      "Confira os horários: use uma jornada de até 16 horas, com entrada e saída diferentes e intervalo menor que a duração. Saída antes da entrada indica o dia seguinte.",
    );
  }
  return duration - shift.breakMinutes;
}
export function endsNextDay(shift: Shift): boolean {
  return timeMinutes(shift.end) < timeMinutes(shift.start);
}
export function shiftDuration(shift: Shift): number {
  const difference = timeMinutes(shift.end) - timeMinutes(shift.start);
  return difference < 0 ? difference + 1440 : difference;
}
export function shiftEnd(shift: Shift): string {
  return `${shift.end}${endsNextDay(shift) ? " (+1 dia)" : ""}`;
}
export function shiftLabel(shift: Shift): string {
  return `${shift.start} – ${shiftEnd(shift)}`;
}
export function validateWeeklyHours(value: number | undefined): void {
  if (
    value !== undefined &&
    (!Number.isFinite(value) || value <= 0 || value > 168)
  )
    throw new Error(
      "Informe uma carga contratual maior que zero e até 168 horas.",
    );
}
export function formatHours(minutes: number): string {
  const hours = Math.floor(minutes / 60),
    remaining = minutes % 60;
  return remaining
    ? `${hours}h${String(remaining).padStart(2, "0")}`
    : `${hours}h`;
}
