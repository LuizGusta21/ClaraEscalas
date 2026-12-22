import { describe, expect, it } from "vitest";
import { createWorkspace } from "../domain/setup";
import type { Model, WeeklyPattern } from "../domain/types";
import { addDays } from "../domain/dates";
import { getWeek, getLiveWeek, compensationUnsafe } from "../domain/engine";
import {
  changeModel,
  previewAbsence,
  applyAbsence,
  startRevision,
  undoLast,
} from "../domain/mutations";
import { changeTeam } from "../domain/ruleChanges";
import { previewSwap, applySwap } from "../domain/optimizer";
import { defaultPattern, restDays, defaultCoverage } from "../domain/rotation";
import { publishWeek } from "../domain/publication";
import { analyzeSchedule, analysisPeriod } from "../domain/analytics";
import { createBackup, parseBackup, validateData } from "../data/schema";
import { reportText } from "../features/report/reportText";

const start = "2027-01-04";
function workspace(mode: Model, count = 7, pattern?: WeeklyPattern) {
  const data = createWorkspace({
    companyName: "Operação",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode,
    weeklyPattern: pattern,
    startDate: start,
    weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    saturdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    holidayScope: "national",
    contractWeeklyHours: 40,
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  return data;
}

describe("Jornadas semanais completas", () => {
  it.each([
    ["5X2", 5, 40],
    ["4X3", 4, 32],
    ["6X1", 6, 48],
    ["CUSTOM", 5, 40],
  ] as const)(
    "%s calcula dias, folgas, horas e limites",
    (mode, work, hours) => {
      const data = workspace(mode);
      const week = getWeek(data, start);
      for (const person of week.employees) {
        expect(
          week.days.filter((d) => d.working.includes(person.id)),
        ).toHaveLength(work);
        expect(restDays(week.assignments[person.id])).toHaveLength(7 - work);
        expect(week.minutes[person.id]).toBe(hours * 60);
      }
      expect(
        week.issues.filter((i) => i.code === "contract_hours"),
      ).toHaveLength(hours > 40 ? 7 : 0);
      expect(getWeek(data, addDays(start, 7)).assignments).toEqual(
        week.assignments,
      );
      expect(validateData(data)).toEqual(data);
    },
  );
  it.each([2, 3, 5, 7, 14, 30])(
    "distribui folgas para %i pessoas sem sobreposição entre trabalho e folga",
    (count) => {
      for (const mode of ["5X2", "4X3", "6X1"] as const) {
        const pattern = { ...defaultPattern(mode), staggered: true };
        const data = workspace(mode, count, pattern);
        const week = getLiveWeek(data, start);
        expect(week.days.every((d) => !d.closed)).toBe(true);
        for (const person of week.employees) {
          expect(
            week.days.filter((d) => d.working.includes(person.id)),
          ).toHaveLength(pattern.workDays.length);
          expect(
            week.days.filter((d) => d.off.includes(person.id)),
          ).toHaveLength(7 - pattern.workDays.length);
          expect(week.minutes[person.id]).toBe(pattern.workDays.length * 480);
        }
        expect(week.days.every((d) => d.minimum >= 1)).toBe(true);
        expect(
          week.days.every((d) => d.working.every((id) => !d.off.includes(id))),
        ).toBe(true);
        expect(validateData(data)).toEqual(data);
      }
    },
  );
  it("jornada personalizada aceita domingo e fecha apenas os dias escolhidos", () => {
    const data = workspace("CUSTOM", 2, {
      workDays: [1, 3, 6],
      staggered: false,
    });
    const week = getWeek(data, start);
    expect(week.days.map((d) => d.working.length)).toEqual([
      0, 2, 0, 2, 0, 0, 2,
    ]);
    expect(week.minutes.F1).toBe(24 * 60);
    expect(reportText(week, 1)).toContain("Domingo 10/01");
    expect(reportText(week, 1)).not.toContain("Domingo: sem início");
    const analysis = analyzeSchedule(data, analysisPeriod(start, "cycle", 2));
    expect(analysis.totalMinutes).toBe(96 * 60);
    expect(analysis.baseMinutes).toBe(analysis.totalMinutes);
    expect(analysis.comparableCycle).toBe(false);
    expect(analysis.people[0].restDays[0]).toBe(2);
  });
  it("preserva publicação, backup e revisão nas jornadas com várias folgas", () => {
    let data = workspace("4X3", 7, {
      ...defaultPattern("4X3"),
      staggered: true,
    });
    data = publishWeek(data, start);
    const frozen = getWeek(data, start);
    data = changeModel(data, { mode: "6X1", effectiveFrom: "2027-01-11" });
    expect(getWeek(data, start)).toEqual(frozen);
    expect(getWeek(data, "2027-01-11").minutes.F1).toBe(48 * 60);
    data = startRevision(data, start);
    expect(getWeek(data, start).days).toEqual(frozen.days);
    expect(parseBackup(JSON.stringify(createBackup(data))).data).toEqual(data);
  });
  it("troca o conjunto inteiro de folgas, mantém cobertura e permite desfazer", () => {
    const data = workspace("4X3", 7, {
      ...defaultPattern("4X3"),
      staggered: true,
    });
    const preview = previewSwap(data, {
      monday: start,
      employeeA: "F1",
      employeeB: "F2",
    });
    expect(preview.blocked).toBe(false);
    expect(preview.after.assignments.F1).toBe(preview.before.assignments.F2);
    expect(preview.after.assignments.F2).toBe(preview.before.assignments.F1);
    expect(preview.after.days.map((d) => d.working.length)).toEqual(
      preview.before.days.map((d) => d.working.length),
    );
    expect(preview.compensation).toEqual([]);
    const changed = applySwap(data, preview, {
      compensate: false,
      acceptPending: true,
    });
    expect(validateData(changed)).toEqual(changed);
    const published = publishWeek(changed, start);
    expect(parseBackup(JSON.stringify(createBackup(published))).data).toEqual(
      published,
    );
    const reversed = undoLast(changed);
    expect(getWeek(reversed, start).assignments).toEqual(
      getWeek(data, start).assignments,
    );
  });
  it("ausência no domingo reduz horas e informa a falta de cobertura", () => {
    const data = workspace("CUSTOM", 2, {
      workDays: [0, 2, 6],
      staggered: false,
    });
    const preview = previewAbsence(data, {
      employeeId: "F1",
      start: "2027-01-10",
      end: "2027-01-10",
      category: "Falta",
    });
    expect(preview.after[0].days[6].working).toEqual(["F2"]);
    expect(preview.after[0].minutes.F1).toBe(16 * 60);
    expect(preview.issues.some((i) => i.code === "coverage")).toBe(true);
    const changed = applyAbsence(
      data,
      preview,
      "Cobertura temporária reduzida",
    );
    expect(validateData(changed)).toEqual(changed);
  });
  it("bloqueia troca que colocaria alguém ausente em serviço", () => {
    let data = workspace("4X3", 7, {
      ...defaultPattern("4X3"),
      staggered: true,
    });
    data = applyAbsence(
      data,
      previewAbsence(data, {
        employeeId: "F1",
        start: "2027-01-08",
        end: "2027-01-08",
        category: "Férias",
      }),
    );
    expect(
      previewSwap(data, { monday: start, employeeA: "F1", employeeB: "F2" })
        .blocked,
    ).toBe(true);
  });
  it("detecta descanso curto entre domingo noturno publicado e segunda diurna", () => {
    let data = workspace("6X1", 2, {
      workDays: [1, 2, 3, 4, 5, 6],
      staggered: false,
    });
    data.modelVersions[0].weekdayShift = {
      start: "22:00",
      end: "06:00",
      breakMinutes: 60,
    };
    data = publishWeek(data, start);
    data = changeModel(data, {
      mode: "5X2",
      effectiveFrom: "2027-01-11",
      weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    });
    expect(
      getWeek(data, "2027-01-11").issues.filter(
        (i) => i.code === "rest_interval" && i.date === "2027-01-11",
      ),
    ).toHaveLength(2);
  });
  it("avisa sete dias consecutivos atravessando a mudança de modelo", () => {
    const data = changeModel(
      workspace("6X1", 2, { workDays: [1, 2, 3, 4, 5, 6], staggered: false }),
      { mode: "5X2", effectiveFrom: "2027-01-11" },
    );
    expect(
      getWeek(data, "2027-01-11").issues.filter(
        (i) => i.code === "consecutive_days",
      ),
    ).toHaveLength(2);
  });
  it("mudança da equipe conserva padrão e publica o novo tamanho", () => {
    const data = workspace("4X3", 2);
    const changed = changeTeam(
      data,
      [...data.employees, { id: "NEW", name: "Nova pessoa" }],
      "2027-01-11",
    );
    expect(getWeek(changed, start).employees).toHaveLength(2);
    expect(getWeek(changed, "2027-01-11").employees).toHaveLength(3);
    expect(getWeek(changed, "2027-01-11").minutes.NEW).toBe(32 * 60);
    expect(validateData(publishWeek(changed, "2027-01-11"))).toBeDefined();
  });
  it.each(
    [[], [0, 0, 1, 2], [0, 1, 2, 7], [0, 1, 2], [0, 1, 2, 3, 4]].map(
      (workDays) => ({ workDays }),
    ),
  )("recusa configuração inválida de 4×3: $workDays", ({ workDays }) => {
    expect(() => workspace("4X3", 2, { workDays, staggered: false })).toThrow();
  });
  it("mudar modelo não invalida compensações já publicadas sob a regra anterior", () => {
    const original = workspace("M2", 5);
    original.modelVersions[0].saturdayShift = {
      start: "08:00",
      end: "13:15",
      breakMinutes: 15,
    };
    const preview = previewSwap(original, {
      monday: start,
      employeeA: "F1",
      employeeB: "F4",
    });
    expect(preview.compensation.length).toBeGreaterThan(0);
    let data = applySwap(original, preview, {
      compensate: true,
      acceptPending: false,
    });
    const event = data.events[0];
    if (event.kind !== "swap") throw new Error("Expected swap");
    for (const step of event.steps) data = publishWeek(data, step.monday);
    expect(compensationUnsafe(data, event)).toBe(false);
    const next = changeModel(data, {
      mode: "4X3",
      effectiveFrom: "2027-01-11",
    });
    expect(compensationUnsafe(next, event)).toBe(false);
    expect(validateData(next)).toEqual(next);
  });
  it("backup adulterado não pode ocultar folgas ou mudar o padrão publicado", () => {
    const data = publishWeek(workspace("4X3"), start);
    const bad = structuredClone(data);
    bad.publications[0].snapshot.assignments.F1 = 1;
    expect(() => validateData(bad)).toThrow();
    const badRule = structuredClone(data);
    badRule.modelVersions[0].weeklyPattern!.workDays = [0, 1];
    expect(() => validateData(badRule)).toThrow();
    expect(
      defaultCoverage("CUSTOM", 2, { workDays: [0], staggered: true }).every(
        (n) => n >= 1,
      ),
    ).toBe(true);
  });
});
