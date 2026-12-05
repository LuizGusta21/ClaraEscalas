import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addDays,
  applyAbsence,
  applySwap,
  baseDayOff,
  changeModel,
  defaultCoverage,
  fingerprint,
  getHolidays,
  getLiveWeek,
  getWeek,
  holidayCatalog,
  liquidMinutes,
  mondayOf,
  previewAbsence,
  previewSwap,
  previewUndo,
  publicationStatus,
  publishWeek,
  removeHoliday,
  saveHoliday,
  seedData,
  startRevision,
  suggestAbsenceSolutions,
  undoLast,
  updateSettings,
  type AppData,
  type Model,
} from "../domain";

const MONDAY = "2026-11-16";
function cleanData(model: Model = "M2"): AppData {
  const data = seedData();
  data.modelVersions[0].mode = model;
  data.modelVersions[0].coverage = defaultCoverage(model);
  data.dismissedHolidays = Array.from({ length: 4 }, (_, year) =>
    holidayCatalog(2025 + year).map((h) => h.id),
  ).flat();
  return data;
}
const pair = { monday: MONDAY, employeeA: "F1", employeeB: "F4" };
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-16T15:00:00Z"));
});
afterAll(() => vi.useRealTimers());

describe("rodízios canônicos, datas e carga planejada", () => {
  it("mover data de catálogo para outro ano não faz a data antiga reaparecer", () => {
    const data = seedData();
    const holiday = getHolidays(data, 2026).find(
      (h) => h.date === "2026-11-20",
    )!;
    const changed = saveHoliday(data, { ...holiday, date: "2027-11-19" });
    expect(getHolidays(changed, 2026).some((h) => h.id === holiday.id)).toBe(
      false,
    );
    expect(
      getHolidays(changed, 2027).find((h) => h.id === holiday.id)?.date,
    ).toBe("2027-11-19");
  });
  it("U01 — reproduz as cinco linhas do modelo 01", () => {
    const data = cleanData("M1");
    const expected = [
      [1, 3, 5, 5, 5],
      [3, 5, 5, 5, 1],
      [5, 5, 5, 1, 3],
      [5, 5, 1, 3, 5],
      [5, 1, 3, 5, 5],
    ];
    expected.forEach((row, index) => {
      const week = getWeek(data, addDays(MONDAY, index * 7));
      expect(data.employees.map((e) => week.assignments[e.id])).toEqual(row);
      expect(week.days[5].working).toHaveLength(2);
      expect(week.days.map((d) => d.off.length)).toEqual([0, 1, 0, 1, 0, 3, 0]);
    });
  });
  it("U02 — reproduz as cinco linhas do modelo 02", () => {
    const data = cleanData();
    const expected = [
      [1, 2, 3, 5, 5],
      [2, 3, 5, 5, 1],
      [3, 5, 5, 1, 2],
      [5, 5, 1, 2, 3],
      [5, 1, 2, 3, 5],
    ];
    expected.forEach((row, index) => {
      const week = getWeek(data, addDays(MONDAY, index * 7));
      expect(data.employees.map((e) => week.assignments[e.id])).toEqual(row);
      expect(week.days[5].working).toHaveLength(3);
      expect(week.days.map((d) => d.off.length)).toEqual([0, 1, 1, 1, 0, 2, 0]);
    });
  });
  it.each(["M1", "M2"] as const)(
    "U03 — semana 6 repete semana 1, sem deriva em 53 semanas (%s)",
    (model) => {
      const data = cleanData(model);
      for (let index = -53; index < 53; index++)
        expect(getWeek(data, addDays(MONDAY, index * 7)).assignments).toEqual(
          getWeek(data, addDays(MONDAY, (index + 5) * 7)).assignments,
        );
    },
  );
  it.each(["M1", "M2"] as const)(
    "U04 — cada pessoa percorre exatamente seus cinco slots (%s)",
    (model) => {
      const data = cleanData(model);
      for (const employee of data.employees) {
        const rest = Array.from(
          { length: 5 },
          (_, index) =>
            getWeek(data, addDays(MONDAY, index * 7)).assignments[employee.id],
        );
        expect(rest.sort()).toEqual(
          model === "M1" ? [1, 3, 5, 5, 5] : [1, 2, 3, 5, 5],
        );
      }
    },
  );
  it.each([
    ["M1", 194],
    ["M2", 191],
  ] as const)("U05 — carga horária de %sh por ciclo %s", (model, hours) => {
    const data = cleanData(model);
    for (const employee of data.employees) {
      const minutes = Array.from(
        { length: 5 },
        (_, index) =>
          getWeek(data, addDays(MONDAY, index * 7)).minutes[employee.id],
      ).reduce((a, b) => a + b, 0);
      expect(minutes).toBe(hours * 60);
    }
  });
  it("U06 — atravessa dezembro, janeiro e fevereiro bissexto com datas civis", () => {
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-28", 2)).toBe("2028-03-01");
    const data = cleanData();
    expect(getWeek(data, "2026-12-28").days[6].date).toBe("2027-01-03");
    expect(baseDayOff(0, -1, "M2")).toBe(5);
    expect(() => mondayOf("2027-02-29")).toThrow();
  });
  it("U18 — sábado de 08:00 a 13:15 com 15 minutos resulta em cinco horas", () => {
    expect(
      liquidMinutes({ start: "08:00", end: "13:15", breakMinutes: 15 }),
    ).toBe(300);
    expect(
      liquidMinutes({ start: "17:00", end: "08:00", breakMinutes: 0 }),
    ).toBe(900);
    expect(() =>
      liquidMinutes({ start: "08:00", end: "09:00", breakMinutes: 60 }),
    ).toThrow();
    expect(() =>
      liquidMinutes({ start: "25:00", end: "26:00", breakMinutes: 0 }),
    ).toThrow();
  });
});

describe("trocas, compensações e indisponibilidades", () => {
  it("U07 — troca Ana/Diego preserva totais e compensa categorias e horas", () => {
    const data = cleanData();
    const preview = previewSwap(data, pair);
    expect(preview.blocked).toBe(false);
    expect(preview.after.assignments.F1).toBe(5);
    expect(preview.after.assignments.F4).toBe(1);
    expect(preview.before.days.map((d) => d.off.length)).toEqual(
      preview.after.days.map((d) => d.off.length),
    );
    expect(preview.compensation.length).toBeGreaterThan(0);
    const updated = applySwap(data, preview, {
      compensate: true,
      acceptPending: false,
    });
    const steps =
      updated.events[0].kind === "swap" ? updated.events[0].steps : [];
    for (const employee of data.employees) {
      const changedWeeks = [...new Set(steps.map((s) => s.monday))];
      const beforeHours = changedWeeks.reduce(
        (sum, m) => sum + getWeek(data, m).minutes[employee.id],
        0,
      );
      const afterHours = changedWeeks.reduce(
        (sum, m) => sum + getWeek(updated, m).minutes[employee.id],
        0,
      );
      expect(afterHours).toBe(beforeHours);
    }
    expect(data.events).toHaveLength(0);
  });
  it("U08 — não coloca em serviço alguém indisponível no dia que era de folga", () => {
    const data = cleanData();
    const absence = previewAbsence(data, {
      employeeId: "F1",
      start: "2026-11-17",
      end: "2026-11-17",
      category: "Falta",
    });
    const updated = applyAbsence(data, absence);
    const preview = previewSwap(updated, pair);
    expect(preview.blocked).toBe(true);
    expect(preview.issues.some((i) => i.code === "absence_conflict")).toBe(
      true,
    );
    expect(() =>
      applySwap(updated, preview, { compensate: true, acceptPending: true }),
    ).toThrow();
  });
  it("U09 — não agenda compensação em publicação existente, mesmo com revisão aberta", () => {
    let data = cleanData();
    const first = previewSwap(data, pair).compensation[0].monday;
    data = publishWeek(data, first);
    const snapshot = JSON.stringify(data.publications);
    data = startRevision(data, first);
    const preview = previewSwap(data, pair);
    expect(preview.compensation.every((step) => step.monday !== first)).toBe(
      true,
    );
    data = applySwap(data, preview, { compensate: true, acceptPending: true });
    expect(JSON.stringify(data.publications)).toBe(snapshot);
  });
  it("U10 — sem janela segura registra pendência real e exige aceite", () => {
    let data = cleanData();
    data.settings.compensationWindowWeeks = 2;
    data = publishWeek(
      publishWeek(data, addDays(MONDAY, 7)),
      addDays(MONDAY, 14),
    );
    const preview = previewSwap(data, pair);
    expect(preview.compensation).toEqual([]);
    expect(preview.equity).toBe("pending");
    expect(() =>
      applySwap(data, preview, { compensate: true, acceptPending: false }),
    ).toThrow(/equidade/);
    const updated = applySwap(data, preview, {
      compensate: true,
      acceptPending: true,
    });
    expect(getWeek(updated, MONDAY).equityPending).toBe(true);
  });
  it("U14 — ausência com mínimo exato exige justificativa e mostra déficit autorizado", () => {
    const data = cleanData();
    const preview = previewAbsence(data, {
      employeeId: "F2",
      start: "2026-11-17",
      end: "2026-11-17",
      category: "Férias",
      privateNote: "Informação privada",
    });
    expect(preview.after[0].days[1].working).toHaveLength(3);
    expect(preview.issues.some((issue) => issue.code === "coverage")).toBe(
      true,
    );
    expect(() => applyAbsence(data, preview)).toThrow(/justificativa/);
    const updated = applyAbsence(
      data,
      preview,
      "Operar com cobertura reduzida neste dia",
    );
    expect(
      getWeek(updated, MONDAY).issues.find((issue) => issue.code === "coverage")
        ?.authorized,
    ).toBe(true);
    expect(JSON.stringify(getWeek(updated, MONDAY))).not.toContain(
      "Informação privada",
    );
  });
  it("U15 — ausência, fechamento e folga nunca sobrepõem serviço", () => {
    const data = cleanData();
    const preview = previewAbsence(data, {
      employeeId: "F2",
      start: "2026-11-16",
      end: "2026-11-20",
      category: "Afastamento",
    });
    const updated = applyAbsence(
      data,
      preview,
      "Cobertura temporária reduzida autorizada",
    );
    for (const day of getWeek(updated, MONDAY).days)
      for (const id of day.working) {
        expect(day.closed).toBe(false);
        expect(day.off).not.toContain(id);
        expect(day.unavailable).not.toContain(id);
      }
    expect(getWeek(updated, MONDAY).assignments.F2).toBe(2);
  });
  it("rejeita prévia antiga e permite desfazer com auditoria preservada", () => {
    const data = cleanData(),
      preview = previewSwap(data, pair);
    const changed = updateSettings(data, { publicNote: "Nova observação" });
    expect(() =>
      applySwap(changed, preview, { compensate: true, acceptPending: false }),
    ).toThrow(/mudou/);
    const applied = applySwap(data, preview, {
      compensate: true,
      acceptPending: false,
    });
    expect(previewUndo(applied).blocked).toBe(false);
    const reverted = undoLast(applied);
    expect(getWeek(reverted, MONDAY).assignments).toEqual(
      getWeek(data, MONDAY).assignments,
    );
    expect(reverted.events).toHaveLength(2);
    expect(reverted.audit.at(-1)?.type).toBe("reversal");
  });
  it("sugestões concretas não alteram estado ou aplicam trocas sozinhas", () => {
    const data = cleanData();
    const preview = previewAbsence(data, {
      employeeId: "F2",
      start: "2026-11-17",
      end: "2026-11-17",
      category: "Falta",
    });
    const before = JSON.stringify(data);
    expect(suggestAbsenceSolutions(data, preview)).toEqual([
      {
        monday: MONDAY,
        employeeA: "F1",
        employeeB: "F2",
        reason: "Sugestão para reduzir déficit de cobertura",
      },
    ]);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("não promete equilíbrio se o horário especial muda o saldo de horas", () => {
    let data = cleanData();
    data = applySwap(data, previewSwap(data, pair), {
      compensate: true,
      acceptPending: false,
    });
    const event = data.events[0];
    if (event.kind !== "swap") throw new Error("Esperava troca");
    const future = event.steps[1];
    data = saveHoliday(data, {
      id: "special-hours",
      title: "Horário especial",
      date: addDays(future.monday, future.beforeA),
      operation: "special_hours",
      verification: "confirmed",
      level: "custom",
      specialHours: { start: "08:00", end: "12:00", breakMinutes: 0 },
    });
    expect(getWeek(data, MONDAY).equityPending).toBe(true);
  });
});

describe("feriados, vigência e publicação imutável", () => {
  it("U11 — mudança de modelo por vigência preserva passado e publicação futura", () => {
    let data = cleanData();
    data = publishWeek(data, "2026-11-30");
    const published = structuredClone(data.publications[0]);
    const changed = changeModel(data, {
      mode: "M1",
      effectiveFrom: "2026-11-23",
    });
    expect(getWeek(changed, MONDAY).model).toBe("M2");
    expect(getWeek(changed, "2026-11-23").model).toBe("M1");
    expect(getWeek(changed, "2026-11-30")).toEqual(published.snapshot);
    expect(changed.publications[0]).toEqual(published);
    expect(() =>
      changeModel(data, { mode: "M1", effectiveFrom: MONDAY }),
    ).toThrow(/futura/);
  });
  it("U12 — feriado fechado zera serviço sem creditar outra folga", () => {
    let data = cleanData();
    const before = getWeek(data, MONDAY);
    data = saveHoliday(data, {
      id: "custom-saturday",
      date: "2026-11-21",
      title: "Fechamento da unidade",
      level: "custom",
      verification: "confirmed",
      operation: "closed",
    });
    const after = getWeek(data, MONDAY);
    expect(after.days[5].working).toEqual([]);
    expect(after.days[5].off).toEqual(["F4", "F5"]);
    expect(after.assignments).toEqual(before.assignments);
    expect(after.minutes.F1).toBe(before.minutes.F1 - 300);
    expect(after.minutes.F4).toBe(before.minutes.F4);
  });
  it("U13 — feriado pendente alerta sem fechar e impede publicação prematura", () => {
    const data = seedData(),
      week = getWeek(data, MONDAY);
    expect(week.days[4].closed).toBe(false);
    expect(week.days[4].working).toHaveLength(5);
    expect(week.issues.some((issue) => issue.code === "holiday_pending")).toBe(
      true,
    );
    expect(() => publishWeek(data, MONDAY)).toThrow(/funcionamento/);
  });
  it("U16 — publicação exige revisão e mantém v1 intacta após v2", () => {
    let data = publishWeek(cleanData(), MONDAY);
    const original = JSON.stringify(data.publications[0]);
    expect(previewSwap(data, pair).blocked).toBe(true);
    data = startRevision(data, MONDAY);
    data = applySwap(data, previewSwap(data, pair), {
      compensate: true,
      acceptPending: false,
    });
    expect(publicationStatus(data, MONDAY).changed).toBe(true);
    data = publishWeek(data, MONDAY);
    expect(data.publications.map((p) => p.version)).toEqual([1, 2]);
    expect(JSON.stringify(data.publications[0])).toBe(original);
    expect(data.publications[1].snapshot.assignments.F1).toBe(5);
    expect(data.revisions).toEqual([]);
  });
  it("U17 — sem mudança material não duplica a publicação", () => {
    const data = publishWeek(cleanData(), MONDAY);
    expect(publishWeek(data, MONDAY).publications).toHaveLength(1);
    const revised = publishWeek(startRevision(data, MONDAY), MONDAY);
    expect(revised.publications).toHaveLength(1);
    expect(revised.revisions).toEqual([]);
  });
  it("nomes não alteram snapshots nem posições estáveis do rodízio", () => {
    const data = publishWeek(cleanData(), MONDAY);
    const changed = updateSettings(
      data,
      { companyName: "Nova unidade" },
      { F1: "<img src=x onerror=alert(1)>" },
    );
    expect(getWeek(changed, MONDAY).employees[0].name).toBe("Ana");
    expect(getWeek(changed, "2026-11-23").employees[0].name).toContain("<img");
    expect(getWeek(changed, "2026-11-23").assignments).toEqual(
      getWeek(data, "2026-11-23").assignments,
    );
    expect(fingerprint(getWeek(data, MONDAY))).toBe(
      data.publications[0].fingerprint,
    );
  });
  it("remoção de catálogo tem tombstone e projeções funcionam em outros anos", () => {
    const data = seedData(),
      holiday = data.holidays.find((h) => h.date === "2026-11-20")!;
    const changed = removeHoliday(data, holiday.id);
    expect(getWeek(changed, MONDAY).days[4].holiday).toBeUndefined();
    expect(
      getHolidays(changed, 2035).every((h) => h.verification === "projected"),
    ).toBe(true);
  });
  it("alteração de feriado publicado exige revisão explícita", () => {
    const initial = seedData();
    const holiday = initial.holidays.find((h) => h.date === "2026-11-20")!;
    let data = publishWeek(
      saveHoliday(initial, { ...holiday, operation: "open" }),
      MONDAY,
    );
    expect(() =>
      saveHoliday(data, { ...holiday, operation: "closed" }),
    ).toThrow(/revisão/);
    data = startRevision(data, MONDAY);
    data = saveHoliday(data, { ...holiday, operation: "closed" });
    expect(data.publications[0].snapshot.days[4].closed).toBe(false);
    expect(getLiveWeek(data, MONDAY).days[4].closed).toBe(true);
  });
});

describe("regressões da auditoria de decisões e compensações", () => {
  it("bloqueia mudança de jornada que invalida saldo de horas de compensação aceita", () => {
    let data = cleanData("M1");
    data = applySwap(data, previewSwap(data, pair), {
      compensate: true,
      acceptPending: false,
    });
    expect(() =>
      changeModel(data, {
        mode: "M1",
        effectiveFrom: "2026-11-23",
        anchorMonday: MONDAY,
        weekdayShift: { start: "08:00", end: "16:00", breakMinutes: 60 },
      }),
    ).toThrow(/compensação/);
    expect(data.modelVersions).toHaveLength(1);
    expect(getWeek(data, MONDAY).equityPending).toBe(false);
  });
  it("calcula saldo com os horários congelados de compensações já publicadas", () => {
    let data = cleanData("M1");
    const preview = previewSwap(data, pair);
    data = applySwap(data, preview, { compensate: true, acceptPending: false });
    for (const monday of new Set(
      preview.compensation.map((step) => step.monday),
    ))
      data = publishWeek(data, monday);
    const publications = JSON.stringify(data.publications);
    const changed = changeModel(data, {
      mode: "M1",
      effectiveFrom: "2026-11-23",
      anchorMonday: MONDAY,
      weekdayShift: { start: "08:00", end: "16:00", breakMinutes: 60 },
    });
    expect(getWeek(changed, MONDAY).equityPending).toBe(false);
    expect(JSON.stringify(changed.publications)).toBe(publications);
    expect(
      getWeek(changed, preview.compensation[0].monday).days[0].shift.end,
    ).toBe("17:00");
  });
  it("não reutiliza autorização antiga depois de desfazer e registrar outra ausência igual", () => {
    let data = cleanData();
    const input = {
      employeeId: "F2",
      start: "2026-11-17",
      end: "2026-11-17",
      category: "Falta" as const,
    };
    data = applyAbsence(
      data,
      previewAbsence(data, input),
      "Exceção autorizada para a primeira ausência",
    );
    data = undoLast(data);
    const second = previewAbsence(data, input);
    expect(
      second.issues.find((issue) => issue.code === "coverage")?.authorized,
    ).not.toBe(true);
    expect(() => applyAbsence(data, second)).toThrow(/justificativa/);
    const applied = applyAbsence(
      data,
      second,
      "Nova exceção autorizada para outra ocorrência",
    );
    expect(applied.overrides).toHaveLength(2);
    expect(
      getWeek(applied, MONDAY).issues.find((issue) => issue.code === "coverage")
        ?.authorized,
    ).toBe(true);
  });
  it("ausência futura invalida compensação, sem reescrever snapshot anterior", () => {
    let data = cleanData("M1");
    const swap = previewSwap(data, pair);
    data = publishWeek(
      applySwap(data, swap, { compensate: true, acceptPending: false }),
      MONDAY,
    );
    const frozen = JSON.stringify(data.publications[0]);
    const step = swap.compensation[0],
      date = addDays(step.monday, step.beforeA);
    data = applyAbsence(
      data,
      previewAbsence(data, {
        employeeId: step.employeeA,
        start: date,
        end: date,
        category: "Falta",
      }),
      "Ausência real; cobertura reduzida reconhecida",
    );
    expect(getWeek(data, step.monday).equityPending).toBe(true);
    expect(getLiveWeek(data, MONDAY).equityPending).toBe(true);
    expect(JSON.stringify(data.publications[0])).toBe(frozen);
  });
  it("fechamento futuro invalida compensação e registra pendência real", () => {
    let data = cleanData("M1");
    const swap = previewSwap(data, pair);
    data = applySwap(data, swap, { compensate: true, acceptPending: false });
    const step = swap.compensation[0];
    data = saveHoliday(data, {
      id: "closed-compensation",
      date: addDays(step.monday, step.beforeA),
      title: "Fechamento excepcional",
      operation: "closed",
      verification: "confirmed",
      level: "custom",
    });
    expect(getWeek(data, MONDAY).equityPending).toBe(true);
    expect(
      getWeek(data, step.monday).issues.some(
        (issue) => issue.code === "equity_pending",
      ),
    ).toBe(true);
  });
  it("mudança da janela de busca exige nova prévia mesmo com revisão de banco igual", () => {
    const data = cleanData(),
      preview = previewSwap(data, pair);
    const changed = updateSettings(data, { compensationWindowWeeks: 1 });
    expect(() =>
      applySwap(changed, preview, { compensate: true, acceptPending: true }),
    ).toThrow(/mudou/);
  });
  it("projeção aberta sem confirmação anual continua pendente e bloqueia publicação", () => {
    let data = seedData();
    data.dismissedHolidays = holidayCatalog(2026).map((entry) => entry.id);
    const holiday = getHolidays(data, 2027).find(
      (entry) => entry.date === "2027-01-01",
    )!;
    data = saveHoliday(data, { ...holiday, operation: "open" });
    const week = getWeek(data, "2026-12-28");
    expect(
      week.issues.some(
        (issue) =>
          issue.code === "holiday_pending" && issue.date === holiday.date,
      ),
    ).toBe(true);
    expect(() => publishWeek(data, week.monday)).toThrow(/calendário oficial/);
  });
  it("revisão com pendência nova não é encerrada como se nada tivesse mudado", () => {
    const initial = seedData(),
      holiday = initial.holidays.find((entry) => entry.date === "2026-11-20")!;
    let data = publishWeek(
      saveHoliday(initial, { ...holiday, operation: "open" }),
      MONDAY,
    );
    data = startRevision(data, MONDAY);
    data = saveHoliday(data, {
      ...holiday,
      operation: "open",
      verification: "needs_review",
    });
    expect(() => publishWeek(data, MONDAY)).toThrow(/calendário oficial/);
    expect(data.revisions).toContain(MONDAY);
    expect(data.publications).toHaveLength(1);
  });
});
