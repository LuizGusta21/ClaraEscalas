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
/** HH:mm of a minute count, wrapping around midnight. */
export function clockOf(minutes: number): string {
  const value = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}
/** Minutes from the start of the shift to the start of its break, if positioned. */
export function breakOffset(shift: Shift): number | undefined {
  if (shift.breakStart === undefined) return undefined;
  return (timeMinutes(shift.breakStart) - timeMinutes(shift.start) + 1440) % 1440;
}
/** End of the positioned break, HH:mm. */
export function breakEnd(shift: Shift): string | undefined {
  const offset = breakOffset(shift);
  return offset === undefined
    ? undefined
    : clockOf(timeMinutes(shift.start) + offset + shift.breakMinutes);
}
/** "almoço 12:00–13:00" for a positioned break of 30 min or more, else "intervalo". */
export function breakLabel(shift: Shift): string | undefined {
  const end = breakEnd(shift);
  if (end === undefined || shift.breakMinutes <= 0) return undefined;
  return `${shift.breakMinutes >= 30 ? "almoço" : "intervalo"} ${shift.breakStart}–${end}`;
}
/**
 * Full check of a shift, including the 2.12 fields: the break starts inside
 * the shift and ends before it does; planned overtime is 1 to 120 minutes and
 * shorter than the net hours.
 */
export function validateShift(shift: Shift): number {
  const net = liquidMinutes(shift);
  if (shift.breakStart !== undefined) {
    timeMinutes(shift.breakStart);
    const offset = breakOffset(shift)!;
    if (
      shift.breakMinutes <= 0 ||
      offset <= 0 ||
      offset + shift.breakMinutes >= shiftDuration(shift)
    )
      throw new Error(
        "O almoço precisa começar depois da entrada e terminar antes da saída.",
      );
  }
  if (
    shift.overtimeMinutes !== undefined &&
    (!Number.isInteger(shift.overtimeMinutes) ||
      shift.overtimeMinutes < 1 ||
      shift.overtimeMinutes > 120 ||
      shift.overtimeMinutes >= net)
  )
    throw new Error(
      "A hora extra combinada vai de 1 minuto a 2 horas por dia (CLT, art. 59).",
    );
  if (shift.overtimeAt !== undefined && shift.overtimeMinutes === undefined)
    throw new Error("Informe quanto tempo de hora extra combinada.");
  return net;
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
