import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { engineIndex, getWeek } from "../domain/engine";
import { changeTeam } from "../domain/ruleChanges";
import { publishWeek } from "../domain/publication";
import {
  monthHoursSummary,
  idleHoursBeforeHiring,
  monthMondays,
  weekHoursSummary,
} from "../domain/hoursPanel";

const start = "2027-01-04";
const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
function team(extra: Partial<SetupInput> = {}) {
  const day = extra.weekdayShift ?? shift;
  const data = createWorkspace({
    companyName: "Loja",
    names: ["Ana", "Bia", "Caio", "Davi", "Eva"],
    slotEmployees: [0, 1, 2, 3, 4],
    mode: "5X2",
    startDate: start,
    weekdayShift: day,
    saturdayShift: day,
    dayShifts: Array.from({ length: 7 }, () => ({ ...day })),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6], workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
    ...extra,
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

describe("Horas da semana", () => {
  it("lista os dias da semana que começam no mês", () => {
    expect(monthMondays("2026-12")).toEqual([
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
  });

  it("soma escaladas, contratadas e sem uso, com o motivo", () => {
    const summary = weekHoursSummary(getWeek(team(), start));
    expect(summary).toMatchObject({
      scheduledMinutes: 11040,
      comparableMinutes: 11040,
      contractedMinutes: 12000,
      unusedMinutes: 960,
      excessMinutes: 0,
      withoutLimit: 0,
    });
    const short = summary.people.filter((p) => p.unusedMinutes > 0);
    expect(short).toHaveLength(2);
    expect(short.map((p) => p.reasons)).toEqual([["extra-rest"], ["extra-rest"]]);
  });

  it("falta não diminui o máximo e aparece como motivo", () => {
    const week = getWeek(team(), start);
    const day = week.days.find((d) => d.working.length)!;
    const id = day.working[0];
    day.working = day.working.filter((x) => x !== id);
    day.unavailable.push(id);
    week.minutes[id] -= 480;
    const summary = weekHoursSummary(week);
    expect(summary.contractedMinutes).toBe(12000);
    expect(summary.people.find((p) => p.id === id)!.reasons).toContain("absence");
  });

  it("feriado fechado não diminui o máximo e aparece como motivo", () => {
    const data = team({ startDate: "2027-09-06" });
    data.dismissedHolidays = [];
    const holiday = data.holidays.find((h) => h.date === "2027-09-07")!;
    holiday.operation = "closed";
    const summary = weekHoursSummary(getWeek(data, "2027-09-06"));
    expect(summary.contractedMinutes).toBe(12000);
    expect(summary.people.some((p) => p.reasons.includes("holiday"))).toBe(true);
  });

  it("jornada menor que a carga é dita como tal", () => {
    const data = team({
      weekdayShift: { start: "08:00", end: "16:20", breakMinutes: 60 },
      rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
    });
    const summary = weekHoursSummary(getWeek(data, start));
    expect(summary.people[0]).toMatchObject({
      minutes: 2200,
      unusedMinutes: 200,
      reasons: ["short-shift"],
    });
  });

  it("acima e abaixo não se compensam; sem carga fica fora do máximo", () => {
    const week = getWeek(team(), start);
    const [a, b, c] = week.employees.map((e) => e.id);
    week.minutes[a] = 2700;
    week.minutes[b] = 1920;
    delete week.weeklyLimits![c];
    const summary = weekHoursSummary(week);
    expect(summary.withoutLimit).toBe(1);
    expect(summary.contractedMinutes).toBe(9600);
    expect(summary.comparableMinutes).toBe(
      summary.scheduledMinutes - week.minutes[c],
    );
    expect(summary.excessMinutes).toBe(300);
    expect(summary.unusedMinutes).toBeGreaterThanOrEqual(480);
  });

  it("ninguém com carga: não inventa máximo", () => {
    const week = getWeek(team(), start);
    week.weeklyLimits = {};
    expect(weekHoursSummary(week)).toMatchObject({
      contractedMinutes: null,
      unusedMinutes: 0,
      withoutLimit: 5,
    });
  });
});

describe("Horas do mês", () => {
  it("entrada no meio do mês não entra no máximo das semanas anteriores", () => {
    const data = team();
    const people = [
      ...data.employees.map(({ id, name }) => ({ id, name })),
      { id: "nova", name: "Nova" },
    ];
    const next = changeTeam(data, people, "2027-01-18");
    const month = monthHoursSummary(next, "2027-01");
    expect(month.weeks.map((w) => w.summary.contractedMinutes)).toEqual([
      12000, 12000, 14400, 14400,
    ]);
    expect(month.total.contractedMinutes).toBe(52800);
    expect(
      month.total.people.find((p) => p.id === "nova")!.limitMinutes,
    ).toBe(4800);
  });

  it("semanas antes do início são projeção e ficam fora do total", () => {
    const data = team({ startDate: "2027-01-18" });
    const month = monthHoursSummary(data, "2027-01");
    expect(month.weeks.map((w) => w.projection)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(month.total.contractedMinutes).toBe(24000);
  });

  it("semana publicada usa os mesmos minutos da tela da semana", () => {
    const data = publishWeek(team(), start);
    const month = monthHoursSummary(data, "2027-01");
    const week = getWeek(data, start, engineIndex(data));
    expect(month.weeks[0].summary.scheduledMinutes).toBe(
      Object.values(week.minutes).reduce((a, b) => a + b, 0),
    );
  });
});

describe("Achados da revisão final", () => {
  it("mês só compara horas das semanas que têm carga cadastrada", () => {
    const data = team({ contractWeeklyHours: undefined });
    let published = data;
    for (const monday of ["2027-01-04", "2027-01-11"])
      published = publishWeek(published, monday);
    for (const employee of published.employees) employee.maxWeeklyHours = 40;
    const { total } = monthHoursSummary(published, "2027-01");
    expect(total.contractedMinutes).toBe(5 * 2 * 2400);
    expect(total.comparableMinutes).toBeLessThanOrEqual(total.contractedMinutes!);
    expect(total.comparableMinutes + total.unusedMinutes).toBe(
      total.contractedMinutes! + total.excessMinutes,
    );
    for (const person of total.people)
      expect(person.comparableMinutes).toBeLessThanOrEqual(person.limitMinutes!);
  });

  it("feriado em dia de folga não é apontado como motivo", () => {
    const week = getWeek(
      team({ weekdayShift: { start: "08:00", end: "16:20", breakMinutes: 60 } }),
      start,
    );
    const person = week.employees.find(
      (e) => week.days.filter((d) => d.working.includes(e.id)).length === 5,
    )!;
    const rest = week.days.find((d) => d.off.includes(person.id))!;
    rest.closed = true;
    rest.holiday = { name: "Feriado" } as unknown as NonNullable<typeof rest.holiday>;
    const result = weekHoursSummary(week).people.find((p) => p.id === person.id)!;
    expect(result.reasons).toEqual(["short-shift"]);
  });
});

describe("Antes de contratar", () => {
  it("conta só as horas sem uso que a escala pode recuperar", () => {
    const week = getWeek(team(), start);
    const idle = idleHoursBeforeHiring(week);
    expect(idle).toMatchObject({ minutes: 960 });
    expect(idle!.names).toHaveLength(2);
  });

  it("não aparece quando a falta de horas é ausência ou não existe", () => {
    const full = getWeek(
      team({
        rest: {
          rhythm: "hybrid",
          everyWeeks: 3,
          weekendDays: [6],
          workDays: 5,
          keepLoad: true,
        },
      }),
      start,
    );
    expect(idleHoursBeforeHiring(full)).toBeNull();
    const day = full.days.find((d) => d.working.length)!;
    const id = day.working[0];
    day.unavailable.push(id);
    day.working = day.working.filter((x) => x !== id);
    full.minutes[id] -= 480;
    expect(idleHoursBeforeHiring(full)).toBeNull();
  });
});
