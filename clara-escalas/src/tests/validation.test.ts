import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays, civilDateOf } from "../domain/dates";
import { getWeek } from "../domain/engine";
import { legacyDayShifts } from "../domain/rotation";
import { diagnoseCapacity } from "../domain/capacity";
import { capacityHeadline } from "../features/capacity/headline";
import { adviseCoverageFor } from "../domain/coveragePlan";
import { sundayOverview } from "../domain/sundays";
import { changeModel } from "../domain/mutations";
import {
  draftFromVersion,
  keptCoverage,
  ruleChangeFor,
  usualMinimum,
} from "../features/rules/rulesDraft";
import type { AppData, Model, RestRhythm } from "../domain/types";

/**
 * CLARA 2.6 validation round: regressions found by the exploratory test team
 * (crawling every screen, onboarding matrix and coherence review).
 */
const START = "2027-01-04";
const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };

function workspace(options: {
  count: number;
  mode: Model;
  openDays: number[];
  need: number;
  rhythm: RestRhythm;
  everyWeeks?: number;
  workDays?: number;
  weekendDays?: number[];
}): AppData {
  const names = Array.from(
    { length: options.count },
    (_, index) => `P${index + 1}`,
  );
  const weekly = options.mode !== "M1" && options.mode !== "M2";
  const openDays = weekly ? options.openDays : [0, 1, 2, 3, 4, 5];
  const input: SetupInput = {
    companyName: "Unidade",
    names,
    mode: options.mode,
    startDate: START,
    slotEmployees: names.map((_, index) => index),
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays,
    holidayScope: "national",
    ...(weekly
      ? {
          rest: {
            rhythm: options.rhythm,
            everyWeeks:
              options.rhythm === "fixed"
                ? 1
                : (options.everyWeeks ?? (options.rhythm === "hybrid" ? 3 : 1)),
            workDays: options.workDays ?? 5,
            ...(options.rhythm === "hybrid"
              ? { weekendDays: options.weekendDays ?? [6] }
              : {}),
          },
        }
      : {}),
    coverage: Array.from({ length: 7 }, (_, day) =>
      openDays.includes(day) ? Math.min(options.count, options.need) : 0,
    ),
    contractWeeklyHours: 44,
  };
  return createWorkspace(input);
}

const regimeDays: Record<Model, number> = {
  M1: 5,
  M2: 5,
  "5X2": 5,
  "4X3": 4,
  "6X1": 6,
  CUSTOM: 3,
};

describe("A semana e o conselho de cobertura contam as mesmas pessoas", () => {
  it("o “+N pessoas” do diagnóstico é o “Contratar N” do conselho, com domingo livre e indisponibilidades", () => {
    const openSets = [
      [0, 1, 2, 3, 4, 5],
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4],
      [1, 2, 3, 4, 5, 6],
      [0, 2, 4, 5, 6],
    ];
    let compared = 0;
    let differentFromPlainCount = 0;
    let noPlan = 0;
    for (const count of [2, 3, 4, 5, 7, 9, 12, 15])
      for (const mode of ["M2", "5X2", "4X3", "6X1", "CUSTOM"] as Model[])
        for (const openDays of mode === "M2" ? [openSets[0]] : openSets)
          for (const rhythm of (mode === "M2"
            ? ["rotating"]
            : ["fixed", "rotating", "hybrid"]) as RestRhythm[])
            for (const everyWeeks of rhythm === "hybrid" ? [2, 3, 4] : [1])
              for (const weekendDays of rhythm === "hybrid"
                ? [[6], [5, 6]]
                : [[6]])
                for (const need of [1, Math.ceil(count / 2), count - 1, count])
                  for (const blockedDay of [null, 0, 6]) {
                    const work = regimeDays[mode];
                    if (work > openDays.length) continue;
                    if (rhythm === "hybrid") {
                      if (!weekendDays.every((day) => openDays.includes(day)))
                        continue;
                      const rest = openDays.length - work;
                      if (rest < 1) continue;
                      if (
                        openDays.filter((day) => !weekendDays.includes(day))
                          .length < rest
                      )
                        continue;
                    }
                    if (need < 1) continue;
                    const data = workspace({
                      count,
                      mode,
                      openDays,
                      need,
                      rhythm,
                      everyWeeks,
                      workDays: work,
                      weekendDays,
                    });
                    // Someone who cannot work on a weekday (recurring).
                    if (blockedDay !== null) {
                      if (!openDays.includes(blockedDay) || mode === "M2")
                        continue;
                      data.settings.availabilityVersions = [
                        {
                          effectiveFrom: START,
                          preferences: [
                            { employeeId: "F1", unavailableDays: [blockedDay] },
                          ],
                        },
                      ];
                    }
                    const diagnosis = diagnoseCapacity(data, START);
                    const advice = adviseCoverageFor(data, START);
                    const hire = advice.strategies.find(
                      (strategy) => strategy.kind === "hire",
                    );
                    const label = `${count} ${mode} ${openDays.join("")} ${rhythm}/${everyWeeks}/${weekendDays.join("")} need ${need} blocked ${blockedDay}`;
                    if (diagnosis.noPlanWithin !== undefined) {
                      // No team size solves it: hiring is never promised.
                      expect(hire?.covers ?? false, label).toBe(false);
                      noPlan++;
                      compared++;
                      continue;
                    }
                    expect(diagnosis.extraPeople, label).toBe(
                      hire?.newPeople ?? 0,
                    );
                    if (hire) expect(hire.covers, label).toBe(true);
                    if (
                      diagnosis.extraPeople !==
                      Math.max(0, diagnosis.mathMinimum - count)
                    )
                      differentFromPlainCount++;
                    // The headline never promises coverage the advice denies.
                    const headline = capacityHeadline(diagnosis);
                    if (advice.status === "short")
                      expect(headline.tone, label).toBe("bad");
                    if (headline.tone === "bad")
                      expect(advice.status, label).toBe("short");
                    expect(headline.detail, label).not.toMatch(
                      /NaN|undefined|Infinity/,
                    );
                    compared++;
                  }
    expect(compared).toBeGreaterThan(1_500);
    // The free weekend turn and unavailability change the count in many cases.
    expect(differentFromPlainCount).toBeGreaterThan(100);
    console.log(
      `comparados: ${compared}; diferentes da conta simples: ${differentFromPlainCount}; sem plano possível: ${noPlan}`,
    );
  }, 180_000);

  it("explica, com denominador, o domingo da semana do domingo livre", () => {
    const data = workspace({
      count: 15,
      mode: "6X1",
      openDays: [0, 1, 2, 3, 4, 5, 6],
      need: 13,
      rhythm: "hybrid",
      everyWeeks: 3,
      workDays: 6,
    });
    const diagnosis = diagnoseCapacity(data, START);
    expect(diagnosis.extraPeople).toBe(5);
    const headline = capacityHeadline(diagnosis);
    expect(headline.title).toBe(
      "Precisa de +5 pessoas para cumprir os mínimos sem hora extra",
    );
    expect(headline.detail).toContain(
      "Na semana do domingo livre, o domingo fica com 10 de 13.",
    );
    expect(
      adviseCoverageFor(data, START).strategies.find(
        (strategy) => strategy.kind === "hire",
      )?.newPeople,
    ).toBe(5);
  });
});

describe("Semanas antes do início da escala", () => {
  it("o quadro do domingo abre numa semana anterior ao início, sem quebrar a tela", () => {
    const data = workspace({
      count: 4,
      mode: "6X1",
      openDays: [0, 1, 2, 3, 4, 5, 6],
      need: 2,
      rhythm: "hybrid",
    });
    for (const weeksBefore of [1, 2, 5]) {
      const monday = addDays(START, -7 * weeksBefore);
      const week = getWeek(data, monday);
      const overview = sundayOverview(data, monday);
      expect(overview.open).toBe(true);
      expect(overview.people).toHaveLength(4);
      // The count backwards stops at the start; the weeks ahead are read.
      for (const person of overview.people) {
        expect(person.works).toBe(
          week.days[6].working.includes(person.employee.id),
        );
        if (!person.works) expect(person.streak).toBe(0);
      }
      expect(overview.people.some((person) => person.nextFree)).toBe(true);
    }
  });
});

describe("Trocar o regime nunca rebaixa o mínimo que o gestor pediu", () => {
  it("mantém os mínimos dos dias que seguem abertos e dá ao dia que abre o mínimo de costume", () => {
    expect(usualMinimum([3, 3, 3, 3, 3, 4, 0], [0, 1, 2, 3, 4, 5])).toBe(3);
    expect(usualMinimum([2, 2, 4, 4, 0, 0, 0], [0, 1, 2, 3])).toBe(4);
    expect(usualMinimum(undefined, [0, 1])).toBe(1);
    // Opening Sunday: weekdays keep 3 and 4, Sunday starts from the usual 3.
    expect(
      keptCoverage(
        [3, 3, 3, 3, 3, 4, 0],
        [0, 1, 2, 3, 4, 5],
        [0, 1, 2, 3, 4, 5, 6],
        5,
      ),
    ).toEqual([3, 3, 3, 3, 3, 4, 3]);
    // Closing a day asks for nobody there; the team size caps the rest.
    expect(
      keptCoverage(
        [5, 5, 5, 5, 5, 5, 5],
        [0, 1, 2, 3, 4, 5, 6],
        [0, 1, 2, 3, 4, 5],
        4,
      ),
    ).toEqual([4, 4, 4, 4, 4, 4, 0]);
  });

  it("5 pessoas que precisam estar juntas: passar de 5×2 para 4×3 mostra a falta, não esconde", () => {
    const data = workspace({
      count: 5,
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5, 6],
      need: 5,
      rhythm: "rotating",
    });
    const version = data.modelVersions[0];
    const draft = draftFromVersion(version, data.employees);
    // What the rules editor now does on a regime change.
    const next = {
      ...draft,
      mode: "4X3" as Model,
      schedule: {
        ...draft.schedule,
        coverage: keptCoverage(
          draft.schedule.coverage,
          draft.schedule.openDays,
          draft.schedule.openDays,
          data.employees.length,
        ),
      },
    };
    const from = addDays(START, 7);
    const changed = changeModel(
      data,
      ruleChangeFor(next, version, from, from, data.employees),
    );
    const rule = changed.modelVersions.find(
      (item) => item.effectiveFrom === from,
    )!;
    expect(rule.coverage).toEqual([5, 5, 5, 5, 5, 5, 5]);
    const week = getWeek(changed, from);
    expect(week.days.some((day) => day.working.length < day.minimum)).toBe(
      true,
    );
    expect(capacityHeadline(diagnoseCapacity(changed, from)).tone).toBe("bad");
  });
});

describe("Desfazer um ajuste específico, não só o último", () => {
  it("tira a falta da Ana sem desfazer a chamada da Bia feita depois", async () => {
    const { previewAbsence, applyAbsence, previewUndo, undoLast } =
      await import("../domain/mutations");
    const { previewExtraDuties, applyExtraDuties } =
      await import("../domain/adjustments");
    let data = workspace({
      count: 4,
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      need: 2,
      rhythm: "fixed",
    });
    const tuesday = addDays(START, 1);
    data = applyAbsence(
      data,
      previewAbsence(data, {
        employeeId: "F1",
        start: tuesday,
        end: tuesday,
        category: "Falta",
      }),
      "Cobertura reduzida aceita no teste",
    );
    const absence = data.events.find((event) => event.kind === "absence")!;
    const week = getWeek(data, START);
    const saturday = week.days.find(
      (day) =>
        day.weekday !== 1 && !day.closed && day.off.some((id) => id !== "F1"),
    )!;
    const caller = saturday.off.find((id) => id !== "F1")!;
    expect(caller).toBeTruthy();
    data = applyExtraDuties(
      data,
      previewExtraDuties(data, [{ date: saturday.date, employeeId: caller }]),
      { acknowledgeWarnings: true, overrideReason: "Teste de chamada" },
    );
    const extra = data.events.find((event) => event.kind === "extra")!;
    // The last adjustment is the call; the absence can still be undone alone.
    expect(previewUndo(data).eventId).toBe(extra.id);
    const preview = previewUndo(data, absence.id);
    expect(preview.eventId).toBe(absence.id);
    expect(preview.description).toBe("Desfazer a falta de P1 (05/01/2027)");
    expect(preview.kind).toBe("absence");
    expect(preview.blocked).toBe(false);
    const undone = undoLast(data, "", absence.id);
    expect(
      undone.events.find((event) => event.id === absence.id)!.reversedBy,
    ).toBeTruthy();
    expect(
      undone.events.find((event) => event.id === extra.id)!.reversedBy,
    ).toBeUndefined();
    const after = getWeek(undone, START);
    expect(after.days[1].unavailable).not.toContain("F1");
    expect(after.days[saturday.weekday].extra).toContain(caller);
    expect(undone.audit.at(-1)!.description).toBe(
      "Desfazer a falta de P1 (05/01/2027)",
    );
    // Undoing it again is refused with a clear message.
    expect(() => previewUndo(undone, absence.id)).toThrow("já foi desfeito");
  });

  it("uma troca que outra troca posterior usa não é desfeita fora de ordem", async () => {
    const { previewSwap, applySwap } = await import("../domain/optimizer");
    const { previewUndo } = await import("../domain/mutations");
    let data = workspace({
      count: 4,
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      need: 1,
      rhythm: "fixed",
    });
    const first = previewSwap(data, {
      monday: START,
      employeeA: "F1",
      employeeB: "F2",
    });
    data = applySwap(data, first, { compensate: false, acceptPending: true });
    const second = previewSwap(data, {
      monday: START,
      employeeA: "F2",
      employeeB: "F3",
    });
    data = applySwap(data, second, { compensate: false, acceptPending: true });
    const swaps = data.events.filter((event) => event.kind === "swap");
    expect(swaps).toHaveLength(2);
    const early = previewUndo(data, swaps[0].id);
    // Either refused (the later swap depends on it) or a consistent week.
    if (!early.blocked) {
      for (const week of early.after)
        for (const day of week.days.filter((item) => !item.closed)) {
          const lists = [...day.working, ...day.off, ...day.unavailable];
          expect(new Set(lists).size).toBe(lists.length);
          expect(lists.length).toBe(4);
        }
    } else
      expect(early.issues.some((issue) => issue.code === "stale_swap")).toBe(
        true,
      );
  });
});

describe("Mudar a equipe não muda o mínimo que o gestor pediu", () => {
  it("rodízio 02: contratar ou desligar mantém o mínimo (limitado ao tamanho da equipe)", async () => {
    const { changeTeam } = await import("../domain/ruleChanges");
    const data = workspace({
      count: 5,
      mode: "M2",
      openDays: [0, 1, 2, 3, 4, 5],
      need: 3,
      rhythm: "rotating",
    });
    expect(data.modelVersions[0].coverage).toEqual([3, 3, 3, 3, 3, 3, 0]);
    const people = data.employees.map(({ id, name }) => ({ id, name }));
    const larger = changeTeam(
      data,
      [...people, { id: "N6", name: "Nova" }],
      addDays(START, 7),
    );
    expect(larger.modelVersions.at(-1)!.coverage).toEqual([
      3, 3, 3, 3, 3, 3, 0,
    ]);
    const smaller = changeTeam(larger, people.slice(0, 2), addDays(START, 14));
    expect(smaller.modelVersions.at(-1)!.coverage).toEqual([
      2, 2, 2, 2, 2, 2, 0,
    ]);
    // With 2 people and a minimum of 2, the week shows the gap honestly.
    const week = getWeek(smaller, addDays(START, 14));
    expect(
      week.days.some((day) => !day.closed && day.working.length < day.minimum),
    ).toBe(true);
  });
});

describe("Falta no dia de folga e semana com menos gente", () => {
  it("quem está de férias no dia da folga aparece uma vez, como indisponível, no relatório", async () => {
    const { previewAbsence, applyAbsence } =
      await import("../domain/mutations");
    const { reportText } = await import("../features/report/reportText");
    const { restingOnly } = await import("../components/format");
    let data = workspace({
      count: 4,
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      need: 2,
      rhythm: "fixed",
    });
    const restDay = getWeek(data, START).days.find((day) =>
      day.off.includes("F1"),
    )!;
    data = applyAbsence(
      data,
      previewAbsence(data, {
        employeeId: "F1",
        start: START,
        end: addDays(START, 5),
        category: "Férias",
      }),
      "Férias combinadas com a equipe",
    );
    const day = getWeek(data, START).days[restDay.weekday];
    // The week keeps both lists (snapshots unchanged); the screens show one.
    expect(day.off).toContain("F1");
    expect(day.unavailable).toContain("F1");
    expect(restingOnly(day)).not.toContain("F1");
    const text = reportText(getWeek(data, START), 1);
    const block = text
      .split("\n\n")
      .find((part) => part.includes(restDay.label))!;
    expect(block).toContain("Indisponível: P1");
    expect(block).not.toMatch(/De folga: .*P1/);
  });

  it("semana com falta estrutural: autorizar com motivo libera a publicação e a falta continua visível", async () => {
    const { authorizeWeek } = await import("../domain/mutations");
    const { publishWeek } = await import("../domain/publication");
    const data = workspace({
      count: 2,
      mode: "6X1",
      openDays: [0, 1, 2, 3, 4, 5, 6],
      need: 2,
      rhythm: "rotating",
    });
    expect(() => publishWeek(data, START)).toThrow(
      "Revise a escala antes de publicar",
    );
    expect(() => authorizeWeek(data, START, "ok")).toThrow("justificativa");
    const authorized = authorizeWeek(
      data,
      START,
      "Contratação de folguista em andamento",
    );
    const week = getWeek(authorized, START);
    const gaps = week.issues.filter((issue) => issue.code === "coverage");
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.every((issue) => issue.authorized)).toBe(true);
    // The message agrees in number ("1 pessoa", never "1 pessoas").
    expect(
      gaps.some((issue) =>
        issue.message.endsWith(": 1 pessoa em serviço; mínimo de 2."),
      ),
    ).toBe(true);
    expect(gaps.some((issue) => issue.message.includes(" 1 pessoas"))).toBe(
      false,
    );
    expect(authorized.audit.at(-1)!.description).toContain(
      "Contratação de folguista em andamento",
    );
    const published = publishWeek(authorized, START);
    const publication = published.publications.at(-1)!;
    expect(publication.version).toBe(1);
    // The reason never reaches the team's copy of the week.
    expect(JSON.stringify(publication.snapshot)).not.toContain(
      "folguista em andamento",
    );
    // A later week still asks for its own decision.
    expect(() => publishWeek(published, addDays(START, 7))).toThrow(
      "Revise a escala",
    );
  });
});

describe("Datas de registro no fuso da escala", () => {
  it("“Respondido em” e o nome do backup usam a data daqui, não a do UTC", () => {
    // 22:55 of 30/11 in Brazil is already 01:55 of 01/12 in UTC.
    expect(civilDateOf("2026-12-01T01:55:00.000Z")).toBe("2026-11-30");
    expect(civilDateOf("2026-12-01T03:00:00.000Z")).toBe("2026-12-01");
    expect(civilDateOf(new Date(Date.UTC(2027, 0, 1, 2, 59)))).toBe(
      "2026-12-31",
    );
  });
});
