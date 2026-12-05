import { describe, expect, it } from "vitest";
import { addDays } from "../domain/dates";
import { getLiveWeek } from "../domain/engine";
import { publishWeek } from "../domain/publication";
import { seedData } from "../domain/seed";
import {
  backtestDemand,
  continuousStaffing,
  defaultPlanningSettings,
  empiricalQuantile,
  estimateDemand,
  evaluatePreferences,
  suggestPreferenceSwaps,
  validatePlanningSettings,
  type EmployeePreference,
} from "../domain/planning";

describe("demanda observada, sem precisão fictícia", () => {
  it("não inventa dados, sábado mais cheio nem confiança estatística", () => {
    const result = estimateDemand(defaultPlanningSettings());
    expect(result.busiestDays).toEqual([]);
    expect(
      result.days
        .slice(0, 6)
        .every(
          (day) => day.recommendedStaff === null && day.confidence === "none",
        ),
    ).toBe(true);
    expect(result.days[6].recommendedStaff).toBe(0);
  });
  it("compara médias por dia, preserva empates e não confunde total com média", () => {
    const settings = defaultPlanningSettings();
    settings.observations = [
      { date: "2026-01-05", volume: 100 },
      { date: "2026-01-12", volume: 100 },
      { date: "2026-01-06", volume: 120 },
      { date: "2026-01-07", volume: 120 },
    ];
    const result = estimateDemand(settings);
    expect(result.busiestDays).toEqual([1, 2]);
    expect(result.days[0].samples).toBe(2);
    expect(result.days[1].confidence).toBe("initial");
    expect(result.days[3].recommendedStaff).toBeNull();
  });
  it("percentil usa posto mais próximo, sem modificar o vetor", () => {
    const input = [8, 1, 4, 2];
    expect(empiricalQuantile(input, 0)).toBe(1);
    expect(empiricalQuantile(input, 0.5)).toBe(2);
    expect(empiricalQuantile(input, 0.8)).toBe(8);
    expect(empiricalQuantile(input, 1)).toBe(8);
    expect(input).toEqual([8, 1, 4, 2]);
    expect(() => empiricalQuantile([], 0.8)).toThrow();
    expect(() => empiricalQuantile([NaN], 0.8)).toThrow();
  });
  it("recusa datas duplicadas, inválidas, valores não finitos e configurações incoerentes", () => {
    for (const observations of [
      [{ date: "2026-02-30", volume: 1 }],
      [{ date: "2026-02-02", volume: -1 }],
      [{ date: "2026-02-02", volume: NaN }],
      [
        { date: "2026-02-02", volume: 1 },
        { date: "2026-02-02", volume: 2 },
      ],
    ])
      expect(() =>
        estimateDemand({ ...defaultPlanningSettings(), observations }),
      ).toThrow();
    expect(() =>
      estimateDemand({ ...defaultPlanningSettings(), occupancyTarget: 0 }),
    ).toThrow();
    expect(() =>
      estimateDemand({ ...defaultPlanningSettings(), operatingDays: [] }),
    ).toThrow();
    expect(() =>
      estimateDemand({ ...defaultPlanningSettings(), operatingDays: [0, 0] }),
    ).toThrow();
  });
  it("10.080 combinações preservam capacidade, arredondamento e monotonicidade", () => {
    let scenarios = 0;
    for (let weekday = 0; weekday < 7; weekday++)
      for (const volume of [0, 1, 30, 100, 500, 2000])
        for (const minutesPerTask of [0.5, 1, 5, 15, 60])
          for (const productiveHoursPerDay of [4, 6, 8, 12])
            for (const occupancyTarget of [0.5, 0.7, 0.8, 1])
              for (const demandQuantile of [0.5, 0.8, 0.95]) {
                const settings = {
                  ...defaultPlanningSettings(),
                  operatingDays: [weekday],
                  minutesPerTask,
                  productiveHoursPerDay,
                  occupancyTarget,
                  demandQuantile,
                  observations: Array.from({ length: 8 }, (_, week) => ({
                    date: addDays("2026-01-05", weekday + week * 7),
                    volume: volume * (0.5 + week / 10),
                  })),
                };
                const day = estimateDemand(settings).days[weekday];
                const capacity = 60 * productiveHoursPerDay * occupancyTarget;
                const demand = day.quantile! * minutesPerTask;
                expect(
                  day.recommendedStaff! * capacity + 1e-8,
                ).toBeGreaterThanOrEqual(demand);
                if (day.recommendedStaff! > settings.minimumStaff)
                  expect((day.recommendedStaff! - 1) * capacity).toBeLessThan(
                    demand,
                  );
                expect(day.confidence).toBe("observed");
                const doubled = estimateDemand({
                  ...settings,
                  observations: settings.observations.map((row) => ({
                    ...row,
                    volume: row.volume * 2,
                  })),
                }).days[weekday];
                expect(doubled.recommendedStaff!).toBeGreaterThanOrEqual(
                  day.recommendedStaff!,
                );
                scenarios++;
              }
    expect(scenarios).toBe(10080);
  }, 20000);
});

describe("avaliação temporal", () => {
  it("não inventa erro quando ainda não há histórico suficiente", () => {
    expect(backtestDemand(defaultPlanningSettings())).toMatchObject({
      evaluated: 0,
      mae: null,
      pinballLoss: null,
      observedQuantileCoverage: null,
    });
  });
  it("calcula previsões só com passado, mesmo com entradas fora de ordem", () => {
    const settings = defaultPlanningSettings();
    settings.observations = [10, 10, 10, 10, 100]
      .map((volume, week) => ({
        date: addDays("2026-01-05", week * 7),
        volume,
      }))
      .reverse();
    expect(backtestDemand(settings)).toMatchObject({
      evaluated: 1,
      mae: 90,
      pinballLoss: 72,
      observedQuantileCoverage: 0,
    });
    settings.observations.push({ date: "2026-02-09", volume: 10 });
    const result = backtestDemand(settings);
    expect(result.evaluated).toBe(2);
    expect(result.mae).toBe(54);
  });
});

describe("operação sete dias e contínua", () => {
  it("um posto 24×7 exige pelo menos quatro pessoas de 44h, cinco com 20% de horas indisponíveis", () => {
    const input = {
      posts: 1,
      hoursPerDay: 24,
      daysPerWeek: 7,
      weeklyHoursPerPerson: 44,
      reserveFraction: 0,
    };
    expect(continuousStaffing(input)).toMatchObject({
      weeklyPostHours: 168,
      minimumPeople: 4,
    });
    expect(
      continuousStaffing({ ...input, reserveFraction: 0.2 }).minimumPeople,
    ).toBe(5);
    expect(
      continuousStaffing({
        ...input,
        posts: 10,
        hoursPerDay: 1,
        daysPerWeek: 1,
        weeklyHoursPerPerson: 44,
      }).minimumPeople,
    ).toBe(10);
  });
  it("2.250 combinações respeitam conservação de horas e postos simultâneos", () => {
    let scenarios = 0;
    for (let posts = 1; posts <= 10; posts++)
      for (const hoursPerDay of [8, 12, 24])
        for (const daysPerWeek of [5, 6, 7])
          for (const weeklyHoursPerPerson of [20, 30, 36, 40, 44])
            for (const reserveFraction of [0, 0.1, 0.2, 0.3, 0.4]) {
              const result = continuousStaffing({
                posts,
                hoursPerDay,
                daysPerWeek,
                weeklyHoursPerPerson,
                reserveFraction,
              });
              expect(result.minimumPeople).toBeGreaterThanOrEqual(posts);
              expect(
                result.minimumPeople * result.availableHoursPerPerson + 1e-9,
              ).toBeGreaterThanOrEqual(result.weeklyPostHours);
              if (result.minimumPeople > posts)
                expect(
                  (result.minimumPeople - 1) * result.availableHoursPerPerson,
                ).toBeLessThan(result.weeklyPostHours);
              scenarios++;
            }
    expect(scenarios).toBe(2250);
  });
  it("não aceita divisão por zero nem cobertura impossível de mais de 24h por dia", () => {
    const input = {
      posts: 1,
      hoursPerDay: 24,
      daysPerWeek: 7,
      weeklyHoursPerPerson: 44,
      reserveFraction: 0,
    };
    expect(() =>
      continuousStaffing({ ...input, weeklyHoursPerPerson: 0 }),
    ).toThrow();
    expect(() =>
      continuousStaffing({ ...input, reserveFraction: 1 }),
    ).toThrow();
    expect(() => continuousStaffing({ ...input, hoursPerDay: 25 })).toThrow();
  });
});

describe("preferências humanas sob restrições", () => {
  const preferences: EmployeePreference[] = [
    { employeeId: "F1", preferredOffDays: [3], unavailableDays: [] },
  ];
  it("propõe troca concreta, determinística, sem alterar a base", () => {
    const data = seedData();
    const original = JSON.stringify(data);
    const result = suggestPreferenceSwaps(data, "2026-11-16", preferences);
    expect(result.evaluated).toBe(10);
    expect(result.suggestions[0]).toMatchObject({
      input: { employeeA: "F1", employeeB: "F3" },
      satisfiedBefore: 0,
      satisfiedAfter: 1,
      hoursDelta: { F1: 0, F3: 0 },
    });
    expect(suggestPreferenceSwaps(data, "2026-11-16", preferences)).toEqual(
      result,
    );
    expect(JSON.stringify(data)).toBe(original);
  });
  it("uma preferência não vence indisponibilidade rígida", () => {
    const restrictive = [
      ...preferences,
      { employeeId: "F3", preferredOffDays: [], unavailableDays: [3] },
    ];
    expect(
      suggestPreferenceSwaps(seedData(), "2026-11-16", restrictive).suggestions,
    ).toEqual([]);
  });
  it("uma indisponibilidade futura só restringe trocas a partir da vigência", () => {
    const data = seedData();
    const restrictive = [
      ...preferences,
      { employeeId: "F3", preferredOffDays: [], unavailableDays: [3] },
    ];
    data.settings.planning = {
      ...defaultPlanningSettings(),
      preferences: restrictive,
    };
    data.settings.availabilityVersions = [
      {
        effectiveFrom: "2026-11-23",
        preferences: [{ employeeId: "F3", unavailableDays: [3] }],
      },
    ];
    const original = JSON.stringify(data);
    expect(
      suggestPreferenceSwaps(data, "2026-11-16", restrictive).suggestions[0]
        ?.input,
    ).toMatchObject({ employeeA: "F1", employeeB: "F3" });
    expect(JSON.stringify(data)).toBe(original);
    data.settings.availabilityVersions[0].effectiveFrom = "2026-11-16";
    expect(
      suggestPreferenceSwaps(data, "2026-11-16", restrictive).suggestions,
    ).toEqual([]);
  });
  it("indisponibilidade futura de outra pessoa não veta uma troca válida", () => {
    const data = seedData();
    const future = [
      ...preferences,
      { employeeId: "F4", preferredOffDays: [], unavailableDays: [1] },
    ];
    data.settings.planning = {
      ...defaultPlanningSettings(),
      preferences: future,
    };
    data.settings.planningEffectiveFrom = "2026-11-23";
    expect(
      suggestPreferenceSwaps(data, "2026-11-16", future).suggestions[0]?.input,
    ).toMatchObject({ employeeA: "F1", employeeB: "F3" });
  });
  it("ausência não é computada como preferência de folga atendida", () => {
    const data = seedData();
    data.events.push({
      kind: "absence",
      id: "abs",
      employeeId: "F1",
      start: "2026-11-19",
      end: "2026-11-19",
      category: "Férias",
      privateNote: "",
      createdAt: "2026-11-01T00:00:00.000Z",
      reason: "",
    });
    expect(
      evaluatePreferences(getLiveWeek(data, "2026-11-16"), preferences)
        .satisfied,
    ).toBe(0);
  });
  it("recusa sugestões que excederiam limite individual e preserva publicações", () => {
    const data = seedData();
    data.employees[3].maxWeeklyHours = 36;
    const saturday: EmployeePreference[] = [
      { employeeId: "F1", preferredOffDays: [5], unavailableDays: [] },
    ];
    const result = suggestPreferenceSwaps(data, "2026-11-16", saturday);
    expect(
      result.suggestions.every(
        (suggestion) => suggestion.input.employeeB !== "F4",
      ),
    ).toBe(true);
    // 16/11 has a projected holiday later in the week; the next week is clear.
    const frozen = publishWeek(data, "2026-11-23");
    expect(
      suggestPreferenceSwaps(frozen, "2026-11-16", preferences).suggestions,
    ).toEqual([]);
    expect(
      suggestPreferenceSwaps(frozen, "2026-11-23", preferences).suggestions,
    ).toEqual([]);
  });
  it("recusa IDs duplicados e mantém pessoas de fora da semana fora das métricas", () => {
    expect(() =>
      validatePlanningSettings({
        ...defaultPlanningSettings(),
        preferences: [preferences[0], preferences[0]],
      }),
    ).toThrow();
    expect(
      evaluatePreferences(getLiveWeek(seedData(), "2026-11-16"), [
        { employeeId: "removed", preferredOffDays: [3], unavailableDays: [] },
      ]),
    ).toMatchObject({ requested: 0, satisfied: 0 });
  });
});
