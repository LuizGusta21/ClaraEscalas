/**
 * Test helper (not app code): a workspace after months of real use, built with
 * the same domain functions the interface calls. Each week gets a swap, one or
 * two absences, one-off hours, an extra call and a publication; every fifth
 * week is revised and published again. Used by unit and browser tests to keep
 * long histories fast and correct.
 */
import {
  addDays,
  applyAbsence,
  applyExtraDuties,
  applyShiftChange,
  applySwap,
  getHolidays,
  getLiveWeek,
  mondayOf,
  previewAbsence,
  previewExtraDuties,
  previewShiftChange,
  previewSwap,
  publishWeek,
  saveHoliday,
  startRevision,
  todayCivil,
} from "../domain";
import { createWorkspace } from "../domain/setup";
import type { AbsenceInput, AppData } from "../domain/types";

export interface HeavyOptions {
  people?: number;
  weeks?: number;
  /** First Monday; by default the history ends in the current week. */
  start?: string;
}
const OVERRIDE = "Cobertura autorizada no teste de histórico longo";

export function heavyWorkspace(options: HeavyOptions = {}): AppData {
  const people = options.people ?? 30;
  const weeks = options.weeks ?? 52;
  const start =
    options.start ?? addDays(mondayOf(todayCivil()), -7 * (weeks - 1));
  const names = Array.from(
    { length: people },
    (_, index) => `Pessoa ${String(index + 1).padStart(2, "0")}`,
  );
  let data = createWorkspace({
    companyName: "Histórico longo",
    names,
    mode: "6X1",
    startDate: start,
    slotEmployees: names.map((_, index) => index),
    weekdayShift: { start: "08:00", end: "16:20", breakMinutes: 60 },
    saturdayShift: { start: "08:00", end: "13:00", breakMinutes: 15 },
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "rotating", everyWeeks: 1 },
    holidayScope: "vitoria-da-conquista",
    contractWeeklyHours: 44,
  });
  data.settings.setupCompletedAt = new Date().toISOString();
  // Holidays confirmed as open days, so every week can be published.
  const firstYear = Number(start.slice(0, 4));
  for (let year = firstYear; year <= firstYear + 2; year++)
    for (const holiday of getHolidays(data, year))
      data = saveHoliday(data, {
        ...holiday,
        operation: "open",
        verification: "confirmed",
      });
  for (let week = 0; week < weeks; week++) {
    const monday = addDays(start, week * 7);
    const current = getLiveWeek(data, monday);
    const ids = current.employees.map((employee) => employee.id);
    const a = ids[week % ids.length];
    const b = ids.find(
      (id) => id !== a && current.assignments[id] !== current.assignments[a],
    );
    if (b) {
      const preview = previewSwap(data, { monday, employeeA: a, employeeB: b });
      if (!preview.blocked)
        data = applySwap(data, preview, {
          compensate: true,
          acceptPending: true,
          overrideReason: OVERRIDE,
        });
    }
    const absences: AbsenceInput[] = [
      {
        employeeId: ids[(week * 3 + 1) % ids.length],
        start: addDays(monday, 2),
        end: addDays(monday, 2),
        category: "Falta",
        privateNote: "Nota privada do gestor",
      },
      ...(week % 6 === 0
        ? [
            {
              employeeId: ids[(week * 5 + 2) % ids.length],
              start: monday,
              end: addDays(monday, 11),
              category: "Férias" as const,
            },
          ]
        : []),
    ];
    for (const input of absences) {
      const preview = previewAbsence(data, input);
      if (!preview.blocked) data = applyAbsence(data, preview, OVERRIDE);
    }
    for (const input of [
      {
        date: addDays(monday, 4),
        shift: { start: "09:00", end: "17:20", breakMinutes: 60 },
      },
      {
        date: addDays(monday, 1),
        employeeId: ids[(week * 7 + 4) % ids.length],
        shift: { start: "10:00", end: "15:00", breakMinutes: 15 },
      },
    ]) {
      const preview = previewShiftChange(data, input);
      if (!preview.blocked) data = applyShiftChange(data, preview);
    }
    const saturday = getLiveWeek(data, monday).days[5];
    if (saturday.off[0]) {
      const preview = previewExtraDuties(data, [
        { date: saturday.date, employeeId: saturday.off[0] },
      ]);
      if (!preview.blocked)
        data = applyExtraDuties(data, preview, {
          acknowledgeWarnings: true,
          overrideReason: OVERRIDE,
        });
    }
    data = publishWeek(data, monday, new Date().toISOString());
    if (week % 5 === 4) {
      data = startRevision(data, monday);
      const preview = previewShiftChange(data, {
        date: addDays(monday, 3),
        shift: { start: "07:30", end: "15:50", breakMinutes: 60 },
      });
      if (!preview.blocked) data = applyShiftChange(data, preview);
      data = publishWeek(data, monday, new Date().toISOString());
    }
  }
  return data;
}
