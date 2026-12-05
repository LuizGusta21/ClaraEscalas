import { describe, expect, it } from "vitest";
import {
  createBackup,
  parseBackup,
  staffingInputSchema,
  validateData,
} from "../data/schema";
import { getWeek } from "../domain/engine";
import {
  defaultPlanningSettings,
  estimateDemand,
  backtestDemand,
} from "../domain/planning";
import { preparePlanning } from "../domain/planningInput";
import { seedData } from "../domain/seed";
import { defaultStaffingInput, type StaffingInput } from "../domain/staffing";

const MONDAY = "2026-11-16";

describe("horários do negócio em salvamento e backup", () => {
  it("usa os horários como fonte dos dias abertos no movimento e na avaliação histórica", () => {
    const staffing = defaultStaffingInput();
    const planning = {
      ...defaultPlanningSettings(),
      staffing,
      operatingDays: [0],
      observations: [
        "2026-10-25",
        "2026-11-01",
        "2026-11-08",
        "2026-11-15",
        "2026-11-22",
      ].map((date) => ({ date, volume: 10 })),
    };
    expect(estimateDemand(planning).days[6]).toMatchObject({
      open: true,
      samples: 5,
      recommendedStaff: 1,
    });
    expect(backtestDemand(planning).evaluated).toBe(1);
    staffing.days[6].periods = [];
    expect(estimateDemand(planning).days[6].open).toBe(false);
    expect(backtestDemand(planning).evaluated).toBe(0);
  });
  it("o movimento da madrugada de segunda continua aberto mesmo com entrada no domingo", () => {
    const staffing = defaultStaffingInput();
    staffing.days.forEach((day) => {
      day.periods = [];
    });
    staffing.days[6].periods = [{ start: "22:00", end: "06:00", posts: 1 }];
    const estimate = estimateDemand({ ...defaultPlanningSettings(), staffing });
    expect(
      estimate.days.filter((day) => day.open).map((day) => day.weekday),
    ).toEqual([0, 6]);
  });
  it("preserva os horários e limites sem reescrever a escala nominal", () => {
    const data = seedData();
    const original = structuredClone(data);
    const input = defaultStaffingInput();
    const next = preparePlanning(
      data,
      {
        ...defaultPlanningSettings(),
        staffing: input,
      },
      MONDAY,
    );
    expect(validateData(next).settings.planning?.staffing).toEqual(input);
    const restored = parseBackup(JSON.stringify(createBackup(next))).data;
    expect(restored.settings.planning?.staffing).toEqual(input);
    expect(restored.modelVersions).toEqual(data.modelVersions);
    expect(getWeek(restored, MONDAY)).toEqual(getWeek(data, MONDAY));
    expect(restored.events).toEqual(data.events);
    expect(restored.publications).toEqual(data.publications);
    expect(data).toEqual(original);
    input.days[0].periods = [];
    expect(
      next.settings.planning?.staffing?.days[0].periods.length,
    ).toBeGreaterThan(0);
  });

  it("aceita backups anteriores sem dimensionamento e conserva a calculadora legada", () => {
    const data = seedData();
    expect(parseBackup(JSON.stringify(createBackup(data))).data).toEqual(data);
    data.settings.planning = {
      ...defaultPlanningSettings(),
      continuous: {
        posts: 2,
        hoursPerDay: 24,
        daysPerWeek: 7,
        weeklyHoursPerPerson: 40,
        reserveFraction: 0.2,
      },
    };
    const restored = parseBackup(JSON.stringify(createBackup(data))).data;
    expect(restored.settings.planning?.continuous).toEqual(
      data.settings.planning.continuous,
    );
    expect(restored.settings.planning?.staffing).toBeUndefined();
  });

  const invalid: [string, (input: StaffingInput) => void][] = [
    [
      "dia duplicado",
      (input) => {
        input.days[1].weekday = input.days[0].weekday;
      },
    ],
    [
      "dia ausente",
      (input) => {
        input.days.pop();
      },
    ],
    [
      "minuto fora da grade",
      (input) => {
        input.days[0].periods = [{ start: "06:15", end: "18:00", posts: 1 }];
      },
    ],
    [
      "intervalo negativo",
      (input) => {
        input.breakMinutes = -30;
      },
    ],
    [
      "reserva infinita",
      (input) => {
        input.reserveFraction = 1;
      },
    ],
    [
      "horas não finitas",
      (input) => {
        input.weeklyHoursPerPerson = Infinity;
      },
    ],
    [
      "zero dias por pessoa",
      (input) => {
        input.maxDaysPerWeek = 0;
      },
    ],
    [
      "cobertura fracionária",
      (input) => {
        input.days[0].periods = [{ start: "06:00", end: "18:00", posts: 1.5 }];
      },
    ],
    [
      "horário impossível",
      (input) => {
        input.days[0].periods = [{ start: "25:00", end: "18:00", posts: 1 }];
      },
    ],
    [
      "períodos sobrepostos",
      (input) => {
        input.days[0].periods = [
          { start: "06:00", end: "18:00", posts: 1 },
          { start: "12:00", end: "20:00", posts: 1 },
        ];
      },
    ],
  ];
  it.each(invalid)(
    "recusa %s tanto no formulário quanto no backup",
    (_name, change) => {
      const input = defaultStaffingInput();
      change(input);
      expect(staffingInputSchema.safeParse(input).success).toBe(false);
      const data = seedData();
      expect(() =>
        preparePlanning(
          data,
          { ...defaultPlanningSettings(), staffing: input },
          MONDAY,
        ),
      ).toThrow();
      data.settings.planning = {
        ...defaultPlanningSettings(),
        staffing: input,
      };
      expect(() => validateData(data)).toThrow();
    },
  );
});
