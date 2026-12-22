import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays, weeksBetween } from "../domain/dates";
import { getWeek, getLiveWeek } from "../domain/engine";
import { changeModel } from "../domain/mutations";
import { changeTeam } from "../domain/ruleChanges";
import { publishWeek } from "../domain/publication";
import { previewSwap, applySwap } from "../domain/optimizer";
import {
  effectivePlan,
  isRestDay,
  legacyRestPlan,
  nextRestChange,
  restAssignmentFor,
  rotationSequence,
} from "../domain/rotation";
import {
  buildRestPlan,
  daysOfMask,
  distributeRest,
  maskOf,
  orderForRotation,
  planCoverage,
  planLongestRun,
  planRestMask,
  rhythmLabel,
  transitionRun,
  validateRestPlan,
} from "../domain/restPlan";
import { validateData } from "../data/schema";
import type { Model, RestRhythm, WeeklyPattern } from "../domain/types";

const start = "2027-01-04";
const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
function team(
  mode: Model,
  count: number,
  rest?: SetupInput["rest"],
  openDays = [0, 1, 2, 3, 4, 5, 6],
  extra: Partial<SetupInput> = {},
) {
  const data = createWorkspace({
    companyName: "Loja",
    names: Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`),
    slotEmployees: Array.from({ length: count }, (_, i) => i),
    mode,
    startDate: start,
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    openDays,
    rest,
    holidayScope: "national",
    ...extra,
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}
const restCount = (
  data: ReturnType<typeof team>,
  monday: string,
  day: number,
) => getWeek(data, monday).days[day].off.length;

describe("Plano de folgas · compatibilidade com escalas anteriores", () => {
  it("lê os padrões semanais antigos como folgas fixas idênticas, de 2 a 30 pessoas", () => {
    const patterns: [Model, WeeklyPattern][] = [
      ["5X2", { workDays: [0, 1, 2, 3, 4], staggered: false }],
      ["5X2", { workDays: [0, 1, 2, 3, 4], staggered: true }],
      ["4X3", { workDays: [0, 2, 4, 6], staggered: true }],
      ["6X1", { workDays: [1, 2, 3, 4, 5, 6], staggered: false }],
      ["CUSTOM", { workDays: [0, 2, 4, 6], staggered: false }],
      ["CUSTOM", { workDays: [6], staggered: true }],
    ];
    let checked = 0;
    for (const [mode, pattern] of patterns)
      for (let count = 2; count <= 30; count++) {
        const legacy = rotationSequence(mode, count, pattern);
        const plan = validateRestPlan(
          legacyRestPlan(mode, pattern, count),
          count,
        );
        const version = {
          mode,
          weeklyPattern: pattern,
          startingPositions: Object.fromEntries(
            Array.from({ length: count }, (_, i) => [`P${i}`, i]),
          ),
        };
        for (let position = 0; position < count; position++)
          for (const week of [-7, 0, 1, 5, 29]) {
            expect(restAssignmentFor(version, position, week)).toBe(
              legacy[position],
            );
            expect(128 + planRestMask(plan, position, week)).toBe(
              legacy[position],
            );
            checked++;
          }
      }
    expect(checked).toBeGreaterThan(4000);
  });
});

describe("Distribuição das folgas pelos mínimos", () => {
  it("cumpre os mínimos sempre que a matemática permite e é determinística", () => {
    let combinations = 0;
    const subsets = [
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4, 5],
      [0, 1, 2, 3, 4],
      [1, 2, 3, 4, 5, 6],
      [0, 2, 4, 5, 6],
      [5, 6],
    ];
    for (const openDays of subsets)
      for (
        let workDays = 1;
        workDays <= Math.min(6, openDays.length);
        workDays++
      )
        for (const count of [2, 3, 5, 7, 12, 30]) {
          const rest = openDays.length - workDays;
          const capacity = Math.floor((count * workDays) / openDays.length);
          const minimums = Array.from({ length: 7 }, (_, day) =>
            openDays.includes(day) ? Math.max(0, capacity - (day % 2)) : 0,
          );
          const rows = distributeRest(openDays, rest, count, minimums);
          expect(rows).toEqual(distributeRest(openDays, rest, count, minimums));
          for (const row of rows) {
            expect(row).toHaveLength(rest);
            expect(new Set(row).size).toBe(rest);
            expect(row.every((day) => openDays.includes(day))).toBe(true);
          }
          for (const day of openDays)
            expect(
              count - rows.filter((row) => row.includes(day)).length,
            ).toBeGreaterThanOrEqual(minimums[day]);
          combinations++;
        }
    expect(combinations).toBeGreaterThan(150);
  });

  it("folgas iguais formam dias seguidos que caminham pela semana", () => {
    expect(distributeRest([0, 1, 2, 3, 4, 5, 6], 2, 7)).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
      [0, 6],
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
  });

  it("dias com mínimo maior recebem menos folgas", () => {
    const minimums = [3, 3, 3, 3, 3, 5, 0];
    const rows = distributeRest([0, 1, 2, 3, 4, 5], 1, 6, minimums);
    const rests = (day: number) =>
      rows.filter((row) => row.includes(day)).length;
    expect(rests(5)).toBe(0);
    for (const day of [0, 1, 2, 3, 4]) {
      expect(rests(day)).toBeGreaterThanOrEqual(rests(5));
      expect(6 - rests(day)).toBeGreaterThanOrEqual(minimums[day]);
    }
  });
});

describe("Folgas fixas, cíclicas e híbridas", () => {
  it("folga fixa repete os mesmos dias toda semana e respeita acordos individuais", () => {
    const agreed = maskOf([3, 6]);
    const plan = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5, 6],
        workDays: 5,
        rhythm: "fixed",
        everyWeeks: 1,
      },
      5,
      [],
      [[3, 6]],
    );
    expect(plan.slots[0]).toBe(agreed);
    const data = team("5X2", 5, {
      rhythm: "fixed",
      everyWeeks: 1,
      slots: plan.slots,
    });
    const ana = "F1";
    for (let week = 0; week < 8; week++) {
      const monday = addDays(start, week * 7);
      expect(getWeek(data, monday).assignments[ana]).toBe(128 + agreed);
      expect(getWeek(data, monday).days[3].off).toContain(ana);
    }
    expect(getWeek(data, start).restRhythm?.rhythm).toBe("fixed");
    expect(nextRestChange(data.modelVersions[0], 0, 0)).toBeNull();
  });

  it.each([
    [1, "semanal"],
    [2, "quinzenal"],
    [4, "mensal"],
  ] as const)(
    "folga cíclica a cada %i semana(s) (%s) gira no prazo e mantém a cobertura",
    (every, label) => {
      expect(label).toBeTruthy();
      const count = 7;
      const data = team("5X2", count, {
        rhythm: "rotating",
        everyWeeks: every,
      });
      const version = data.modelVersions[0];
      const plan = effectivePlan(version)!;
      const cycle = count * every;
      const coverage = (monday: string) =>
        getWeek(data, monday).days.map((day) => day.working.length);
      const first = coverage(start);
      const counts: Record<string, number[]> = {};
      for (let week = 0; week < cycle; week++) {
        const monday = addDays(start, week * 7);
        const current = getWeek(data, monday);
        expect(coverage(monday)).toEqual(first);
        for (const person of current.employees) {
          const position = version.startingPositions[person.id];
          expect(current.assignments[person.id]).toBe(
            128 + plan.slots[(position + Math.floor(week / every)) % count],
          );
          counts[person.id] ??= Array(7).fill(0);
          daysOfMask(current.assignments[person.id] - 128).forEach(
            (day) => counts[person.id][day]++,
          );
        }
        expect(current.cycleWeek).toBe(week + 1);
      }
      // Over a full cycle everyone rests on each weekday the same number of times.
      const reference = JSON.stringify(Object.values(counts)[0]);
      for (const value of Object.values(counts))
        expect(JSON.stringify(value)).toBe(reference);
      // The rest of a person only changes at the turn of the period.
      const change = nextRestChange(version, 0, 0);
      expect(change?.inWeeks).toBe(every);
      expect(rhythmLabel(plan)).toContain("Folgas que giram");
    },
  );

  it("híbrida 6×1: folga fixa em dia útil e domingo livre a cada 3 semanas", () => {
    const data = team("6X1", 6, {
      rhythm: "hybrid",
      everyWeeks: 3,
      weekendDays: [6],
    });
    const version = data.modelVersions[0];
    for (let week = 0; week < 9; week++) {
      const current = getWeek(data, addDays(start, week * 7));
      for (const person of current.employees) {
        const position = version.startingPositions[person.id];
        const rest = daysOfMask(current.assignments[person.id] - 128);
        const turn = (week - position) % 3 === 0;
        // The fixed weekday rest stays; the Sunday turn adds one more rest day.
        expect(rest).toHaveLength(turn ? 2 : 1);
        expect(rest.includes(6)).toBe(turn);
      }
      expect(current.days[6].off).toHaveLength(2);
    }
    // Each person: exactly 3 Sundays off in 9 weeks.
    for (let position = 0; position < 6; position++) {
      const sundays = Array.from({ length: 9 }, (_, week) =>
        isRestDay(restAssignmentFor(version, position, week), 6),
      ).filter(Boolean).length;
      expect(sundays).toBe(3);
    }
    expect(rhythmLabel(effectivePlan(version)!)).toBe(
      "Folga fixa + domingo livre a cada 3 semanas",
    );
  });

  it("híbrida com sábado e domingo concede o fim de semana inteiro na vez da pessoa", () => {
    const data = team("5X2", 4, {
      rhythm: "hybrid",
      everyWeeks: 2,
      weekendDays: [5, 6],
    });
    const week = getWeek(data, start);
    const turn = week.employees.filter((person) =>
      [5, 6].every((day) => isRestDay(week.assignments[person.id], day)),
    );
    expect(turn).toHaveLength(2);
    for (const person of turn) {
      const rest = daysOfMask(week.assignments[person.id] - 128);
      expect(rest).toHaveLength(4);
      expect(rest.slice(-2)).toEqual([5, 6]);
    }
  });

  it("recusa planos inconsistentes com mensagens claras", () => {
    expect(() =>
      validateRestPlan(
        {
          openDays: [0, 1, 2, 3],
          workDays: 5,
          rhythm: "fixed",
          everyWeeks: 1,
          slots: [0, 0],
        },
        2,
      ),
    ).toThrow("a empresa abre 4");
    expect(() =>
      validateRestPlan(
        {
          openDays: [0, 1, 2, 3, 4, 5],
          workDays: 5,
          rhythm: "hybrid",
          everyWeeks: 2,
          weekendDays: [6],
          slots: [maskOf([0, 6]), maskOf([1, 6])],
        },
        2,
      ),
    ).toThrow("fim de semana");
    expect(() =>
      validateRestPlan(
        {
          openDays: [0, 1, 2, 3, 4, 5, 6],
          workDays: 5,
          rhythm: "rotating",
          everyWeeks: 3,
          slots: [3, 3],
        },
        2,
      ),
    ).toThrow("1, 2 ou 4");
  });
});

describe("Vigência, determinismo e publicações", () => {
  it("mudança de ritmo vale a partir da segunda escolhida e preserva semana publicada", () => {
    let data = team("5X2", 5, { rhythm: "fixed", everyWeeks: 1 });
    data = publishWeek(data, start);
    const published = structuredClone(data.publications[0]);
    const before = getWeek(data, addDays(start, 7));
    const plan = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5, 6],
        workDays: 5,
        rhythm: "rotating",
        everyWeeks: 2,
      },
      5,
    );
    data = changeModel(data, {
      mode: "5X2",
      effectiveFrom: addDays(start, 14),
      restPlan: plan,
    });
    expect(getWeek(data, addDays(start, 7))).toEqual(before);
    expect(data.publications[0]).toEqual(published);
    expect(getWeek(data, addDays(start, 14)).restRhythm?.rhythm).toBe(
      "rotating",
    );
    // Same data, same result: generation is idempotent.
    expect(getLiveWeek(data, addDays(start, 21))).toEqual(
      getLiveWeek(structuredClone(data), addDays(start, 21)),
    );
    expect(validateData(data)).toBeTruthy();
    const later = publishWeek(data, addDays(start, 14));
    expect(validateData(later).publications).toHaveLength(2);
  });

  it("nova equipe mantém as folgas combinadas de quem continua", () => {
    const plan = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5],
        workDays: 5,
        rhythm: "fixed",
        everyWeeks: 1,
      },
      4,
      [],
      [[3]],
    );
    const data = team(
      "5X2",
      4,
      { rhythm: "fixed", everyWeeks: 1, slots: plan.slots },
      [0, 1, 2, 3, 4, 5],
    );
    const changed = changeTeam(
      data,
      [
        ...data.employees.map((e) => ({ id: e.id, name: e.name })),
        { id: "NOVA", name: "Nova" },
      ],
      "2027-02-01",
    );
    const week = getWeek(changed, "2027-02-01");
    expect(daysOfMask(week.assignments.F1 - 128)).toEqual([3, 6]);
    expect(week.employees).toHaveLength(5);
    expect(validateData(changed)).toBeTruthy();
  });

  it("troca em folga cíclica encontra a compensação inversa quando a dupla se encontra", () => {
    const data = team("5X2", 4, { rhythm: "rotating", everyWeeks: 1 });
    const preview = previewSwap(data, {
      monday: start,
      employeeA: "F1",
      employeeB: "F3",
    });
    expect(preview.compensation).toHaveLength(1);
    expect(weeksBetween(start, preview.compensation[0].monday)).toBe(2);
    const next = applySwap(data, preview, {
      compensate: true,
      acceptPending: false,
    });
    expect(next.events[0].kind === "swap" && next.events[0].equity).toBe(
      "balanced",
    );
    expect(validateData(next)).toBeTruthy();
  });

  it("cobertura padrão do plano é o mínimo entregue em todas as semanas do ciclo", () => {
    const plan = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5, 6],
        workDays: 6,
        rhythm: "hybrid",
        everyWeeks: 3,
        weekendDays: [6],
      },
      6,
    );
    const coverage = planCoverage(plan);
    expect(coverage[6]).toBe(4);
    expect(coverage.slice(0, 6).every((value) => value >= 5)).toBe(true);
  });

  it.each(["fixed", "rotating", "hybrid"] as RestRhythm[])(
    "%s: cadastro, backup e publicação continuam válidos",
    (rhythm) => {
      const data = team("6X1", 6, {
        rhythm,
        everyWeeks: rhythm === "fixed" ? 1 : rhythm === "rotating" ? 2 : 3,
        weekendDays: [6],
      });
      const published = publishWeek(data, start);
      expect(
        validateData(published).publications[0].snapshot.restRhythm?.rhythm,
      ).toBe(rhythm);
      const corrupted = structuredClone(published);
      const snapshot = corrupted.publications[0].snapshot;
      const [a, b] = snapshot.employees.map((e) => e.id);
      snapshot.assignments[a] = snapshot.assignments[b];
      expect(() => validateData(corrupted)).toThrow();
    },
  );
});

describe("Coberturas distribuídas em equipes pequenas", () => {
  it("5 pessoas em 5×2 com loja aberta de segunda a sábado: todos trabalham no sábado por padrão", () => {
    const data = team(
      "5X2",
      5,
      { rhythm: "rotating", everyWeeks: 1 },
      [0, 1, 2, 3, 4, 5],
    );
    const week = getWeek(data, start);
    expect(week.days[6].closed).toBe(true);
    expect(
      week.days
        .slice(0, 6)
        .map((day) => day.working.length)
        .reduce((a, b) => a + b, 0),
    ).toBe(25);
    expect(restCount(data, start, 5)).toBe(0);
  });
});

describe("Nenhuma virada de folga emenda mais de seis dias de trabalho", () => {
  it("folgas que giram e híbridas mantêm no máximo 6 dias seguidos", () => {
    let checked = 0;
    for (const openDays of [
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4, 5],
    ])
      for (const workDays of [4, 5])
        for (const count of [3, 4, 5, 6, 7, 9, 12, 20, 30])
          for (const draft of [
            { rhythm: "rotating" as const, everyWeeks: 1 },
            { rhythm: "rotating" as const, everyWeeks: 2 },
            { rhythm: "rotating" as const, everyWeeks: 4 },
            { rhythm: "fixed" as const, everyWeeks: 1 },
            ...(openDays.includes(6)
              ? [
                  {
                    rhythm: "hybrid" as const,
                    everyWeeks: 2,
                    weekendDays: [6],
                  },
                  {
                    rhythm: "hybrid" as const,
                    everyWeeks: 3,
                    weekendDays: [5, 6],
                  },
                ]
              : []),
          ]) {
            const plan = buildRestPlan({ openDays, workDays, ...draft }, count);
            // Three rest blocks without Sunday cannot rotate through a 7-day
            // week without one chained run of seven: the best order is kept.
            const impossible =
              draft.rhythm === "rotating" &&
              count === 3 &&
              openDays.length === 7;
            expect(planLongestRun(plan)).toBeLessThanOrEqual(
              impossible ? 7 : 6,
            );
            checked++;
          }
    expect(checked).toBeGreaterThan(150);
  });

  it("6×1 híbrida (domingo a cada 2, 3 ou 4 semanas) nunca passa de 6 dias seguidos", () => {
    for (const everyWeeks of [2, 3, 4])
      for (const count of [2, 6, 10, 30]) {
        const plan = buildRestPlan(
          {
            openDays: [0, 1, 2, 3, 4, 5, 6],
            workDays: 6,
            rhythm: "hybrid",
            everyWeeks,
            weekendDays: [6],
          },
          count,
        );
        expect(planLongestRun(plan)).toBeLessThanOrEqual(6);
      }
  });

  it("quando girar é impossível sem sete dias seguidos, escolhe o menor pior caso", () => {
    // 6×1 rotating with all days open: any later rest chains seven days.
    const plan = buildRestPlan(
      {
        openDays: [0, 1, 2, 3, 4, 5, 6],
        workDays: 6,
        rhythm: "rotating",
        everyWeeks: 1,
      },
      7,
    );
    expect(planLongestRun(plan)).toBe(7);
    const slots = [maskOf([0]), maskOf([1]), maskOf([2])];
    const ordered = orderForRotation(slots);
    const worst = Math.max(
      ...ordered.map((mask, i) =>
        transitionRun(mask, ordered[(i + 1) % ordered.length]),
      ),
    );
    expect(worst).toBe(7);
  });

  it("semanas reais de folga que gira não geram alerta de sete dias seguidos", () => {
    const data = team(
      "5X2",
      5,
      { rhythm: "rotating", everyWeeks: 1 },
      [0, 1, 2, 3, 4, 5, 6],
      {
        coverage: [4, 4, 4, 4, 4, 4, 4],
      },
    );
    for (let week = 0; week < 12; week++)
      expect(
        getWeek(data, addDays(start, week * 7)).issues.filter(
          (i) => i.code === "consecutive_days",
        ),
      ).toEqual([]);
  });
});
