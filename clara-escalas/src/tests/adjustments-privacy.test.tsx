import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createWorkspace } from "../domain/setup";
import { seedData } from "../domain/seed";
import { addDays } from "../domain/dates";
import { getWeek, getLiveWeek } from "../domain/engine";
import {
  previewUndo,
  startRevision,
  undoLast,
  updateSettings,
} from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import {
  applyExtraDuties,
  applyShiftChange,
  previewExtraDuties,
  previewShiftChange,
} from "../domain/adjustments";
import { rotationSequence } from "../domain/rotation";
import { createBackup, parseBackup, validateData } from "../data/schema";
import { exportBackup } from "../data/db";
import { ReportSheet } from "../features/report/ReportSheet";
import { reportText } from "../features/report/reportText";
import type { AppData } from "../domain/types";

const start = "2027-01-04";
function store(count = 5): AppData {
  const data = createWorkspace({
    companyName: "Mercadinho",
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio"].slice(0, count),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode: "5X2",
    startDate: start,
    weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    saturdayShift: { start: "08:00", end: "13:00", breakMinutes: 0 },
    dayShifts: [
      { start: "08:00", end: "17:00", breakMinutes: 60 },
      { start: "08:00", end: "17:00", breakMinutes: 60 },
      { start: "08:00", end: "12:00", breakMinutes: 0 },
      { start: "08:00", end: "17:00", breakMinutes: 60 },
      { start: "08:00", end: "18:00", breakMinutes: 60 },
      { start: "08:00", end: "13:00", breakMinutes: 0 },
      { start: "08:00", end: "13:00", breakMinutes: 0 },
    ],
    openDays: [0, 1, 2, 3, 4, 5],
    rest: { rhythm: "rotating", everyWeeks: 1 },
    contractWeeklyHours: 44,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

describe("Mudar horário deste dia ou desta pessoa", () => {
  it("muda o horário do dia para todos, com prévia, histórico e desfazer", () => {
    const data = store();
    const preview = previewShiftChange(data, {
      date: addDays(start, 3),
      shift: { start: "10:00", end: "16:00", breakMinutes: 30 },
    });
    expect(preview.blocked).toBe(false);
    expect(preview.people.length).toBe(preview.before.days[3].working.length);
    expect(preview.people[0].before).toContain("08:00");
    expect(preview.people[0].after).toContain("10:00");
    const next = applyShiftChange(data, preview);
    const week = getWeek(next, start);
    expect(week.days[3].shift.start).toBe("10:00");
    for (const id of week.days[3].working)
      expect(week.minutes[id]).toBe(
        getWeek(data, start).minutes[id] - 480 + 330,
      );
    expect(next.audit.at(-1)?.type).toBe("shift_change");
    expect(validateData(next)).toBeTruthy();
    const undo = undoLast(next);
    expect(getWeek(undo, start).days[3].shift.start).toBe("08:00");
    expect(previewUndo(next).description).toContain("mudança de horário");
  });

  it("ajusta só uma pessoa e mantém o restante da equipe", () => {
    const data = store();
    const before = getWeek(data, start);
    const ana = before.days[0].working[0];
    const preview = previewShiftChange(data, {
      date: start,
      employeeId: ana,
      shift: { start: "09:30", end: "13:30", breakMinutes: 0 },
    });
    const next = applyShiftChange(data, preview);
    const week = getWeek(next, start);
    expect(week.days[0].personShifts?.[ana]?.end).toBe("13:30");
    expect(week.days[0].shift.end).toBe("17:00");
    expect(week.minutes[ana]).toBe(before.minutes[ana] - 240);
    const other = week.days[0].working.find((id) => id !== ana)!;
    expect(week.minutes[other]).toBe(before.minutes[other]);
    const html = renderToStaticMarkup(
      <ReportSheet
        snapshot={week}
        version={1}
        generatedAt="2027-01-04T12:00:00Z"
      />,
    );
    const name = week.employees.find((e) => e.id === ana)!.name;
    expect(html).toContain("09:30 – 13:30");
    expect(html).toContain(name);
    expect(reportText(week, 1)).toContain(`${name} (09:30–13:30)`);
    expect(() =>
      previewShiftChange(next, {
        date: start,
        employeeId: "NAO-EXISTE",
        shift: { start: "08:00", end: "12:00", breakMinutes: 0 },
      }),
    ).toThrow("Selecione uma pessoa");
  });

  it("semana publicada exige revisão; a versão enviada continua intacta", () => {
    const published = publishWeek(store(), start);
    const first = structuredClone(published.publications[0]);
    const blocked = previewShiftChange(published, {
      date: start,
      shift: { start: "09:00", end: "17:00", breakMinutes: 60 },
    });
    expect(blocked.blocked).toBe(true);
    expect(blocked.issues[0].code).toBe("published");
    const revised = startRevision(published, start);
    const changed = applyShiftChange(
      revised,
      previewShiftChange(revised, {
        date: start,
        shift: { start: "09:00", end: "17:00", breakMinutes: 60 },
      }),
    );
    const v2 = publishWeek(changed, start);
    expect(v2.publications[0]).toEqual(first);
    expect(v2.publications[1].snapshot.days[0].shift.start).toBe("09:00");
    expect(validateData(v2).publications).toHaveLength(2);
    // Undoing after v2 keeps both preserved snapshots valid.
    const reopened = startRevision(v2, start);
    expect(validateData(undoLast(reopened))).toBeTruthy();
  });
});

describe("Chamar alguém de folga para cobrir", () => {
  it("coloca a pessoa em serviço, aumenta as horas e mostra a hora extra", () => {
    const data = store();
    const week = getWeek(data, start);
    const saturday = week.days[5];
    const called = saturday.off[0] ?? week.days[0].off[0];
    const date = saturday.off.length ? saturday.date : week.days[0].date;
    const preview = previewExtraDuties(data, [{ date, employeeId: called }]);
    expect(preview.blocked).toBe(false);
    const next = applyExtraDuties(data, preview, { acknowledgeWarnings: true });
    const after = getWeek(next, start);
    const day = after.days.find((d) => d.date === date)!;
    expect(day.working).toContain(called);
    expect(day.off).not.toContain(called);
    expect(day.extra).toEqual([called]);
    expect(after.minutes[called]).toBeGreaterThan(week.minutes[called]);
    expect(validateData(publishWeek(next, start))).toBeTruthy();
  });

  it("nunca chama ausentes, dias fechados ou quem já trabalha", () => {
    const data = store();
    const week = getWeek(data, start);
    expect(
      previewExtraDuties(data, [{ date: week.days[6].date, employeeId: "F1" }])
        .issues[0].code,
    ).toBe("closed_day");
    const working = week.days[0].working[0];
    expect(
      previewExtraDuties(data, [{ date: start, employeeId: working }]).blocked,
    ).toBe(true);
  });

  it("exige ciência quando a chamada cria alerta de descanso ou de sete dias seguidos", () => {
    const data = store(2);
    const week = getWeek(data, start);
    const person = week.employees[0].id;
    const restDay = week.days.find(
      (day) => day.off.includes(person) && !day.closed,
    );
    if (!restDay) return;
    const preview = previewExtraDuties(data, [
      { date: restDay.date, employeeId: person },
    ]);
    if (preview.newWarnings.length)
      expect(() => applyExtraDuties(data, preview)).toThrow("Confirme");
  });
});

describe("Migração de dados e backups antigos", () => {
  it("importa backup da versão anterior (horário dias úteis/sábado e jornada antiga) sem perda", () => {
    const legacy = structuredClone(seedData()) as AppData;
    legacy.schemaVersion = 1;
    legacy.settings.setupCompletedAt = "2026-11-16T11:00:00.000Z";
    const weekly = createWorkspace({
      companyName: "Antiga 5×2",
      names: ["A", "B", "C"],
      slotEmployees: [0, 1, 2],
      mode: "5X2",
      weeklyPattern: { workDays: [0, 1, 2, 3, 4], staggered: true },
      startDate: start,
      weekdayShift: { start: "07:00", end: "16:00", breakMinutes: 60 },
      saturdayShift: { start: "07:00", end: "11:00", breakMinutes: 0 },
      holidayScope: "national",
    });
    weekly.schemaVersion = 1;
    for (const old of [legacy, weekly]) {
      const envelope = JSON.stringify({
        format: "clara-backup",
        schemaVersion: 1,
        createdAt: "2026-11-20T10:00:00.000Z",
        data: old,
      });
      const imported = parseBackup(envelope);
      expect(imported.schemaVersion).toBe(2);
      expect(imported.data.schemaVersion).toBe(2);
      expect(imported.data.modelVersions).toEqual(old.modelVersions);
      expect(imported.data.events).toEqual(old.events);
      const monday = old.modelVersions[0].effectiveFrom;
      expect(getWeek(imported.data, monday)).toEqual(getWeek(old, monday));
    }
    const week = getWeek(weekly, start);
    // Sunday works with the legacy weekday hours; Saturday keeps its own.
    expect(week.days[6].shift.start).toBe("07:00");
    expect(week.restRhythm?.rhythm).toBe("fixed");
    const sequence = rotationSequence("5X2", 3, {
      workDays: [0, 1, 2, 3, 4],
      staggered: true,
    });
    expect(Object.values(week.assignments).sort()).toEqual(
      [...sequence].sort(),
    );
  });

  it("exporta no formato atual e recusa um formato desconhecido", () => {
    const backup = createBackup(store());
    expect(backup.schemaVersion).toBe(2);
    expect(
      parseBackup(exportBackup(store())).data.modelVersions[0].restPlan,
    ).toBeTruthy();
    expect(() =>
      parseBackup(
        JSON.stringify({
          format: "clara-backup",
          schemaVersion: 3,
          createdAt: "2026-11-20T10:00:00.000Z",
          data: {},
        }),
      ),
    ).toThrow("não é um backup compatível");
  });
});

describe("Privacidade financeira no relatório da equipe", () => {
  it("salário, valor da hora e custo nunca entram em PNG, impressão, texto ou snapshot", () => {
    let data = store();
    data = updateSettings(data, {
      dailyHoursLimit: 8,
      costs: {
        monthlyDivisor: 220,
        overtimePercent: 50,
        sundayHolidayPercent: 100,
        defaultMonthlySalary: 3123.45,
        salaries: { F1: 9876.54 },
      },
    });
    const week = getWeek(data, start);
    const called = week.days.find((day) => !day.closed && day.off.length)!;
    data = applyExtraDuties(
      data,
      previewExtraDuties(data, [
        { date: called.date, employeeId: called.off[0] },
      ]),
      { acknowledgeWarnings: true },
    );
    data = publishWeek(data, start);
    const snapshot = data.publications[0].snapshot;
    const html = renderToStaticMarkup(
      <ReportSheet
        snapshot={snapshot}
        version={1}
        generatedAt="2027-01-04T12:00:00Z"
      />,
    );
    const text = reportText(snapshot, 1);
    const serialized = JSON.stringify(snapshot);
    for (const output of [html, text, serialized]) {
      for (const forbidden of [
        "9876",
        "9.876",
        "3123",
        "3.123",
        "R$",
        "salár",
        "Salár",
        "custo",
        "Custo",
        "hora extra",
        "divisor",
      ])
        expect(output).not.toContain(forbidden);
    }
    expect(JSON.stringify(getLiveWeek(data, addDays(start, 7)))).not.toContain(
      "9876",
    );
  });
});
