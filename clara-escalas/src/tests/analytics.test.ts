import { describe, expect, it } from "vitest";
import {
  analysisCsv,
  analysisPeriod,
  analyzeSchedule,
  csvCell,
  shiftAnalysisPeriod,
} from "../domain/analytics";
import {
  applyAbsence,
  defaultCoverage,
  getWeek,
  holidayCatalog,
  previewAbsence,
  publishWeek,
  saveHoliday,
  seedData,
  startRevision,
} from "../domain";
import {
  calendarWeeks,
  monthBounds,
  personDayState,
  shiftMonth,
} from "../features/agenda/calendar";
import type { Model } from "../domain/types";

function clean(model: Model = "M2") {
  const data = seedData();
  data.dismissedHolidays = [2026, 2027, 2028].flatMap((year) =>
    holidayCatalog(year).map((h) => h.id),
  );
  data.modelVersions[0].mode = model;
  data.modelVersions[0].coverage = defaultCoverage(model);
  return data;
}
const monday = "2026-11-16";
describe("Análise gerencial e calendário", () => {
  it.each([
    ["M1", 194, 3],
    ["M2", 191, 2],
  ] as const)(
    "ciclo %s confere horas e sábados de todos",
    (model, expectedHours, saturdays) => {
      const data = clean(model);
      const result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
      expect(result.people).toHaveLength(5);
      expect(
        result.people.every(
          (p) =>
            p.minutes === expectedHours * 60 &&
            p.baseMinutes === p.minutes &&
            p.saturdayRest === saturdays,
        ),
      ).toBe(true);
      expect(result.totalMinutes).toBe(expectedHours * 60 * 5);
      expect(result.openDays).toBe(30);
      expect(result.coveredDays).toBe(30);
      expect(result.closedDays).toBe(5);
      expect(result.balancedCycle).toBe(true);
      expect(result.hasAttention).toBe(false);
    },
  );
  it("mês conta somente os dias do mês e não certifica igualdade parcial", () => {
    const result = analyzeSchedule(clean(), analysisPeriod(monday, "month"));
    expect(result.days).toHaveLength(30);
    expect(result.days[0].date).toBe("2026-11-01");
    expect(result.days.at(-1)?.date).toBe("2026-11-30");
    expect(result.openDays).toBe(25);
    expect(result.comparableCycle).toBe(false);
    expect(result.people.reduce((n, p) => n + p.minutes, 0)).toBe(
      result.weeks.reduce((n, w) => n + w.minutes, 0),
    );
  });
  it("déficit autorizado continua déficit e ausência não vira folga", () => {
    let data = clean();
    const preview = previewAbsence(data, {
      employeeId: "F1",
      start: monday,
      end: monday,
      category: "Falta",
      privateNote: "Não divulgar",
    });
    data = applyAbsence(
      data,
      preview,
      "Cobertura reduzida autorizada pelo gestor",
    );
    const result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.deficitDays).toHaveLength(1);
    expect(result.authorizedDeficitDays).toHaveLength(1);
    expect(result.coveredDays).toBe(29);
    expect(result.people[0].absenceWorkDays).toBe(1);
    expect(result.people[0].minutes).toBe((191 - 8) * 60);
    expect(result.people[0].saturdayRest).toBe(2);
    expect(result.hasAttention).toBe(true);
    expect(analysisCsv(result)).not.toContain("Não divulgar");
  });
  it("ausência na folga não é contada como perda de trabalho", () => {
    let data = clean();
    data = applyAbsence(
      data,
      previewAbsence(data, {
        employeeId: "F1",
        start: "2026-11-17",
        end: "2026-11-17",
        category: "Outro",
      }),
    );
    const result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.people[0].absenceWorkDays).toBe(0);
    expect(result.people[0].minutes).toBe(191 * 60);
  });
  it("fechamento sai da cobertura e reduz horas sem mudar rodízio", () => {
    const data = saveHoliday(clean(), {
      id: "test-closed",
      date: monday,
      title: "Fechamento",
      level: "custom",
      verification: "confirmed",
      operation: "closed",
    });
    const result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.openDays).toBe(29);
    expect(result.coveredDays).toBe(29);
    expect(
      result.people.every(
        (p) => p.minutes === (191 - 8) * 60 && p.closedWorkDays === 1,
      ),
    ).toBe(true);
    expect(result.balancedCycle).toBe(true);
  });
  it("feriado indefinido mantém a previsão e exige confirmação", () => {
    const result = analyzeSchedule(seedData(), analysisPeriod(monday, "cycle"));
    expect(result.pendingHolidayDays.length).toBeGreaterThan(0);
    expect(result.hasAttention).toBe(true);
    expect(result.coveragePercent).toBe(100);
  });
  it("publicação usa snapshot e revisão usa novo planejamento", () => {
    let data = publishWeek(clean(), monday);
    const original = data.publications[0].snapshot;
    data.employees[0].name = "Nome atual";
    let result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.weeks[0].week).toEqual(original);
    expect(result.publishedWeeks).toBe(1);
    data = startRevision(data, monday);
    result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.weeks[0].week.employees[0].name).toBe("Nome atual");
    expect(result.revisionWeeks).toBe(1);
    expect(result.publishedWeeks).toBe(0);
    expect(data.publications[0].snapshot).toEqual(original);
  });
  it("distribuições úteis diferentes não recebem selo de equilíbrio", () => {
    const data = clean();
    // Uma publicação importada pode conservar distribuição distinta por categoria.
    let published = publishWeek(data, monday);
    published = publishWeek(published, "2026-11-23");
    const a = published.publications[0].snapshot;
    const b = published.publications[1].snapshot;
    // Trocar terça/quarta entre pessoas mantém quantidades de dias úteis e sábados.
    [a.assignments.F1, a.assignments.F2] = [a.assignments.F2, a.assignments.F1];
    expect(b.assignments.F1).toBe(2);
    const result = analyzeSchedule(published, analysisPeriod(monday, "cycle"));
    expect(result.people[0].weekdayRest).toBe(3);
    expect(result.people[0].saturdayRest).toBe(2);
    expect(result.balancedCycle).toBe(false);
  });
  it("limite novo preserva a referência das publicações anteriores", () => {
    let data = publishWeek(clean(), monday);
    data = publishWeek(data, "2026-11-23");
    data.settings.contractWeeklyHours = 36;
    const result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.contractExceedances).toHaveLength(15);
    expect(result.hasAttention).toBe(true);
  });
  it("mês parcial não proporcionaliza referência semanal", () => {
    const data = clean();
    data.settings.contractWeeklyHours = 36;
    const result = analyzeSchedule(data, analysisPeriod(monday, "month"));
    expect(
      result.contractExceedances.every(
        (row) => row.monday >= "2026-11-02" && row.monday <= "2026-11-23",
      ),
    ).toBe(true);
  });
  it("ciclo cruzando mudança de modelo exige avaliação contextual", () => {
    const data = clean();
    data.modelVersions.push({
      ...data.modelVersions[0],
      id: "future-model",
      mode: "M1",
      effectiveFrom: "2026-11-30",
      coverage: defaultCoverage("M1"),
    });
    const result = analyzeSchedule(data, analysisPeriod(monday, "cycle"));
    expect(result.comparableCycle).toBe(false);
  });
  it("datas atravessam dezembro e fevereiro bissexto", () => {
    expect(analysisPeriod("2028-02-15", "month").end).toBe("2028-02-29");
    expect(shiftAnalysisPeriod(analysisPeriod("2026-12-31", "month"), 1)).toBe(
      "2027-01-01",
    );
    expect(shiftMonth("2027-01-31", -1)).toBe("2026-12-01");
    const result = analyzeSchedule(
      clean(),
      analysisPeriod("2026-12-28", "quarter"),
    );
    expect(result.days).toHaveLength(84);
    expect(result.days.at(-1)?.date).toBe("2027-03-21");
  });
  it("calendário inclui semanas completas ao redor do mês", () => {
    expect(monthBounds("2026-11-16")).toEqual({
      start: "2026-11-01",
      end: "2026-11-30",
      gridStart: "2026-10-26",
      count: 42,
    });
    const bounds = monthBounds("2028-02-20");
    expect(bounds.end).toBe("2028-02-29");
    expect(
      calendarWeeks(clean(), bounds.gridStart, bounds.count).flatMap(
        (w) => w.days,
      ),
    ).toHaveLength(bounds.count);
  });
  it("estado da pessoa diferencia folga, ausência, trabalho e fechamento", () => {
    const week = getWeek(clean(), monday);
    expect(personDayState(week.days[0], "F1").kind).toBe("work");
    expect(personDayState(week.days[1], "F1").kind).toBe("rest");
    expect(
      personDayState({ ...week.days[1], unavailable: ["F1"] }, "F1").kind,
    ).toBe("absent");
    expect(personDayState(week.days[6], "F1").kind).toBe("closed");
  });
  it("CSV neutraliza fórmulas em texto, preserva negativos numéricos e acentos", () => {
    expect(csvCell(" =1+1")).toBe('"\' =1+1"');
    expect(csvCell("@SUM(1)")).toBe('"\'@SUM(1)"');
    expect(csvCell(-7.5)).toBe('"-7,5"');
    expect(csvCell('Ana "A"')).toBe('"Ana ""A"""');
    const csv = analysisCsv(
      analyzeSchedule(clean(), analysisPeriod(monday, "cycle")),
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Dias cobertos";"30"');
  });
});

describe("período semanal", () => {
  it("cobre de segunda a domingo e anda uma semana", () => {
    const period = analysisPeriod("2026-12-17", "week");
    expect(period).toEqual({ start: "2026-12-14", end: "2026-12-20", range: "week" });
    expect(shiftAnalysisPeriod(period, 1)).toBe("2026-12-21");
    expect(shiftAnalysisPeriod(period, -1)).toBe("2026-12-07");
  });
});
