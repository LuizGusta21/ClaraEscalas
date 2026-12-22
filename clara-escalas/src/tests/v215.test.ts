import { describe, expect, it } from "vitest";
import { firstName, regimeLabel, regimeShortLabel } from "../components/format";
import { suggestOvertimeCover } from "../domain/capacity";
import { planCoverCalls } from "../domain/coveragePlan";
import { dayMap } from "../domain/dayMap";
import {
  dayEnds,
  dayWindow,
  hasTurns,
  isCoverageIssue,
  missingPeople,
  neededAt,
  sameBreak,
  turnGroups,
  turnOfPerson,
} from "../domain/dayTurns";
import {
  answerFromNeed,
  emptyAnswer,
  needOfAnswer,
  profileOfAnswer,
  scaleOfAnswer,
  setAllScales,
  setDayScale,
  tapDay,
  withPeople,
} from "../domain/demandAnswer";
import { getHolidays, getWeek } from "../domain/engine";
import { policyWith } from "../domain/holidays";
import { weekHoursSummary } from "../domain/hoursPanel";
import { legalWeekCheck } from "../domain/laborLaw";
import { applyLawPlan, lawAdaptation } from "../domain/lawAdaptation";
import { setHolidayPolicy } from "../domain/mutations";
import { optionCost, referenceSalary } from "../domain/planCost";
import { ruleOfPlan } from "../domain/planShape";
import { analyzeFit } from "../domain/profileFit";
import { fitInputFor, weekNeeds } from "../domain/profileInsights";
import { publishWeek } from "../domain/publication";
import { recommendationsFor } from "../domain/recommendations";
import {
  changeStart,
  savedPlanOf,
  weekUntouched,
} from "../domain/scheduleDraft";
import { SEGMENTS, segmentOf } from "../domain/segments";
import { createWorkspace } from "../domain/setup";
import {
  answersFromStudy,
  needFromMovement,
  sameStudyHours,
  sectorOf,
  studyFromSchedule,
  studyIdeas,
  usualNetHours,
} from "../domain/staffingStudy";
import { divideDay } from "../domain/teamBrief";
import {
  idealTeam,
  planTeam,
  shortageOptions,
  surplusOptions,
} from "../domain/teamPlan";
import type {
  AppData,
  CostSettings,
  ScheduleDay,
  TeamBrief,
  WeekSnapshot,
} from "../domain/types";
import {
  setupInputOf,
  startingDraft,
  withSegment,
} from "../features/onboarding/setupDraft";
import { reportText } from "../features/report/reportText";
import {
  briefOf,
  freeName,
  moveTurnChange,
  problemIn,
  startingAnswers,
  withProposal,
} from "../features/schedule/answers";
import {
  applyAnswers,
  changesBetween,
  needText,
  savedAnswers,
} from "../features/schedule/editorModel";
import {
  decideAll,
  decideHoliday,
  decideOptional,
  newHoliday,
  nextHolidays,
  operationOf,
  startingHolidays,
} from "../features/schedule/holidayAnswers";

const MONDAY = "2027-01-04";
const OPEN_ALL = Array.from({ length: 7 }, () => ({
  start: "06:00",
  end: "20:00",
}));
const OPEN_SHOP = Array.from({ length: 7 }, (_, day) =>
  day < 5
    ? { start: "08:00", end: "18:00" }
    : day === 5
      ? { start: "08:00", end: "12:00" }
      : null,
);

function composedWorkspace(
  brief: TeamBrief,
  names: string[],
  options: {
    startDate?: string;
    weeklyHours?: number;
    sixDays?: boolean;
    segment?: string;
    costs?: CostSettings;
  } = {},
): AppData {
  const startDate = options.startDate ?? MONDAY;
  const plan = planTeam(brief, {
    members: names.map((name, index) => ({ id: `F${index + 1}`, name })),
    startDate,
    ...(options.weeklyHours !== undefined
      ? { weeklyHours: options.weeklyHours }
      : {}),
    rhythm: "rotating",
    everyWeeks: 1,
    sundayWeeks: brief.open[6] ? 3 : 0,
  });
  const rule = ruleOfPlan(plan, startDate);
  const data = createWorkspace({
    companyName: "Padaria Central",
    names,
    mode: rule.mode,
    startDate,
    slotEmployees: names.map((_, index) => index),
    weekdayShift: rule.dayShifts![0],
    saturdayShift: rule.dayShifts![5],
    rule,
    contractWeeklyHours: options.weeklyHours ?? 42,
    holidayScope: "national",
    holidayPolicy: { mode: "closed", optional: "open" },
    ...(options.segment ? { businessSegment: options.segment } : {}),
    ...(options.sixDays ? { sixDaysAgreement: true } : {}),
  });
  if (options.costs) data.settings.costs = options.costs;
  return data;
}

describe("dayTurns (CLARA 2.15)", () => {
  const sequentialDay: ScheduleDay = {
    date: "2027-01-04",
    weekday: 0,
    label: "Segunda-feira",
    closed: false,
    shift: { start: "06:00", end: "13:00", breakMinutes: 15 },
    minimum: 4,
    working: ["F1", "F2", "F3"],
    off: ["F4"],
    unavailable: [],
    extra: [],
    issues: [],
    turns: [
      {
        label: "Manhã",
        shift: { start: "06:00", end: "13:00", breakMinutes: 15 },
        minimum: 2,
        people: ["F1", "F2"],
      },
      {
        label: "Tarde",
        shift: { start: "13:00", end: "20:00", breakMinutes: 15 },
        minimum: 2,
        people: ["F3"],
      },
    ],
  };

  it("lê janela, grupos, falta por turno e pessoa no turno", () => {
    expect(hasTurns(sequentialDay)).toBe(true);
    expect(turnGroups(sequentialDay)).toHaveLength(2);
    expect(dayWindow(sequentialDay)).toBe("06:00 – 20:00");
    expect(dayEnds(sequentialDay)).toEqual({ start: "06:00", end: "20:00" });
    expect(sameBreak(sequentialDay)).toBe(true);
    expect(turnOfPerson(sequentialDay, "F3")?.label).toBe("Tarde");
    expect(missingPeople(sequentialDay)).toBe(1);
    expect(
      isCoverageIssue({ code: "turn_coverage", severity: "error", message: "" }),
    ).toBe(true);
    expect(
      isCoverageIssue({ code: "law", severity: "warning", message: "" }),
    ).toBe(false);
    // Sequential turns never sum their minimums at handoff; staggered halves do.
    const seqNeed = neededAt(sequentialDay);
    expect(seqNeed(8 * 60)).toBe(2);
    expect(seqNeed(13 * 60)).toBe(2);
    const staggered: ScheduleDay = {
      ...sequentialDay,
      turns: [
        {
          label: "Abertura",
          shift: { start: "08:00", end: "17:00", breakMinutes: 60 },
          minimum: 2,
          people: ["F1", "F2"],
        },
        {
          label: "Fechamento",
          shift: { start: "09:00", end: "18:00", breakMinutes: 60 },
          minimum: 2,
          people: ["F3", "F4"],
        },
      ],
    };
    const stagNeed = neededAt(staggered);
    expect(stagNeed(8 * 60 + 30)).toBe(2);
    expect(stagNeed(12 * 60)).toBe(4);
    expect(stagNeed(17 * 60 + 30)).toBe(2);
  });
});

describe("planCost (CLARA 2.15)", () => {
  it("estima custo mensal para contratação, folguista e caminhos sem contratação", () => {
    const brief: TeamBrief = {
      open: OPEN_SHOP,
      atOnce: [3, 3, 3, 3, 3, 3, 0],
      workDays: 5,
      breakMinutes: 60,
      surplus: "exact",
    };
    const plan = planTeam(brief, {
      members: ["Ana", "Bia", "Caio"].map((name, i) => ({
        id: `F${i + 1}`,
        name,
      })),
      startDate: MONDAY,
      rhythm: "rotating",
      everyWeeks: 1,
      sundayWeeks: 0,
    });
    expect(plan.status).toBe("short");
    const options = shortageOptions(plan, { maxWorkDays: 6, maxTeam: 30 });
    const costs: CostSettings = {
      defaultMonthlySalary: 2000,
      chargesPercent: 30,
      monthlyDivisor: 210,
      overtimePercent: 50,
      sundayHolidayPercent: 100,
      salaries: {},
    };
    expect(referenceSalary(costs)).toBe(2000);
    expect(
      referenceSalary({
        ...costs,
        defaultMonthlySalary: undefined,
        salaries: { F1: 1800, F2: 2200 },
      }),
    ).toBe(2000);

    const hire = options.find((option) => option.id === "hire");
    expect(hire).toBeDefined();
    const hireCost = optionCost(hire!, costs);
    expect(hireCost.share).toBeCloseTo(1.3 * hire!.added.length, 5);
    expect(hireCost.perMonth).toBeCloseTo(2600 * hire!.added.length, 1);

    const relief = options.find((option) => option.id === "relief");
    if (relief) {
      const reliefCost = optionCost(relief, costs);
      expect(reliefCost.share).toBeGreaterThan(0);
      expect(reliefCost.share).toBeLessThan(1.3);
      expect(reliefCost.perMonth).not.toBeNull();
    }

    const fewer = options.find((option) => option.id === "fewer");
    if (fewer) {
      expect(optionCost(fewer, costs)).toEqual({ share: 0, perMonth: 0 });
    }
    expect(
      optionCost(hire!, { ...costs, defaultMonthlySalary: undefined }).perMonth,
    ).toBeNull();
  });
});

describe("turnos em relatório, mapa do dia, hora extra e horasPanel", () => {
  // 5 people × 5 days = 25 person-days against 28 needed (2 turns × 2 × 7).
  const twoTurns = composedWorkspace(
    {
      open: OPEN_ALL,
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      surplus: "exact",
    },
    ["Ana", "Bia", "Caio", "Davi", "Eva"],
    { segment: "padaria" },
  );

  it("relatório em texto lista cada turno e usa regimeLabel sem 5X2", () => {
    const week = getWeek(twoTurns, MONDAY);
    expect(regimeLabel(week)).toBe("Até 5 dias de trabalho por pessoa");
    expect(regimeShortLabel(week)).toBe("Até 5 dias");
    const snapshot: WeekSnapshot = {
      ...week,
      companyName: twoTurns.settings.companyName,
    };
    const text = reportText(snapshot, 1);
    expect(text).toContain("Manhã");
    expect(text).toContain("Tarde");
    expect(text).toContain("Padaria Central");
  });

  it("dayMap lê a necessidade turno a turno e weekHoursSummary expõe teto", () => {
    const week = getWeek(twoTurns, MONDAY);
    const map = dayMap(week, week.days[0].date);
    expect(map.rows.length).toBeGreaterThan(0);
    expect(map.steps.some((step) => step.needed === 2)).toBe(true);
    const panel = weekHoursSummary(week);
    expect(panel.ceiling).toBe(true);
  });

  it("suggestOvertimeCover e planCoverCalls preservam o turno descoberto", () => {
    const week = getWeek(twoTurns, MONDAY);
    const shortDay = week.days.find((day) => missingPeople(day) > 0);
    expect(shortDay).toBeDefined();
    const cover = suggestOvertimeCover(twoTurns, MONDAY);
    expect(cover.suggestions.length).toBeGreaterThan(0);
    expect(cover.suggestions[0].turn).toBeDefined();
    const callPlan = planCoverCalls(twoTurns, MONDAY, 2);
    const allCalls = callPlan.weeks.flatMap((item) => item.calls);
    expect(allCalls.every((call) => call.turn !== undefined)).toBe(true);
  });

  it("firstName preserva números em nomes genéricos", () => {
    expect(firstName("Maria Silva")).toBe("Maria");
    expect(firstName("Pessoa 2")).toBe("Pessoa 2");
    expect(firstName("Folguista 1")).toBe("Folguista 1");
  });
});

describe("demandAnswer, answers, editorModel e scheduleDraft", () => {
  it("demandAnswer calcula necessidades por nível e gera perfil", () => {
    const base = withPeople(emptyAnswer([0, 0, 0, 0, 1, 1, 0]), "normal", 3);
    expect(needOfAnswer(base, OPEN_SHOP)).toEqual([3, 3, 3, 3, 4, 4, 0]);
    const tapped = tapDay(base, 0);
    expect(tapped.levels[0]).not.toBe(base.levels[0]);
    const rebuilt = answerFromNeed([2, 3, 3, 3, 4, 4, 0], OPEN_SHOP);
    expect(needOfAnswer(rebuilt, OPEN_SHOP)).toEqual([2, 3, 3, 3, 4, 4, 0]);
    const profile = profileOfAnswer(
      base,
      {
        open: OPEN_SHOP,
        atOnce: needOfAnswer(base, OPEN_SHOP),
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      { monthParts: [0, 0, 0], months: Array(12).fill(0), holidayEves: false },
      "2027-01-01T12:00:00.000Z",
    );
    expect(profile.normalPeople).toBe(3);
    expect(profile.busyPeople).toBe(4);
    // 1–5 demand scale maps smoothly to 5 distinct headcounts and syncs levels.
    const five = setAllScales(base, [1, 2, 3, 4, 5, 3, 3]);
    expect(scaleOfAnswer(five)).toEqual([1, 2, 3, 4, 5, 3, 3]);
    expect(needOfAnswer(five, OPEN_SHOP)).toEqual([1, 2, 3, 4, 5, 3, 0]);
    const single = setDayScale(five, 0, 5);
    expect(single.levels[0]).toBe(1);
    expect(needOfAnswer(single, OPEN_SHOP)[0]).toBe(5);
    const fiveBack = answerFromNeed([1, 2, 3, 4, 5, 3, 0], OPEN_SHOP);
    expect(fiveBack.byDay).toBeUndefined();
    expect(needOfAnswer(fiveBack, OPEN_SHOP)).toEqual([1, 2, 3, 4, 5, 3, 0]);
  });

  it("answers valida entradas, move troca de turno e aplica propostas", () => {
    const answers = startingAnswers(segmentOf("padaria"));
    expect(problemIn("need", answers, MONDAY)?.field).toBe("setup-need");
    const withNeed = withProposal(answers, {
      need: [2, 2, 2, 2, 3, 3, 2],
      rhythm: "hybrid",
      everyWeeks: 3,
      why: "Teste",
    });
    expect(withNeed.rhythm).toBe("hybrid");
    expect(withNeed.everyWeeks).toBe(3);
    expect(briefOf(withNeed).atOnce[4]).toBe(3);
    const moved = moveTurnChange({ open: OPEN_ALL, split: 2 }, 0, "12:00");
    expect(moved).toHaveLength(2);
    expect(moved[0].end).toBe("12:00");
    expect(moved[1].start).toBe("12:00");
    expect(freeName([{ name: "Folguista" }], "Folguista")).toBe("Folguista 2");
  });

  it("editorModel resume mudanças e salva sem reescrever publicações", () => {
    const data = composedWorkspace(
      {
        open: OPEN_SHOP,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi"],
    );
    expect(weekUntouched(data, MONDAY)).toBe(true);
    expect(savedPlanOf(data, data.modelVersions[0])).not.toBeNull();
    const start = changeStart(data, "2027-01-04");
    expect(start.earliest).toBe("2027-01-04");
    const before = savedAnswers(data, MONDAY);
    expect(needText(before)).toContain("2 pessoas");
    const edited = withProposal(before, {
      need: [2, 2, 2, 2, 3, 2, 0],
      why: "Sexta mais cheia",
    });
    expect(changesBetween(before, edited, "2027-01-11").length).toBeGreaterThan(
      0,
    );
    const saved = applyAnswers(data, before, edited, "2027-01-11");
    expect(saved.modelVersions).toHaveLength(2);
    expect(saved.modelVersions[1].brief?.atOnce[4]).toBe(3);
  });
});

describe("holidayAnswers, setHolidayPolicy, setupDraft e segments", () => {
  it("holidayAnswers decide todos, opcionais, uma data e adiciona feriado", () => {
    const farm = startingHolidays(segmentOf("rural"));
    expect(farm.policy.mode).toBe("open");
    const closed = decideAll(farm, "closed");
    expect(closed.policy.mode).toBe("closed");
    const optClosed = decideOptional(closed, "closed");
    expect(optClosed.policy.optional).toBe("closed");
    const upcoming = nextHolidays(closed, "2027-01-01");
    expect(upcoming.length).toBeGreaterThan(0);
    const toggled = decideHoliday(closed, upcoming[0], "open");
    expect(operationOf(upcoming[0], toggled.policy)).toBe("open");
    const extra = newHoliday("Aniversário da Cidade", "2027-11-09", "closed");
    expect(extra.operation).toBe("closed");
  });

  it("setHolidayPolicy atualiza regra geral, grava auditoria e preserva publicações", () => {
    const data = composedWorkspace(
      {
        open: OPEN_SHOP,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio"],
    );
    const published = publishWeek(data, MONDAY);
    const opened = setHolidayPolicy(published, {
      mode: "open",
      optional: "open",
    });
    expect(opened.settings.holidayPolicy?.mode).toBe("open");
    expect(opened.audit.at(-1)?.type).toBe("holiday");
    expect(getWeek(opened, MONDAY)).toEqual(getWeek(published, MONDAY));
    const natal = getHolidays(opened, 2027).find(
      (h) => h.date === "2027-12-25",
    )!;
    expect(natal.operation).toBe("open");
    const withExcept = setHolidayPolicy(
      opened,
      policyWith(opened.settings.holidayPolicy!, natal, "closed"),
      { clearTitle: natal.title },
    );
    const natalAfter = getHolidays(withExcept, 2027).find(
      (h) => h.date === "2027-12-25",
    )!;
    expect(natalAfter.operation).toBe("closed");
  });

  it("setupDraft reaproveita TeamStarter e respeita campos já alterados", () => {
    const draft = startingDraft({
      companyName: "Padaria",
      segment: "padaria",
      open: OPEN_ALL,
      breakMinutes: 60,
      workDays: 5,
      sixDays: false,
      holidayScope: "national",
      holidayPolicy: { mode: "open", optional: "open", updatedAt: "" },
    });
    expect(draft.changed.hours).toBe(true);
    const switched = withSegment(draft, "loterica");
    expect(switched.answers.open).toEqual(OPEN_ALL);
    const plan = planTeam(
      {
        open: OPEN_SHOP,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      {
        members: [
          { id: "F1", name: "Ana" },
          { id: "F2", name: "Bia" },
          { id: "F3", name: "Caio" },
        ],
        startDate: MONDAY,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    const input = setupInputOf(
      {
        ...draft,
        answers: {
          ...draft.answers,
          people: [
            { id: "F1", name: "Ana" },
            { id: "F2", name: "Bia" },
            { id: "F3", name: "Caio" },
          ],
        },
      },
      plan,
    );
    expect(input.holidayPolicy?.mode).toBe("open");
  });

  it("todos os segmentos têm horários e política de feriados válidos", () => {
    expect(SEGMENTS.length).toBeGreaterThanOrEqual(10);
    for (const seg of SEGMENTS) {
      expect(seg.hours).toHaveLength(7);
      expect(seg.hours.some(Boolean)).toBe(true);
      expect(["open", "closed"]).toContain(seg.onHolidays);
    }
  });
});

describe("staffingStudy, lawAdaptation, profileFit e recommendations (2.15)", () => {
  const data = composedWorkspace(
    {
      open: OPEN_SHOP,
      atOnce: [2, 2, 2, 2, 2, 2, 0],
      workDays: 5,
      breakMinutes: 60,
      surplus: "exact",
    },
    ["Ana", "Bia", "Caio"],
    { segment: "padaria" },
  );

  it("staffingStudy lê horários da escala, gera ideias e devolve necessidade do movimento", () => {
    const study = studyFromSchedule(data, MONDAY);
    expect(sameStudyHours(study, study)).toBe(true);
    expect(study.days[6].periods).toHaveLength(0);
    expect(study.days[0].periods[0]).toMatchObject({
      start: "08:00",
      end: "18:00",
      posts: 2,
    });
    const back = answersFromStudy(study);
    expect(back?.need[0]).toBe(2);
    expect(back?.open[6]).toBeNull();
    const ideas = studyIdeas(study, (d) => `dia ${d}`);
    expect(ideas.length).toBeGreaterThan(0);
    expect(usualNetHours(data.modelVersions[0])).toBe(9);
    expect(sectorOf("padaria")).toBe("food");
    expect(sectorOf(undefined)).toBeUndefined();
    const need = needFromMovement(
      [
        {
          weekday: 0,
          open: true,
          samples: 5,
          mean: 100,
          quantile: 110,
          recommendedStaff: 4,
          confidence: "initial",
          min: 90,
          max: 110,
        },
      ],
      data.modelVersions[0],
    );
    expect(need[0]).toBe(4);
  });

  it("lawAdaptation recompõe escala composta sob a EC 141 sem usar changeModel", () => {
    const sixDaysData = composedWorkspace(
      {
        open: OPEN_SHOP,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 6,
        breakMinutes: 60,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio"],
      { startDate: "2026-12-21", sixDays: false },
    );
    const adaptation = lawAdaptation(sixDaysData, "2027-01-04");
    expect(adaptation.composed).toBe(true);
    expect(adaptation.fits).toBe(false);
    expect(adaptation.plan?.composedSchedule).toBeDefined();
    expect(adaptation.plan?.workDays).toBe(5);
    const applied = applyLawPlan(sixDaysData, adaptation, { limits: true });
    expect(applied.modelVersions.at(-1)?.brief?.workDays).toBe(5);
    expect(applied.audit.at(-1)?.type).toBe("law_adaptation");
  });

  it("profileFit e weekNeeds leem escala composta sem quebrar plan.table", () => {
    const withProfile: AppData = {
      ...data,
      settings: {
        ...data.settings,
        demandProfile: {
          weekdays: [0, 0, 0, 0, 1, 1, 0],
          monthParts: [1, 0, 0],
          months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
          holidayEves: true,
          calmPeople: 1,
          normalPeople: 2,
          busyPeople: 3,
          updatedAt: "2027-01-01T12:00:00.000Z",
        },
      },
    };
    const fitInput = fitInputFor(withProfile, "2027-01-04");
    expect(fitInput?.composed).toBe(true);
    const analysis = analyzeFit(fitInput!);
    expect(analysis.rebalance).toBeNull();
    expect(analysis.needByWeekday[0]).toBe(2);
    expect(analysis.advice.hire).not.toBeNull();
    const needs = weekNeeds(
      getWeek(withProfile, MONDAY),
      withProfile.settings.demandProfile!,
      new Set(),
    );
    // Beginning of month (+1 seasonal) raises base 2 -> 3.
    expect(needs[0].need).toBe(3);
  });

  it("recommendations aponta para Montar escala quando falta gente recorrente na escala composta", () => {
    const shortData = composedWorkspace(
      {
        open: OPEN_SHOP,
        atOnce: [3, 3, 3, 3, 3, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio"],
    );
    const recs = recommendationsFor(shortData, MONDAY);
    const coverage = recs.find((item) => item.kind === "coverage");
    expect(coverage).toBeDefined();
    expect(coverage?.action).toEqual({
      label: "Ver a melhor saída",
      target: { kind: "schedule", focus: "result" },
    });
  });

  it("shortageOptions sugere entradas alternadas quando 2 turnos curtos (10h30) dobram a equipe", () => {
    const open = [
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "07:30", end: "18:00" },
      { start: "05:00", end: "16:00" },
    ];
    const briefTwo: TeamBrief = {
      open,
      atOnce: [4, 2, 4, 3, 3, 3, 3],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      surplus: "exact",
    };
    const briefStaggered: TeamBrief = { ...briefTwo, split: "staggered" };
    const ctx = {
      startDate: MONDAY,
      rhythm: "rotating" as const,
      everyWeeks: 1,
      sundayWeeks: 3,
    };
    const idealTwo = idealTeam(briefTwo, ctx);
    const idealStaggered = idealTeam(briefStaggered, ctx);
    expect(idealTwo?.people).toBe(9);
    expect(idealStaggered?.people).toBe(5);
    expect(idealStaggered?.withRelief).toEqual({ people: 4, reliefDays: 2 });

    const members = ["Ana", "Bia", "Caio", "Davi", "Eva"].map((name, i) => ({
      id: `F${i + 1}`,
      name,
    }));
    const shortPlan = planTeam(briefTwo, { ...ctx, members });
    expect(shortPlan.status).toBe("short");
    const opts = shortageOptions(shortPlan, { maxWorkDays: 5, maxTeam: 30 });
    const staggeredOpt = opts.find((opt) => opt.id === "staggered");
    expect(staggeredOpt).toBeDefined();
    expect(staggeredOpt?.missingPerWeek).toBe(0);
  });

  it("almoço individual por pessoa é preservado no cadastro e no Montar escala", () => {
    const base = composedWorkspace(
      {
        open: OPEN_SHOP,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio"],
    );
    const before = savedAnswers(base, MONDAY);
    const edited = {
      ...before,
      people: before.people.map((person, index) =>
        index === 0 ? { ...person, lunch: { start: "11:30", minutes: 120 } } : person,
      ),
    };
    expect(changesBetween(before, edited, "2027-01-11").some((c) => c.after.includes("almoço 2 h"))).toBe(true);
    const saved = applyAnswers(base, before, edited, "2027-01-11");
    expect(saved.settings.personRoutines).toContainEqual({
      employeeId: before.people[0].id,
      effectiveFrom: "2027-01-11",
      lunch: { start: "11:30", minutes: 120 },
    });
    const reloaded = savedAnswers(saved, "2027-01-11");
    expect(reloaded.people[0].lunch).toEqual({ start: "11:30", minutes: 120 });
  });

  it("trocar o número normal em demandAnswer desloca os demais níveis sem achatar cheio/calmo", () => {
    let d = emptyAnswer([0, -1, 0, 0, 0, 1, 1]);
    d = withPeople(d, "normal", 2);
    expect([d.calm, d.normal, d.busy, d.peak]).toEqual([1, 2, 3, 4]);
    d = withPeople(d, "normal", 4);
    expect([d.calm, d.normal, d.busy, d.peak]).toEqual([3, 4, 5, 6]);
    d = withPeople(d, "normal", 2);
    expect([d.calm, d.normal, d.busy, d.peak]).toEqual([1, 2, 3, 4]);
  });

  it("shortageOptions aumenta dias do folguista existente em vez de contratar um segundo", () => {
    const open = [
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "05:00", end: "15:30" },
      { start: "07:30", end: "18:00" },
      { start: "05:00", end: "16:00" },
    ];
    const brief: TeamBrief = {
      open,
      atOnce: [4, 2, 4, 3, 3, 3, 3],
      workDays: 5,
      breakMinutes: 60,
      split: "staggered",
      surplus: "exact",
      people: { F5: { relief: true, workDays: 1 } },
    };
    const members = ["Ana", "Bia", "Caio", "Davi", "Folguista"].map((name, i) => ({
      id: `F${i + 1}`,
      name,
    }));
    const plan = planTeam(brief, {
      members,
      startDate: MONDAY,
      rhythm: "rotating",
      everyWeeks: 1,
      sundayWeeks: 3,
    });
    expect(plan.status).toBe("short");
    const opts = shortageOptions(plan, { maxWorkDays: 5, maxTeam: 30 });
    const reliefOpt = opts.find((o) => o.id === "relief");
    expect(reliefOpt).toBeDefined();
    expect(reliefOpt?.added).toEqual([]);
    expect(reliefOpt?.reliefDays).toBe(2);
    expect(reliefOpt?.missingPerWeek).toBe(0);
  });

  it("segmentos que cabem em 1 turno (ex.: Restaurante 11h) começam no horário único sem dobrar a equipe", () => {
    const rest = startingAnswers(segmentOf("restaurante"));
    expect(rest.split).toBe(1);
    const padaria = startingAnswers(segmentOf("padaria"));
    expect(padaria.split).toBeUndefined();
  });

  it("auditoria 1: entradas escalonadas cobrem o dia inteiro quando um dia calmo pede só 1 pessoa", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "05:00",
      end: "15:30",
    }));
    const div = divideDay(
      {
        open,
        atOnce: [3, 1, 3, 3, 3, 3, 3],
        workDays: 5,
        breakMinutes: 60,
        split: "staggered",
        surplus: "exact",
      },
      42 * 60,
    );
    expect(div.commonDays).toContain(1);
    expect(div.turns[0].shifts[1]).toMatchObject({
      start: "05:00",
      end: "15:30",
    });
    expect(div.turns[1].shifts[1]).toBeNull();
  });

  it("auditoria 2 & 3: almoço individual curto (30 min) respeita 42 h no compositor e horário inválido é bloqueado", () => {
    const open = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "17:00" } : null,
    );
    const draft = startingDraft();
    draft.companyName = "Teste Almoço 30m";
    draft.startDate = MONDAY;
    const people = ["Ana", "Bia", "Caio", "Davi"].map((name, i) => ({
      id: `F${i + 1}`,
      name,
      ...(i === 0 ? { lunch: { start: "12:00", minutes: 30 } } : {}),
    }));
    const demand = withPeople(draft.answers.demand, "normal", 3);
    const ans = {
      ...draft.answers,
      open,
      breakMinutes: 60,
      split: 1 as const,
      people,
      demand,
    };
    const plan = planTeam(briefOf(ans), {
      members: people.map((p) => ({
        id: p.id,
        name: p.name,
        ...(p.lunch ? { lunch: p.lunch } : {}),
      })),
      startDate: MONDAY,
      rhythm: "rotating",
      everyWeeks: 1,
      sundayWeeks: 0,
    });
    const ws = createWorkspace(setupInputOf({ ...draft, answers: ans }, plan));
    for (let w = 0; w < 6; w++) {
      const m = new Date(Date.parse(MONDAY + "T12:00:00Z") + w * 7 * 86400000)
        .toISOString()
        .slice(0, 10);
      expect(legalWeekCheck(getWeek(ws, m), ws.settings).overHours).toEqual([]);
    }
    const invalid = {
      ...ans,
      people: people.map((p, i) =>
        i === 0 ? { ...p, lunch: { start: "07:00", minutes: 60 } } : p,
      ),
    };
    expect(problemIn("team", invalid, MONDAY)?.message).toContain("almoço");
  });

  it("auditoria 4: entradas escalonadas em jornadas de 25 h e 20 h mantêm 5 dias por pessoa e rejeitam buraco no meio do dia", () => {
    const cases = [
      { weeklyHours: 25, end: "18:30" },
      { weeklyHours: 20, end: "16:00" },
    ] as const;
    for (const { weeklyHours, end } of cases) {
      const open = Array.from({ length: 7 }, () => ({ start: "08:00", end }));
      const ideal = idealTeam(
        {
          open,
          atOnce: [2, 2, 2, 2, 2, 2, 2],
          workDays: 5,
          breakMinutes: 60,
          split: "staggered",
          surplus: "exact",
        },
        {
          startDate: MONDAY,
          weeklyHours,
          rhythm: "rotating",
          everyWeeks: 1,
          sundayWeeks: 3,
        },
      );
      expect(ideal?.daysPerPerson).toBe(5);
    }
    const gappedOpen = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "18:30",
    }));
    expect(() =>
      idealTeam(
        {
          open: gappedOpen,
          atOnce: [2, 2, 2, 2, 2, 2, 2],
          workDays: 5,
          breakMinutes: 60,
          split: "staggered",
          surplus: "exact",
        },
        {
          startDate: MONDAY,
          weeklyHours: 20,
          rhythm: "rotating",
          everyWeeks: 1,
          sundayWeeks: 3,
        },
      ),
    ).toThrow(/sem ninguém no meio do dia/i);
  });

  it("auditoria 5, 6 & 7: almoço seguro não recria versão, escala 1–5 persiste intacta e sobra 0 não oferece reforço falso", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "05:00",
      end: "15:30",
    }));
    const draft = startingDraft();
    draft.companyName = "Padaria Completa";
    draft.startDate = MONDAY;
    let d = withPeople(draft.answers.demand, "normal", 3);
    d = setDayScale(d, 0, 1);
    d = setDayScale(d, 5, 5);
    d = setDayScale(d, 6, 5);
    const people = ["Ana", "Bia", "Caio", "Davi", "Folguista"].map(
      (name, i) => ({
        id: `F${i + 1}`,
        name,
        ...(i === 4 ? { rule: { relief: true, workDays: 2 } } : {}),
      }),
    );
    const ans = {
      ...draft.answers,
      open,
      breakMinutes: 60,
      split: "staggered" as const,
      people,
      demand: d,
    };
    const plan = planTeam(briefOf(ans), {
      members: people.map((p) => ({ id: p.id, name: p.name })),
      startDate: MONDAY,
      rhythm: "rotating",
      everyWeeks: 1,
      sundayWeeks: 3,
    });
    const ws = createWorkspace(setupInputOf({ ...draft, answers: ans }, plan));
    // Item 6: 1-5 scale round-trips without collapsing 1 & 5 to 2 & 4
    const reloaded = savedAnswers(ws, MONDAY);
    expect(scaleOfAnswer(reloaded.demand)).toEqual([1, 3, 3, 3, 3, 5, 5]);
    // Item 5: safe lunch-only edit on start Monday keeps the same ModelVersion & writes audit
    const lunchEdited = {
      ...reloaded,
      people: reloaded.people.map((p, i) =>
        i === 0 ? { ...p, lunch: { start: "10:00", minutes: 120 } } : p,
      ),
    };
    const saved = applyAnswers(ws, reloaded, lunchEdited, MONDAY, MONDAY);
    expect(saved.modelVersions).toHaveLength(ws.modelVersions.length);
    expect(saved.settings.personRoutines?.at(-1)?.lunch).toEqual({
      start: "10:00",
      minutes: 120,
    });
    expect(saved.audit.at(-1)?.type).toBe("person_routine");
    // Item 7: exact 22/22 coverage (4x5 + 2 relief = 0 spare) offers no fake surplus options
    const exactPlan = planTeam(
      {
        open,
        atOnce: [4, 2, 4, 3, 3, 3, 3],
        workDays: 5,
        breakMinutes: 60,
        split: "staggered",
        surplus: "exact",
        people: { F5: { relief: true, workDays: 2 } },
      },
      {
        members: people.map((p) => ({ id: p.id, name: p.name })),
        startDate: MONDAY,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 3,
      },
    );
    expect(surplusOptions(exactPlan).map((o) => o.id)).toEqual(["exact"]);
  });

  it("GAIA Crítico: cobre teto de 10h em staggered, sem turno morto, almoço 24h, escala 1&5 e half-days", () => {
    // 1. staggeredPresence never exceeds 10 h net even on 4×3 / 42 h
    const open12 = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "20:00",
    }));
    const div4 = divideDay(
      {
        open: open12,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 4,
        breakMinutes: 60,
        split: "staggered",
        surplus: "exact",
      },
      42 * 60,
    );
    expect(
      div4.turns.every((t) =>
        t.shifts.every((s) => !s || s.breakMinutes >= 60),
      ),
    ).toBe(true);
    // 08:00-19:00 with 1h break = 10h net (600 min), never 10h30
    expect(div4.turns[0].shifts[0]).toMatchObject({
      start: "08:00",
      end: "19:00",
      breakMinutes: 60,
    });

    // 2. All-1-person staggered collapses to single turn (no dead all-null turn)
    const open10 = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "18:00",
    }));
    const divAll1 = divideDay(
      {
        open: open10,
        atOnce: [1, 1, 1, 1, 1, 1, 1],
        workDays: 5,
        breakMinutes: 60,
        split: "staggered",
        surplus: "exact",
      },
      42 * 60,
    );
    expect(divAll1.turns).toHaveLength(1);

    // 3. Unpinned worker on 24h with 12:00 lunch is valid (fits 08:00-16:00 turn)
    const open24 = Array.from({ length: 7 }, () => ({
      start: "00:00",
      end: "00:00",
    }));
    const ans24 = {
      ...startingAnswers(),
      open: open24,
      split: undefined,
      people: [
        { id: "F1", name: "Ana", lunch: { start: "12:00", minutes: 60 } },
        { id: "F2", name: "Bia" },
      ],
    };
    expect(problemIn("team", ans24, MONDAY)).toBeNull();

    // 4. answerFromNeed restores sparse 1&5 and all-5 scales losslessly
    const restored15 = answerFromNeed(
      [1, 1, 1, 1, 1, 2, 2],
      open10,
      [-1, -1, -1, -1, -1, 1, 1],
      [1, 1, 1, 1, 1, 5, 5],
    );
    expect(scaleOfAnswer(restored15)).toEqual([1, 1, 1, 1, 1, 5, 5]);
    const restoredAll5 = answerFromNeed(
      [3, 3, 3, 3, 3, 3, 3],
      open10,
      [1, 1, 1, 1, 1, 1, 1],
      [5, 5, 5, 5, 5, 5, 5],
    );
    expect(scaleOfAnswer(restoredAll5)).toEqual([5, 5, 5, 5, 5, 5, 5]);

    // 5. surplusOptions keeps half-days available when hours-bound on 1 shift
    const openShop6 = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "18:00" } : null,
    );
    const hoursBoundPlan = planTeam(
      {
        open: openShop6,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      {
        members: ["Ana", "Bia", "Caio"].map((name, i) => ({
          id: `F${i + 1}`,
          name,
        })),
        startDate: MONDAY,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    expect(surplusOptions(hoursBoundPlan).map((o) => o.id)).toContain(
      "half-days",
    );
  });
});
