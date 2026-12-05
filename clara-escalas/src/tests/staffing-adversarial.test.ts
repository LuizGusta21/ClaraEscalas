import { describe, expect, it } from "vitest";
import {
  defaultStaffingInput,
  planStaffing,
  verifyStaffingPlan,
  type StaffingInput,
  type StaffingShift,
} from "../domain/staffing";

const WEEK = 7 * 24 * 60;
const modulo = (minute: number) => ((minute % WEEK) + WEEK) % WEEK;
const fixture = (periods: { start: string; end: string; posts: number }[]) => ({
  ...defaultStaffingInput(),
  days: Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    periods: structuredClone(periods),
  })),
  weeklyHoursPerPerson: 40,
  maxDailyHours: 8,
  maxDaysPerWeek: 5,
  minRestHours: 11,
  breakMinutes: 0,
  reserveFraction: 0,
});
const shift = (
  person: number,
  startMinute: number,
  endMinute: number,
): StaffingShift => ({
  person,
  startMinute,
  endMinute,
  breakStartMinute: null,
  breakEndMinute: null,
});
const clockMinutes = (clock: string) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};

/** An independent pointwise oracle: never calls the production verifier. */
function auditCoverage(input: StaffingInput, shifts: StaffingShift[]) {
  const demand = Array<number>(WEEK / 30).fill(0);
  const workers = Array.from({ length: WEEK / 30 }, () => new Set<number>());
  for (const day of input.days) {
    for (const period of day.periods) {
      const from = day.weekday * 1440 + clockMinutes(period.start);
      let to = day.weekday * 1440 + clockMinutes(period.end);
      if (to <= from) to += 1440;
      for (let at = from; at < to; at += 30)
        demand[modulo(at) / 30] += period.posts;
    }
  }
  for (const row of shifts) {
    for (let at = row.startMinute; at < row.endMinute; at += 30) {
      const paused =
        row.breakStartMinute !== null &&
        row.breakEndMinute !== null &&
        at >= row.breakStartMinute &&
        at < row.breakEndMinute;
      if (!paused) workers[modulo(at) / 30].add(row.person);
    }
  }
  for (let slot = 0; slot < demand.length; slot++)
    expect(
      workers[slot].size,
      `Cobertura no minuto ${slot * 30}`,
    ).toBeGreaterThanOrEqual(demand[slot]);
}

describe("auditoria independente de horários e descanso", () => {
  it("reconhece cobertura da madrugada de segunda vinda do domingo anterior", () => {
    const input = fixture([{ start: "22:00", end: "06:00", posts: 1 }]);
    const shifts = Array.from({ length: 7 }, (_, day) =>
      shift(day % 3, day * 1440 + 1320, day * 1440 + 1800),
    );
    expect(verifyStaffingPlan(input, shifts).valid).toBe(true);
    auditCoverage(input, shifts);
  });

  it("recusa descanso insuficiente na transição domingo para segunda", () => {
    const input = fixture([{ start: "22:00", end: "06:00", posts: 1 }]);
    const shifts = Array.from({ length: 7 }, (_, day) =>
      shift(day, day * 1440 + 1320, day * 1440 + 1800),
    );
    // A pessoa do domingo só sai na segunda às06h; não pode iniciar às07h.
    shifts.push(shift(6, 420, 480));
    expect(verifyStaffingPlan(input, shifts).valid).toBe(false);
  });

  it("um dia sem início de turno não substitui descanso semanal de24h", () => {
    const input = fixture([]);
    input.weeklyHoursPerPerson = 48;
    input.maxDaysPerWeek = 6;
    const shifts = Array.from({ length: 6 }, (_, index) =>
      shift(0, index * 28 * 60, index * 28 * 60 + 8 * 60),
    );
    for (const row of shifts) {
      const day = Math.floor(row.startMinute / 1440);
      const start = (row.startMinute % 1440) / 60;
      const end = (row.endMinute % 1440) / 60;
      input.days[day].periods.push({
        start: `${String(start).padStart(2, "0")}:00`,
        end: `${String(end).padStart(2, "0")}:00`,
        posts: 1,
      });
    }
    // Intervalos uniformes de20h; nenhum atinge24h, apesar de seis inícios.
    expect(verifyStaffingPlan(input, shifts).valid).toBe(false);
  });

  it("não conta intervalo intrajornada como posto coberto", () => {
    const input = fixture([]);
    input.days[0].periods = [{ start: "08:00", end: "17:00", posts: 1 }];
    input.breakMinutes = 60;
    const shifts = [
      {
        ...shift(0, 480, 1020),
        breakStartMinute: 720,
        breakEndMinute: 780,
      },
    ];
    expect(verifyStaffingPlan(input, shifts).valid).toBe(false);
  });

  it.each([
    { person: -1 },
    { startMinute: 480.5 },
    { endMinute: Number.NaN },
    { breakStartMinute: 600, breakEndMinute: 540 },
  ])("recusa um turno corrompido %j", (change) => {
    const input = fixture([]);
    input.days[0].periods = [{ start: "08:00", end: "12:00", posts: 1 }];
    expect(
      verifyStaffingPlan(input, [{ ...shift(0, 480, 720), ...change }]).valid,
    ).toBe(false);
  });

  it.each([
    [{ start: "06:00", end: "20:00", posts: 1 }],
    [{ start: "00:00", end: "24:00", posts: 1 }],
    [
      { start: "05:00", end: "08:00", posts: 1 },
      { start: "16:00", end: "19:00", posts: 1 },
    ],
    [{ start: "22:00", end: "06:00", posts: 2 }],
  ])(
    "sugestão concretamente cobre cada meia hora: %j",
    (...periods) => {
      const input = fixture(periods);
      input.breakMinutes = 60;
      const result = planStaffing(input);
      expect(result.status).toBe("verified");
      auditCoverage(input, result.shifts);
      expect(result.scheduledPeople).toBeGreaterThanOrEqual(result.lowerBound);
    },
    20000,
  );

  it("a reserva permanece separada da equipe que cobre a semana normal", () => {
    const input = fixture([{ start: "00:00", end: "24:00", posts: 1 }]);
    const base = planStaffing(input);
    const reserved = planStaffing({ ...input, reserveFraction: 0.25 });
    expect(base.status).toBe("verified");
    expect(reserved.status).toBe("verified");
    expect(reserved.lowerBound).toBe(base.lowerBound);
    expect(reserved.scheduledPeople).toBe(base.scheduledPeople);
    expect(reserved.recommendedPeople).toBeGreaterThanOrEqual(
      base.recommendedPeople!,
    );
    expect(reserved.recommendedPeople).toBe(
      reserved.scheduledPeople! + reserved.reservePeople!,
    );
    auditCoverage(input, reserved.shifts);
  }, 20000);
});
