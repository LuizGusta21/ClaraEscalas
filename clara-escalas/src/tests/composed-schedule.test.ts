/**
 * The schedule made from the answers, saved and read by the engine (CLARA
 * 2.15): turns of the day, one-off changes, publication, rule and team changes
 * and the standing answer for the holidays.
 */
import { describe, expect, it } from "vitest";
import { createBackup, parseBackup, validateData } from "../data/schema";
import {
  applyExtraDuties,
  previewDayOff,
  previewExtraDuties,
  applyDayOff,
} from "../domain/adjustments";
import { addDays, mondayOf, todayCivil } from "../domain/dates";
import {
  fingerprint,
  getHolidays,
  getLiveWeek,
  getWeek,
} from "../domain/engine";
import { policyWith } from "../domain/holidays";
import { changeModel, saveHoliday } from "../domain/mutations";
import { previewSwap, applySwap } from "../domain/optimizer";
import { publishWeek } from "../domain/publication";
import { changeTeam, saveSchedule } from "../domain/ruleChanges";
import {
  changeStart,
  membersOf,
  planContextFor,
  scheduleDraftOf,
} from "../domain/scheduleDraft";
import { createWorkspace } from "../domain/setup";
import { ruleOfPlan } from "../domain/planShape";
import { planTeam } from "../domain/teamPlan";
import type {
  AppData,
  HolidayPolicy,
  OpenHours,
  TeamBrief,
} from "../domain/types";

const h = (start: string, end: string): OpenHours => ({ start, end });
const week = (
  weekdays: OpenHours | null,
  saturday: OpenHours | null = null,
  sunday: OpenHours | null = null,
) => [weekdays, weekdays, weekdays, weekdays, weekdays, saturday, sunday];
const people = (weekdays: number, saturday = 0, sunday = 0) => [
  weekdays,
  weekdays,
  weekdays,
  weekdays,
  weekdays,
  saturday,
  sunday,
];
const NAMES = ["Ana", "Beto", "Carla", "Davi", "Elis", "Fábio", "Gil", "Hugo"];
const brief = (extra: Partial<TeamBrief> = {}): TeamBrief => ({
  open: week(h("08:00", "18:00"), h("08:00", "18:00")),
  atOnce: people(3, 3),
  workDays: 5,
  breakMinutes: 60,
  surplus: "exact",
  ...extra,
});
/** Next Monday: rules may only change ahead. */
const start = addDays(mondayOf(todayCivil()), 7);
function workspace(
  answers: TeamBrief,
  count: number,
  options: {
    startDate?: string;
    holidayPolicy?: Pick<HolidayPolicy, "mode" | "optional" | "except">;
    contractWeeklyHours?: number;
  } = {},
): AppData {
  const startDate = options.startDate ?? start;
  const plan = planTeam(answers, {
    members: NAMES.slice(0, count).map((name, index) => ({
      id: `F${index + 1}`,
      name,
    })),
    startDate,
    ...(options.contractWeeklyHours
      ? { weeklyHours: options.contractWeeklyHours }
      : {}),
    rhythm: "rotating",
    everyWeeks: 1,
    sundayWeeks: 3,
  });
  const rule = ruleOfPlan(plan, startDate);
  return createWorkspace({
    companyName: "Padaria Sol",
    names: NAMES.slice(0, count),
    mode: rule.mode,
    startDate,
    slotEmployees: NAMES.slice(0, count).map((_, index) => index),
    weekdayShift: rule.dayShifts![0],
    saturdayShift: rule.dayShifts![5],
    holidayScope: "national",
    contractWeeklyHours: options.contractWeeklyHours,
    rule,
    holidayPolicy: options.holidayPolicy ?? {
      mode: "open",
      optional: "open",
    },
  });
}
const turnsAnswers = () =>
  brief({
    open: week(h("06:00", "20:00"), h("06:00", "20:00"), h("06:00", "13:00")),
    atOnce: people(2, 2, 2),
  });
const weeksOf = (data: AppData, first: string, count = 12) =>
  Array.from({ length: count }, (_, index) =>
    getLiveWeek(data, addDays(first, index * 7)),
  );

describe("do cadastro para a escala", () => {
  it("todo dia aberto tem exatamente as pessoas pedidas, semana após semana", () => {
    const data = validateData(workspace(brief(), 5));
    for (const item of weeksOf(data, start)) {
      expect(item.days.map((day) => day.working.length)).toEqual(people(3, 3));
      expect(item.days.map((day) => day.minimum)).toEqual(people(3, 3));
      expect(
        item.issues.filter((issue) =>
          ["coverage", "consecutive_days", "contract_hours"].includes(
            issue.code,
          ),
        ),
      ).toEqual([]);
    }
  });
  it("aceita pedir mais gente do que a equipe tem e mantém a falta à vista", () => {
    const data = validateData(workspace(brief({ atOnce: people(4, 4) }), 3));
    const [first] = weeksOf(data, start, 1);
    expect(first.days[0].minimum).toBe(4);
    expect(
      first.days.some((day) =>
        day.issues.some((issue) => issue.code === "coverage"),
      ),
    ).toBe(true);
  });
  it("sobrevive a um backup, com as respostas e os turnos", () => {
    const data = validateData(workspace(turnsAnswers(), 7));
    const restored = parseBackup(JSON.stringify(createBackup(data))).data;
    expect(restored).toEqual(data);
    const [version] = restored.modelVersions;
    expect(version.brief).toEqual(turnsAnswers());
    expect(version.turns).toHaveLength(2);
    expect(fingerprint(getLiveWeek(restored, start))).toBe(
      fingerprint(getLiveWeek(data, start)),
    );
  });
  it("recusa um arquivo em que os turnos não batem com o dia", () => {
    const data = workspace(turnsAnswers(), 7);
    const broken = structuredClone(data);
    broken.modelVersions[0].coverage[0] = 5;
    expect(() => validateData(broken)).toThrow(/turno/);
    const lost = structuredClone(data);
    delete lost.modelVersions[0].restPlan!.table;
    delete lost.modelVersions[0].restPlan!.turnTable;
    expect(() => validateData(lost)).toThrow();
  });
});

describe("turnos do dia no motor", () => {
  const data = validateData(workspace(turnsAnswers(), 7));
  it("quem trabalha está em um turno, com o horário dele", () => {
    for (const item of weeksOf(data, start, 8))
      for (const day of item.days.slice(0, 6)) {
        expect(day.turns!.map((turn) => turn.label)).toEqual([
          "Manhã",
          "Tarde",
        ]);
        expect(day.turns!.flatMap((turn) => turn.people).sort()).toEqual(
          [...day.working].sort(),
        );
        for (const turn of day.turns!) {
          expect(turn.people).toHaveLength(2);
          for (const id of turn.people)
            expect((day.personShifts?.[id] ?? day.shift).start).toBe(
              turn.shift.start,
            );
        }
      }
  });
  it("no domingo curto, um horário só para quem está de serviço", () => {
    const [item] = weeksOf(data, start, 1);
    expect(item.days[6].turns).toBeUndefined();
    expect(item.days[6].shift).toMatchObject({ start: "06:00", end: "13:00" });
    expect(item.days[6].working).toHaveLength(2);
  });
  it("trocar a semana troca também o turno", () => {
    const [before] = weeksOf(data, start, 1);
    const turnOf = (item: typeof before, id: string, weekday: number) =>
      item.days[weekday].turns?.find((turn) => turn.people.includes(id))?.label;
    // Duas pessoas com folgas diferentes na mesma semana.
    const [a, b] = before.employees
      .flatMap((first) =>
        before.employees.map((second) => [first.id, second.id] as const),
      )
      .find(
        ([first, second]) =>
          before.assignments[first] !== before.assignments[second],
      )!;
    const preview = previewSwap(data, {
      monday: start,
      employeeA: a,
      employeeB: b,
      reason: "Consulta",
    });
    const after = preview.after;
    for (let weekday = 0; weekday < 6; weekday++)
      if (
        before.days[weekday].working.includes(b) &&
        after.days[weekday].working.includes(a)
      )
        expect(turnOf(after, a, weekday)).toBe(turnOf(before, b, weekday));
    const saved = applySwap(data, preview, {
      compensate: false,
      acceptPending: true,
      overrideReason: "Combinado com a equipe",
    });
    expect(() => validateData(saved)).not.toThrow();
  });
  it("a chamada extra vai para o turno que ficou sem gente", () => {
    const [before] = weeksOf(data, start, 1);
    const away = before.days[2].turns![1].people[0];
    const withAbsence = structuredClone(data);
    withAbsence.events.push({
      id: "falta",
      kind: "absence",
      employeeId: away,
      start: addDays(start, 2),
      end: addDays(start, 2),
      category: "Falta",
      privateNote: "",
      createdAt: "2026-12-20T12:00:00.000Z",
      reason: "Falta",
    });
    const [short] = weeksOf(withAbsence, start, 1);
    expect(
      short.days[2].issues.find((issue) => issue.code === "coverage")?.message,
    ).toMatch(/falta gente em Tarde/);
    const called = short.days[2].off[0];
    const preview = previewExtraDuties(withAbsence, [
      { date: addDays(start, 2), employeeId: called },
    ]);
    expect(
      preview.after.days[2].turns!.find((turn) => turn.label === "Tarde")!
        .people,
    ).toContain(called);
    const saved = applyExtraDuties(withAbsence, preview, {
      acknowledgeWarnings: true,
    });
    expect(saved.events.at(-1)).toMatchObject({ kind: "extra", turn: 1 });
    expect(() => validateData(saved)).not.toThrow();
  });
  it("quem cobre uma folga assume o turno de quem saiu", () => {
    const [before] = weeksOf(data, start, 1);
    const day = before.days[1];
    const away = day.turns![1].people[0];
    const cover = day.off[0];
    const preview = previewDayOff(data, {
      date: day.date,
      employeeId: away,
      coverId: cover,
    });
    const after = preview.after.days[1];
    expect(after.turns![1].people).toContain(cover);
    expect(after.turns![1].people).not.toContain(away);
    expect(() =>
      validateData(applyDayOff(data, preview, { acknowledgeWarnings: true })),
    ).not.toThrow();
  });
  it("horário especial de feriado vale igual para todos", () => {
    const special = saveHoliday(data, {
      id: "",
      date: addDays(start, 2),
      title: "Festa da cidade",
      level: "custom",
      verification: "confirmed",
      operation: "special_hours",
      specialHours: { start: "08:00", end: "12:00", breakMinutes: 0 },
    });
    const [item] = weeksOf(special, start, 1);
    expect(item.days[2].turns).toBeUndefined();
    expect(item.days[2].personShifts).toBeUndefined();
    expect(item.days[2].shift.end).toBe("12:00");
  });
  it("a semana enviada guarda os turnos e passa na conferência do arquivo", () => {
    const published = publishWeek(data, start);
    const checked = validateData(published);
    const snapshot = checked.publications[0].snapshot;
    expect(snapshot.days[0].turns).toHaveLength(2);
    expect(getWeek(checked, start)).toEqual(snapshot);
    const altered = structuredClone(published);
    altered.publications[0].snapshot.days[0].turns![0].minimum = 1;
    altered.publications[0].fingerprint = fingerprint(
      altered.publications[0].snapshot,
    );
    expect(() => validateData(altered)).toThrow(/turnos/);
  });
});

describe("mudar as respostas depois", () => {
  it("antes de começar, a mudança troca a escala que ainda não valeu", () => {
    const data = validateData(workspace(brief(), 5));
    const first = changeStart(data);
    expect(first.monday).toBe(start);
    expect(first.replaces?.id).toBe(data.modelVersions[0].id);
    const draft = scheduleDraftOf(data.modelVersions[0]);
    const next = validateData(
      saveSchedule(data, {
        ...draft,
        brief: { ...draft.brief, atOnce: people(2, 1) },
        people: membersOf(data, start),
        effectiveFrom: start,
      }),
    );
    expect(next.modelVersions).toHaveLength(1);
    for (const item of weeksOf(next, start, 6))
      expect(item.days.map((day) => day.working.length)).toEqual(people(2, 1));
  });
  it("com semana já enviada, a mudança fica para depois e a enviada não muda", () => {
    const data = publishWeek(workspace(brief(), 5), start);
    expect(changeStart(data)).toEqual({
      monday: addDays(start, 7),
      earliest: addDays(start, 7),
    });
    const draft = scheduleDraftOf(data.modelVersions[0]);
    const change = {
      ...draft,
      brief: { ...draft.brief, workDays: 4 },
      people: membersOf(data, start),
    };
    expect(() =>
      saveSchedule(data, { ...change, effectiveFrom: start }),
    ).toThrow(/já recebeu semanas/);
    const later = addDays(start, 7);
    const next = validateData(
      saveSchedule(data, { ...change, effectiveFrom: later }),
    );
    expect(next.modelVersions).toHaveLength(2);
    expect(getWeek(next, start)).toEqual(data.publications[0].snapshot);
    expect(getLiveWeek(next, later).restRhythm).toMatchObject({
      workDays: 4,
      composed: true,
    });
    expect(() =>
      saveSchedule(next, { ...change, effectiveFrom: start }),
    ).toThrow(/mudança agendada/);
  });
  it("na virada da regra, ninguém passa de seis dias seguidos", () => {
    const answers = brief({
      open: week(h("08:00", "16:00"), h("08:00", "16:00"), h("08:00", "16:00")),
      atOnce: people(3, 3, 3),
    });
    const data = publishWeek(workspace(answers, 5), start);
    const draft = scheduleDraftOf(data.modelVersions[0]);
    const later = addDays(start, 7);
    const next = saveSchedule(data, {
      ...draft,
      brief: { ...draft.brief, variant: 2 },
      people: membersOf(data, start),
      effectiveFrom: later,
    });
    for (const item of weeksOf(next, later, 6))
      expect(
        item.issues.filter((issue) => issue.code === "consecutive_days"),
      ).toEqual([]);
  });
  it("entra o folguista com a sua regra, junto com a escala nova", () => {
    const data = validateData(workspace(brief(), 4));
    const draft = scheduleDraftOf(data.modelVersions[0]);
    const next = validateData(
      saveSchedule(data, {
        ...draft,
        brief: {
          ...draft.brief,
          people: {
            novo: { relief: true, workDays: 2 },
            sumiu: { workDays: 3 },
          },
        },
        people: [
          ...membersOf(data, start),
          { id: "novo", name: "Rui", maxWeeklyHours: 20 },
        ],
        effectiveFrom: start,
      }),
    );
    const version = next.modelVersions.at(-1)!;
    expect(version.brief!.people).toEqual({
      novo: { relief: true, workDays: 2 },
    });
    expect(next.employees.find((person) => person.id === "novo")).toMatchObject(
      { name: "Rui", active: true, maxWeeklyHours: 20 },
    );
    for (const item of weeksOf(next, start, 8)) {
      expect(item.days.map((day) => day.working.length)).toEqual(people(3, 3));
      expect(item.minutes.novo).toBeLessThanOrEqual(20 * 60);
    }
  });
  it("trocar a equipe refaz a escala e mantém o que cada dia precisa", () => {
    const data = validateData(workspace(brief(), 6));
    const next = validateData(
      changeTeam(data, membersOf(data, start).slice(0, 5), start),
    );
    expect(next.employees.filter((person) => person.active)).toHaveLength(5);
    for (const item of weeksOf(next, start, 6))
      expect(item.days.map((day) => day.working.length)).toEqual(people(3, 3));
  });
  it("nomes repetidos e trocas futuras param a mudança com um aviso claro", () => {
    const data = validateData(workspace(brief(), 5));
    const draft = scheduleDraftOf(data.modelVersions[0]);
    const team = membersOf(data, start);
    expect(() =>
      saveSchedule(data, {
        ...draft,
        people: team.map((person, index) =>
          index === 1 ? { ...person, name: "ána" } : person,
        ),
        effectiveFrom: start,
      }),
    ).toThrow(/nomes diferentes/);
  });
  it("horários e mínimos não mudam por fora das respostas", () => {
    const data = workspace(brief(), 5);
    expect(() =>
      changeModel(data, {
        mode: "5X2",
        effectiveFrom: addDays(start, 7),
        coverage: people(2, 2),
      }),
    ).toThrow(/suas respostas/);
  });
  it("uma escala de antes da 2.15 passa a ser montada pelas respostas ao salvar", () => {
    const old = createWorkspace({
      companyName: "Mercado",
      names: NAMES.slice(0, 5),
      mode: "5X2",
      startDate: addDays(start, -28),
      slotEmployees: [0, 1, 2, 3, 4],
      weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
      saturdayShift: { start: "08:00", end: "12:00", breakMinutes: 0 },
      openDays: [0, 1, 2, 3, 4, 5],
      coverage: people(3, 2),
      rest: { rhythm: "rotating", everyWeeks: 1 },
      holidayScope: "national",
    });
    // Antes: 4 ou 5 pessoas em dias que pediam 3.
    expect(
      getLiveWeek(old, addDays(start, -7)).days[0].working.length,
    ).toBeGreaterThan(3);
    const draft = scheduleDraftOf(old.modelVersions[0]);
    const next = validateData(
      saveSchedule(old, {
        ...draft,
        brief: { ...draft.brief, surplus: "exact" },
        people: membersOf(old, start),
        effectiveFrom: start,
      }),
    );
    expect(getLiveWeek(next, addDays(start, -7)).days[0].working).toEqual(
      getLiveWeek(old, addDays(start, -7)).days[0].working,
    );
    for (const item of weeksOf(next, start, 5))
      expect(item.days.map((day) => day.working.length)).toEqual(people(3, 2));
  });
  it("o contexto do plano lê contrato, domingos, movimento e indisponibilidade", () => {
    const data = workspace(brief(), 5, { contractWeeklyHours: 36 });
    data.settings.businessSegment = "mercado";
    data.settings.sundayRestWeeks = 2;
    data.settings.availabilityVersions = [
      {
        effectiveFrom: start,
        preferences: [{ employeeId: "F2", unavailableDays: [1] }],
      },
    ];
    const context = planContextFor(
      data,
      { rhythm: "rotating", everyWeeks: 1, people: membersOf(data, start) },
      addDays(start, 7),
    );
    expect(context).toMatchObject({
      weeklyHours: 36,
      sundayWeeks: 2,
      priority: [-1, -1, 0, 0, 1, 1, 0],
    });
    expect(context.members[1].unavailableDays).toEqual([1]);
    expect(context.lastRests).toHaveLength(5);
  });
});

describe("feriados decididos uma vez", () => {
  const year = Number(start.slice(0, 4)) + 1;
  const find = (data: AppData, title: string, on = year) =>
    getHolidays(data, on).find((holiday) => holiday.title === title)!;
  it("a fazenda que não para: todo feriado abre, em qualquer ano", () => {
    const data = validateData(workspace(brief(), 5));
    for (const on of [year, year + 1, year + 5])
      for (const holiday of getHolidays(data, on))
        expect(holiday).toMatchObject({
          operation: "open",
          verification: "confirmed",
        });
    const natal = find(data, "Natal").date;
    const item = getLiveWeek(data, mondayOf(natal));
    expect(
      item.issues.filter((issue) => issue.code === "holiday_pending"),
    ).toEqual([]);
  });
  it("fecha nos feriados, menos nos escolhidos; ponto facultativo é dia normal", () => {
    const data = validateData(
      workspace(brief(), 5, {
        holidayPolicy: {
          mode: "closed",
          optional: "open",
          except: ["Tiradentes"],
        },
      }),
    );
    expect(find(data, "Natal").operation).toBe("closed");
    expect(find(data, "Tiradentes").operation).toBe("open");
    const carnival = getHolidays(
      {
        ...data,
        settings: { ...data.settings, holidayScope: "vitoria-da-conquista" },
      },
      year,
    ).filter((holiday) => holiday.level === "optional");
    expect(carnival.length).toBeGreaterThan(0);
    for (const holiday of carnival) expect(holiday.operation).toBe("open");
    const labour = find(data, "Dia do Trabalho").date;
    const day = getLiveWeek(data, mondayOf(labour)).days.find(
      (entry) => entry.date === labour,
    )!;
    expect(day.closed).toBe(true);
    expect(day.working).toEqual([]);
  });
  it("a decisão de uma data vence a regra", () => {
    const data = validateData(workspace(brief(), 5));
    const natal = find(data, "Natal");
    const next = saveHoliday(data, { ...natal, operation: "closed" });
    expect(find(next, "Natal").operation).toBe("closed");
    expect(find(next, "Natal", year + 1).operation).toBe("open");
  });
  it("uma exceção entra e sai da regra pelo nome da data", () => {
    const policy: HolidayPolicy = {
      mode: "open",
      optional: "open",
      updatedAt: "2026-12-21T12:00:00.000Z",
    };
    const natal = { title: "Natal", level: "national" as const };
    const closed = policyWith(policy, natal, "closed");
    expect(closed.except).toEqual(["Natal"]);
    expect(policyWith(closed, natal, "open").except).toBeUndefined();
  });
  it("sem a regra, tudo continua como antes: cada data espera uma decisão", () => {
    const data = workspace(brief(), 5);
    delete data.settings.holidayPolicy;
    expect(find(data, "Natal").operation).toBe("needs_review");
  });
  it("uma semana já enviada não muda quando a regra muda", () => {
    const data = publishWeek(workspace(brief(), 5), start);
    const changed: AppData = {
      ...data,
      settings: {
        ...data.settings,
        holidayPolicy: {
          mode: "closed",
          optional: "closed",
          updatedAt: "2026-12-21T12:00:00.000Z",
        },
      },
    };
    expect(getWeek(changed, start)).toEqual(data.publications[0].snapshot);
    expect(() => validateData(changed)).not.toThrow();
  });
});
