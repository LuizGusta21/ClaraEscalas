import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { liquidMinutes, shiftLabel } from "../domain/hours";
import { getLiveWeek, getWeek, fingerprint } from "../domain/engine";
import {
  updateSettings,
  applyAbsence,
  previewAbsence,
} from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import {
  analyzeSchedule,
  analysisPeriod,
  analysisCsv,
} from "../domain/analytics";
import { createBackup, parseBackup, validateData } from "../data/schema";

const start = "2027-01-04";
const night = { start: "22:00", end: "06:00", breakMinutes: 60 };
function workspace(extra: Partial<SetupInput> = {}) {
  const data = createWorkspace({
    companyName: "Equipe noturna",
    names: ["Ana", "Bruno"],
    mode: "M2",
    startDate: start,
    slotEmployees: [0, 1],
    weekdayShift: night,
    saturdayShift: night,
    holidayScope: "national",
    contractWeeklyHours: 35,
    employeeWeeklyHours: [30, undefined],
    ...extra,
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
describe("Limites semanais e virada de dia", () => {
  it("conta a duração noturna descontando o intervalo e identifica a saída", () => {
    expect(liquidMinutes(night)).toBe(420);
    expect(shiftLabel(night)).toBe("22:00 – 06:00 (+1 dia)");
    expect(
      liquidMinutes({ start: "20:00", end: "00:00", breakMinutes: 0 }),
    ).toBe(240);
    expect(shiftLabel({ start: "08:00", end: "17:00", breakMinutes: 60 })).toBe(
      "08:00 – 17:00",
    );
  });
  it.each([
    { start: "22:00", end: "22:00", breakMinutes: 0 },
    { start: "22:00", end: "15:00", breakMinutes: 0 },
    { start: "22:00", end: "06:00", breakMinutes: 480 },
    { start: "22:00", end: "06:00", breakMinutes: -1 },
  ])("rejeita duração ambígua ou inválida: %j", (shift) => {
    expect(() => liquidMinutes(shift)).toThrow();
    const data = workspace();
    data.modelVersions[0].weekdayShift = shift;
    expect(() => validateData(data)).toThrow();
  });
  it("aplica o limite individual, informa o excesso e mantém horas iguais ao limite sem alerta", () => {
    const data = workspace();
    const week = getLiveWeek(data, start);
    expect(week.minutes).toEqual({ F1: 2100, F2: 2100 });
    expect(week.weeklyLimits).toEqual({ F1: 30, F2: 35 });
    const issues = week.issues.filter(
      (issue) => issue.code === "contract_hours",
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain("Excesso de 5h");
    expect(week.issues.some((issue) => issue.code === "rest_interval")).toBe(
      false,
    );
    const analysis = analyzeSchedule(data, analysisPeriod(start, "cycle", 2));
    expect(analysis.contractExceedances).toHaveLength(2);
    expect(analysis.contractExceedances[0]).toMatchObject({
      limitHours: 30,
      excessMinutes: 300,
    });
    expect(analysisCsv(analysis)).toContain('"Ana";"35";"30";"5"');
  });
  it("preserva os limites e horas da publicação no backup após editar as preferências", () => {
    const published = publishWeek(workspace(), start);
    const snapshot = getWeek(published, start);
    const changed = updateSettings(
      published,
      { contractWeeklyHours: 40 },
      undefined,
      { F1: undefined },
    );
    expect(getWeek(changed, start)).toEqual(snapshot);
    expect(getLiveWeek(changed, start).weeklyLimits).toEqual({
      F1: 40,
      F2: 40,
    });
    expect(fingerprint(getLiveWeek(changed, start))).not.toBe(
      fingerprint(snapshot),
    );
    const analysis = analyzeSchedule(
      changed,
      analysisPeriod(start, "cycle", 2),
    );
    expect(analysis.contractExceedances).toHaveLength(1);
    expect(analysis.contractExceedances[0].limitHours).toBe(30);
    expect(parseBackup(JSON.stringify(createBackup(changed))).data).toEqual(
      changed,
    );
  });
  it("encontra descanso curto entre sexta noturna e sábado diurno", () => {
    const data = workspace({
      saturdayShift: { start: "08:00", end: "13:00", breakMinutes: 15 },
    });
    expect(getLiveWeek(data, start).issues).toContainEqual(
      expect.objectContaining({
        code: "rest_interval",
        employeeId: "F1",
        date: "2027-01-09",
      }),
    );
  });
  it("verifica descanso entre sábado noturno e segunda, inclusive após uma publicação", () => {
    const data = workspace({
      weekdayShift: { start: "00:00", end: "08:00", breakMinutes: 60 },
      saturdayShift: { start: "23:00", end: "15:00", breakMinutes: 60 },
    });
    const published = publishWeek(data, start);
    for (const input of [data, published])
      expect(getLiveWeek(input, "2027-01-11").issues).toContainEqual(
        expect.objectContaining({
          code: "rest_interval",
          employeeId: "F1",
          date: "2027-01-11",
        }),
      );
  });
  it("ausência na data de entrada remove o turno noturno inteiro", () => {
    const data = workspace();
    const preview = previewAbsence(data, {
      employeeId: "F1",
      start,
      end: start,
      category: "Férias",
    });
    const changed = applyAbsence(data, preview, "Cobertura reduzida aceita");
    expect(getLiveWeek(changed, start).minutes.F1).toBe(1680);
    expect(getLiveWeek(changed, start).days[0].working).not.toContain("F1");
  });
  it.each([0, -1, 169, NaN])(
    "valida limite individual %s no cadastro e na edição",
    (limit) => {
      expect(() =>
        workspace({ employeeWeeklyHours: [limit, undefined] }),
      ).toThrow();
      expect(() =>
        updateSettings(workspace(), {}, undefined, { F1: limit }),
      ).toThrow();
    },
  );
});
