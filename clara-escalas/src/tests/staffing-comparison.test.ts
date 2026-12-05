import { describe, expect, it } from "vitest";
import { compareRosterToStaffing } from "../domain/staffingComparison";
import { defaultStaffingInput } from "../domain/staffing";
import { createWorkspace } from "../domain/setup";

const MONDAY = "2027-01-04";
function data(start = "08:00", end = "16:00", breakMinutes = 0) {
  return createWorkspace({
    companyName: "Teste de funcionamento",
    names: ["Ana", "Bruno"],
    mode: "5X2",
    weeklyPattern: { workDays: [0, 1, 2, 3, 4], staggered: false },
    startDate: MONDAY,
    slotEmployees: [0, 1],
    weekdayShift: { start, end, breakMinutes },
    saturdayShift: { start, end, breakMinutes },
    holidayScope: "national",
    contractWeeklyHours: 40,
  });
}
function operation(start = "08:00", end = "16:00", posts = 1) {
  return {
    ...defaultStaffingInput(),
    days: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      periods: [{ start, end, posts }],
    })),
  };
}

describe("funcionamento confrontado com a escala nominal", () => {
  it("identifica sábado e domingo sem cobertura mesmo com nomes suficientes no cadastro", () => {
    const result = compareRosterToStaffing(data(), MONDAY, operation());
    expect(result.scheduledPeople).toBe(2);
    expect(result.uncoveredPostHours).toBe(16);
    expect(result.gaps).toEqual([
      { weekday: 5, start: "08:00", end: "16:00", missingPosts: 1 },
      { weekday: 6, start: "08:00", end: "16:00", missingPosts: 1 },
    ]);
  });
  it("conta postos-hora em falta, sem converter um buraco de horário em contratação certa", () => {
    const result = compareRosterToStaffing(
      data(),
      MONDAY,
      operation("06:00", "18:00", 3),
    );
    expect(result.uncoveredPostHours).toBe(172);
    expect(result.peakMissingStaff).toBe(3);
    expect(result.gaps[0]).toEqual({
      weekday: 0,
      start: "06:00",
      end: "08:00",
      missingPosts: 3,
    });
  });
  it("não considera intervalos sem posição como cobertura confirmada", () => {
    const input = operation();
    input.days[5].periods = [];
    input.days[6].periods = [];
    const result = compareRosterToStaffing(
      data("08:00", "16:00", 60),
      MONDAY,
      input,
    );
    expect(result.uncoveredPostHours).toBe(0);
    expect(result.breaksUnpositioned).toBe(true);
    expect(result.warnings.join(" ")).toMatch(/Mesmo sem lacunas/);
  });
  it("usa o domingo anterior real e não repete o domingo futuro na segunda", () => {
    const workspace = data("22:00", "06:00");
    workspace.modelVersions[0].weeklyPattern = {
      workDays: [2, 3, 4, 5, 6],
      staggered: false,
    };
    const first = compareRosterToStaffing(
      workspace,
      MONDAY,
      operation("00:00", "06:00"),
    );
    expect(first.gaps).toContainEqual({
      weekday: 0,
      start: "00:00",
      end: "06:00",
      missingPosts: 1,
    });
    workspace.events.push({
      kind: "absence",
      id: "absence",
      createdAt: "2027-01-01T00:00:00Z",
      reason: "Teste",
      employeeId: "F1",
      start: "2027-01-10",
      end: "2027-01-10",
      category: "Falta",
      privateNote: "",
    });
    const next = compareRosterToStaffing(
      workspace,
      "2027-01-11",
      operation("00:00", "06:00", 2),
    );
    expect(next.gaps).toContainEqual({
      weekday: 0,
      start: "00:00",
      end: "06:00",
      missingPosts: 1,
    });
  });
  it("respeita ausências e fechamento por feriado sem alterar a base", () => {
    const workspace = data();
    workspace.events.push({
      kind: "absence",
      id: "absence",
      createdAt: "2027-01-01T00:00:00Z",
      reason: "Teste",
      employeeId: "F1",
      start: MONDAY,
      end: MONDAY,
      category: "Falta",
      privateNote: "",
    });
    workspace.holidays.push({
      id: "test-holiday",
      date: "2027-01-05",
      title: "Fechado",
      level: "custom",
      verification: "confirmed",
      operation: "closed",
    });
    const copy = structuredClone(workspace);
    const result = compareRosterToStaffing(
      workspace,
      MONDAY,
      operation("08:00", "16:00", 2),
    );
    expect(result.gaps).toContainEqual({
      weekday: 0,
      start: "08:00",
      end: "16:00",
      missingPosts: 1,
    });
    expect(result.gaps).toContainEqual({
      weekday: 1,
      start: "08:00",
      end: "16:00",
      missingPosts: 2,
    });
    expect(workspace).toEqual(copy);
  });
});
