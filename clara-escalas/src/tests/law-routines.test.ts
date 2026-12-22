import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getLiveWeek, getWeek, shiftOfPerson } from "../domain/engine";
import { legacyDayShifts, modelForWeek } from "../domain/rotation";
import { updateSettings } from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import { setStandingShift } from "../domain/standingShifts";
import { weekOvertime } from "../domain/overtime";
import { validateShift } from "../domain/hours";
import { coverageCaseFor } from "../domain/coveragePlan";
import { validateData } from "../data/schema";
import {
  divisorFor,
  evenDailyMinutes,
  legalWeekCheck,
  legalWeekHeadline,
  legalWeeklyHoursOn,
  weekLaw,
} from "../domain/laborLaw";
import {
  applyRoutine,
  lunchFits,
  routineOn,
  routineSummary,
  setPersonRoutine,
  validateRoutine,
  weekdaysText,
} from "../domain/personRoutines";
import { dayMap, suggestLunches } from "../domain/dayMap";
import { applyLawPlan, lawAdaptation, startOrder, trimShift } from "../domain/lawAdaptation";
import { transitionRun } from "../domain/restPlan";
import type { AppData, Model, PersonRoutine, RestRhythm, Shift } from "../domain/types";
import { defaultStaffingInput, type StaffingInput } from "../domain/staffing";
import { compareRosterToStaffing } from "../domain/staffingComparison";
import { applyExtraDuties, previewExtraDuties } from "../domain/adjustments";

const START = "2027-01-04";
const NEXT = "2027-01-11";
const SHIFT: Shift = { start: "08:00", end: "17:00", breakMinutes: 60 };

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
});
afterAll(() => vi.useRealTimers());

function workspace(
  options: {
    names?: string[];
    mode?: Model;
    openDays?: number[];
    workDays?: number;
    rhythm?: RestRhythm;
    need?: number;
    shift?: Shift;
    hours?: number;
  } = {},
): AppData {
  const names = options.names ?? ["Ana", "Bia", "Caio"];
  const mode = options.mode ?? "5X2";
  const openDays = options.openDays ?? [0, 1, 2, 3, 4, 5, 6];
  const shift = options.shift ?? SHIFT;
  const input: SetupInput = {
    companyName: "Unidade",
    names,
    mode,
    startDate: START,
    slotEmployees: names.map((_, index) => index),
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: legacyDayShifts(shift, shift),
    openDays,
    holidayScope: "national",
    rest: {
      rhythm: options.rhythm ?? "fixed",
      everyWeeks: 1,
      workDays: options.workDays ?? 5,
    },
    coverage: Array.from({ length: 7 }, (_, day) =>
      openDays.includes(day) ? Math.min(names.length, options.need ?? 2) : 0,
    ),
    contractWeeklyHours: options.hours ?? 40,
  };
  const data = createWorkspace(input);
  // Holidays would shorten some weeks; these tests read ordinary weeks.
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
const idOf = (data: AppData, name: string) =>
  data.employees.find((employee) => employee.name === name)!.id;
const routine = (
  employeeId: string,
  extra: Partial<PersonRoutine> = {},
): PersonRoutine => ({ employeeId, effectiveFrom: NEXT, ...extra });

describe("Lei da jornada (EC 141/2026)", () => {
  it("o limite semanal muda nas datas da emenda", () => {
    expect(legalWeeklyHoursOn("2026-12-15")).toBe(44);
    expect(legalWeeklyHoursOn("2026-12-16")).toBe(42);
    expect(legalWeeklyHoursOn("2027-12-15")).toBe(42);
    expect(legalWeeklyHoursOn("2027-12-16")).toBe(40);
  });

  it("a semana que contém a data já usa o novo limite e 5 dias sem acordo", () => {
    const law = weekLaw("2026-12-14");
    expect(law).toMatchObject({
      ec141: true,
      weeklyHours: 42,
      maxWorkDays: 5,
      agreement: false,
      changesOn: "2026-12-16",
      next: { from: "2027-12-16", weeklyHours: 40 },
    });
    const before = weekLaw("2026-12-07");
    expect(before).toMatchObject({ ec141: false, weeklyHours: 44, maxWorkDays: 6 });
    const agreed = weekLaw("2027-01-04", {
      laborAgreement: { sixDays: true, updatedAt: "2026-12-19T12:00:00.000Z" },
    });
    expect(agreed.maxWorkDays).toBe(6);
    expect(weekLaw("2027-12-13").weeklyHours).toBe(40);
  });

  it("divide a jornada por igual e sugere o divisor de referência", () => {
    expect(evenDailyMinutes(42)).toBe(504); // 8h24
    expect(evenDailyMinutes(40)).toBe(480);
    expect(evenDailyMinutes(42, 6)).toBe(420);
    expect([divisorFor(44), divisorFor(42), divisorFor(40)]).toEqual([220, 210, 200]);
  });

  it("6×1 com 8 h por dia: passa de 42 h e de 5 dias; com acordo, só as horas", () => {
    const data = workspace({ mode: "6X1", workDays: 6, hours: 44, need: 2 });
    const week = getLiveWeek(data, START);
    const check = legalWeekCheck(week, data.settings);
    expect(check.extraDays).toHaveLength(3);
    expect(check.overHours).toHaveLength(3);
    expect(check.overHours[0].regularMinutes).toBe(48 * 60);
    expect(check.overHours[0].overMinutes).toBe(6 * 60);
    const headline = legalWeekHeadline(check);
    expect(headline.tone).toBe("warn");
    expect(headline.title).toContain("3 de 3 pessoas passam de 42 h");
    expect(headline.detail).toContain("EC 141/2026");
    expect(headline.detail).toContain("acordo ou convenção coletiva");
    data.settings.laborAgreement = { sixDays: true, updatedAt: "2026-12-19T12:00:00.000Z" };
    const agreed = legalWeekCheck(week, data.settings);
    expect(agreed.extraDays).toHaveLength(0);
    expect(agreed.overHours).toHaveLength(3);
    expect(legalWeekHeadline(agreed).detail).not.toContain("Seis dias");
  });

  it("5×2 de 8 h cabe; o texto avisa o próximo passo", () => {
    const data = workspace();
    const check = legalWeekCheck(getLiveWeek(data, START), data.settings);
    expect(check.overHours).toHaveLength(0);
    expect(check.extraDays).toHaveLength(0);
    const headline = legalWeekHeadline(check);
    expect(headline.tone).toBe("ok");
    expect(headline.detail).toContain("16/12/2027");
  });

  it("o conselheiro de cobertura recebe a lei da semana", () => {
    const data = workspace();
    expect(coverageCaseFor(data, START).law).toEqual({
      ec141: true,
      weeklyHours: 42,
      maxWorkDays: 5,
      agreement: false,
    });
  });
});

describe("Rotina de cada pessoa: almoço e hora extra combinada", () => {
  it("vale a linha mais recente até a data; empate: a última gravada", () => {
    const rows: PersonRoutine[] = [
      routine("A", { effectiveFrom: START, lunch: { start: "11:00", minutes: 60 } }),
      routine("A", { lunch: { start: "12:00", minutes: 60 } }),
      routine("A", { lunch: { start: "13:00", minutes: 60 } }),
      routine("B", { lunch: { start: "14:00", minutes: 60 } }),
    ];
    expect(routineOn(rows, "A", "2027-01-05")?.lunch?.start).toBe("11:00");
    expect(routineOn(rows, "A", NEXT)?.lunch?.start).toBe("13:00");
    expect(routineOn(rows, "A", "2027-01-03")).toBeUndefined();
    expect(routineOn(rows, "C", NEXT)).toBeUndefined();
  });

  it("o almoço cabe 1 h depois da entrada e 1 h antes da saída, também à noite", () => {
    expect(lunchFits(SHIFT, { start: "12:00", minutes: 60 })).toBe(true);
    expect(lunchFits(SHIFT, { start: "08:30", minutes: 60 })).toBe(false);
    expect(lunchFits(SHIFT, { start: "15:30", minutes: 60 })).toBe(false);
    expect(lunchFits(SHIFT, { start: "15:00", minutes: 60 })).toBe(true);
    const night: Shift = { start: "22:00", end: "06:00", breakMinutes: 60 };
    expect(lunchFits(night, { start: "02:00", minutes: 60 })).toBe(true);
    expect(lunchFits(night, { start: "05:30", minutes: 30 })).toBe(false);
  });

  it("aplica almoço e hora extra só onde cabem, sem forçar", () => {
    const base = routine("A", {
      lunch: { start: "12:30", minutes: 30 },
      overtime: { minutes: 60, weekdays: [0, 1, 2, 3, 4], at: "end" },
    });
    expect(applyRoutine(SHIFT, base, 0)).toEqual({
      start: "08:00",
      end: "18:00",
      breakMinutes: 30,
      breakStart: "12:30",
      overtimeMinutes: 60,
    });
    // Saturday: lunch only.
    expect(applyRoutine(SHIFT, base, 5)).toEqual({
      ...SHIFT,
      breakMinutes: 30,
      breakStart: "12:30",
    });
    // A short Saturday keeps its own break: the lunch does not fit.
    const short: Shift = { start: "08:00", end: "12:00", breakMinutes: 0 };
    expect(applyRoutine(short, base, 5)).toEqual(short);
    // Before the entry: the start moves and the shift says so.
    const early = routine("A", { overtime: { minutes: 30, weekdays: [2], at: "start" } });
    expect(applyRoutine(SHIFT, early, 2)).toEqual({
      ...SHIFT,
      start: "07:30",
      overtimeMinutes: 30,
      overtimeAt: "start",
    });
    // Never pushes the start to the day before.
    const dawn: Shift = { start: "00:30", end: "08:30", breakMinutes: 60 };
    const before = routine("A", { overtime: { minutes: 60, weekdays: [2], at: "start" } });
    expect(applyRoutine(dawn, before, 2)).toEqual(dawn);
    // Overtime already at the end: the routine adds only at the end, and
    // never beyond 2 h of planned overtime in a day.
    const already: Shift = { ...SHIFT, end: "19:00", overtimeMinutes: 90 };
    expect(applyRoutine(already, early, 2)).toEqual(already);
    const late = routine("A", { overtime: { minutes: 30, weekdays: [2], at: "end" } });
    expect(applyRoutine(already, late, 2)).toEqual({ ...already, end: "19:30", overtimeMinutes: 120 });
    const more = { ...already, end: "19:10", overtimeMinutes: 100 };
    expect(applyRoutine(more, late, 2)).toEqual(more);
  });

  it("recusa rotina fora dos limites e explica em português", () => {
    expect(() => validateRoutine({ lunch: { start: "12:00", minutes: 10 } })).toThrow(
      "almoço de 15 minutos a 2 horas",
    );
    expect(() =>
      validateRoutine({ overtime: { minutes: 150, weekdays: [0], at: "end" } }),
    ).toThrow("CLT, art. 59");
    expect(() =>
      validateRoutine({ overtime: { minutes: 60, weekdays: [], at: "end" } }),
    ).toThrow("Escolha em quais dias");
    expect(() =>
      validateRoutine({ overtime: { minutes: 60, weekdays: [1, 1], at: "end" } }),
    ).toThrow("Escolha em quais dias");
    expect(() => validateShift({ ...SHIFT, overtimeMinutes: 121 })).toThrow("CLT, art. 59");
    expect(() => validateShift({ ...SHIFT, breakStart: "07:00" })).toThrow("almoço");
    expect(() => validateShift({ ...SHIFT, overtimeAt: "start" })).toThrow(
      "hora extra combinada",
    );
  });

  it("resume a rotina em linguagem simples", () => {
    expect(
      routineSummary({
        lunch: { start: "12:00", minutes: 60 },
        overtime: { minutes: 60, weekdays: [0, 1, 2, 3, 4], at: "end" },
      }),
    ).toBe("Almoço às 12:00 (1h) · +1h extra seg a sex, depois da saída");
    expect(weekdaysText([0, 2, 4])).toBe("seg, qua e sex");
    expect(weekdaysText([5])).toBe("sábado");
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6])).toBe("todos os dias");
  });

  it("começa numa segunda, só para pessoas da equipe, e fica no histórico", () => {
    const data = workspace();
    const ana = idOf(data, "Ana");
    expect(() =>
      setPersonRoutine(data, [ana], { lunch: { start: "12:00", minutes: 60 } }, "2027-01-12"),
    ).toThrow("segunda-feira");
    expect(() =>
      setPersonRoutine(data, ["x"], { lunch: { start: "12:00", minutes: 60 } }, NEXT),
    ).toThrow("pessoa da equipe");
    const next = setPersonRoutine(data, [ana], { lunch: { start: "12:00", minutes: 60 } }, NEXT);
    expect(next.audit.at(-1)?.type).toBe("person_routine");
    expect(next.audit.at(-1)?.description).toContain("Almoço às 12:00 (1h) para Ana");
    expect(data.settings.personRoutines).toBeUndefined();
  });
});

describe("Rotina no motor da escala", () => {
  it("almoço próprio aparece na escala a partir da segunda escolhida", () => {
    const data = workspace();
    const ana = idOf(data, "Ana");
    const next = setPersonRoutine(data, [ana], { lunch: { start: "11:30", minutes: 60 } }, NEXT);
    const week = getWeek(next, NEXT);
    const days = week.days.filter((day) => day.working.includes(ana));
    expect(days.length).toBe(5);
    for (const day of days)
      expect(shiftOfPerson(day, ana)).toEqual({ ...SHIFT, breakStart: "11:30" });
    expect(week.minutes[ana]).toBe(40 * 60);
    expect(getWeek(next, START).days.some((day) => day.personShifts?.[ana])).toBe(false);
    expect(() => validateData(next)).not.toThrow();
  });

  it("hora extra combinada soma horas e conta como hora extra", () => {
    const data = workspace();
    const bia = idOf(data, "Bia");
    const next = setPersonRoutine(
      data,
      [bia],
      { overtime: { minutes: 60, weekdays: [0, 1, 2, 3, 4, 5, 6], at: "end" } },
      NEXT,
    );
    const week = getWeek(next, NEXT);
    expect(week.minutes[bia]).toBe(45 * 60);
    expect(weekOvertime(week, next.settings)[bia].overtimeMinutes).toBe(5 * 60);
    const day = week.days.find((item) => item.working.includes(bia))!;
    expect(shiftOfPerson(day, bia)).toMatchObject({ end: "18:00", overtimeMinutes: 60 });
    // The law reads the regular journey: 40 h, inside 42 h.
    const check = legalWeekCheck(week, next.settings);
    const row = check.people.find((person) => person.employeeId === bia)!;
    expect(row).toMatchObject({ minutes: 2700, plannedMinutes: 300, regularMinutes: 2400 });
    expect(check.overHours).toHaveLength(0);
  });

  it("rotina por cima do horário próprio, e volta ao horário de sempre", () => {
    const data = workspace();
    const caio = idOf(data, "Caio");
    let next = setStandingShift(data, [caio], { start: "10:00", end: "19:00", breakMinutes: 60 }, NEXT);
    next = setPersonRoutine(next, [caio], { lunch: { start: "14:00", minutes: 60 } }, NEXT);
    const day = getWeek(next, NEXT).days.find((item) => item.working.includes(caio))!;
    expect(shiftOfPerson(day, caio)).toEqual({
      start: "10:00",
      end: "19:00",
      breakMinutes: 60,
      breakStart: "14:00",
    });
    const back = setPersonRoutine(next, [caio], {}, "2027-01-18");
    const later = getWeek(back, "2027-01-18").days.find((item) => item.working.includes(caio))!;
    expect(shiftOfPerson(later, caio).breakStart).toBeUndefined();
    expect(shiftOfPerson(later, caio).start).toBe("10:00");
  });

  it("semana publicada continua válida depois que a rotina muda", () => {
    const data = workspace();
    const ana = idOf(data, "Ana");
    const withLunch = setPersonRoutine(
      data,
      [ana],
      {
        lunch: { start: "12:30", minutes: 45 },
        overtime: { minutes: 30, weekdays: [0, 1, 2], at: "start" },
      },
      NEXT,
    );
    const published = publishWeek(withLunch, NEXT);
    const changed = setPersonRoutine(published, [ana], {}, NEXT);
    expect(() => validateData(changed)).not.toThrow();
    // The published week keeps what was sent; the live week moves on.
    const sent = getWeek(changed, NEXT).days.find(
      (day) => day.working.includes(ana) && day.weekday <= 2,
    )!;
    expect(shiftOfPerson(sent, ana)).toMatchObject({ start: "07:30", breakStart: "12:30" });
    const live = getLiveWeek(changed, NEXT).days[sent.weekday];
    expect(live.working).toContain(ana);
    expect(live.personShifts?.[ana]).toBeUndefined();
  });

  it("salvar configurações antigas não apaga as rotinas", () => {
    const data = workspace();
    const ana = idOf(data, "Ana");
    const next = setPersonRoutine(data, [ana], { lunch: { start: "12:00", minutes: 60 } }, NEXT);
    const saved = updateSettings(next, { ...data.settings, companyName: "Nova" });
    expect(saved.settings.personRoutines).toHaveLength(1);
  });

  it("o arquivo recusa rotina de pessoa que não existe", () => {
    const data = workspace();
    data.settings.personRoutines = [routine("ninguem", { lunch: { start: "12:00", minutes: 60 } })];
    expect(() => validateData(data)).toThrow("Rotina de colaborador inexistente.");
  });
});

describe("Mapa do dia e almoços escalonados", () => {
  const office = () => workspace({ openDays: [0, 1, 2, 3, 4], need: 2 });

  it("sem horário de almoço: ninguém sai do mapa, e o mapa avisa", () => {
    const data = office();
    const map = dayMap(getLiveWeek(data, NEXT), NEXT);
    expect(map.rows).toHaveLength(3);
    expect(map.unplacedBreaks).toEqual(["Ana", "Bia", "Caio"]);
    expect(map.gaps).toEqual([]);
    expect(map.axis).toEqual({ start: 480, end: 1020 });
    expect(map.lowest).toEqual({ present: 3, needed: 2 });
  });

  it("todos almoçando ao meio-dia: mostra o buraco e quem está no almoço", () => {
    const data = office();
    const next = setPersonRoutine(
      data,
      data.employees.map((employee) => employee.id),
      { lunch: { start: "12:00", minutes: 60 } },
      NEXT,
    );
    const week = getLiveWeek(next, NEXT);
    const map = dayMap(week, NEXT);
    expect(map.gaps).toEqual([
      { start: 720, end: 780, present: 0, needed: 2, atLunch: ["Ana", "Bia", "Caio"] },
    ]);
    expect(map.lunchOverlaps).toEqual([
      { start: 720, end: 780, names: ["Ana", "Bia", "Caio"] },
    ]);
    expect(map.unplacedBreaks).toEqual([]);
    const plan = suggestLunches(week);
    expect(plan.suggestions.map((row) => [row.name, row.start, row.before])).toEqual([
      ["Ana", "12:00", "12:00"],
      ["Bia", "11:00", "12:00"],
      ["Caio", "13:00", "12:00"],
    ]);
    expect(plan.before).toEqual({ present: 0, needed: 2 });
    expect(plan.after).toEqual({ present: 2, needed: 2 });
    expect(plan.overlapsBefore).toBe(5);
    expect(plan.overlapsAfter).toBe(0);
    // Applying the suggestion closes every gap of the week.
    let applied = next;
    for (const row of plan.suggestions)
      applied = setPersonRoutine(
        applied,
        [row.employeeId],
        { lunch: { start: row.start, minutes: row.minutes } },
        NEXT,
      );
    const after = getLiveWeek(applied, NEXT);
    for (const day of after.days.filter((item) => !item.closed))
      expect(dayMap(after, day.date).gaps).toEqual([]);
    // Deterministic.
    expect(suggestLunches(week)).toEqual(plan);
  });

  it("turno da noite aparece no dia seguinte até a saída", () => {
    const night: Shift = { start: "22:00", end: "06:00", breakMinutes: 60 };
    const data = workspace({ shift: night, need: 1 });
    const week = getLiveWeek(data, NEXT);
    const tuesday = addDays(NEXT, 1);
    const map = dayMap(week, tuesday);
    const spill = map.rows.filter((row) => row.fromPreviousDay);
    expect(spill.length).toBe(week.days[0].working.length);
    expect(spill[0].spans[0].start).toBe(0);
    expect(spill.at(-1)!.spans.at(-1)!.end).toBe(360);
    expect(map.steps[0]).toMatchObject({ start: 0, present: spill.length });
    expect(map.axis.end).toBe(1800);
  });

  it("com os períodos de Planejar equipe, a necessidade muda ao longo do dia", () => {
    const data = office();
    const staffing = {
      days: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        periods:
          weekday === 0
            ? [
                { start: "08:00", end: "12:00", posts: 1 },
                { start: "12:00", end: "17:00", posts: 3 },
              ]
            : [],
      })),
    } as unknown as StaffingInput;
    const map = dayMap(getLiveWeek(data, NEXT), NEXT, { staffing });
    expect(map.needSource).toBe("periods");
    expect(map.steps.find((step) => step.start === 480)?.needed).toBe(1);
    expect(map.steps.find((step) => step.start === 840)?.needed).toBe(3);
    // A day without periods falls back to the day's minimum.
    expect(dayMap(getLiveWeek(data, NEXT), addDays(NEXT, 1), { staffing }).needSource).toBe(
      "minimum",
    );
  });
});

describe("Planejar equipe e chamadas sob a nova lei", () => {
  it("a comparação com o funcionamento desconta almoços com horário", () => {
    const data = workspace({ openDays: [0, 1, 2, 3, 4], need: 2 });
    const input = {
      ...defaultStaffingInput(),
      days: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        periods: weekday < 5 ? [{ start: "08:00", end: "17:00", posts: 3 }] : [],
      })),
    };
    const plain = compareRosterToStaffing(data, NEXT, input);
    expect(plain.gaps).toEqual([]);
    expect(plain.breaksUnpositioned).toBe(true);
    const lunch = setPersonRoutine(
      data,
      data.employees.map((employee) => employee.id),
      { lunch: { start: "12:00", minutes: 60 } },
      NEXT,
    );
    const result = compareRosterToStaffing(lunch, NEXT, input);
    expect(result.breaksUnpositioned).toBe(false);
    expect(result.gaps).toHaveLength(5);
    expect(result.gaps[0]).toEqual({ weekday: 0, start: "12:00", end: "13:00", missingPosts: 3 });
    expect(result.warnings[1]).toContain("almoços com horário definido");
  });

  it("chamar para um 6º dia pede confirmação sem acordo coletivo", () => {
    const data = workspace({ openDays: [0, 1, 2, 3, 4, 5, 6], need: 1 });
    const week = getLiveWeek(data, NEXT);
    const day = week.days.find((item) => item.off.length > 0)!;
    const called = day.off[0];
    const preview = previewExtraDuties(data, [{ date: day.date, employeeId: called }]);
    const warning = preview.newWarnings.find((issue) => issue.code === "law_work_days");
    expect(warning?.message).toContain("6 dias nesta semana");
    expect(warning?.message).toContain("EC 141/2026");
    expect(() => applyExtraDuties(data, preview)).toThrow("Confirme");
    expect(() =>
      applyExtraDuties(data, preview, { acknowledgeWarnings: true }),
    ).not.toThrow();
    data.settings.laborAgreement = { sixDays: true, updatedAt: "2026-12-19T12:00:00.000Z" };
    expect(
      previewExtraDuties(data, [{ date: day.date, employeeId: called }]).newWarnings.some(
        (issue) => issue.code === "law_work_days",
      ),
    ).toBe(false);
  });
});

describe("Adaptar à nova jornada", () => {
  const sixDays = () =>
    workspace({
      names: ["Ana", "Bia", "Caio", "Davi", "Eva", "Fábio"],
      mode: "6X1",
      workDays: 6,
      rhythm: "rotating",
      need: 5,
      hours: 44,
    });

  it("6×1 vira 5×2 sem mexer nas horas de 8 h e mostra o que falta cobrir", () => {
    const data = sixDays();
    const result = lawAdaptation(data, NEXT);
    expect(result.law).toMatchObject({ ec141: true, weeklyHours: 42, maxWorkDays: 5 });
    expect(result.now.extraDays).toHaveLength(6);
    expect(result.now.overHours).toHaveLength(6);
    expect(result.fits).toBe(false);
    const plan = result.plan!;
    expect(plan.change?.mode).toBe("5X2");
    expect(plan.workDays).toBe(5);
    expect(plan.trims).toEqual([]);
    expect(plan.limits.contract).toEqual({ from: 44, to: 42 });
    expect(plan.check.extraDays).toHaveLength(0);
    expect(plan.check.overHours).toHaveLength(0);
    // 6 people × 5 days = 30 for 35 needed: the advice shows the way, never 6×1.
    expect(plan.advice.status).toBe("short");
    expect(plan.advice.strategies.some((s) => s.kind === "more-days")).toBe(false);
    expect(result.closeOne[0]).toEqual({ weekday: 0, people: 6 });

    const next = applyLawPlan(data, result, { limits: true });
    expect(() => validateData(next)).not.toThrow();
    expect(modelForWeek(next, NEXT).mode).toBe("5X2");
    // Nobody works 7 days in a row at the change: the best start of the new
    // rotation and, when that is not enough, a rest moved in the first week
    // (the person keeps five work days).
    // Ana rested on Monday 04/01 and worked the six days after it: she rests
    // on Monday 11/01 and works her Wednesday off instead.
    expect(result.transition).toEqual([]);
    expect(plan.firstWeek).toHaveLength(1);
    expect(plan.firstWeek[0]).toMatchObject({
      employeeId: "F1",
      name: "Ana",
      date: "2027-01-11",
      compensateDate: "2027-01-13",
    });
    expect(next.events.filter((event) => event.kind === "dayoff")).toMatchObject([
      { employeeId: "F1", date: "2027-01-11", compensateDate: "2027-01-13" },
    ]);
    const first = getLiveWeek(next, NEXT);
    expect(first.days[0].working).not.toContain("F1");
    expect(first.days[2].working).toContain("F1");
    expect(next.audit.at(-1)?.description).toContain("Ana (11/01/2027)");
    for (const monday of [NEXT, addDays(NEXT, 7)])
      expect(
        getLiveWeek(next, monday).issues.filter((issue) => issue.code === "consecutive_days"),
      ).toEqual([]);
    expect(getLiveWeek(next, START).model).toBe("6X1");
    expect(next.settings.contractWeeklyHours).toBe(42);
    expect(next.audit.at(-1)?.type).toBe("law_adaptation");
    for (let week = 0; week < 6; week++) {
      const live = getLiveWeek(next, addDays(NEXT, week * 7));
      for (const employee of live.employees)
        expect(live.days.filter((day) => day.working.includes(employee.id)).length).toBeLessThanOrEqual(5);
    }
    // The original is untouched.
    expect(data.modelVersions).toHaveLength(1);
  });

  it("5×2 de 9 h: os dias ficam com 8h24 (saída mais cedo)", () => {
    const data = workspace({
      names: ["Ana", "Bia", "Caio", "Davi", "Eva"],
      openDays: [0, 1, 2, 3, 4, 5],
      rhythm: "rotating",
      need: 3,
      hours: 44,
      shift: { start: "07:00", end: "17:00", breakMinutes: 60 },
    });
    const result = lawAdaptation(data, NEXT);
    const plan = result.plan!;
    expect(plan.change?.mode).toBe("5X2");
    expect(plan.trims).toHaveLength(6);
    expect(plan.trims[0].after).toEqual({ start: "07:00", end: "16:24", breakMinutes: 60 });
    expect(plan.check.overHours).toHaveLength(0);
    const next = applyLawPlan(data, result, { limits: false });
    expect(next.settings.contractWeeklyHours).toBe(44);
    expect(getLiveWeek(next, NEXT).days[0].shift.end).toBe("16:24");
    expect(() => validateData(next)).not.toThrow();
  });

  it("com acordo coletivo, o 6×1 continua e só as horas cabem em 42 h", () => {
    const data = sixDays();
    data.settings.laborAgreement = { sixDays: true, updatedAt: "2026-12-19T12:00:00.000Z" };
    const plan = lawAdaptation(data, NEXT).plan!;
    expect(plan.change?.mode).toBe("6X1");
    expect(plan.trims[0].after.end).toBe("16:00"); // 7 h × 6 = 42 h
    expect(plan.check.overHours).toHaveLength(0);
  });

  it("escala que já cabe não recebe proposta", () => {
    const data = workspace({ openDays: [0, 1, 2, 3, 4] });
    const result = lawAdaptation(data, NEXT);
    expect(result.fits).toBe(true);
    expect(result.plan).toBeNull();
    expect(() => applyLawPlan(data, result, { limits: true })).toThrow("já cabe");
  });

  it("só aceita segunda-feira futura", () => {
    const data = workspace();
    expect(() => lawAdaptation(data, "2026-12-14")).toThrow("segunda-feira futura");
    expect(() => lawAdaptation(data, "2027-01-12")).toThrow("segunda-feira");
  });

  it("escolhe o começo das folgas novas sem 7 dias seguidos na virada", () => {
    // 5×2 slots; the old 6×1 week ended with 6, 5, 4, 3, 2 and 1 work days in a row.
    const slots = [48, 24, 12, 6, 3, 65];
    const tails = [6, 5, 4, 3, 2, 1];
    const first = (mask: number) => [0, 1, 2, 3, 4, 5, 6].find((day) => mask & (1 << day))!;
    const over = (order: number[]) =>
      order.filter((mask, position) => tails[position] + first(mask) > 6).length;
    const sorted = (list: number[]) => [...list].sort((a, b) => a - b);
    // Fixed rests: everyone starts safe and keeps the rest day they had.
    const keep = [0, 1, 2, 3, 4, 5].map((day) => 1 << day);
    const fixed = startOrder(slots, false, tails, keep);
    expect(sorted(fixed)).toEqual(sorted(slots));
    expect(over(fixed)).toBe(0);
    fixed.forEach((mask, position) => expect(mask & keep[position]).not.toBe(0));
    // Rotating rests keep the gentle cycle (never more than 5 days in a row):
    // only its phase changes, so one person is left for a moved rest.
    const rotating = startOrder(slots, true, tails);
    expect(sorted(rotating)).toEqual(sorted(slots));
    rotating.forEach((mask, index) =>
      expect(transitionRun(mask, rotating[(index + 1) % 6])).toBeLessThanOrEqual(5),
    );
    expect(over(rotating)).toBe(1);
    expect(over(slots)).toBeGreaterThan(1);
  });

  it("corta o fim do dia sem invalidar o horário", () => {
    expect(trimShift(SHIFT, 420)).toEqual({ ...SHIFT, end: "16:00" });
    expect(trimShift(SHIFT, 600)).toEqual(SHIFT);
    expect(trimShift({ start: "22:00", end: "07:00", breakMinutes: 60 }, 480)).toEqual({
      start: "22:00",
      end: "07:00",
      breakMinutes: 60,
    });
    expect(trimShift({ start: "22:00", end: "08:00", breakMinutes: 60 }, 504)).toEqual({
      start: "22:00",
      end: "07:24",
      breakMinutes: 60,
    });
  });
});
