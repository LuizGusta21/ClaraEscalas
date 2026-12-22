/**
 * From the manager's answers to a schedule (CLARA 2.15). The cases of the
 * request that started this version come first: the people of each day are a
 * rule, fewer people mean less work, and short weekly hours never bend them.
 */
import { describe, expect, it } from "vitest";
import {
  breakFor,
  briefFromVersion,
  divideDay,
  openMinutes,
  staggeredEdge,
  suggestedSplit,
  turnClashes,
  turnMinutes,
  validateBrief,
} from "../domain/teamBrief";
import {
  halfDaysPossible,
  idealTeam,
  missingHours,
  newMembers,
  planTeam,
  shortageOptions,
  surplusOptions,
  type PlanContext,
  type PlanMember,
  type TeamPlan,
} from "../domain/teamPlan";
import { ruleOfPlan } from "../domain/planShape";
import { createWorkspace } from "../domain/setup";
import { liquidMinutes, timeMinutes } from "../domain/hours";
import type { OpenHours, TeamBrief } from "../domain/types";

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
const team = (count: number): PlanMember[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `F${index + 1}`,
    name: NAMES[index] ?? `Pessoa ${index + 1}`,
  }));
const context = (
  count: number,
  extra: Partial<PlanContext> = {},
): PlanContext => ({
  members: team(count),
  startDate: "2026-12-21",
  rhythm: "rotating",
  everyWeeks: 1,
  sundayWeeks: 3,
  ...extra,
});
const brief = (extra: Partial<TeamBrief> = {}): TeamBrief => ({
  open: week(h("08:00", "18:00"), h("08:00", "18:00")),
  atOnce: people(3, 3),
  workDays: 5,
  breakMinutes: 60,
  surplus: "exact",
  ...extra,
});
/** People at work at a minute of a weekday, turn by turn. */
const atMinute = (plan: TeamPlan, block: number, day: number, minute: number) =>
  plan.turns.reduce((total, turn, index) => {
    const shift = turn.shifts[day];
    if (!shift) return total;
    const start = timeMinutes(shift.start);
    const end = timeMinutes(shift.end) || 1440;
    return minute >= start && minute < end
      ? total + plan.report.byTurn[block][index][day]
      : total;
  }, 0);
const everyDay = (plan: TeamPlan, expected: number[]) =>
  plan.report.working.forEach((days) => expect(days).toEqual(expected));

describe("a quantidade de pessoas do dia é regra", () => {
  it("5 pessoas em 5×2 e 3 por dia: são 3 todos os dias, em todas as semanas", () => {
    const plan = planTeam(brief(), context(5));
    expect(plan.status).toBe("exact");
    everyDay(plan, people(3, 3));
    // 3 pessoas × 6 dias: 18 turnos por semana, divididos entre as 5.
    expect(plan.report.workedPerWeek).toBe(18);
    for (const person of plan.report.people) {
      expect(person.averageDays).toBeCloseTo(3.6, 6);
      expect(person.maxDays).toBeLessThanOrEqual(5);
      expect(person.averageMinutes).toBeLessThanOrEqual(42 * 60);
    }
  });
  it("pedir menos gente reduz os dias e as horas de cada pessoa na mesma medida", () => {
    const three = planTeam(brief(), context(5));
    const two = planTeam(brief({ atOnce: people(2, 2) }), context(5));
    everyDay(two, people(2, 2));
    expect(two.report.workedPerWeek / three.report.workedPerWeek).toBeCloseTo(
      2 / 3,
      6,
    );
    two.report.people.forEach((person, index) =>
      expect(person.averageMinutes).toBeLessThan(
        three.report.people[index].averageMinutes,
      ),
    );
  });
  it("cada pessoa trabalha 3 dias e o dia pede 3 pessoas: nunca há uma quarta", () => {
    const plan = planTeam(brief({ workDays: 3 }), context(8));
    expect(plan.status).toBe("exact");
    everyDay(plan, people(3, 3));
    for (const person of plan.report.people)
      expect(person.maxDays).toBeLessThanOrEqual(3);
  });
  it("carga semanal baixa vira menos dias por pessoa, sem mudar o que o dia pede", () => {
    const plan = planTeam(brief(), context(6, { weeklyHours: 30 }));
    expect(plan.status).toBe("exact");
    everyDay(plan, people(3, 3));
    for (const person of plan.report.people) {
      expect(person.peakMinutes).toBeLessThanOrEqual(30 * 60);
      expect(person.maxDays).toBe(3);
    }
    // Com 20 h, 5 pessoas não bastam: a falta aparece, a regra não muda.
    const short = planTeam(brief(), context(5, { weeklyHours: 20 }));
    expect(short.status).toBe("short");
    expect(short.coverage).toEqual(people(3, 3));
    for (const person of short.report.people)
      expect(person.peakMinutes).toBeLessThanOrEqual(20 * 60);
    expect(missingHours(short)).toBeCloseTo(8 * 9, 6);
  });
  it("cada dia tem a sua quantidade, sem uma compensar a outra", () => {
    const need = [2, 2, 3, 3, 4, 4, 0];
    const plan = planTeam(brief({ atOnce: need }), context(6));
    expect(plan.status).toBe("exact");
    everyDay(plan, need);
  });
  it("a carga do contrato nunca passa do limite legal da data", () => {
    const now = planTeam(brief(), context(4, { weeklyHours: 44 }));
    expect(now.weeklyMinutes).toEqual([2520, 2520, 2520, 2520]);
    const later = planTeam(
      brief(),
      context(4, { weeklyHours: 44, startDate: "2027-12-20" }),
    );
    expect(later.weeklyMinutes[0]).toBe(2400);
    const before = planTeam(
      brief(),
      context(4, { weeklyHours: 44, startDate: "2026-11-02" }),
    );
    expect(before.weeklyMinutes[0]).toBe(2640);
  });
});

describe("cada pessoa com o seu jeito", () => {
  it("5×2, 4×3 e folga combinada convivem na mesma equipe", () => {
    const plan = planTeam(
      brief({
        people: {
          F1: { workDays: 4 },
          F2: { workDays: 3 },
          F3: { restDays: [5] },
        },
      }),
      context(6),
    );
    expect(plan.status).toBe("exact");
    everyDay(plan, people(3, 3));
    const [ana, beto] = plan.report.people;
    expect(ana.maxDays).toBeLessThanOrEqual(4);
    expect(beto.maxDays).toBeLessThanOrEqual(3);
    for (const row of plan.restPlan.table!)
      expect(row[2] & (1 << 5)).toBeTruthy();
  });
  it("o folguista só trabalha o que os outros deixam aberto", () => {
    const relief = brief({ people: { F5: { relief: true, workDays: 3 } } });
    const needed = planTeam(relief, context(5));
    expect(needed.status).toBe("exact");
    // Quatro pessoas dão 16 dias; faltam 2 para os 18 da semana.
    expect(needed.report.people[4].averageDays).toBeCloseTo(2, 6);
    const spare = planTeam({ ...relief, atOnce: people(2, 2) }, context(5));
    expect(spare.status).toBe("exact");
    expect(spare.report.people[4].averageDays).toBe(0);
  });
  it("a carga própria de uma pessoa vale só para ela", () => {
    const members = team(5).map((member, index) =>
      index === 0 ? { ...member, maxWeeklyHours: 18 } : member,
    );
    const plan = planTeam(brief(), context(5, { members }));
    expect(plan.status).toBe("exact");
    expect(plan.report.people[0].peakMinutes).toBeLessThanOrEqual(18 * 60);
    expect(plan.report.people[1].peakMinutes).toBeGreaterThan(18 * 60);
  });
  it("quem não pode em um dia nunca é escalado nele", () => {
    const members = team(5).map((member, index) =>
      index === 1 ? { ...member, unavailableDays: [0, 2] } : member,
    );
    const plan = planTeam(brief(), context(5, { members }));
    expect(plan.status).toBe("exact");
    for (const row of plan.restPlan.table!) expect(row[1] & 0b101).toBe(0b101);
  });
});

describe("horário de funcionamento", () => {
  it("intervalo pela duração da jornada (CLT, art. 71)", () => {
    expect(breakFor(240)).toBe(0);
    expect(breakFor(300)).toBe(15);
    expect(breakFor(375)).toBe(15);
    expect(breakFor(420)).toBe(60);
    expect(breakFor(420, 90)).toBe(90);
  });
  it("até 10 h, um turno; até 18 h, dois; mais que isso, três", () => {
    expect(suggestedSplit(600)).toBe(1);
    expect(suggestedSplit(615)).toBe(2);
    expect(suggestedSplit(1080)).toBe(2);
    expect(suggestedSplit(1440)).toBe(3);
    expect(openMinutes(h("00:00", "00:00"))).toBe(1440);
    expect(openMinutes(h("18:00", "02:00"))).toBe(480);
  });
  it("padaria das 6h às 20h: manhã e tarde, e o domingo curto é de todos", () => {
    const answers = brief({
      open: week(h("06:00", "20:00"), h("06:00", "20:00"), h("06:00", "13:00")),
      atOnce: people(2, 2, 2),
    });
    const { turns, commonDays } = divideDay(answers);
    expect(turns.map((turn) => turn.label)).toEqual(["Manhã", "Tarde"]);
    expect(turns[0].shifts[0]).toMatchObject({ start: "06:00", end: "13:00" });
    expect(turns[1].shifts[0]).toMatchObject({ start: "13:00", end: "20:00" });
    expect(commonDays).toEqual([6]);
    expect(turns[1].shifts[6]).toBeNull();
    const plan = planTeam(answers, context(7));
    expect(plan.status).toBe("exact");
    expect(plan.coverage).toEqual([4, 4, 4, 4, 4, 4, 2]);
    plan.report.byTurn.forEach((block) => {
      expect(block[0]).toEqual([2, 2, 2, 2, 2, 2, 2]);
      expect(block[1]).toEqual([2, 2, 2, 2, 2, 2, 0]);
    });
  });
  it("24 horas: três turnos e nunca menos de 11 h entre um dia e o seguinte", () => {
    const answers = brief({
      open: week(h("00:00", "00:00"), h("00:00", "00:00"), h("00:00", "00:00")),
      atOnce: people(2, 2, 2),
    });
    const plan = planTeam(answers, context(12));
    expect(plan.turns).toHaveLength(3);
    expect(plan.status).toBe("exact");
    const clash = turnClashes(plan.turns);
    const { table, turnTable } = plan.restPlan;
    for (let position = 0; position < 12; position++)
      for (let day = 0; day < table!.length * 7 - 1; day++) {
        const at = (index: number) => {
          const block = Math.floor(index / 7);
          const weekday = index % 7;
          return table![block][position] & (1 << weekday)
            ? undefined
            : (turnTable![block][position] >> (2 * weekday)) & 3;
        };
        const before = at(day);
        const after = at(day + 1);
        if (before !== undefined && after !== undefined)
          expect(clash[day % 7][before][after]).toBe(false);
      }
  });
  it("à tarde, uma pessoa a menos", () => {
    const answers = brief({
      open: week(h("07:00", "21:00")),
      atOnce: people(3),
      turnDelta: [0, -1],
    });
    const plan = planTeam(answers, context(6));
    expect(plan.status).toBe("exact");
    plan.report.byTurn.forEach((block) => {
      expect(block[0].slice(0, 5)).toEqual([3, 3, 3, 3, 3]);
      expect(block[1].slice(0, 5)).toEqual([2, 2, 2, 2, 2]);
    });
  });
  it("entradas alternadas: metade abre, metade fecha, e o miolo tem todo mundo", () => {
    const answers = brief({ split: "staggered", atOnce: people(4, 4) });
    // 42 h em 5 dias: 8 h 15 por dia mais o almoço; sobram 45 min em cada ponta.
    expect(staggeredEdge(answers, 42 * 60)).toBe(45);
    const plan = planTeam(answers, context(5));
    expect(plan.turns.map((turn) => turn.label)).toEqual([
      "Abertura",
      "Fechamento",
    ]);
    expect(turnMinutes(plan.turns)[0][0]).toBe(495);
    expect(plan.status).toBe("exact");
    expect(atMinute(plan, 0, 0, 8 * 60)).toBe(2);
    expect(atMinute(plan, 0, 0, 12 * 60)).toBe(4);
    expect(atMinute(plan, 0, 0, 17 * 60 + 45)).toBe(2);
  });
  it("não deixa uma pessoa sozinha em um dia longo demais", () => {
    expect(() =>
      validateBrief(
        brief({ open: week(h("06:00", "20:00")), atOnce: people(2), split: 1 }),
      ),
    ).toThrow(/passaria de 10 horas/);
    expect(() =>
      planTeam(
        brief({
          open: week(h("06:00", "22:00")),
          atOnce: people(20),
          split: 2,
        }),
        context(8),
      ),
    ).toThrow(/passa de 30 pessoas/);
  });
});

describe("dias que sobram", () => {
  it("meio período: todo mundo vem os dias do regime e o balcão fica igual", () => {
    const answers = brief({ surplus: "half-days" });
    expect(halfDaysPossible(answers)).toBe(true);
    const plan = planTeam(answers, context(5));
    expect(plan.status).toBe("exact");
    plan.report.working.forEach((_, block) => {
      for (let day = 0; day < 6; day++)
        for (const minute of [8 * 60, 12 * 60, 15 * 60, 17 * 60 + 30])
          expect(atMinute(plan, block, day, minute)).toBe(3);
    });
    for (const person of plan.report.people)
      expect(person.averageDays).toBeCloseTo(5, 6);
  });
  it("reforço: todos trabalham os dias que podem e ninguém falta", () => {
    const plan = planTeam(brief({ surplus: "reinforce" }), context(5));
    expect(plan.status).toBe("exact");
    expect(plan.report.workedPerWeek).toBe(20);
    plan.report.working.forEach((days) =>
      days
        .slice(0, 6)
        .forEach((count) => expect(count).toBeGreaterThanOrEqual(3)),
    );
  });
  it("só mostra as escolhas que mudam alguma coisa", () => {
    const plan = planTeam(brief(), context(5));
    expect(surplusOptions(plan).map((option) => option.id)).toEqual([
      "exact",
      "half-days",
      "reinforce",
    ]);
    // Equipe na conta certa: não há sobra para reforçar.
    const tight = planTeam(brief({ atOnce: people(2, 2) }), context(3));
    expect(surplusOptions(tight).map((option) => option.id)).not.toContain(
      "reinforce",
    );
  });
});

describe("quando falta gente", () => {
  const limits = { maxWorkDays: 5, maxTeam: 30 };
  it("cada saída oferecida resolve de verdade", () => {
    const answers = brief();
    const short = planTeam(answers, context(4));
    expect(short.status).toBe("short");
    expect(short.report.missingPerWeek).toBeCloseTo(2, 6);
    const options = shortageOptions(short, limits);
    expect(options.map((option) => option.id)).toEqual([
      "staggered",
      "relief",
      "hire",
      "fewer",
    ]);
    for (const option of options) {
      const added = newMembers(option.added.length);
      const rules = Object.fromEntries(
        option.added.flatMap((entry, index) =>
          entry.rule ? [[added[index].id, entry.rule]] : [],
        ),
      );
      const solved = planTeam(
        { ...option.brief, people: { ...option.brief.people, ...rules } },
        context(4, { members: [...team(4), ...added] }),
      );
      expect(solved.status, option.id).toBe("exact");
    }
    const relief = options.find((option) => option.id === "relief")!;
    expect(relief.reliefDays).toBe(2);
    const hire = options.find((option) => option.id === "hire")!;
    expect(hire.added).toHaveLength(1);
  });
  it("carga baixa: dois turnos de meio período cobrem com a mesma equipe", () => {
    const answers = brief({
      open: week(h("08:00", "18:00")),
      atOnce: people(2),
    });
    const short = planTeam(answers, context(4, { weeklyHours: 25 }));
    expect(short.status).toBe("short");
    const option = shortageOptions(short, limits).find(
      (entry) => entry.id === "two-turns",
    )!;
    expect(option.missingPerWeek).toBe(0);
    for (const person of option.plan.report.people)
      expect(person.peakMinutes).toBeLessThanOrEqual(25 * 60);
  });
  it("com a conta fechada, não inventa problema", () => {
    expect(shortageOptions(planTeam(brief(), context(5)), limits)).toEqual([]);
  });
});

describe("quadro ideal", () => {
  const base = () => {
    const { members, ...rest } = context(2);
    void members;
    return rest;
  };
  it("é o menor quadro que cobre todos os dias, conferido montando a escala", () => {
    for (const [atOnce, open] of [
      [people(3, 3), week(h("08:00", "18:00"), h("08:00", "18:00"))],
      [
        people(2, 2, 2),
        week(h("06:00", "20:00"), h("06:00", "20:00"), h("06:00", "20:00")),
      ],
      [people(4, 2), week(h("09:00", "18:00"), h("09:00", "13:00"))],
      [
        people(1, 1, 1),
        week(h("10:00", "19:00"), h("10:00", "19:00"), h("10:00", "19:00")),
      ],
    ] as const) {
      const answers = brief({ atOnce: [...atOnce], open: [...open] });
      const ideal = idealTeam(answers, base())!;
      expect(planTeam(answers, context(ideal.people)).status).toBe("exact");
      if (ideal.people > 2)
        expect(planTeam(answers, context(ideal.people - 1)).status).toBe(
          "short",
        );
      if (ideal.withRelief) {
        const count = ideal.withRelief.people + 1;
        const plan = planTeam(
          {
            ...answers,
            people: {
              [`F${count}`]: {
                relief: true,
                workDays: ideal.withRelief.reliefDays,
              },
            },
          },
          context(count),
        );
        expect(plan.status).toBe("exact");
      }
    }
  });
  it("não existe quadro quando ninguém consegue cumprir um dia da jornada", () => {
    expect(idealTeam(brief(), { ...base(), weeklyHours: 5 })).toBeNull();
  });
  it("posto 24 horas: 14 pessoas, o mínimo que os domingos livres permitem", () => {
    // 3 turnos × 3 pessoas × 7 dias = 63 turnos: 13 pessoas de 5 dias dariam.
    // Mas são 9 aos domingos, e cada pessoa trabalha no máximo 2 de cada 3:
    // 13 pessoas liberam 8 em algum domingo, 14 sempre liberam 9.
    const allDay = h("06:00", "06:00");
    const answers = brief({
      open: week(allDay, allDay, allDay),
      atOnce: people(3, 3, 3),
    });
    expect(idealTeam(answers, base())?.people).toBe(14);
    const plan = planTeam(answers, context(14));
    expect(plan.status).toBe("exact");
    expect(plan.sundayLate).toEqual([]);
    for (const person of plan.report.people) {
      expect(person.sundayStreak).toBeLessThanOrEqual(2);
      expect(person.longestRun).toBeLessThanOrEqual(6);
    }
  });
});

describe("domingo livre", () => {
  const answers = brief({
    open: week(h("08:00", "16:00"), h("08:00", "16:00"), h("08:00", "16:00")),
    atOnce: people(3, 3, 3),
  });
  it("com folgas que giram ou com o domingo revezado, todos têm o seu", () => {
    for (const rhythm of [
      { rhythm: "rotating", everyWeeks: 1 },
      { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6] },
    ] as const)
      expect(planTeam(answers, context(6, rhythm)).sundayLate).toEqual([]);
  });
  it("com folgas sempre iguais, diz quem trabalharia todo domingo", () => {
    const plan = planTeam(
      answers,
      context(6, { rhythm: "fixed", everyWeeks: 1 }),
    );
    expect(plan.sundayLate).toHaveLength(3);
    // Sem acompanhar a regra, não há o que apontar.
    expect(
      planTeam(
        answers,
        context(6, { rhythm: "fixed", everyWeeks: 1, sundayWeeks: 0 }),
      ).sundayLate,
    ).toEqual([]);
  });
});

describe("sugestões", () => {
  it("são estáveis: as mesmas respostas dão a mesma escala", () => {
    const first = planTeam(brief(), context(5));
    const second = planTeam(brief(), context(5));
    expect(second.restPlan).toEqual(first.restPlan);
  });
  it("outra sugestão muda as folgas, nunca as pessoas do dia", () => {
    const answers = brief({ atOnce: [2, 2, 3, 3, 4, 4, 0] });
    const seen = new Set<string>();
    for (let variant = 0; variant < 6; variant++) {
      const plan = planTeam({ ...answers, variant }, context(6));
      expect(plan.status).toBe("exact");
      everyDay(plan, answers.atOnce);
      seen.add(JSON.stringify(plan.restPlan.table));
    }
    expect(seen.size).toBeGreaterThan(2);
  });
  it("a primeira semana continua as folgas da semana anterior", () => {
    // Ninguém folga desde a segunda-feira passada: a escala começa pela semana
    // que não deixa mais de seis dias seguidos.
    const plan = planTeam(
      brief({
        open: week(
          h("08:00", "16:00"),
          h("08:00", "16:00"),
          h("08:00", "16:00"),
        ),
        atOnce: people(3, 3, 3),
      }),
      context(6, { lastRests: [3, 3, 4, 4, 6, 6] }),
    );
    plan.restPlan.table![0].forEach((mask, position) => {
      const first = [0, 1, 2, 3, 4, 5, 6].find((day) => mask & (1 << day))!;
      const last = [3, 3, 4, 4, 6, 6][position];
      expect(6 - last + first).toBeLessThanOrEqual(6);
    });
  });
});

describe("escalas de antes da 2.15", () => {
  const legacy = (coverage: number[]) =>
    createWorkspace({
      companyName: "Mercado",
      names: NAMES.slice(0, 5),
      mode: "5X2",
      startDate: "2026-12-28",
      slotEmployees: [0, 1, 2, 3, 4],
      weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
      saturdayShift: { start: "08:00", end: "12:00", breakMinutes: 0 },
      openDays: [0, 1, 2, 3, 4, 5],
      coverage,
      rest: { rhythm: "rotating", everyWeeks: 2 },
      holidayScope: "national",
    });
  it("abrem no editor com os mesmos dias, horários e mínimos", () => {
    const [version] = legacy([3, 3, 3, 3, 3, 2, 0]).modelVersions;
    const answers = briefFromVersion(version);
    expect(answers.open[0]).toEqual({ start: "08:00", end: "17:00" });
    expect(answers.open[5]).toEqual({ start: "08:00", end: "12:00" });
    expect(answers.open[6]).toBeNull();
    expect(answers.atOnce).toEqual([3, 3, 3, 3, 3, 2, 0]);
    expect(answers).toMatchObject({
      workDays: 5,
      breakMinutes: 60,
      split: 1,
      surplus: "reinforce",
    });
    // O horário lido de volta é o mesmo de antes, intervalo incluído.
    const { turns } = divideDay(answers);
    expect(turns[0].shifts[0]).toEqual({
      start: "08:00",
      end: "17:00",
      breakMinutes: 60,
    });
    expect(liquidMinutes(turns[0].shifts[5]!)).toBe(240);
    const plan = planTeam(answers, context(5));
    expect(plan.status).toBe("exact");
    expect(ruleOfPlan(plan, "2027-01-04").brief).toEqual(answers);
  });
});
