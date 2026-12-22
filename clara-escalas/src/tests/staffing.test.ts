import { describe, expect, it } from "vitest";
import {
  defaultStaffingInput,
  planStaffing,
  validateStaffingInput,
  type StaffingInput,
} from "../domain/staffing";

function uniform(start: string, end: string, posts = 1): StaffingInput {
  return {
    ...defaultStaffingInput(),
    days: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      periods: [{ start, end, posts }],
    })),
  };
}

describe("dimensionamento com turnos concretos", () => {
  it("cobre um posto 24h com cinco pessoas-base e intervalos, sem a fragmentação da heurística inicial", () => {
    const result = planStaffing(uniform("00:00", "24:00"));
    expect(result.weeklyPostHours).toBe(168);
    expect(result.lowerBound).toBe(5);
    expect(result.scheduledPeople).toBe(5);
    expect(result.recommendedPeople).toBe(6);
    expect(result.search.optimal).toBe(true);
    expect(result.status).toBe("verified");
    expect(result.gaps).toEqual([]);
  });
  it("padaria de14h com dois postos: propõe revezamento sem42 turnos fragmentados", () => {
    const result = planStaffing(uniform("06:00", "20:00", 2));
    expect(result.weeklyPostHours).toBe(196);
    expect(result.scheduledPeople).toBeLessThanOrEqual(6);
    expect(result.shifts.length).toBeLessThanOrEqual(28);
    expect(result.lowerBound).toBe(5);
    expect(result.search.optimal).toBe(false);
    expect(result.status).toBe("verified");
  });
  it("não inventa escala ou número recomendado quando o limite matemático supera30", () => {
    const input = uniform("00:00", "24:00", 2);
    input.maxDaysPerWeek = 1;
    const result = planStaffing(input);
    expect(result.lowerBound).toBe(42);
    expect(result.status).toBe("limited");
    expect(result.scheduledPeople).toBeNull();
    expect(result.recommendedPeople).toBeNull();
    expect(result.shifts).toEqual([]);
    expect(result.search.attempts).toBe(0);
    expect(result.search.optimal).toBe(false);
  });
  it("resultado é reproduzível e não altera horários informados", () => {
    const input = uniform("22:00", "06:00", 1);
    const original = structuredClone(input);
    expect(planStaffing(input)).toEqual(planStaffing(input));
    expect(input).toEqual(original);
  });
  it("não aceita sobreposição da madrugada de domingo com segunda", () => {
    const input = uniform("08:00", "18:00");
    input.days[6].periods = [{ start: "22:00", end: "10:00", posts: 1 }];
    expect(() => validateStaffingInput(input)).toThrow(/sobrepostos/);
  });
  it("diferencia domingo encurtado e dias fechados", () => {
    const input = uniform("08:00", "18:00");
    input.days[2].periods = [];
    input.days[6].periods = [{ start: "08:00", end: "12:00", posts: 2 }];
    const result = planStaffing(input);
    expect(result.status).toBe("verified");
    expect(result.weeklyPostHours).toBe(58);
    expect(result.days[2].openHours).toBe(0);
    expect(result.days[6]).toMatchObject({
      openHours: 4,
      postHours: 8,
      peakPosts: 2,
    });
  });
  it("audita jornadas e cobertura em72 combinações de horários, postos, dias e pausas", () => {
    let verified = 0;
    for (const end of ["12:00", "20:00", "24:00"])
      for (const posts of [1, 2])
        for (const days of [4, 5, 6])
          for (const pause of [0, 30, 60, 120]) {
            const input = uniform("00:00", end, posts);
            input.maxDaysPerWeek = days;
            input.breakMinutes = pause;
            const result = planStaffing(input);
            if (result.status !== "verified") {
              expect(result.scheduledPeople).toBeNull();
              continue;
            }
            verified++;
            expect(result.scheduledPeople!).toBeGreaterThanOrEqual(
              result.lowerBound,
            );
            const need = Array<number>(336).fill(0);
            const cover = Array.from({ length: 336 }, () => new Set<number>());
            for (const day of input.days) {
              const hours = Number(end.slice(0, 2));
              for (
                let slot = day.weekday * 48;
                slot < day.weekday * 48 + hours * 2;
                slot++
              )
                need[slot] = posts;
            }
            for (const row of result.shifts)
              for (
                let minute = row.startMinute;
                minute < row.endMinute;
                minute += 30
              ) {
                if (
                  row.breakStartMinute !== null &&
                  minute >= row.breakStartMinute &&
                  minute < row.breakEndMinute!
                )
                  continue;
                cover[(minute / 30) % 336].add(row.person);
              }
            need.forEach((required, slot) =>
              expect(cover[slot].size).toBeGreaterThanOrEqual(required),
            );
            for (let person = 0; person < result.scheduledPeople!; person++) {
              const rows = result.shifts
                .filter((row) => row.person === person)
                .sort((a, b) => a.startMinute - b.startMinute);
              expect(rows.length).toBeLessThanOrEqual(days);
              expect(
                new Set(rows.map((row) => Math.floor(row.startMinute / 1440)))
                  .size,
              ).toBe(rows.length);
              expect(
                rows.reduce(
                  (sum, row) => sum + row.endMinute - row.startMinute - pause,
                  0,
                ),
              ).toBeLessThanOrEqual(input.weeklyHoursPerPerson * 60);
              let largestRest = 0;
              rows.forEach((row, index) => {
                expect(
                  row.endMinute - row.startMinute - pause,
                ).toBeLessThanOrEqual(input.maxDailyHours * 60);
                const rest =
                  rows[(index + 1) % rows.length].startMinute +
                  (index === rows.length - 1 ? 10080 : 0) -
                  row.endMinute;
                expect(rest).toBeGreaterThanOrEqual(input.minRestHours * 60);
                largestRest = Math.max(largestRest, rest);
              });
              expect(largestRest).toBeGreaterThanOrEqual(1440);
            }
          }
    expect(verified).toBe(72);
    // About 8 s alone; with the whole suite in parallel it once passed 30 s.
  }, 120_000);
});
