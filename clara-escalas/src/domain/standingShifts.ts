/**
 * A person's own usual hours and team name. Hours are dated and append-only:
 * the latest start on or before a date wins, so published weeks keep their
 * record even after the manager goes back to the unit's hours.
 */
import { isCivilDate, mondayOf } from "./dates";
import { liquidMinutes, shiftLabel } from "./hours";
import { audit, cloneData } from "./shared";
import type { AppData, Shift, StandingShift } from "./types";

export function standingShiftOn(
  rows: StandingShift[] | undefined,
  employeeId: string,
  date: string,
): Shift | undefined {
  let found: StandingShift | undefined;
  for (const row of rows ?? [])
    if (
      row.employeeId === employeeId &&
      row.effectiveFrom <= date &&
      (!found || row.effectiveFrom >= found.effectiveFrom)
    )
      found = row;
  return found?.shift ?? undefined;
}

export function setStandingShift(
  data: AppData,
  employeeIds: string[],
  shift: Shift | null,
  effectiveFrom: string,
): AppData {
  if (!employeeIds.length) throw new Error("Escolha quem terá este horário.");
  if (!isCivilDate(effectiveFrom) || mondayOf(effectiveFrom) !== effectiveFrom)
    throw new Error("Escolha uma segunda-feira para começar.");
  if (shift) liquidMinutes(shift);
  const next = cloneData(data);
  const rows = (next.settings.standingShifts ??= []);
  for (const employeeId of employeeIds) {
    if (!next.employees.some((employee) => employee.id === employeeId))
      throw new Error("Selecione uma pessoa da equipe.");
    rows.push({
      employeeId,
      effectiveFrom,
      shift: shift ? { ...shift } : null,
    });
  }
  const names = next.employees
    .filter((employee) => employeeIds.includes(employee.id))
    .map((employee) => employee.name)
    .join(", ");
  audit(
    next,
    "standing_shift",
    `${shift ? `Jornada própria ${shiftLabel(shift)}` : "Volta ao horário da unidade"} para ${names}.`,
    undefined,
    { employeeIds, shift, effectiveFrom },
  );
  return next;
}

/** Team names only group people on screen; they never change the schedule. */
export function setTeams(
  data: AppData,
  teams: Record<string, string>,
): AppData {
  const next = cloneData(data);
  next.employees = next.employees.map((employee) => {
    if (!Object.hasOwn(teams, employee.id)) return employee;
    const name = teams[employee.id].trim();
    if (name.length > 40)
      throw new Error("Use um nome de equipe com até 40 caracteres.");
    const rest = { ...employee };
    delete rest.team;
    return name ? { ...rest, team: name } : rest;
  });
  audit(next, "teams", "Equipes atualizadas.", undefined, teams);
  return next;
}
