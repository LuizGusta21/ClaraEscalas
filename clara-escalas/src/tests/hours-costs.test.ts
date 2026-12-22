import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getWeek } from "../domain/engine";
import { changeModel, updateSettings } from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import { previewAbsence, applyAbsence } from "../domain/mutations";
import { shiftForWeekday } from "../domain/rotation";
import { buildRestPlan, maskOf } from "../domain/restPlan";
import {
  overtimeCost,
  overtimeOf,
  teamOvertime,
  weekOvertime,
  costSettings,
} from "../domain/overtime";
import {
  compareHireVsOvertime,
  diagnoseCapacity,
  suggestOvertimeCover,
} from "../domain/capacity";
import { analyzeSchedule, analysisCsv } from "../domain/analytics";
import { validateData } from "../data/schema";
import type { Shift } from "../domain/types";
import { canUseQuickMode, sameMinimum } from "../components/schedule";

const start = "2027-01-04";
const s = (startTime: string, end: string, breakMinutes = 60): Shift => ({
  start: startTime,
  end,
  breakMinutes,
});
// Mon–Thu 8h net, Fri 9h net, Sat 5h net, Sun 6h net.
const weekShifts = [
  s("08:00", "17:00"),
  s("08:00", "17:00"),
  s("08:00", "17:00"),
  s("08:00", "17:00"),
  s("08:00", "18:00"),
  s("08:00", "13:15", 15),
  s("09:00", "15:30", 30),
];
function shop(extra: Partial<SetupInput> = {}) {
  const count = extra.names?.length ?? 6;
  const data = createWorkspace({
    companyName: "Padaria",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode: "6X1",
    startDate: start,
    weekdayShift: weekShifts[0],
    saturdayShift: weekShifts[5],
    dayShifts: weekShifts,
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "fixed", everyWeeks: 1 },
    holidayScope: "national",
    ...extra,
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

describe("Horário diferente em cada dia da semana", () => {
  it("calcula as horas líquidas reais de cada pessoa pelos dias que ela trabalha", () => {
    const data = shop();
    const net = [480, 480, 480, 480, 540, 300, 360];
    const week = getWeek(data, start);
    for (const person of week.employees) {
      const expected = week.days
        .filter((day) => day.working.includes(person.id))
        .reduce((sum, day) => sum + net[day.weekday], 0);
      expect(week.minutes[person.id]).toBe(expected);
    }
    expect(week.days[4].shift).toEqual(weekShifts[4]);
    expect(week.days[6].shift).toEqual(weekShifts[6]);
    expect(shiftForWeekday(data.modelVersions[0], 6)).toEqual(weekShifts[6]);
  });

  it("turno que atravessa a meia-noite em um único dia gera alerta de descanso", () => {
    const shifts = weekShifts.map((shift) => ({ ...shift }));
    shifts[4] = s("22:00", "06:00");
    const data = shop({ dayShifts: shifts, names: ["Ana", "Bruno"] });
    const week = getWeek(data, start);
    const friday = week.days[4];
    expect(friday.shift.end).toBe("06:00");
    const worksFriAndSat = week.employees.filter(
      (person) =>
        friday.working.includes(person.id) &&
        week.days[5].working.includes(person.id),
    );
    expect(
      week.issues.filter(
        (i) => i.code === "rest_interval" && i.date === week.days[5].date,
      ),
    ).toHaveLength(worksFriAndSat.length);
  });

  it("nova regra por dia vale a partir da segunda escolhida e preserva publicação", () => {
    let data = shop();
    data = publishWeek(data, start);
    const snapshot = structuredClone(data.publications[0].snapshot);
    const shifts = weekShifts.map((shift) => ({ ...shift }));
    shifts[2] = s("08:00", "12:00", 0);
    data = changeModel(data, {
      mode: "6X1",
      effectiveFrom: addDays(start, 14),
      dayShifts: shifts,
    });
    expect(getWeek(data, start)).toEqual(snapshot);
    expect(getWeek(data, addDays(start, 7)).days[2].shift).toEqual(
      weekShifts[2],
    );
    expect(getWeek(data, addDays(start, 14)).days[2].shift).toEqual(shifts[2]);
    expect(
      validateData(publishWeek(data, addDays(start, 14))).publications,
    ).toHaveLength(2);
  });

  it("publicação com horário divergente da regra é recusada", () => {
    const data = publishWeek(shop(), start);
    data.publications[0].snapshot.days[2].shift = s("07:00", "16:00");
    expect(() => validateData(data)).toThrow();
  });
});

describe("Modo rápido de horários", () => {
  const weekdays = Array.from({ length: 5 }, () => s("08:00", "17:00"));
  const base = {
    openDays: [0, 1, 2, 3, 4, 5],
    dayShifts: [...weekdays, s("08:00", "13:15", 15), s("09:00", "13:00", 0)],
  };
  it("continua disponível quando só o mínimo de pessoas muda entre os dias úteis", () => {
    const coverage = [2, 1, 2, 2, 2, 1, 0];
    expect(canUseQuickMode({ ...base, coverage })).toBe(true);
    expect(sameMinimum(coverage, [0, 1, 2, 3, 4])).toBe(false);
    expect(sameMinimum(coverage, [0, 2, 3, 4])).toBe(true);
  });
  it("vira modo por dia quando um dia útil tem horário ou abertura diferente", () => {
    const shifts = [...base.dayShifts];
    shifts[4] = s("08:00", "18:00");
    expect(canUseQuickMode({ ...base, dayShifts: shifts })).toBe(false);
    expect(canUseQuickMode({ ...base, openDays: [0, 1, 2, 3, 5] })).toBe(false);
  });
});

describe("Horas extras planejadas", () => {
  const day = (weekday: number, hours: number, premium = weekday === 6) => ({
    date: addDays(start, weekday),
    weekday,
    minutes: hours * 60,
    premium,
  });
  it("conta primeiro o excesso diário e não conta a mesma hora duas vezes", () => {
    const longDays = [0, 1, 2, 3, 4].map((d) => day(d, 10));
    expect(overtimeOf(longDays, 44 * 60, 8 * 60).overtimeMinutes).toBe(600);
    const sixDays = [0, 1, 2, 3, 4, 5].map((d) => day(d, 8));
    const weekly = overtimeOf(sixDays, 44 * 60, 8 * 60);
    expect(weekly.overtimeMinutes).toBe(240);
    expect(weekly.days[5].overtimeMinutes).toBe(240);
    expect(overtimeOf(sixDays).overtimeMinutes).toBe(0);
  });
  it("hora extra no domingo ou feriado usa o adicional próprio", () => {
    // A call on the Sunday rest: the hours beyond the week are that Sunday's.
    const result = overtimeOf(
      [
        ...[0, 1, 2, 3, 4].map((d) => day(d, 8)),
        { ...day(6, 6), called: true },
      ],
      44 * 60,
    );
    expect(result.premiumOvertimeMinutes).toBe(120);
    expect(result.normalOvertimeMinutes).toBe(0);
    expect(result.days[5].overtimeMinutes).toBe(120);
    // The same Sunday as an ordinary day of the rotation: the 2 h beyond the
    // week have no day of their own and use the normal premium (2.14).
    const ordinary = overtimeOf(
      [0, 1, 2, 3, 4].map((d) => day(d, 8)).concat([day(6, 6)]),
      44 * 60,
    );
    expect(ordinary.premiumOvertimeMinutes).toBe(0);
    expect(ordinary.normalOvertimeMinutes).toBe(120);
    // Hours above the daily limit on a Sunday are that Sunday's.
    const longSunday = overtimeOf(
      [0, 1, 2, 3].map((d) => day(d, 8)).concat([day(6, 10)]),
      44 * 60,
      8 * 60,
    );
    expect(longSunday.premiumOvertimeMinutes).toBe(120);
    const costs = costSettings({
      costs: {
        monthlyDivisor: 220,
        overtimePercent: 50,
        sundayHolidayPercent: 100,
        defaultMonthlySalary: 2200,
      },
    });
    // 10 R$/h: 2 h normais × 1,5 + 1 h domingo × 2.
    expect(overtimeCost(120, 60, costs)).toBeCloseTo(50, 6);
    expect(overtimeCost(120, 60, costSettings({}))).toBeNull();
  });
  it("semana real usa os limites guardados e o salário individual ou padrão", () => {
    let data = shop({ contractWeeklyHours: 40 });
    data = updateSettings(data, {
      dailyHoursLimit: 8,
      costs: {
        monthlyDivisor: 220,
        overtimePercent: 50,
        sundayHolidayPercent: 100,
        defaultMonthlySalary: 2200,
        salaries: { F1: 4400 },
      },
    });
    const week = getWeek(data, start);
    const result = weekOvertime(week, data.settings);
    for (const person of week.employees) {
      // Every 6×1 week here exceeds 40 h, and Friday exceeds the 8 h daily limit.
      expect(result[person.id].overtimeMinutes).toBeGreaterThan(0);
    }
    const team = teamOvertime(data, [week]);
    const ana = team.rows.find((row) => row.employeeId === "F1")!;
    const bruno = team.rows.find((row) => row.employeeId === "F2")!;
    expect(ana.cost! / ana.overtimeMinutes).toBeGreaterThan(
      bruno.cost! / bruno.overtimeMinutes,
    );
    expect(team.missingSalaries).toBe(0);
    const analysis = analyzeSchedule(data, {
      start,
      end: addDays(start, 6),
      range: "cycle",
    });
    expect(analysis.overtime.overtimeMinutes).toBe(team.overtimeMinutes);
    expect(analysisCsv(analysis)).toContain("Horas extras previstas");
  });
});

describe("Contratar mais pessoas ou operar com hora extra", () => {
  const minimum4 = [4, 4, 4, 4, 4, 4, 4];
  function fiveByTwo(names = 5, extra: Partial<SetupInput> = {}) {
    const shifts = Array.from({ length: 7 }, () => s("08:00", "17:00"));
    return shop({
      mode: "5X2",
      names: Array.from({ length: names }, (_, i) => `Pessoa ${i + 1}`),
      dayShifts: shifts,
      contractWeeklyHours: 40,
      coverage: minimum4,
      rest: { rhythm: "rotating", everyWeeks: 1 },
      ...extra,
    });
  }
  it("diagnostica limite matemático, plano conferido e reserva separadamente", () => {
    const data = fiveByTwo();
    const diagnosis = diagnoseCapacity(data, start, 0.15);
    expect(diagnosis.requiredPersonDays).toBe(28);
    expect(diagnosis.availablePersonDays).toBe(25);
    expect(diagnosis.mathMinimum).toBe(6);
    expect(diagnosis.extraPeople).toBe(1);
    expect(diagnosis.verifiedPeople).toBe(6);
    expect(diagnosis.withReserve).toBe(8);
    expect(diagnosis.reservePeople).toBe(2);
    expect(diagnosis.structuralGap).toBe(3);
  });

  it("compara contratar +1 com horas extras da equipe atual e estima o custo", () => {
    let data = fiveByTwo();
    data = updateSettings(data, {
      costs: {
        monthlyDivisor: 220,
        overtimePercent: 50,
        sundayHolidayPercent: 100,
        defaultMonthlySalary: 2200,
      },
    });
    const diagnosis = diagnoseCapacity(data, start);
    const { hire, overtime } = compareHireVsOvertime(data, diagnosis);
    expect(hire.newPeople).toBe(1);
    expect(hire.weeklyOvertime).toBe(0);
    expect(hire.hireCost).toBe(2200);
    expect(overtime.uncoveredPersonDays).toBe(0);
    // Three missing person-days per week, covered on rest days by the current team.
    expect(
      overtime.people.reduce((sum, p) => sum + p.extraDays, 0),
    ).toBeCloseTo(3, 6);
    expect(overtime.weeklyOvertime).toBe(3 * 480);
    // Overtime cost: 24 h/week; Sunday hours use the +100% premium.
    expect(overtime.overtimeCost).toBeGreaterThan(0);
    expect(overtime.monthlyOvertime).toBe(Math.round(3 * 480 * (52 / 12)));
  });

  it("sem salário informado mostra horas e deixa o custo em aberto", () => {
    const data = fiveByTwo();
    const { hire, overtime } = compareHireVsOvertime(
      data,
      diagnoseCapacity(data, start),
    );
    expect(overtime.weeklyOvertime).toBeGreaterThan(0);
    expect(overtime.overtimeCost).toBeNull();
    expect(hire.hireCost).toBeNull();
  });

  it("aponta quando nem a hora extra fecha a operação mantendo uma folga por semana", () => {
    const data = fiveByTwo(3, { coverage: [3, 3, 3, 3, 3, 3, 3] });
    const diagnosis = diagnoseCapacity(data, start);
    const { overtime } = compareHireVsOvertime(data, diagnosis);
    expect(diagnosis.extraPeople).toBeGreaterThan(0);
    expect(overtime.uncoveredPersonDays).toBeGreaterThan(0);
  });

  it("distingue falta de gente de folgas mal distribuídas", () => {
    const slots = [
      maskOf([5, 6]),
      maskOf([5, 6]),
      maskOf([5, 6]),
      maskOf([5, 6]),
      maskOf([5, 6]),
    ];
    const data = fiveByTwo(5, {
      coverage: [3, 3, 3, 3, 3, 2, 2],
      rest: { rhythm: "fixed", everyWeeks: 1, slots },
    });
    const diagnosis = diagnoseCapacity(data, start);
    expect(diagnosis.extraPeople).toBe(0);
    expect(diagnosis.arrangementGaps).toBe(4);
    expect(diagnosis.structuralGap).toBe(0);
    expect(diagnosis.redistributionHelps).toBe(true);
    const balanced = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5, 6],
        workDays: 5,
        rhythm: "fixed",
        everyWeeks: 1,
      },
      5,
      [3, 3, 3, 3, 3, 2, 2],
    );
    const fixed = changeModel(data, {
      mode: "5X2",
      effectiveFrom: "2027-02-01",
      restPlan: balanced,
    });
    expect(diagnoseCapacity(fixed, "2027-02-01").arrangementGaps).toBe(0);
  });

  it("cobre uma falta pontual chamando quem está de folga, nunca quem está ausente", () => {
    const data = fiveByTwo(6, { coverage: [5, 5, 5, 5, 5, 5, 5] });
    const preview = previewAbsence(data, {
      employeeId: "F1",
      start: addDays(start, 2),
      end: addDays(start, 2),
      category: "Falta",
    });
    const absent = applyAbsence(
      data,
      preview,
      "Operação acompanhada pelo gestor",
    );
    const cover = suggestOvertimeCover(absent, start);
    const wednesday = cover.suggestions.filter(
      (s) => s.date === addDays(start, 2),
    );
    expect(wednesday.length).toBeGreaterThan(0);
    expect(wednesday.every((s) => s.employeeId !== "F1")).toBe(true);
    const week = getWeek(absent, start);
    for (const suggestion of cover.suggestions) {
      const day = week.days.find((d) => d.date === suggestion.date)!;
      expect(day.off).toContain(suggestion.employeeId);
      expect(day.unavailable).not.toContain(suggestion.employeeId);
    }
  });
});
