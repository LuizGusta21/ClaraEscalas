// Regressions of the CLARA 2.14 audit: each block pins one finding that was
// proven wrong in 2.13 and is fixed now.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createWorkspace } from "../domain/setup";
import { getHolidays, getLiveWeek, getWeek } from "../domain/engine";
import { mondayOf, weeksBetween } from "../domain/dates";
import { publishWeek } from "../domain/publication";
import {
  applyDayOff,
  applyExtraDuties,
  applyShiftChange,
  previewDayOff,
  previewExtraDuties,
  previewShiftChange,
} from "../domain/adjustments";
import { suggestLunches } from "../domain/dayMap";
import { suggestOvertimeCover } from "../domain/capacity";
import {
  analysisCsv,
  analysisPeriod,
  analyzeSchedule,
  overtimeCostHeader,
} from "../domain/analytics";
import {
  adviseCoverageFor,
  applyCoverCalls,
  coverageCaseFor,
  planCoverCalls,
} from "../domain/coveragePlan";
import { adviseCoverage } from "../domain/coverageAdvisor";
import {
  employeesForWeek,
  isRestDay,
  modelForWeek,
  restAssignmentFor,
  versionCycleLength,
} from "../domain/rotation";
import {
  decideHolidays,
  saveHoliday,
  updateSettings,
} from "../domain/mutations";
import { changeTeam } from "../domain/ruleChanges";
import {
  breakEvenHours,
  costSettings,
  DEFAULT_COSTS,
  employerCost,
  isOfficialHoliday,
  isPremiumDay,
  overtimeCost,
  overtimeOf,
  premiumDay,
  weekOvertime,
} from "../domain/overtime";
import {
  divisorFor,
  followingDivisor,
  legalWeekCheck,
  legalWeekHeadline,
} from "../domain/laborLaw";
import { applyLawPlan, lawAdaptation } from "../domain/lawAdaptation";
import { setPersonRoutine } from "../domain/personRoutines";
import { setStandingShift } from "../domain/standingShifts";
import type { AppData } from "../domain/types";

const MON = "2027-01-04"; // EC 141/2026 in force: 42 h and 5 days a week
const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };
const ALL = [0, 1, 2, 3, 4, 5, 6];

// A fixed "today" (Saturday, 19/12/2026): the weeks above stay in the future.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
});
afterAll(() => vi.useRealTimers());

function team(
  options: {
    names?: string[];
    minimum?: number;
    contract?: number;
    shift?: { start: string; end: string; breakMinutes: number };
    salary?: number;
    start?: string;
  } = {},
): AppData {
  const names = options.names ?? ["Ana", "Bia", "Caio", "Davi", "Eva"];
  const shift = options.shift ?? SHIFT;
  const data = createWorkspace({
    companyName: "Loja",
    names,
    slotEmployees: names.map((_, index) => index),
    mode: "5X2",
    startDate: options.start ?? MON,
    weekdayShift: shift,
    saturdayShift: shift,
    openDays: ALL,
    rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
    coverage: Array(7).fill(options.minimum ?? 0),
    contractWeeklyHours: options.contract ?? 40,
    holidayScope: "national",
    ...(options.salary !== undefined ? { monthlySalary: options.salary } : {}),
  });
  // Holidays are a separate subject (point 2): keep these weeks plain.
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
const idOf = (data: AppData, name: string) =>
  data.employees.find((employee) => employee.name === name)!.id;

describe("1 · hora extra planejada e os dias da EC 141/2026", () => {
  it("chamadas além dos 5 dias ficam marcadas e só salvam com o “ciente”", () => {
    // Five people, four needed every day: 28 shifts, 25 by the rotation.
    const data = team({ minimum: 4 });
    const cover = suggestOvertimeCover(data, MON);
    expect(cover.uncovered).toEqual([]);
    expect(cover.suggestions.length).toBe(3);
    // Everyone already works 5 days: each call is a 6th day, and says so.
    for (const call of cover.suggestions) {
      expect(call.beyondLaw).toBe(true);
      expect(call.workDays).toBe(6);
    }
    const plan = planCoverCalls(data, MON, 1);
    expect(plan.lawWorkDays).toBe(5);
    expect(plan.lawNotes.map((note) => note.workDays)).toEqual([6, 6, 6]);
    expect(() => applyCoverCalls(data, plan)).toThrow("EC 141/2026");
    const next = applyCoverCalls(data, plan, { acknowledgeLaw: true });
    const check = legalWeekCheck(getWeek(next, MON), next.settings, next.events);
    expect(check.extraDays).toHaveLength(3);
    // The calls are overtime, not regular journey: nobody passes 42 h.
    expect(check.overHours).toHaveLength(0);
  });

  it("quem ainda cabe nos 5 dias é chamado antes, mesmo custando mais hora extra", () => {
    const data = team({ minimum: 4 });
    // Eva takes one day of vacation: she works 4 days, and has a weekly
    // limit of 24 h, so her call costs more overtime than anyone else's.
    const eva = idOf(data, "Eva");
    data.employees = data.employees.map((employee) =>
      employee.id === eva ? { ...employee, maxWeeklyHours: 24 } : employee,
    );
    const before = getWeek(data, MON);
    const evaWorks = before.days.filter((day) => day.working.includes(eva));
    data.events.push({
      id: "vacation",
      kind: "absence",
      employeeId: eva,
      start: evaWorks[0].date,
      end: evaWorks[0].date,
      category: "Férias",
      privateNote: "",
      createdAt: "2026-12-01T00:00:00.000Z",
      reason: "Férias",
    });
    const week = getWeek(data, MON);
    const short = week.days.filter(
      (day) => !day.closed && day.working.length < day.minimum,
    );
    // The first short day on which Eva rests and may be called.
    const callable = short.find(
      (day) => day.off.includes(eva) && !day.unavailable.includes(eva),
    );
    expect(callable).toBeDefined();
    const cover = suggestOvertimeCover(data, MON);
    const evaCalls = cover.suggestions.filter((call) => call.employeeId === eva);
    expect(evaCalls).toHaveLength(1);
    expect(evaCalls[0].beyondLaw).toBeUndefined();
    // Without the law first, the cheaper 6th day of someone else would win.
    const calledEva = getLiveWeek(
      {
        ...data,
        events: [
          ...data.events,
          {
            id: "probe",
            kind: "extra",
            date: evaCalls[0].date,
            employeeId: eva,
            createdAt: "2026-12-01T00:00:00.000Z",
            reason: "probe",
          },
        ],
      },
      MON,
    );
    expect(weekOvertime(calledEva, data.settings)[eva].overtimeMinutes).toBe(
      16 * 60,
    );
  });

  it("antes da EC 141 (6 dias permitidos) nada é marcado", () => {
    const data = team({ minimum: 4, start: "2026-11-02" });
    const cover = suggestOvertimeCover(data, "2026-11-02");
    expect(cover.suggestions.length).toBe(3);
    expect(cover.suggestions.some((call) => call.beyondLaw)).toBe(false);
    const plan = planCoverCalls(data, "2026-11-02", 1);
    expect(plan.lawNotes).toEqual([]);
    expect(() => applyCoverCalls(data, plan)).not.toThrow();
  });
});

describe("3 · o divisor da hora acompanha a jornada do contrato", () => {
  const data44 = () =>
    team({
      contract: 44,
      salary: 2200,
      shift: { start: "08:00", end: "17:48", breakMinutes: 60 },
    });

  it("44 h → 42 h leva o divisor de 220 para 210 e registra no histórico", () => {
    const data = data44();
    expect(costSettings(data.settings).monthlyDivisor).toBe(220);
    expect(followingDivisor(data.settings, 42)).toEqual({ from: 220, to: 210 });
    const next = updateSettings(data, { contractWeeklyHours: 42 });
    expect(costSettings(next.settings).monthlyDivisor).toBe(210);
    expect(next.audit.at(-1)!.description).toContain(
      "O divisor da hora passou de 220 para 210 (42 h por semana).",
    );
    // The hour is worth 2200 ÷ 210, not 2200 ÷ 220.
    expect(divisorFor(42)).toBe(210);
    expect(divisorFor(40)).toBe(200);
  });

  it("a adaptação à lei também atualiza o divisor", () => {
    const data = data44();
    const adaptation = lawAdaptation(data, "2027-01-11");
    expect(adaptation.plan?.limits.contract?.to).toBe(42);
    const next = applyLawPlan(data, adaptation, { limits: true });
    expect(next.settings.contractWeeklyHours).toBe(42);
    expect(costSettings(next.settings).monthlyDivisor).toBe(210);
  });

  it("um divisor escolhido pelo gestor fica como está", () => {
    const data = data44();
    const custom = updateSettings(data, {
      costs: { ...costSettings(data.settings), monthlyDivisor: 180 },
    });
    expect(followingDivisor(custom.settings, 42)).toBeNull();
    const next = updateSettings(custom, { contractWeeklyHours: 42 });
    expect(costSettings(next.settings).monthlyDivisor).toBe(180);
    // Changing hours and divisor together keeps the divisor typed.
    const both = updateSettings(data, {
      contractWeeklyHours: 42,
      costs: { ...costSettings(data.settings), monthlyDivisor: 230 },
    });
    expect(costSettings(both.settings).monthlyDivisor).toBe(230);
  });
});

describe("6 · a lei lê a chamada no dia de folga como hora extra", () => {
  it("uma chamada não vira “48 h de jornada normal”", () => {
    const data = team();
    const week = getWeek(data, MON);
    const day = week.days.find((item) => item.off.length > 0)!;
    const employeeId = day.off[0];
    const preview = previewExtraDuties(data, [{ date: day.date, employeeId }]);
    const next = applyExtraDuties(data, preview, { acknowledgeWarnings: true });
    const check = legalWeekCheck(getWeek(next, MON), next.settings, next.events);
    const person = check.people.find((item) => item.employeeId === employeeId)!;
    expect(person.minutes).toBe(48 * 60);
    expect(person.calledMinutes).toBe(8 * 60);
    expect(person.regularMinutes).toBe(40 * 60);
    expect(person.overMinutes).toBe(0);
    // The 6th day still counts as a work day, beyond the 5 of the law.
    expect(person.workDays).toBe(6);
    expect(check.overHours).toHaveLength(0);
    expect(check.extraDays.map((item) => item.employeeId)).toEqual([
      employeeId,
    ]);
    expect(legalWeekHeadline(check).title).toBe(
      "Nesta semana, 1 de 5 pessoas trabalha mais de 5 dias.",
    );
    // The overtime panel counts the same 8 h.
    expect(
      weekOvertime(getWeek(next, MON), next.settings)[employeeId]
        .overtimeMinutes,
    ).toBe(8 * 60);
  });

  it("o dia trabalhado para compensar uma folga é jornada normal", () => {
    const data = team();
    const week = getWeek(data, MON);
    const ana = idOf(data, "Ana");
    const workDay = week.days.find((day) => day.working.includes(ana))!;
    const restDay = week.days.find(
      (day) => day.off.includes(ana) && !day.closed,
    )!;
    const preview = previewDayOff(data, {
      date: workDay.date,
      employeeId: ana,
      compensateDate: restDay.date,
    });
    const next = applyDayOff(data, preview, { acknowledgeWarnings: true });
    const after = getWeek(next, MON);
    const check = legalWeekCheck(after, next.settings, next.events);
    const person = check.people.find((item) => item.employeeId === ana)!;
    expect(person.workDays).toBe(5);
    expect(person.calledMinutes).toBe(0);
    expect(person.regularMinutes).toBe(40 * 60);
    expect(check.extraDays).toHaveLength(0);
  });
});

describe("4 · a mesma hora extra custa o mesmo, qualquer que seja a folga", () => {
  const costs = {
    monthlyDivisor: 220,
    overtimePercent: 50,
    sundayHolidayPercent: 100,
    defaultMonthlySalary: 2200,
    salaries: {},
  };
  const week = (hours: number[], flags: { called?: number[] } = {}) =>
    hours.map((value, weekday) => ({
      date: `2027-01-${String(4 + weekday).padStart(2, "0")}`,
      weekday,
      minutes: value * 60,
      premium: weekday === 6,
      ...(flags.called?.includes(weekday) ? { called: true } : {}),
    }));

  it("48 h com folga no domingo ou na segunda: 4 h a 50% nos dois casos", () => {
    const restSunday = overtimeOf(week([8, 8, 8, 8, 8, 8, 0]), 44 * 60);
    const restMonday = overtimeOf(week([0, 8, 8, 8, 8, 8, 8]), 44 * 60);
    for (const result of [restSunday, restMonday]) {
      expect(result.overtimeMinutes).toBe(240);
      expect(result.premiumOvertimeMinutes).toBe(0);
      expect(
        overtimeCost(
          result.normalOvertimeMinutes,
          result.premiumOvertimeMinutes,
          costs,
        ),
      ).toBeCloseTo(60, 6);
    }
  });

  it("a chamada é a hora extra do próprio dia: segunda a 50%, domingo a 100%", () => {
    // Works Wednesday to Sunday (40 h) and is called on Monday, a rest day.
    const monday = overtimeOf(week([8, 0, 8, 8, 8, 8, 8], { called: [0] }), 40 * 60);
    expect(monday.normalOvertimeMinutes).toBe(480);
    expect(monday.premiumOvertimeMinutes).toBe(0);
    expect(monday.days[0].overtimeMinutes).toBe(480);
    // Works Monday to Friday and is called on the Sunday rest.
    const sunday = overtimeOf(week([8, 8, 8, 8, 8, 0, 8], { called: [6] }), 40 * 60);
    expect(sunday.premiumOvertimeMinutes).toBe(480);
    expect(sunday.days[6].overtimeMinutes).toBe(480);
  });

  it("os totais não dependem da ordem dos dias (300 semanas sorteadas)", () => {
    let seed = 20261220;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (let round = 0; round < 300; round++) {
      const days = Array.from({ length: 7 }, (_, weekday) => ({
        date: `d${weekday}`,
        weekday,
        minutes: random() < 0.25 ? 0 : 240 + Math.floor(random() * 9) * 30,
        premium: random() < 0.3,
        ...(random() < 0.2 ? { planned: 60 } : {}),
        ...(random() < 0.2 ? { called: true } : {}),
      }));
      const limit = 1800 + Math.floor(random() * 9) * 60;
      const daily = random() < 0.5 ? 480 : undefined;
      const base = overtimeOf(days, limit, daily);
      const shuffled = [...days].sort(() => random() - 0.5);
      const other = overtimeOf(shuffled, limit, daily);
      expect(other.overtimeMinutes).toBe(base.overtimeMinutes);
      expect(other.premiumOvertimeMinutes).toBe(base.premiumOvertimeMinutes);
      // Never more overtime than the hours worked, nor counted twice.
      expect(base.overtimeMinutes).toBeLessThanOrEqual(base.minutes);
      for (const day of base.days)
        expect(day.overtimeMinutes).toBeLessThanOrEqual(day.minutes);
    }
  });

  it("na semana real, a chamada numa folga de dia útil não usa o adicional de domingo", () => {
    const data = team();
    const week0 = getWeek(data, MON);
    // Someone who works on Sunday and rests on a weekday.
    const sundayWorker = week0.days[6].working.find((id) =>
      week0.days.slice(0, 6).some((day) => day.off.includes(id)),
    )!;
    expect(sundayWorker).toBeDefined();
    const rest = week0.days.find(
      (day) => day.weekday < 6 && day.off.includes(sundayWorker),
    )!;
    const preview = previewExtraDuties(data, [
      { date: rest.date, employeeId: sundayWorker },
    ]);
    const next = applyExtraDuties(data, preview, { acknowledgeWarnings: true });
    const result = weekOvertime(getWeek(next, MON), next.settings, next.events)[
      sundayWorker
    ];
    expect(result.overtimeMinutes).toBe(480);
    expect(result.premiumOvertimeMinutes).toBe(0);
    expect(result.days[rest.weekday].overtimeMinutes).toBe(480);
  });

  it("domingo como dia normal da escala usa o adicional de dia normal, salvo se a convenção pagar todo domingo", () => {
    const data = team();
    data.settings.dailyHoursLimit = 7; // each 8 h day has 1 h above the day
    const week0 = getWeek(data, MON);
    const sundayWorker = week0.days[6].working[0];
    expect(sundayWorker).toBeDefined();
    const plain = weekOvertime(week0, data.settings)[sundayWorker];
    expect(plain.overtimeMinutes).toBe(300);
    expect(plain.days[6].overtimeMinutes).toBe(60);
    expect(plain.premiumOvertimeMinutes).toBe(0);
    const everySunday = weekOvertime(week0, {
      ...data.settings,
      costs: { ...costSettings(data.settings), everySundayPremium: true },
    })[sundayWorker];
    expect(everySunday.overtimeMinutes).toBe(300);
    expect(everySunday.premiumOvertimeMinutes).toBe(60);
  });

  it("a chamada no domingo de folga usa o adicional de domingo", () => {
    const data = team();
    const week0 = getWeek(data, MON);
    const restingSunday = week0.days[6].off[0];
    expect(restingSunday).toBeDefined();
    const preview = previewExtraDuties(data, [
      { date: week0.days[6].date, employeeId: restingSunday },
    ]);
    const next = applyExtraDuties(data, preview, { acknowledgeWarnings: true });
    const result = weekOvertime(getWeek(next, MON), next.settings, next.events)[
      restingSunday
    ];
    expect(result.overtimeMinutes).toBe(480);
    expect(result.premiumOvertimeMinutes).toBe(480);
    expect(result.days[6].overtimeMinutes).toBe(480);
  });

  it("premiumDay: domingo só quando chamado ou pela convenção", () => {
    expect(premiumDay({ weekday: 6 }, false)).toBe(false);
    expect(premiumDay({ weekday: 6 }, true)).toBe(true);
    expect(premiumDay({ weekday: 6 }, false, { everySundayPremium: true })).toBe(
      true,
    );
    expect(premiumDay({ weekday: 3 }, true, { everySundayPremium: true })).toBe(
      false,
    );
  });
});

describe("2 · ponto facultativo e data da empresa não são feriado no custo", () => {
  it("só feriado oficial (nacional, estadual, municipal) usa o adicional", () => {
    const holiday = (level: "national" | "state" | "municipal" | "optional" | "custom") => ({
      weekday: 2,
      holiday: {
        id: level,
        date: "2027-01-06",
        title: level,
        level,
        operation: "open" as const,
        verification: "confirmed" as const,
      },
    });
    expect(isPremiumDay(holiday("national") as never)).toBe(true);
    expect(isPremiumDay(holiday("state") as never)).toBe(true);
    expect(isPremiumDay(holiday("municipal") as never)).toBe(true);
    expect(isPremiumDay(holiday("optional") as never)).toBe(false);
    expect(isPremiumDay(holiday("custom") as never)).toBe(false);
    expect(isPremiumDay({ weekday: 6 })).toBe(true);
    expect(isOfficialHoliday(undefined)).toBe(false);
  });

  it("na semana real, a chamada num ponto facultativo custa como dia normal", () => {
    // Vitória da Conquista scope: 28/12/2026 is a ponto facultativo (Monday).
    const data = team({ start: "2026-12-21" });
    data.settings.holidayScope = "vitoria-da-conquista";
    data.dismissedHolidays = [];
    const week = getWeek(data, "2026-12-28");
    expect(week.days[0].holiday?.level).toBe("optional");
    expect(isPremiumDay(week.days[0])).toBe(false);
    const resting = week.days[0].off[0];
    expect(resting).toBeDefined();
    const preview = previewExtraDuties(data, [
      { date: "2026-12-28", employeeId: resting },
    ]);
    const next = applyExtraDuties(data, preview, { acknowledgeWarnings: true });
    const result = weekOvertime(
      getWeek(next, "2026-12-28"),
      next.settings,
      next.events,
    )[resting];
    expect(result.overtimeMinutes).toBe(480);
    expect(result.premiumOvertimeMinutes).toBe(0);
  });

  it("“abrimos em todas”: uma decisão para várias datas, sem mexer em semana publicada", () => {
    const data = team({ start: "2027-01-04" });
    data.dismissedHolidays = [];
    const year = getHolidays(data, 2027).filter(
      (holiday) => holiday.operation === "needs_review",
    );
    expect(year.length).toBeGreaterThan(5);
    const result = decideHolidays(data, year, "open");
    expect(result.skipped).toEqual([]);
    expect(result.decided).toHaveLength(year.length);
    const after = getHolidays(result.next, 2027);
    for (const holiday of result.decided) {
      const saved = after.find((item) => item.id === holiday.id)!;
      expect(saved.operation).toBe("open");
      expect(saved.verification).toBe("confirmed");
      expect(saved.title).toBe(holiday.title);
      expect(saved.level).toBe(holiday.level);
    }
    expect(result.next.audit.at(-1)!.description).toContain(
      "“Aberta normalmente”",
    );
    // An open, confirmed holiday leaves no pending warning on its day.
    const christmas = getWeek(result.next, mondayOf("2027-12-25")).days.find(
      (day) => day.date === "2027-12-25",
    )!;
    expect(christmas.closed).toBe(false);
    expect(
      christmas.issues.some((issue) => issue.code === "holiday_pending"),
    ).toBe(false);
    // The original data is untouched.
    expect(
      getHolidays(data, 2027).every(
        (holiday) => holiday.operation === "needs_review",
      ),
    ).toBe(true);

    // The week of Tiradentes (21/04/2027) was decided and published: a later
    // "fechamos em todas" leaves it as it was and says so.
    const tiradentes = year.find((holiday) => holiday.date === "2027-04-21")!;
    const published = publishWeek(
      saveHoliday(data, {
        ...tiradentes,
        operation: "open",
        verification: "confirmed",
      }),
      mondayOf(tiradentes.date),
    );
    expect(published.publications).toHaveLength(1);
    const closing = decideHolidays(published, year, "closed");
    expect(closing.skipped.map((holiday) => holiday.id)).toEqual([
      tiradentes.id,
    ]);
    expect(closing.decided).toHaveLength(year.length - 1);
    expect(
      getHolidays(closing.next, 2027).find((item) => item.id === tiradentes.id)!
        .operation,
    ).toBe("open");
  });

  it("“fechamos em todas”: ninguém é escalado nesses dias", () => {
    const data = team({ start: "2027-01-04" });
    data.dismissedHolidays = [];
    const dates = getHolidays(data, 2027).filter(
      (holiday) => holiday.date === "2027-09-07" || holiday.date === "2027-10-12",
    );
    expect(dates).toHaveLength(2);
    const { next, decided } = decideHolidays(data, dates, "closed");
    expect(decided).toHaveLength(2);
    for (const date of ["2027-09-07", "2027-10-12"]) {
      const day = getWeek(next, mondayOf(date)).days.find(
        (item) => item.date === date,
      )!;
      expect(day.closed).toBe(true);
      expect(day.working).toEqual([]);
    }
    // Nothing to decide: the same data comes back.
    expect(decideHolidays(data, [], "closed").next).toBe(data);
  });
});

describe("10 · folga avulsa: quem está ausente não cobre nem compensa", () => {
  const absent = (data: AppData, employeeId: string, date: string) =>
    data.events.push({
      id: `absence-${employeeId}-${date}`,
      kind: "absence",
      employeeId,
      start: date,
      end: date,
      category: "Falta",
      privateNote: "",
      createdAt: "2026-12-01T00:00:00.000Z",
      reason: "Falta",
    });

  it("a cobertura ausente é recusada (antes o dia ficava descoberto calado)", () => {
    const data = team({ minimum: 3 });
    const week = getWeek(data, MON);
    const ana = idOf(data, "Ana");
    const day = week.days.find(
      (item) =>
        item.working.includes(ana) &&
        item.off.some((id) => id !== ana),
    )!;
    const cover = day.off.find((id) => id !== ana)!;
    absent(data, cover, day.date);
    const preview = previewDayOff(data, {
      date: day.date,
      employeeId: ana,
      coverId: cover,
    });
    expect(preview.blocked).toBe(true);
    expect(
      preview.issues.find((issue) => issue.code === "invalid_cover")?.message,
    ).toContain("ausente");
    expect(() =>
      applyDayOff(data, preview, { acknowledgeWarnings: true }),
    ).toThrow("ausente");
  });

  it("compensar num dia em que a pessoa está ausente é recusado", () => {
    const data = team();
    const week = getWeek(data, MON);
    const ana = idOf(data, "Ana");
    const work = week.days.find((item) => item.working.includes(ana))!;
    const rest = week.days.find((item) => item.off.includes(ana))!;
    absent(data, ana, rest.date);
    const preview = previewDayOff(data, {
      date: work.date,
      employeeId: ana,
      compensateDate: rest.date,
    });
    expect(preview.blocked).toBe(true);
    expect(
      preview.issues.find((issue) => issue.code === "invalid_compensation")
        ?.message,
    ).toContain("ausente");
  });
});

describe("8 · rotina e horário fixo nunca reescrevem dias que já passaram", () => {
  it("só a partir da próxima segunda; a semana atual se ajusta por dia", () => {
    const data = team({ start: "2026-12-07" });
    const ana = idOf(data, "Ana");
    const lunch = { lunch: { start: "12:00", minutes: 60 } };
    const half = { start: "08:00", end: "12:00", breakMinutes: 0 };
    // Today is Saturday, 19/12/2026: its Monday (14/12) and earlier are refused.
    for (const monday of ["2026-12-14", "2026-12-07"]) {
      expect(() => setPersonRoutine(data, [ana], lunch, monday)).toThrow(
        "a partir da próxima semana",
      );
      expect(() => setStandingShift(data, [ana], half, monday)).toThrow(
        "a partir da próxima semana",
      );
    }
    // Next Monday works, and the week already under way keeps its hours.
    const before = getWeek(data, "2026-12-14").minutes[ana];
    const next = setStandingShift(
      setPersonRoutine(data, [ana], lunch, "2026-12-21"),
      [ana],
      half,
      "2026-12-21",
    );
    expect(getWeek(next, "2026-12-14").minutes[ana]).toBe(before);
    expect(getWeek(next, "2026-12-21").minutes[ana]).toBeLessThan(before);
    // An explicit "today" is honoured (for imports and tests).
    expect(() =>
      setPersonRoutine(data, [ana], lunch, "2026-12-21", "2026-12-22"),
    ).toThrow("a partir da próxima semana");
  });
});

describe("9 · o CSV diz o que o custo inclui, com as folgas de segunda a domingo", () => {
  it("cabeçalho sem encargos, com encargos e com reflexo", () => {
    const plain = team({ salary: 2200 });
    const csv = (data: AppData) =>
      analysisCsv(analyzeSchedule(data, analysisPeriod(MON, "week")));
    expect(csv(plain)).toContain(
      "Custo estimado (R$) — estimativa gerencial, sem encargos",
    );
    const charged = updateSettings(plain, {
      costs: { ...costSettings(plain.settings), chargesPercent: 29 },
    });
    expect(csv(charged)).toContain(
      "Custo estimado (R$) — estimativa gerencial, com encargos de 29%",
    );
    expect(csv(charged)).not.toContain("sem encargos");
    const reflex = updateSettings(plain, {
      costs: { ...costSettings(plain.settings), overtimeReflex: true },
    });
    expect(csv(reflex)).toContain(
      "sem encargos, com reflexo no descanso semanal",
    );
    expect(
      overtimeCostHeader({ chargesPercent: 35.5, overtimeReflex: true }),
    ).toBe(
      "Custo estimado (R$) — estimativa gerencial, com encargos de 35,5%, com reflexo no descanso semanal",
    );
    // Rest columns in calendar order.
    expect(csv(plain)).toContain(
      '"Folgas segunda";"Folgas terça";"Folgas quarta";"Folgas quinta";"Folgas sexta";"Folgas domingo"',
    );
  });
});

describe("7 · a hora extra combinada não dispara o alerta de contrato", () => {
  it("rotina de +1 h por dia: sem “Ajuste os horários”, e o excesso real ainda avisa", () => {
    const data = team();
    const ana = idOf(data, "Ana");
    const next = setPersonRoutine(
      data,
      [ana],
      { overtime: { minutes: 60, weekdays: ALL, at: "end" } },
      MON,
    );
    const week = getWeek(next, MON);
    expect(weekOvertime(week, next.settings)[ana].overtimeMinutes).toBe(5 * 60);
    expect(
      week.issues.some(
        (issue) => issue.code === "contract_hours" && issue.employeeId === ana,
      ),
    ).toBe(false);
    // A regular journey above the contract still alerts, apart from the
    // agreed overtime: 9 h net shifts make 45 h before the routine.
    const long = team({
      shift: { start: "08:00", end: "18:00", breakMinutes: 60 },
    });
    const longAna = idOf(long, "Ana");
    const routed = setPersonRoutine(
      long,
      [longAna],
      { overtime: { minutes: 60, weekdays: ALL, at: "end" } },
      MON,
    );
    const issue = getWeek(routed, MON).issues.find(
      (item) => item.code === "contract_hours" && item.employeeId === longAna,
    );
    expect(issue?.message).toContain("45h previstas, fora a hora extra combinada");
  });
});

describe("menores · almoço sugerido pelo horário mais comum da pessoa", () => {
  it("uma segunda com horário especial não leva o almoço da semana", () => {
    const data = team();
    const week0 = getWeek(data, MON);
    // Someone whose first day of the week is Monday.
    const ana = week0.days[0].working[0];
    expect(ana).toBeDefined();
    const works = week0.days.filter((day) => day.working.includes(ana));
    expect(works.length).toBeGreaterThanOrEqual(3);
    const preview = previewShiftChange(data, {
      date: MON,
      employeeId: ana,
      shift: { start: "12:00", end: "21:00", breakMinutes: 60 },
    });
    const next = applyShiftChange(data, preview);
    const plan = suggestLunches(getWeek(next, MON), { only: [ana] });
    expect(plan.suggestions).toHaveLength(1);
    // 08:00–17:00 on the other days: lunch starts from 09:00 and ends 1 h
    // before the exit (before 2.14 it followed the Monday: 16:00).
    expect(plan.suggestions[0].start >= "09:00").toBe(true);
    expect(plan.suggestions[0].start <= "15:00").toBe(true);
    expect(plan.suggestions[0].minutes).toBe(60);
  });
});

describe("menores · rodízio 01/02: mudar a equipe mantém o mínimo 0 do gestor", () => {
  it("o 0 escolhido pelo gestor continua 0 depois de uma contratação", () => {
    const names = ["P1", "P2", "P3", "P4", "P5"];
    const data = createWorkspace({
      companyName: "Unidade",
      names,
      mode: "M2",
      startDate: MON,
      slotEmployees: names.map((_, index) => index),
      weekdayShift: SHIFT,
      saturdayShift: SHIFT,
      openDays: [0, 1, 2, 3, 4, 5],
      holidayScope: "national",
      coverage: [3, 3, 0, 3, 3, 2, 0],
    });
    expect(data.modelVersions[0].coverage[2]).toBe(0);
    const people = data.employees.map(({ id, name }) => ({ id, name }));
    const larger = changeTeam(
      data,
      [...people, { id: "N6", name: "Nova" }],
      "2027-01-11",
    );
    // Before 2.14 the Wednesday 0 became the default minimum.
    expect(larger.modelVersions.at(-1)!.coverage).toEqual([3, 3, 0, 3, 3, 2, 0]);
  });
});

describe("menores · ciclos longos: a análise lê o ciclo inteiro", () => {
  it("30 pessoas girando a cada 4 semanas: 120 semanas, não 12", () => {
    const names = Array.from({ length: 30 }, (_, index) => `P${index + 1}`);
    const data = createWorkspace({
      companyName: "Loja",
      names,
      slotEmployees: names.map((_, index) => index),
      mode: "5X2",
      startDate: MON,
      weekdayShift: SHIFT,
      saturdayShift: SHIFT,
      openDays: ALL,
      rest: { rhythm: "rotating", everyWeeks: 4, workDays: 5 },
      coverage: Array(7).fill(21),
      contractWeeklyHours: 40,
      holidayScope: "national",
    });
    const unavailable = data.employees.slice(0, 4).map((employee, index) => ({
      employeeId: employee.id,
      unavailableDays: [index],
    }));
    data.settings.availabilityVersions = [
      { effectiveFrom: MON, preferences: unavailable },
    ];
    const version = modelForWeek(data, MON);
    expect(versionCycleLength(version)).toBe(120);
    const input = coverageCaseFor(data, MON);
    expect(input.restWeeks).toHaveLength(120);
    // The average shortage, recomputed over the whole cycle.
    const cannot = new Map(
      unavailable.map((row) => [row.employeeId, row.unavailableDays]),
    );
    const start = weeksBetween(version.anchorMonday, MON);
    let missing = 0;
    for (let week = 0; week < 120; week++)
      for (const day of ALL) {
        const working = employeesForWeek(data, MON).filter(
          (employee) =>
            !isRestDay(
              restAssignmentFor(
                version,
                version.startingPositions[employee.id],
                start + week,
              ),
              day,
            ) && !cannot.get(employee.id)?.includes(day),
        ).length;
        missing += Math.max(0, 21 - working);
      }
    const advice = adviseCoverage(input);
    expect(advice.missingNow).toBeCloseTo(missing / 120, 9);
    // Cut at 12 weeks, the same team looked shorter (4 instead of 2.8).
    expect(advice.missingNow).toBeLessThan(3);
  });
});

describe("menores · benefícios entram no custo de contratar", () => {
  it("custo de uma contratação: salário com encargos mais benefícios", () => {
    expect(
      employerCost(2000, { chargesPercent: 29, benefitsPerPerson: 600 }),
    ).toBeCloseTo(2000 * 1.29 + 600, 9);
    expect(employerCost(2000, {})).toBe(2000);
    // Hours of overtime that cost one hire: benefits raise them.
    const costs = { ...DEFAULT_COSTS, benefitsPerPerson: 600 };
    expect(breakEvenHours(costs)).toBeCloseTo(220 / 1.5, 9);
    expect(breakEvenHours(costs, 2200)).toBeCloseTo(
      (220 / 1.5) * (1 + 600 / 2200),
      9,
    );
  });

  it("a recomendação compara a contratação com os benefícios", () => {
    const data = team({ minimum: 5, salary: 2200 });
    const plain = adviseCoverageFor(data, MON);
    const hirePlain = plain.strategies.find((item) => item.kind === "hire")!;
    expect(hirePlain).toBeDefined();
    expect(hirePlain.newPeople).toBeGreaterThan(0);
    data.settings.costs = {
      ...costSettings(data.settings),
      benefitsPerPerson: 600,
    };
    const advice = adviseCoverageFor(data, MON);
    const hire = advice.strategies.find((item) => item.kind === "hire")!;
    expect(hire.newPeople).toBe(hirePlain.newPeople);
    expect(hire.costPerMonth! - hirePlain.costPerMonth!).toBeCloseTo(
      hire.newPeople * 600,
      6,
    );
    expect(hire.salaryShare).toBeGreaterThan(hirePlain.salaryShare);
    // Overtime has no benefits: its cost stays the same.
    const overtime = (result: typeof advice) =>
      result.strategies.find((item) => item.kind === "overtime")?.costPerMonth;
    expect(overtime(advice)).toBe(overtime(plain));
  });

  it("valor inválido é recusado, vazio fica sem benefícios", () => {
    const data = team();
    expect(() =>
      updateSettings(data, {
        costs: { ...costSettings(data.settings), benefitsPerPerson: -5 },
      }),
    ).toThrow(/benefícios/);
    const saved = updateSettings(data, {
      costs: { ...costSettings(data.settings), benefitsPerPerson: 450 },
    });
    expect(saved.settings.costs?.benefitsPerPerson).toBe(450);
  });
});
