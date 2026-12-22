import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  applyLunchDraft,
  breakCoverage,
  breakPeople,
  changedLunches,
  defaultLunch,
  lunchLawNote,
  lunchMisfits,
  lunchStarts,
  type LunchDraft,
} from "../domain/breaks";
import { suggestLunches } from "../domain/dayMap";
import { getWeek } from "../domain/engine";
import { routineOn, setPersonRoutine } from "../domain/personRoutines";
import { seedData } from "../domain/seed";
import { validateData } from "../data/schema";

const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };
const SATURDAY = { start: "08:00", end: "13:15", breakMinutes: 15 };
const FROM = "2026-12-21";

// Routines start after the current week (2.14): a fixed "today" keeps FROM
// in the future whenever the suite runs.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
});
afterAll(() => vi.useRealTimers());
const everyone = (start: string): LunchDraft =>
  Object.fromEntries(
    ["F1", "F2", "F3", "F4", "F5"].map((id) => [id, { start, minutes: 60 }]),
  );

describe("almoço de cada pessoa: regras (2.13)", () => {
  it("só oferece inícios de 15 em 15 min que cabem no horário", () => {
    const starts = lunchStarts(SHIFT, 60);
    expect(starts[0]).toBe("09:00");
    expect(starts.at(-1)).toBe("15:00");
    expect(starts).toHaveLength(25);
    // A longer lunch leaves fewer starts: it must end 1 h before the exit.
    expect(lunchStarts(SHIFT, 120).at(-1)).toBe("14:00");
  });
  it("sem almoço definido, propõe o meio do horário com o intervalo do dia", () => {
    expect(defaultLunch(SHIFT)).toEqual({ start: "12:00", minutes: 60 });
    expect(defaultLunch(SATURDAY)).toEqual({ start: "10:30", minutes: 15 });
  });
  it("avisa pela CLT, art. 71, sem bloquear", () => {
    expect(lunchLawNote(SHIFT, 30)).toMatch(/CLT, art\. 71/);
    expect(lunchLawNote(SHIFT, 60)).toBeNull();
    expect(lunchLawNote(SATURDAY, 15)).toBeNull();
  });
  it("lista cada pessoa que trabalha, com o horário mais comum", () => {
    const data = seedData();
    const people = breakPeople(data, FROM);
    expect(people.length).toBeGreaterThan(0);
    for (const person of people) {
      expect(person.base).toMatchObject({ start: "08:00", end: "17:00" });
      expect(person.saved).toBeNull();
    }
  });
  it("aponta os dias em que o almoço não cabe (sábado curto)", () => {
    const data = seedData();
    const misfits = lunchMisfits(data, getWeek(data, FROM), "F1", {
      start: "12:00",
      minutes: 60,
    });
    expect(misfits).toContain(5);
    expect(misfits).not.toContain(0);
  });
});

describe("almoço de cada pessoa: salvar (2.13)", () => {
  it("grava só quem mudou, numa alteração com um registro de histórico", () => {
    const data = seedData();
    const draft: LunchDraft = {
      F1: { start: "11:00", minutes: 60 },
      F2: { start: "12:00", minutes: 60 },
    };
    expect(changedLunches(data, draft, FROM)).toEqual(["F1", "F2"]);
    const next = applyLunchDraft(data, draft, FROM);
    expect(data.settings.personRoutines).toBeUndefined();
    expect(next.settings.personRoutines).toEqual([
      { employeeId: "F1", effectiveFrom: FROM, lunch: draft.F1 },
      { employeeId: "F2", effectiveFrom: FROM, lunch: draft.F2 },
    ]);
    expect(next.audit).toHaveLength(data.audit.length + 1);
    expect(next.audit.at(-1)!.description).toBe(
      "Almoços a partir de 21/12/2026: Ana às 11:00 (60 min); Bruno às 12:00 (60 min).",
    );
    expect(() => validateData(next)).not.toThrow();
    // Saving the same lunches again changes nothing.
    expect(applyLunchDraft(next, draft, FROM)).toBe(next);
  });
  it("mantém a hora extra combinada e volta ao intervalo do dia sem horário", () => {
    const data = setPersonRoutine(
      seedData(),
      ["F1"],
      {
        lunch: { start: "12:00", minutes: 60 },
        overtime: { minutes: 30, weekdays: [0, 1], at: "end" },
      },
      FROM,
    );
    const moved = applyLunchDraft(
      data,
      { F1: { start: "13:00", minutes: 60 } },
      FROM,
    );
    expect(routineOn(moved.settings.personRoutines, "F1", FROM)).toEqual({
      employeeId: "F1",
      effectiveFrom: FROM,
      lunch: { start: "13:00", minutes: 60 },
      overtime: { minutes: 30, weekdays: [0, 1], at: "end" },
    });
    const cleared = applyLunchDraft(moved, { F1: null }, FROM);
    const row = routineOn(cleared.settings.personRoutines, "F1", FROM)!;
    expect(row.lunch).toBeUndefined();
    expect(row.overtime).toEqual({ minutes: 30, weekdays: [0, 1], at: "end" });
    expect(() => validateData(cleared)).not.toThrow();
  });
  it("semanas anteriores à data escolhida não mudam", () => {
    const data = seedData();
    const before = getWeek(data, "2026-12-14");
    const next = applyLunchDraft(data, everyone("12:00"), FROM);
    expect(getWeek(next, "2026-12-14")).toEqual(before);
    const monday = getWeek(next, FROM).days[0];
    expect(monday.personShifts?.F1?.breakStart).toBe("12:00");
  });
  it("recusa uma data que não é segunda-feira", () => {
    expect(() =>
      applyLunchDraft(seedData(), everyone("12:00"), "2026-12-22"),
    ).toThrow(/segunda-feira/);
  });
});

/** Seed team with a minimum of 3 on weekdays: one or two people to spare. */
function withSlack() {
  const data = seedData();
  data.modelVersions[0].coverage = data.modelVersions[0].coverage.map(
    (value, weekday) => (weekday < 5 ? 3 : value),
  );
  return data;
}

describe("almoço de cada pessoa: cobertura (2.13)", () => {
  it("todos almoçando juntos deixam o dia abaixo do mínimo", () => {
    const data = applyLunchDraft(withSlack(), everyone("12:00"), FROM);
    const coverage = breakCoverage(getWeek(data, FROM));
    expect(coverage.short.length).toBeGreaterThan(0);
    const [first] = coverage.short;
    expect(first.present).toBeLessThan(first.needed);
    expect(first.atLunch.length).toBeGreaterThan(1);
    expect(coverage.together).toBeGreaterThan(0);
  });
  it("escalonar pela sugestão da Clara tira os momentos abaixo do mínimo", () => {
    const together = applyLunchDraft(withSlack(), everyone("12:00"), FROM);
    const plan = suggestLunches(getWeek(together, FROM));
    const draft: LunchDraft = Object.fromEntries(
      plan.suggestions.map((item) => [
        item.employeeId,
        { start: item.start, minutes: item.minutes },
      ]),
    );
    const staggered = applyLunchDraft(together, draft, FROM);
    expect(breakCoverage(getWeek(staggered, FROM)).short).toEqual([]);
  });
  it("equipe do dia igual ao mínimo: o almoço é inevitável, não um erro", () => {
    const data = applyLunchDraft(seedData(), everyone("12:00"), FROM);
    const week = getWeek(data, FROM);
    const monday = week.days[0];
    expect(monday.working.length).toBe(monday.minimum);
    const plan = suggestLunches(week);
    const staggered = applyLunchDraft(
      data,
      Object.fromEntries(
        plan.suggestions.map((item) => [
          item.employeeId,
          { start: item.start, minutes: item.minutes },
        ]),
      ),
      FROM,
    );
    const coverage = breakCoverage(getWeek(staggered, FROM));
    expect(coverage.short.filter((moment) => moment.weekday === 0)).toEqual([]);
    const unavoidable = coverage.unavoidable.filter(
      (moment) => moment.weekday === 0,
    );
    expect(unavoidable.length).toBeGreaterThan(0);
    // Spread out, one lunch at a time: one person less, never two.
    for (const moment of unavoidable) {
      expect(moment.atLunch).toHaveLength(1);
      expect(moment.present).toBe(moment.needed - 1);
    }
  });
  it("dia com falta de gente por outro motivo não é culpa do almoço", () => {
    const data = seedData();
    // Ask for everyone on every weekday: the day is short all day long.
    data.modelVersions[0].coverage = data.modelVersions[0].coverage.map(
      (value, weekday) => (weekday < 5 ? 5 : value),
    );
    const week = getWeek(data, FROM);
    expect(
      week.days.some((day) => !day.closed && day.working.length < day.minimum),
    ).toBe(true);
    // Without lunch times nobody is placed at lunch: no lunch moment.
    expect(breakCoverage(week).short).toEqual([]);
  });
});
