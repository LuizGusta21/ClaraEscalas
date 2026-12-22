/**
 * Equivalence proof for the 2.12 engine changes (person routines, planned
 * overtime and lunch times). The hashes in fixtures/engine-2.11-golden.json
 * were written by the 2.11 engine, before any change, for bases without the
 * new fields. The current engine must produce exactly the same weeks,
 * fingerprints and overtime for them.
 *
 * Regenerate only on purpose (for example after an intended change of the
 * engine output), with CLARA_WRITE_GOLDEN=1, and record why in VALIDACAO.md.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import { addDays } from "../domain/dates";
import { fingerprint, getWeek } from "../domain/engine";
import { weekOvertime } from "../domain/overtime";
import { seedData } from "../domain/seed";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { setStandingShift } from "../domain/standingShifts";
import {
  applyAbsence,
  applyExtraDuties,
  applyShiftChange,
  previewAbsence,
  previewExtraDuties,
  previewShiftChange,
} from "../domain";
import { heavyWorkspace } from "./heavyWorkspace";
import type { AppData } from "../domain/types";

const GOLDEN = new URL("./fixtures/engine-2.11-golden.json", import.meta.url);
const WEEKS = 16;
const day = { start: "08:00", end: "17:00", breakMinutes: 60 };
const saturday = { start: "08:00", end: "13:00", breakMinutes: 15 };
const night = { start: "22:00", end: "06:00", breakMinutes: 60 };

function workspace({
  people,
  ...input
}: Partial<SetupInput> & Pick<SetupInput, "mode"> & { people: number }) {
  const names = Array.from(
    { length: people },
    (_, index) => `Pessoa ${index + 1}`,
  );
  return createWorkspace({
    companyName: "Equivalência",
    startDate: "2027-01-04",
    weekdayShift: day,
    saturdayShift: saturday,
    holidayScope: "national",
    ...input,
    names,
    slotEmployees: names.map((_, index) => index),
  });
}

/** Adds one of each one-off decision, so their paths are part of the proof. */
function withDecisions(data: AppData): AppData {
  const monday = data.modelVersions[0].effectiveFrom;
  const ids = data.employees.map((employee) => employee.id);
  let next = setStandingShift(
    data,
    [ids[1]],
    { start: "10:00", end: "18:00", breakMinutes: 30 },
    addDays(monday, 7),
  );
  const absence = previewAbsence(next, {
    employeeId: ids[0],
    start: addDays(monday, 15),
    end: addDays(monday, 16),
    category: "Falta",
  });
  if (!absence.blocked) next = applyAbsence(next, absence, "Teste");
  const shift = previewShiftChange(next, {
    date: addDays(monday, 9),
    employeeId: ids[2],
    shift: { start: "07:00", end: "15:00", breakMinutes: 60 },
  });
  if (!shift.blocked) next = applyShiftChange(next, shift);
  const week = getWeek(next, addDays(monday, 21));
  const rest = week.days.find((entry) => !entry.closed && entry.off.length);
  if (rest) {
    const extra = previewExtraDuties(next, [
      { date: rest.date, employeeId: rest.off[0] },
    ]);
    if (!extra.blocked)
      next = applyExtraDuties(next, extra, {
        acknowledgeWarnings: true,
        overrideReason: "Autorizado no teste",
      });
  }
  return next;
}

function bases(): Record<string, AppData> {
  const seeded = seedData();
  seeded.settings.setupCompletedAt = "2026-11-16T12:00:00.000Z";
  return {
    seed: seeded,
    heavy: heavyWorkspace({ people: 10, weeks: 14, start: "2026-06-01" }),
    fixed7: withDecisions(
      workspace({
        mode: "5X2",
        openDays: [0, 1, 2, 3, 4, 5, 6],
        dayShifts: [day, day, day, day, day, saturday, saturday],
        rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
        contractWeeklyHours: 40,
        people: 5,
      }),
    ),
    rotating6: withDecisions(
      workspace({
        mode: "5X2",
        openDays: [0, 1, 2, 3, 4, 5],
        rest: { rhythm: "rotating", everyWeeks: 1, workDays: 5 },
        contractWeeklyHours: 44,
        people: 8,
      }),
    ),
    hybrid: withDecisions(
      workspace({
        mode: "5X2",
        openDays: [0, 1, 2, 3, 4, 5, 6],
        rest: {
          rhythm: "hybrid",
          everyWeeks: 3,
          workDays: 5,
          weekendDays: [6],
          keepLoad: true,
        },
        people: 7,
      }),
    ),
    night6x1: withDecisions(
      workspace({
        mode: "6X1",
        openDays: [0, 1, 2, 3, 4, 5, 6],
        dayShifts: Array(7).fill(night),
        rest: { rhythm: "fixed", everyWeeks: 1, workDays: 6 },
        contractWeeklyHours: 44,
        people: 10,
      }),
    ),
    four: withDecisions(
      workspace({
        mode: "4X3",
        openDays: [0, 1, 2, 3, 4, 5],
        rest: { rhythm: "rotating", everyWeeks: 2, workDays: 4 },
        people: 6,
      }),
    ),
    custom: withDecisions(
      workspace({
        mode: "CUSTOM",
        openDays: [0, 2, 4, 5],
        rest: { rhythm: "fixed", everyWeeks: 1, workDays: 3 },
        people: 4,
      }),
    ),
    m1: withDecisions(workspace({ mode: "M1", people: 6 })),
  };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const INSTANT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
/**
 * Values that change on every run (random ids and creation instants) are
 * replaced by tokens in order of appearance; everything else is hashed as is.
 */
function hashes(data: AppData): string[] {
  const first = [...data.modelVersions]
    .map((version) => version.effectiveFrom)
    .sort()[0];
  const tokens = new Map<string, string>();
  return Array.from({ length: WEEKS }, (_, index) => {
    const monday = addDays(first, index * 7);
    const week = getWeek(data, monday);
    const text = JSON.stringify({
      week,
      fingerprint: fingerprint(week),
      overtime: weekOvertime(week, data.settings),
    })
      .replace(UUID, (id) => {
        if (!tokens.has(id)) tokens.set(id, `id-${tokens.size}`);
        return tokens.get(id)!;
      })
      .replace(INSTANT, "instant");
    return createHash("sha256").update(text).digest("hex").slice(0, 24);
  });
}

describe("Equivalência do motor 2.12 com o 2.11", () => {
  // The bases set dated hours, which start after the current week (2.14): a
  // fixed "today" keeps them valid whenever the suite runs.
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
  const all = bases();
  afterAll(() => vi.useRealTimers());
  if (process.env.CLARA_WRITE_GOLDEN) {
    it("grava as impressões de referência", () => {
      const golden = Object.fromEntries(
        Object.entries(all).map(([name, data]) => [name, hashes(data)]),
      );
      writeFileSync(GOLDEN, `${JSON.stringify(golden, null, 2)}\n`);
      expect(Object.keys(golden)).toHaveLength(Object.keys(all).length);
    });
    return;
  }
  const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as Record<
    string,
    string[]
  >;
  it.each(Object.keys(all))(
    "%s: semanas, impressões e horas extras iguais às da 2.11",
    (name) => {
      expect(hashes(all[name])).toEqual(golden[name]);
    },
  );
  it("as bases da prova são determinísticas", () => {
    expect(hashes(bases().fixed7)).toEqual(hashes(all.fixed7));
  });
});
