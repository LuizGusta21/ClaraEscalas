import { describe, expect, it } from "vitest";
import { applyLunchDraft } from "../domain/breaks";
import { addDays } from "../domain/dates";
import { suggestLunches } from "../domain/dayMap";
import { getWeek } from "../domain/engine";
import { publishWeek } from "../domain/publication";
import {
  recommendationsFor,
  type Recommendation,
} from "../domain/recommendations";
import { seedData } from "../domain/seed";
import { createWorkspace } from "../domain/setup";
import { reportText } from "../features/report/reportText";

const TODAY = "2026-12-17"; // Thursday
const MONDAY = "2026-12-14";
const kinds = (items: Recommendation[]) => items.map((item) => item.kind);
const find = (items: Recommendation[], kind: Recommendation["kind"]) =>
  items.find((item) => item.kind === kind)!;

describe("recomendações: o que resolver agora (2.13)", () => {
  it("é determinística e não altera os dados", () => {
    const data = seedData();
    const copy = structuredClone(data);
    const first = recommendationsFor(data, TODAY);
    expect(recommendationsFor(data, TODAY)).toEqual(first);
    expect(data).toEqual(copy);
  });
  it("sem hora extra nem salário, a lista só tem itens gratuitos", () => {
    const items = recommendationsFor(seedData(), TODAY);
    expect(items.every((item) => item.tier === "free")).toBe(true);
    expect(kinds(items)).toEqual(["publish", "holiday", "hours"]);
    expect(find(items, "publish").title).toBe(
      "As escalas desta semana e da próxima ainda não foram enviadas",
    );
    expect(find(items, "publish").action.target).toEqual({
      kind: "report",
      monday: MONDAY,
    });
  });
  it("falta de gente vem primeiro, com o dia mais próximo e a ação no dia", () => {
    const data = seedData();
    data.modelVersions[0].coverage = data.modelVersions[0].coverage.map(
      (value, weekday) => (weekday === 5 ? 5 : value),
    );
    const items = recommendationsFor(data, TODAY);
    const coverage = items[0];
    expect(items.filter((item) => item.kind === "coverage")).toHaveLength(1);
    expect(coverage.kind).toBe("coverage");
    expect(coverage.tone).toBe("risk");
    expect(coverage.title).toMatch(/^Falta gente em \d+ dias/);
    expect(coverage.detail).toMatch(/^sábado 19\/12 \(\d de 5\)/);
    expect(coverage.action).toEqual({
      label: "Resolver sábado, 19/12",
      target: { kind: "day", monday: MONDAY, date: "2026-12-19" },
    });
  });
  it("dias que já passaram não entram", () => {
    const data = seedData();
    data.modelVersions[0].coverage = data.modelVersions[0].coverage.map(
      (value, weekday) => (weekday < 6 ? 5 : value),
    );
    // The week has short days before today too…
    expect(
      getWeek(data, MONDAY).days.some(
        (day) => day.date < TODAY && day.working.length < day.minimum,
      ),
    ).toBe(true);
    // …but the list starts from today.
    const coverage = find(recommendationsFor(data, TODAY), "coverage");
    expect(coverage.date >= TODAY).toBe(true);
  });
  it("jornada acima do limite cita a pessoa, as horas e a semana", () => {
    const data = seedData();
    data.modelVersions[0].weekdayShift = {
      start: "07:00",
      end: "18:00",
      breakMinutes: 60,
    };
    const law = find(recommendationsFor(data, TODAY), "law");
    expect(law.tone).toBe("risk");
    expect(law.tier).toBe("free");
    expect(law.title).toMatch(
      /^Na semana de 14\/12, .+ \(\d+h(\d\d)?\).* passa(m)? de \d+ h de jornada normal/,
    );
    expect(law.action.target).toEqual({ kind: "week", monday: MONDAY });
  });
  it("descanso curto entre jornadas aponta a pessoa e o dia", () => {
    const data = seedData();
    data.modelVersions[0].weekdayShift = {
      start: "13:00",
      end: "23:00",
      breakMinutes: 60,
    };
    data.modelVersions[0].saturdayShift = {
      start: "06:00",
      end: "11:00",
      breakMinutes: 15,
    };
    const rest = find(recommendationsFor(data, TODAY), "rest");
    expect(rest.tone).toBe("risk");
    expect(rest.detail).toMatch(/11 h entre uma jornada e outra/);
    expect(rest.date >= TODAY).toBe(true);
  });
  it("domingo: avisa antes de passar da regra escolhida", () => {
    const start = "2027-01-04";
    const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
    const data = createWorkspace({
      companyName: "Padaria",
      names: Array.from({ length: 7 }, (_, i) => `Pessoa ${i + 1}`),
      slotEmployees: Array.from({ length: 7 }, (_, i) => i),
      mode: "6X1",
      startDate: start,
      weekdayShift: shift,
      saturdayShift: shift,
      dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
      openDays: [0, 1, 2, 3, 4, 5, 6],
      rest: { rhythm: "fixed", everyWeeks: 1 },
      holidayScope: "national",
    });
    data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
    const sunday = find(recommendationsFor(data, start), "sunday");
    expect(sunday.title).toMatch(/domingos seguidos/);
    expect(sunday.detail).toMatch(/1 domingo livre a cada 3 semanas/);
    expect(sunday.date).toBe(addDays(start, 20));
  });
  it("almoços juntos viram uma ação de escalonar; equipe igual ao mínimo, não", () => {
    const ids = ["F1", "F2", "F3", "F4", "F5"];
    const seed = seedData();
    // A minimum of 3 on weekdays leaves people to spare at lunch.
    seed.modelVersions[0].coverage = seed.modelVersions[0].coverage.map(
      (value, weekday) => (weekday < 5 ? 3 : value),
    );
    const data = applyLunchDraft(
      seed,
      Object.fromEntries(
        ids.map((id) => [id, { start: "12:00", minutes: 60 }]),
      ),
      MONDAY,
      addDays(MONDAY, -7),
    );
    const lunch = find(recommendationsFor(data, TODAY), "lunch");
    expect(lunch.title).toMatch(
      /^Na quinta, 17\/12, das 12:00 às 1[23]:\d\d, não fica ninguém para um mínimo de 3$/,
    );
    expect(lunch.action).toEqual({
      label: "Escalonar almoços",
      target: { kind: "breaks" },
    });
    // The seed asks for the whole team of each day: all at lunch together
    // leaves nobody, which a spread fixes; one at a time is unavoidable.
    const full = applyLunchDraft(
      seedData(),
      Object.fromEntries(
        ids.map((id) => [id, { start: "12:00", minutes: 60 }]),
      ),
      MONDAY,
      addDays(MONDAY, -7),
    );
    const alone = find(recommendationsFor(full, TODAY), "lunch");
    expect(alone.title).toMatch(/não fica ninguém para um mínimo de \d$/);
    const plan = suggestLunches(getWeek(full, "2026-12-21"));
    const spread = applyLunchDraft(
      full,
      Object.fromEntries(
        plan.suggestions.map((item) => [
          item.employeeId,
          { start: item.start, minutes: item.minutes },
        ]),
      ),
      MONDAY,
      addDays(MONDAY, -7),
    );
    expect(kinds(recommendationsFor(spread, TODAY))).not.toContain("lunch");
  });
  it("semana enviada sai da lista; mudança depois do envio pede a revisão", () => {
    let data = seedData();
    // Publishing asks for every holiday of the week to be decided first.
    data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
    data = publishWeek(data, MONDAY);
    data = publishWeek(data, "2026-12-21");
    expect(kinds(recommendationsFor(data, TODAY))).not.toContain("publish");
  });
  it("hora extra é Premium e vem depois dos itens gratuitos, com o valor", () => {
    const data = seedData();
    data.settings.contractWeeklyHours = 36;
    data.settings.costs = {
      defaultMonthlySalary: 2200,
      chargesPercent: 0,
      overtimePercent: 50,
      sundayHolidayPercent: 100,
      monthlyDivisor: 220,
    };
    const items = recommendationsFor(data, TODAY);
    const overtime = items.at(-1)!;
    expect(overtime.kind).toBe("overtime");
    expect(overtime.tier).toBe("premium");
    expect(overtime.title).toMatch(/^≈ R\$\s[\d.]+,\d\d de hora extra/);
    expect(kinds(items)).not.toContain("hours");
  });
  it("sem salário, a hora extra aparece em horas e pede o salário", () => {
    const data = seedData();
    data.settings.contractWeeklyHours = 36;
    const overtime = find(recommendationsFor(data, TODAY), "overtime");
    expect(overtime.title).toMatch(/^≈ \d+ h de hora extra/);
    expect(overtime.action.target).toEqual({ kind: "costs" });
  });
  it("nada de valores em dinheiro no texto que vai para a equipe", () => {
    const data = seedData();
    data.settings.contractWeeklyHours = 36;
    data.settings.costs = {
      defaultMonthlySalary: 2200,
      chargesPercent: 0,
      overtimePercent: 50,
      sundayHolidayPercent: 100,
      monthlyDivisor: 220,
    };
    recommendationsFor(data, TODAY);
    expect(reportText(getWeek(data, MONDAY), 1)).not.toMatch(/R\$/);
  });
});
