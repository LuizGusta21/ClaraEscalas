import { describe, expect, it } from "vitest";
import { createWorkspace } from "../domain/setup";
import { getWeek } from "../domain/engine";
import {
  applyDayOff,
  applyExtraDuties,
  previewDayOff,
  previewExtraDuties,
} from "../domain/adjustments";
import { suggestOvertimeCover } from "../domain/capacity";
import { previewUndo, undoLast } from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import { weekHoursSummary } from "../domain/hoursPanel";
import { validateData } from "../data/schema";

const start = "2027-01-04";
const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
function team(minimum = 0) {
  const data = createWorkspace({
    companyName: "Loja",
    names: ["Ana", "Bia", "Caio", "Davi", "Eva"],
    slotEmployees: [0, 1, 2, 3, 4],
    mode: "5X2",
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
    coverage: Array(7).fill(minimum),
    contractWeeklyHours: 40,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
/** A working person, their date, someone resting that day and their own rest day. */
function scenario(data = team()) {
  const week = getWeek(data, start);
  for (const day of week.days)
    for (const employeeId of day.working) {
      const rest = week.days.find((d) => d.off.includes(employeeId));
      const coverId = day.off[0];
      if (rest && coverId)
        return {
          data,
          date: day.date,
          employeeId,
          coverId,
          compensateDate: rest.date,
          weekday: day.weekday,
          restWeekday: rest.weekday,
        };
    }
  throw new Error("sem cenário");
}

describe("Folga avulsa", () => {
  it("tira a pessoa do dia e diminui as horas, com o motivo", () => {
    const s = scenario();
    const input = { date: s.date, employeeId: s.employeeId };
    const next = applyDayOff(s.data, previewDayOff(s.data, input), {
      acknowledgeWarnings: true,
    });
    const week = getWeek(next, start);
    const day = week.days[s.weekday];
    expect(day.working).not.toContain(s.employeeId);
    expect(day.off).toContain(s.employeeId);
    expect(day.dayOff).toEqual([s.employeeId]);
    const person = weekHoursSummary(week).people.find(
      (p) => p.id === s.employeeId,
    )!;
    expect(person.minutes).toBe(1920);
    expect(person.reasons).toEqual(["day-off"]);
    expect(() => validateData(next)).not.toThrow();
  });

  it("cobertura e compensação entram juntas e saem juntas", () => {
    const s = scenario();
    const input = {
      date: s.date,
      employeeId: s.employeeId,
      coverId: s.coverId,
      compensateDate: s.compensateDate,
    };
    const next = applyDayOff(s.data, previewDayOff(s.data, input), {
      acknowledgeWarnings: true,
    });
    const week = getWeek(next, start);
    expect(week.days[s.weekday].working).toContain(s.coverId);
    expect(week.days[s.restWeekday].working).toContain(s.employeeId);
    expect(week.minutes[s.employeeId]).toBe(2400);
    expect(next.events).toHaveLength(1);
    expect(previewUndo(next).kind).toBe("dayoff");
    expect(getWeek(undoLast(next), start).days).toEqual(
      getWeek(s.data, start).days,
    );
  });

  it("abaixo do mínimo exige justificativa", () => {
    const s = scenario(team(3));
    const preview = previewDayOff(s.data, {
      date: s.date,
      employeeId: s.employeeId,
    });
    const short = preview.after.days[s.weekday];
    if (short.working.length >= short.minimum) return;
    expect(() =>
      applyDayOff(s.data, preview, { acknowledgeWarnings: true }),
    ).toThrow();
  });

  it("recusa quem já folga, cobertura de quem já trabalha e compensação inválida", () => {
    const s = scenario();
    const base = { date: s.date, employeeId: s.employeeId };
    expect(previewDayOff(s.data, { ...base, date: s.compensateDate }).blocked).toBe(true);
    const working = getWeek(s.data, start).days[s.weekday].working.find(
      (id) => id !== s.employeeId,
    )!;
    expect(previewDayOff(s.data, { ...base, coverId: working }).blocked).toBe(true);
    expect(previewDayOff(s.data, { ...base, coverId: s.employeeId }).blocked).toBe(true);
    expect(previewDayOff(s.data, { ...base, compensateDate: s.date }).blocked).toBe(true);
    expect(previewDayOff(s.data, { ...base, compensateDate: "2027-01-12" }).blocked).toBe(true);
  });

  it("semana publicada exige revisão e o instantâneo guarda a folga", () => {
    const s = scenario();
    expect(previewDayOff(publishWeek(s.data, start), s).blocked).toBe(true);
    const next = applyDayOff(s.data, previewDayOff(s.data, s), {
      acknowledgeWarnings: true,
    });
    const published = publishWeek(next, start);
    expect(() => validateData(published)).not.toThrow();
    expect(published.publications[0].snapshot.days[s.weekday].dayOff).toEqual([
      s.employeeId,
    ]);
  });

  it("backup com folga avulsa de pessoa inexistente é recusado", () => {
    const s = scenario();
    const next = applyDayOff(s.data, previewDayOff(s.data, s), {
      acknowledgeWarnings: true,
    });
    const broken = structuredClone(next);
    (broken.events[0] as { employeeId: string }).employeeId = "ninguem";
    expect(() => validateData(broken)).toThrow();
  });
});

describe("Folga avulsa: achados da revisão", () => {
  const give = (s: ReturnType<typeof scenario>, extra: object) =>
    applyDayOff(
      s.data,
      previewDayOff(s.data, {
        date: s.date,
        employeeId: s.employeeId,
        ...extra,
      }),
      { acknowledgeWarnings: true, overrideReason: "Combinado com a equipe" },
    );

  it("ninguém é sugerido ou chamado em cima da própria folga avulsa", () => {
    const s = scenario(team(3));
    const next = give(s, {});
    expect(
      suggestOvertimeCover(next, start).suggestions.filter(
        (x) => x.date === s.date && x.employeeId === s.employeeId,
      ),
    ).toEqual([]);
    expect(
      previewExtraDuties(next, [
        { date: s.date, employeeId: s.employeeId },
      ]).blocked,
    ).toBe(true);
  });

  it("falta no dia da folga derruba também a compensação e a cobertura", () => {
    const s = scenario();
    const next = give(s, {
      coverId: s.coverId,
      compensateDate: s.compensateDate,
    });
    next.events.push({
      id: "falta",
      kind: "absence",
      employeeId: s.employeeId,
      start: s.date,
      end: s.date,
      category: "Falta",
      privateNote: "",
      createdAt: next.events[0].createdAt,
      reason: "Falta",
    });
    const week = getWeek(next, start);
    expect(week.days[s.restWeekday].working).not.toContain(s.employeeId);
    expect(week.days[s.weekday].working).not.toContain(s.coverId);
    expect(week.minutes[s.employeeId]).toBe(1920);
  });

  it("não cobre nem compensa em cima de outra folga avulsa ou chamada", () => {
    const s = scenario();
    const next = give(s, {});
    const other = getWeek(next, start).days[s.weekday].working[0];
    expect(
      previewDayOff(next, {
        date: s.date,
        employeeId: other,
        coverId: s.employeeId,
      }).blocked,
    ).toBe(true);
    const called = applyExtraDuties(
      s.data,
      previewExtraDuties(s.data, [{ date: s.date, employeeId: s.coverId }]),
      { acknowledgeWarnings: true },
    );
    expect(
      previewDayOff(called, { date: s.date, employeeId: s.coverId }).blocked,
    ).toBe(true);
  });
});
