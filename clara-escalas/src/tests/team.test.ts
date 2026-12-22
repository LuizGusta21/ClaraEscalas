import { describe, expect, it } from "vitest";
import { createWorkspace } from "../domain/setup";
import { rotationSequence, defaultCoverage } from "../domain/rotation";
import { addDays, mondayOf, todayCivil } from "../domain/dates";
import { getLiveWeek, getWeek } from "../domain/engine";
import { changeModel } from "../domain/mutations";
import { changeTeam } from "../domain/ruleChanges";
import { publishWeek } from "../domain/publication";
import {
  analyzeSchedule,
  analysisPeriod,
  shiftAnalysisPeriod,
} from "../domain/analytics";
import { createBackup, parseBackup, validateData } from "../data/schema";
import { previewSwap } from "../domain/optimizer";
import type { Model } from "../domain/types";

const start = addDays(mondayOf(todayCivil()), 7);
function workspace(count: number, mode: Model = "M2") {
  const data = createWorkspace({
    companyName: "Equipe variável",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    mode,
    startDate: start,
    slotEmployees: Array.from({ length: count }, (_, i) => count - 1 - i),
    weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    saturdayShift: { start: "08:00", end: "13:15", breakMinutes: 15 },
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  return data;
}
describe("Equipes de tamanhos diferentes", () => {
  it.each(Array.from({ length: 29 }, (_, i) => i + 2))(
    "equilibra folgas, cobertura e relatórios para %i pessoas em ambos os modelos",
    (count) => {
      for (const mode of ["M1", "M2"] as const) {
        const data = workspace(count, mode);
        expect(validateData(data)).toEqual(data);
        const weeks = Array.from({ length: count }, (_, i) =>
          getLiveWeek(data, addDays(start, i * 7)),
        );
        const sequence = rotationSequence(mode, count);
        for (const person of data.employees)
          expect(weeks.map((w) => w.assignments[person.id]).sort()).toEqual(
            [...sequence].sort(),
          );
        expect(
          getLiveWeek(data, addDays(start, count * 7)).assignments,
        ).toEqual(weeks[0].assignments);
        expect(
          weeks.every((w) =>
            w.days.every(
              (day) => day.closed || day.working.length === day.minimum,
            ),
          ),
        ).toBe(true);
        expect(weeks[0].days.map((day) => day.minimum)).toEqual(
          defaultCoverage(mode, count),
        );
        const period = analysisPeriod(start, "cycle", count);
        const analysis = analyzeSchedule(data, period);
        expect(analysis.comparableCycle).toBe(true);
        expect(analysis.balancedCycle).toBe(true);
        expect(shiftAnalysisPeriod(period, 1)).toBe(addDays(start, count * 7));
        const published = publishWeek(data, start);
        expect(
          parseBackup(JSON.stringify(createBackup(published))).data,
        ).toEqual(published);
      }
    },
  );
  it("aumenta e reduz a equipe sem alterar semanas anteriores ou publicações", () => {
    const original = publishWeek(workspace(5), start);
    const before = getWeek(original, start);
    const people = [...original.employees, { id: "nova", name: "Nova pessoa" }];
    const effective = addDays(start, 14);
    const larger = changeTeam(original, people, effective);
    expect(getWeek(larger, start)).toEqual(before);
    expect(getLiveWeek(larger, addDays(start, 7)).employees).toHaveLength(5);
    expect(getLiveWeek(larger, effective).employees).toHaveLength(6);
    const smaller = changeTeam(
      larger,
      people.slice(2, 5),
      addDays(effective, 14),
    );
    expect(getLiveWeek(smaller, effective).employees).toHaveLength(6);
    expect(getLiveWeek(smaller, addDays(effective, 14)).employees).toHaveLength(
      3,
    );
    expect(getWeek(smaller, start)).toEqual(before);
    expect(parseBackup(JSON.stringify(createBackup(smaller))).data).toEqual(
      smaller,
    );
    const mixed = analyzeSchedule(smaller, analysisPeriod(start, "cycle", 6));
    expect(mixed.comparableCycle).toBe(false);
    expect(
      mixed.people.every(
        (p) => Number.isFinite(p.minutes) && Number.isFinite(p.baseMinutes),
      ),
    ).toBe(true);
    const changed = changeModel(smaller, {
      mode: "M1",
      effectiveFrom: addDays(effective, 21),
    });
    expect(getLiveWeek(changed, addDays(effective, 21)).employees).toHaveLength(
      3,
    );
    expect(validateData(changed)).toEqual(changed);
  });
  it("permite trocas com duas pessoas e rejeita limites e nomes repetidos", () => {
    const data = workspace(2);
    expect(() =>
      previewSwap(data, { monday: start, employeeA: "F1", employeeB: "F2" }),
    ).not.toThrow();
    for (const count of [0, 1, 31]) expect(() => workspace(count)).toThrow();
    expect(() =>
      changeTeam(
        data,
        [
          { id: "F1", name: "Ana" },
          { id: "F2", name: "Ána" },
        ],
        addDays(start, 7),
      ),
    ).toThrow("nomes diferentes");
  });
});
