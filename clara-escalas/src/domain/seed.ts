import { holidayCatalog } from "./holidays";
import { defaultCoverage } from "./rotation";
import type { AppData } from "./types";
export function seedData(): AppData {
  const createdAt = "2026-11-16T11:00:00.000Z";
  const employees = ["Ana", "Bruno", "Carla", "Diego", "Elisa"].map(
    (name, position) => ({
      id: `F${position + 1}`,
      name,
      position,
      active: true,
      createdAt,
    }),
  );
  return {
    schemaVersion: 2,
    revision: 0,
    employees,
    modelVersions: [
      {
        id: "model-initial",
        mode: "M2",
        effectiveFrom: "2026-11-16",
        anchorMonday: "2026-11-16",
        startingPositions: Object.fromEntries(
          employees.map((e) => [e.id, e.position]),
        ),
        weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
        saturdayShift: { start: "08:00", end: "13:15", breakMinutes: 15 },
        coverage: defaultCoverage("M2"),
        createdAt,
      },
    ],
    events: [],
    holidays: [...holidayCatalog(2026), ...holidayCatalog(2027)],
    dismissedHolidays: [],
    publications: [],
    revisions: [],
    overrides: [],
    audit: [],
    settings: {
      companyName: "Lotérica Exemplo — Vitória da Conquista",
      timezone: "America/Bahia",
      compensationWindowWeeks: 12,
      nameStyle: "full",
      publicNote: "Em caso de dúvida, converse com a administração.",
      demo: true,
    },
  };
}
