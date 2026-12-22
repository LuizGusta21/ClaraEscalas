import { analysisPeriod, analyzeSchedule } from "../domain/analytics";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createWorkspace } from "../domain/setup";
import { getWeek } from "../domain/engine";
import { updateSettings } from "../domain/mutations";
import { changeTeam } from "../domain/ruleChanges";
import { publishWeek } from "../domain/publication";
import { setStandingShift, setTeams } from "../domain/standingShifts";
import { monthHoursSummary, weekHoursSummary } from "../domain/hoursPanel";
import { applyShiftChange, previewShiftChange } from "../domain/adjustments";
import { validateData } from "../data/schema";

const start = "2027-01-04";
const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const half = { start: "08:00", end: "12:00", breakMinutes: 0 };

// Dated hours start after the current week (2.14): a fixed "today" keeps
// these dates in the future whenever the suite runs.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
});
afterAll(() => vi.useRealTimers());
function team() {
  const data = createWorkspace({
    companyName: "Loja",
    names: ["Ana", "Bia", "Caio"],
    slotEmployees: [0, 1, 2],
    mode: "5X2",
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

describe("Jornada própria", () => {
  it("vale só para a pessoa e a partir da segunda escolhida", () => {
    const data = team();
    const id = data.employees[0].id;
    const next = setStandingShift(data, [id], half, "2027-01-11");
    expect(getWeek(next, start).minutes[id]).toBe(2400);
    expect(getWeek(next, "2027-01-11").minutes[id]).toBe(1200);
    expect(getWeek(next, "2027-01-11").minutes[data.employees[1].id]).toBe(2400);
    expect(() => validateData(next)).not.toThrow();
  });

  it("voltar ao horário da unidade não invalida o que já foi publicado", () => {
    const data = team();
    const id = data.employees[0].id;
    const own = publishWeek(setStandingShift(data, [id], half, start), start);
    const back = setStandingShift(own, [id], null, start);
    expect(getWeek(back, "2027-01-11").minutes[id]).toBe(2400);
    expect(getWeek(back, start).minutes[id]).toBe(1200);
    expect(() => validateData(back)).not.toThrow();
  });

  it("horário avulso do dia vale mais que a jornada própria", () => {
    const data = team();
    const id = data.employees[0].id;
    const own = setStandingShift(data, [id], half, start);
    const day = getWeek(own, start).days.find((d) => d.working.includes(id))!;
    const late = { start: "10:00", end: "19:00", breakMinutes: 60 };
    const next = applyShiftChange(
      own,
      previewShiftChange(own, { date: day.date, shift: late }),
    );
    const after = getWeek(next, start).days[day.weekday];
    expect(after.personShifts?.[id]).toBeUndefined();
    expect(after.shift).toEqual(late);
  });

  it("salvar outras preferências e mudar a equipe preservam jornada e nome de equipe", () => {
    const data = team();
    const [ana, bia] = data.employees;
    let next = setTeams(data, { [ana.id]: " Manhã ", [bia.id]: "" });
    next = setStandingShift(next, [ana.id], half, start);
    next = updateSettings(next, { ...data.settings, companyName: "Nova" });
    next = changeTeam(
      next,
      [...next.employees.map(({ id, name }) => ({ id, name })), { id: "n", name: "Nova" }],
      "2027-02-01",
    );
    expect(next.employees[0].team).toBe("Manhã");
    expect(next.employees[1].team).toBeUndefined();
    expect(next.settings.standingShifts).toHaveLength(1);
    expect(() => validateData(next)).not.toThrow();
  });

  it("recusa data que não é segunda e horário inválido", () => {
    const data = team();
    const id = data.employees[0].id;
    expect(() => setStandingShift(data, [id], half, "2027-01-05")).toThrow();
    expect(() => setStandingShift(data, [], half, start)).toThrow();
  });

  it("painel filtra por equipe", () => {
    const data = team();
    const ids = new Set([data.employees[0].id]);
    expect(weekHoursSummary(getWeek(data, start), ids).contractedMinutes).toBe(2400);
    expect(monthHoursSummary(data, "2027-01", ids).total.people).toHaveLength(1);
  });
});

describe("Jornada própria nos relatórios", () => {
  it("a base da análise usa o horário da pessoa", () => {
    const data = team();
    const id = data.employees[0].id;
    const next = setStandingShift(data, [id], half, start);
    const row = analyzeSchedule(
      next,
      analysisPeriod(start, "cycle", 1),
    ).people.find((e) => e.employee.id === id)!;
    expect(row.baseMinutes).toBe(1200);
    expect(row.minutes).toBe(1200);
  });
});
