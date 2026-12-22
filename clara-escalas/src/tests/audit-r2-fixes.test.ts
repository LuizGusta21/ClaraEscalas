import { describe, expect, it } from "vitest";
import {
  addDays,
  applyDayOff,
  applyShiftChange,
  applySwap,
  authorizeWeek,
  changeModel,
  compensationUnsafe,
  costSettings,
  diagnoseCapacity,
  getLiveWeek,
  modelForWeek,
  previewDayOff,
  previewExtraDuties,
  previewShiftChange,
  previewSwap,
  publishWeek,
  saveHoliday,
  startRevision,
  updateSettings,
  weekOvertime,
  type AppData,
  type OpenHours,
  type RestRhythm,
  type SurplusChoice,
  type TeamBrief,
} from "../domain";
import { analyzeSchedule } from "../domain/analytics";
import { coverageCaseFor } from "../domain/coveragePlan";
import { dayMap, shiftSpans } from "../domain/dayMap";
import { holidayExceptionKey, policyWith } from "../domain/holidays";
import { idleHoursBeforeHiring } from "../domain/hoursPanel";
import { divisorFor } from "../domain/laborLaw";
import { applyLawPlan, lawAdaptation } from "../domain/lawAdaptation";
import { companyGaps, teamOverview } from "../domain/overview";
import { setPersonRoutine } from "../domain/personRoutines";
import { ruleOfPlan } from "../domain/planShape";
import { fitInputFor } from "../domain/profileInsights";
import { saveSchedule } from "../domain/ruleChanges";
import { createWorkspace } from "../domain/setup";
import { planStaffing } from "../domain/staffing";
import { setStandingShift } from "../domain/standingShifts";
import { planTeam } from "../domain/teamPlan";
import { createBackup, parseBackup, validateData } from "../data/schema";
import { reportText } from "../features/report/reportText";
import {
  applyAnswers,
  savedAnswers,
} from "../features/schedule/editorModel";
import {
  decideAll,
  decideHoliday,
  decideOptional,
  startingHolidays,
} from "../features/schedule/holidayAnswers";
import { setupInputOf, startingDraft } from "../features/onboarding/setupDraft";
import { briefOf, signupContext } from "../features/schedule/answers";

const BASE_MONDAY = "2026-12-21";
const TODAY = "2026-12-18";

function makeComposedWorkspace(
  names: string[],
  brief: TeamBrief,
  opts: {
    startDate?: string;
    rhythm?: RestRhythm;
    everyWeeks?: number;
    weekendDays?: number[];
    weeklyHours?: number;
    memberLimits?: (number | undefined)[];
    sundayWeeks?: number;
    monthlySalary?: number;
  } = {},
): AppData {
  const startDate = opts.startDate ?? BASE_MONDAY;
  const members = names.map((name, i) => ({
    id: `F${i + 1}`,
    name,
    ...(opts.memberLimits?.[i] !== undefined
      ? { maxWeeklyHours: opts.memberLimits[i] }
      : {}),
  }));
  const plan = planTeam(brief, {
    members,
    startDate,
    ...(opts.weeklyHours !== undefined ? { weeklyHours: opts.weeklyHours } : {}),
    rhythm: opts.rhythm ?? "rotating",
    everyWeeks: opts.everyWeeks ?? 1,
    ...(opts.weekendDays ? { weekendDays: opts.weekendDays } : {}),
    sundayWeeks: opts.sundayWeeks ?? 3,
  });
  const rule = ruleOfPlan(plan, startDate);
  return createWorkspace({
    companyName: "Unidade Teste R2",
    names,
    mode: rule.mode,
    startDate,
    slotEmployees: names.map((_, i) => i),
    weekdayShift: rule.dayShifts![0],
    saturdayShift: rule.dayShifts![5],
    dayShifts: rule.dayShifts,
    coverage: rule.coverage,
    contractWeeklyHours: opts.weeklyHours ?? 42,
    employeeWeeklyHours: opts.memberLimits,
    holidayScope: "national",
    sundayRestWeeks: opts.sundayWeeks ?? 3,
    ...(opts.monthlySalary !== undefined
      ? { monthlySalary: opts.monthlySalary }
      : {}),
    rule,
    holidayPolicy: { mode: "open", optional: "open" },
  });
}

describe("Auditoria Rodada 2 — Correções P0, P1 e P2", () => {
  it("R2-P0-1: compositor garante >= 11 h de interjornada com repeat > 1 e sábado curto (commonDay)", () => {
    // 1) 2 turnos noturnos com everyWeeks = 2 e 4 (autotransição block -> block)
    const overnightBrief: TeamBrief = {
      open: Array(7).fill({ start: "10:00", end: "02:00" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 4,
      breakMinutes: 60,
      split: 2,
      surplus: "exact",
    };
    for (const everyWeeks of [2, 4] as const) {
      const ws = makeComposedWorkspace(
        Array.from({ length: 10 }, (_, i) => `P${i + 1}`),
        overnightBrief,
        { rhythm: "rotating", everyWeeks, weeklyHours: 40 },
      );
      for (let w = 0; w < 8; w++) {
        const week = getLiveWeek(ws, addDays(BASE_MONDAY, w * 7));
        const clashes = week.issues.filter((i) => i.code === "rest_interval");
        expect(clashes).toEqual([]);
      }
    }

    // 2) 2 turnos Seg-Sex (06-22) + sábado curto comum (08-13) em exact e reinforce
    for (const surplus of ["exact", "reinforce"] as const) {
      const shortSatBrief: TeamBrief = {
        open: [
          ...Array(5).fill({ start: "06:00", end: "22:00" }),
          { start: "08:00", end: "13:00" },
          null,
        ],
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        surplus,
      };
      const ws = makeComposedWorkspace(
        ["Ana", "Bruno", "Carla", "Davi", "Eva", "Fabio"],
        shortSatBrief,
        { rhythm: "rotating", everyWeeks: 1, sundayWeeks: 0 },
      );
      for (let w = 0; w < 4; w++) {
        const week = getLiveWeek(ws, addDays(BASE_MONDAY, w * 7));
        const clashes = week.issues.filter((i) => i.code === "rest_interval");
        expect(clashes).toEqual([]);
      }
    }
  });

  it("R2-P0-2: updateSettings(weeklyLimits) sincroniza version.weeklyLimits e todos os leitores respeitam limites versionados", () => {
    const brief: TeamBrief = {
      open: Array(7).fill({ start: "08:00", end: "17:00" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      surplus: "exact",
    };
    const base = makeComposedWorkspace(["Ana", "Bruno", "Carla", "Davi"], brief, {
      weeklyHours: 42,
    });
    const anaId = base.employees[0].id;
    const futureMonday = addDays(BASE_MONDAY, 14);
    const v1 = modelForWeek(base, BASE_MONDAY);
    const scheduled = saveSchedule(
      base,
      {
        brief: v1.brief!,
        rhythm: v1.restPlan!.rhythm,
        everyWeeks: v1.restPlan!.everyWeeks,
        people: base.employees.map((e, idx) => ({
          id: e.id,
          name: e.name,
          ...(idx === 0 ? { maxWeeklyHours: 24 } : {}),
        })),
        effectiveFrom: futureMonday,
      },
      TODAY,
    );

    // Todos os leitores respeitam 24h na semana futura e mantêm 42h na semana atual
    expect(getLiveWeek(scheduled, BASE_MONDAY).weeklyLimits?.[anaId]).toBe(42);
    expect(getLiveWeek(scheduled, futureMonday).weeklyLimits?.[anaId]).toBe(24);
    expect(
      diagnoseCapacity(scheduled, futureMonday).structuralOvertime.find(
        (p) => p.employeeId === anaId,
      )?.limitMinutes,
    ).toBe(24 * 60);
    expect(
      coverageCaseFor(scheduled, futureMonday).people.find(
        (p) => p.id === anaId,
      )?.weeklyLimitMinutes,
    ).toBe(24 * 60);
    const withProfile: AppData = {
      ...scheduled,
      settings: {
        ...scheduled.settings,
        demandProfile: {
          weekdays: [0, 0, 0, 0, 0, 0, 0],
          monthParts: [0, 0, 0],
          months: Array<0>(12).fill(0),
          holidayEves: false,
          calmPeople: 2,
          normalPeople: 2,
          busyPeople: 2,
          updatedAt: "2026-12-18T12:00:00.000Z",
        },
      },
    };
    expect(
      fitInputFor(withProfile, TODAY)?.people.find((p) => p.id === anaId)
        ?.weeklyLimitMinutes,
    ).toBe(24 * 60);

    // updateSettings(weeklyLimits) atualiza a versão ativa/futura sem ser ignorado
    const updated = updateSettings(scheduled, {}, undefined, { [anaId]: 30 });
    expect(getLiveWeek(updated, futureMonday).weeklyLimits?.[anaId]).toBe(30);
    expect(updated.employees.find((e) => e.id === anaId)?.maxWeeklyHours).toBe(
      30,
    );
  });

  it("R2-P0-3: contractWeeklyHours versionado evita hora extra retroativa em applyLawPlan e applyAnswers (virada dez/2027)", () => {
    const brief: TeamBrief = {
      open: Array(7).fill({ start: "08:00", end: "17:24" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      surplus: "exact",
    };
    const ws = makeComposedWorkspace(["Ana", "Bruno", "Carla"], brief, {
      startDate: "2026-12-21",
      weeklyHours: 42,
    });
    const dec2027 = "2027-12-20";

    // 1) applyLawPlan para 2027-12-20 (40h) mantém dez/2026 com 42h (0 hora extra falsa!)
    const adapt = lawAdaptation(ws, dec2027);
    expect(adapt.fits).toBe(false);
    const applied = applyLawPlan(ws, adapt, { limits: true });
    validateData(applied);
    const w2026 = getLiveWeek(applied, "2026-12-28");
    const ot2026 = Object.values(
      weekOvertime(w2026, applied.settings, applied.events),
    ).reduce((sum, p) => sum + p.overtimeMinutes, 0);
    expect(ot2026).toBe(0);
    expect(w2026.issues.filter((i) => i.code === "contract_hours")).toEqual([]);
    expect(getLiveWeek(applied, dec2027).weeklyLimits?.F1).toBe(40);
    expect(costSettings(applied.settings).monthlyDivisor).toBe(200);

    // 2) applyAnswers mudando apenas a data de vigência para 2027-12-20 cria nova versão de 40h
    const saved = savedAnswers(ws, "2026-12-21");
    const edited = applyAnswers(ws, saved, saved, dec2027, TODAY);
    validateData(edited);
    expect(edited.modelVersions.length).toBe(2);
    expect(getLiveWeek(edited, "2026-12-28").weeklyLimits?.F1).toBe(42);
    expect(getLiveWeek(edited, dec2027).weeklyLimits?.F1).toBe(40);
    const otEdited2026 = Object.values(
      weekOvertime(
        getLiveWeek(edited, "2026-12-28"),
        edited.settings,
        edited.events,
      ),
    ).reduce((sum, p) => sum + p.overtimeMinutes, 0);
    expect(otEdited2026).toBe(0);
  });

  it("R2-P0-4 e R2-P1-11: planTeam valida buraco escalonado com teamMinutes e sanitiza everyWeeks inválido em rotating", () => {
    const gappedStaggered: TeamBrief = {
      open: [...Array(6).fill({ start: "08:00", end: "20:00" }), null],
      atOnce: [2, 2, 2, 2, 2, 2, 0],
      workDays: 5,
      breakMinutes: 60,
      split: "staggered",
      surplus: "exact",
    };
    expect(() =>
      planTeam(gappedStaggered, {
        members: [
          { id: "F1", name: "Ana" },
          { id: "F2", name: "Bruno" },
          { id: "F3", name: "Carla" },
        ],
        startDate: BASE_MONDAY,
        weeklyHours: 25,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      }),
    ).toThrow(/sem ninguém no meio do dia/i);

    // everyWeeks=3 em rotating sanitiza para 2 e gera RestPlan válido
    const validBrief: TeamBrief = {
      open: Array(7).fill({ start: "08:00", end: "17:00" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      surplus: "exact",
    };
    const plan = planTeam(validBrief, {
      members: [
        { id: "F1", name: "Ana" },
        { id: "F2", name: "Bruno" },
        { id: "F3", name: "Carla" },
      ],
      startDate: BASE_MONDAY,
      weeklyHours: 42,
      rhythm: "rotating",
      everyWeeks: 3,
      sundayWeeks: 3,
    });
    expect(plan.restPlan.everyWeeks).toBe(2);
  });

  it("R2-P0-5: turno zerado bloqueia publicação até autorização explícita e shift invalida autorização", () => {
    const brief: TeamBrief = {
      open: Array(7).fill({ start: "06:00", end: "22:00" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      surplus: "exact",
    };
    let ws = makeComposedWorkspace(
      ["Ana", "Bruno", "Carla", "Davi", "Eva", "Fabio"],
      brief,
    );
    const week0 = getLiveWeek(ws, BASE_MONDAY);
    const mon = week0.days[0];
    for (const id of mon.turns![0].people) {
      ws = applyShiftChange(
        ws,
        previewShiftChange(ws, {
          date: mon.date,
          employeeId: id,
          shift: mon.turns![1].shift,
        }),
      );
    }
    const broken = getLiveWeek(ws, BASE_MONDAY);
    const turnIssue = broken.days[0].issues.find(
      (i) => i.code === "turn_coverage",
    );
    expect(turnIssue?.severity).toBe("error");
    expect(() => publishWeek(ws, BASE_MONDAY)).toThrow(/Revise a escala/i);

    // Autorizar cobertura por turno permite publicar e sobrevive a validateData/backup
    const authorized = authorizeWeek(
      ws,
      BASE_MONDAY,
      "Abertura coberta excepcionalmente pela gerência",
    );
    const published = publishWeek(authorized, BASE_MONDAY);
    validateData(published);
    parseBackup(JSON.stringify(createBackup(published)));

    // Novo evento shift na semana em revisão invalida a autorização anterior
    const tue = getLiveWeek(authorized, BASE_MONDAY).days[1];
    const shifted = applyShiftChange(
      authorized,
      previewShiftChange(authorized, {
        date: tue.date,
        employeeId: tue.turns![0].people[0],
        shift: tue.turns![1].shift,
      }),
    );
    expect(
      getLiveWeek(shifted, BASE_MONDAY).issues.some(
        (i) => i.code === "turn_coverage" && !i.authorized,
      ),
    ).toBe(true);
  });

  it("R2-P1-1: onboarding 2.15 inicializa divisor mensal 210 em 42 h e 200 em 40 h mesmo sem salário", () => {
    const setup = startingDraft();
    setup.startDate = BASE_MONDAY;
    setup.companyName = "Padaria Real";
    setup.answers.demand.normal = 2;
    setup.answers.people = [
      { id: "p1", name: "Ana" },
      { id: "p2", name: "Bruno" },
      { id: "p3", name: "Carla" },
    ];
    const plan = planTeam(
      briefOf(setup.answers),
      signupContext(setup.answers, BASE_MONDAY),
    );
    const ws42 = createWorkspace(setupInputOf(setup, plan));
    expect(ws42.settings.contractWeeklyHours).toBe(42);
    expect(costSettings(ws42.settings).monthlyDivisor).toBe(divisorFor(42));

    const ws40 = makeComposedWorkspace(["Ana", "Bruno", "Carla"], briefOf(setup.answers), {
      startDate: "2027-12-20",
      weeklyHours: 40,
    });
    expect(costSettings(ws40.settings).monthlyDivisor).toBe(200);
  });

  it("R2-P1-2: analytics desconta hora extra combinada, exclui compensação de extraDays e reconhece turn_coverage autorizado", () => {
    const brief: TeamBrief = {
      open: [...Array(6).fill({ start: "08:00", end: "17:00" }), null],
      atOnce: [2, 2, 2, 2, 2, 2, 0],
      workDays: 5,
      breakMinutes: 60,
      surplus: "reinforce",
    };
    let ws = makeComposedWorkspace(["Ana", "Bruno", "Carla"], brief, {
      weeklyHours: 40,
      startDate: "2026-12-21",
    });
    const anaId = ws.employees[0].id;
    const brunoId = ws.employees[1].id;
    ws = setPersonRoutine(
      ws,
      [anaId],
      { overtime: { minutes: 60, weekdays: [0, 1, 2, 3, 4], at: "end" } },
      "2026-12-28",
      TODAY,
    );
    const w = getLiveWeek(ws, "2026-12-28");
    const workDay = w.days.find((d) => !d.closed && d.working.includes(brunoId))!;
    const restDay = w.days.find((d) => !d.closed && d.off.includes(brunoId))!;
    ws = applyDayOff(
      ws,
      previewDayOff(ws, {
        date: workDay.date,
        employeeId: brunoId,
        compensateDate: restDay.date,
      }),
      { acknowledgeWarnings: true, overrideReason: "Folga compensada na semana" },
    );
    const analysis = analyzeSchedule(ws, {
      start: "2026-12-28",
      end: "2027-01-03",
      range: "week",
    });
    expect(
      analysis.contractExceedances.find((e) => e.employee.id === anaId),
    ).toBeUndefined();
    expect(
      analysis.people.find((p) => p.employee.id === brunoId)?.extraDays,
    ).toBe(0);
  });

  it("R2-P1-3: troca de turno com mesma folga preenche preview.changes e detecta desequilíbrio em compensationUnsafe", () => {
    const brief: TeamBrief = {
      open: Array(7).fill({ start: "06:00", end: "21:00" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      turnHours: [
        { start: "06:00", end: "15:00" },
        { start: "15:00", end: "21:00" },
      ],
      surplus: "exact",
      people: {
        F1: { restDays: [0, 1], turn: 0 },
        F2: { restDays: [0, 1], turn: 1 },
      },
    };
    const ws = makeComposedWorkspace(
      ["Ana", "Bruno", "Carla", "Davi", "Eva", "Fabio"],
      brief,
    );
    const prev = previewSwap(ws, {
      monday: BASE_MONDAY,
      employeeA: "F1",
      employeeB: "F2",
    });
    expect(prev.blocked).toBe(false);
    expect(prev.changes).toHaveLength(2);
    expect(prev.changes[0].beforeTurn).toBeDefined();
    expect(prev.changes[0].afterTurn).toBeDefined();
    expect(prev.changes[0].beforeTurn).not.toBe(prev.changes[0].afterTurn);

    // Um evento de troca de turno assimétrica sem compensação real é detectado como unsafe
    const unbalancedEvent = {
      id: "swap-turn-test",
      kind: "swap" as const,
      monday: BASE_MONDAY,
      steps: [
        {
          monday: BASE_MONDAY,
          employeeA: "F1",
          employeeB: "F2",
          beforeA: prev.before.assignments.F1,
          beforeB: prev.before.assignments.F2,
          beforeTurnA: 0,
          beforeTurnB: 0b01010101010101,
        },
      ],
      equity: "balanced" as const,
      createdAt: "2026-12-18T12:00:00.000Z",
      reason: "Teste",
    };
    expect(compensationUnsafe(ws, unbalancedEvent)).toBe(true);
  });

  it("R2-P1-4: previewDayOff e previewExtraDuties incluem turn_coverage em preview.issues", () => {
    const brief: TeamBrief = {
      open: Array(7).fill({ start: "06:00", end: "22:00" }),
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      surplus: "reinforce",
    };
    const ws = makeComposedWorkspace(
      ["Ana", "Bruno", "Carla", "Davi", "Eva", "Fabio", "Gabi"],
      brief,
    );
    const week = getLiveWeek(ws, BASE_MONDAY);
    const targetDay = week.days.find(
      (d) =>
        d.turns &&
        d.turns.length >= 2 &&
        d.working.length > d.minimum &&
        d.turns.some((t) => t.people.length === t.minimum && t.people.length > 0),
    )!;
    const tightTurnIdx = targetDay.turns!.findIndex(
      (t) => t.people.length === t.minimum && t.people.length > 0,
    );
    const otherTurnIdx = tightTurnIdx === 0 ? 1 : 0;
    const prev = previewDayOff(ws, {
      date: targetDay.date,
      employeeId: targetDay.turns![tightTurnIdx].people[0],
    });
    expect(prev.issues.some((i) => i.code === "turn_coverage")).toBe(true);

    const applied = applyDayOff(ws, prev, {
      acknowledgeWarnings: true,
      overrideReason: "Folga autorizada no turno",
    });
    const extraPrev = previewExtraDuties(applied, [
      { date: targetDay.date, employeeId: targetDay.off[0], turn: otherTurnIdx },
    ]);
    expect(extraPrev.issues.some((i) => i.code === "turn_coverage")).toBe(true);
  });

  it("R2-P1-7: decideAll preserva exceções de pontos facultativos e policyWith com data isola títulos repetidos", () => {
    let hAnswers = startingHolidays();
    hAnswers = decideHoliday(
      hAnswers,
      {
        id: "catalog-2026-02-17",
        date: "2026-02-17",
        title: "Carnaval · terça-feira",
        level: "optional",
        verification: "confirmed",
        operation: "needs_review",
      },
      "closed",
    );
    hAnswers = decideHoliday(
      hAnswers,
      {
        id: "catalog-2026-12-25",
        date: "2026-12-25",
        title: "Natal",
        level: "national",
        verification: "confirmed",
        operation: "needs_review",
      },
      "open",
    );
    const afterAll = decideAll(hAnswers, "open");
    expect(afterAll.policy.except).toEqual(["Carnaval · terça-feira"]);

    const afterOpt = decideOptional(hAnswers, "closed");
    expect(afterOpt.policy.except).toEqual(["Natal"]);

    const updated = policyWith(
      { mode: "open", optional: "open", updatedAt: "" },
      {
        date: "2026-12-28",
        title: "Ponto facultativo · fim de ano",
        level: "optional",
      },
      "closed",
    );
    expect(updated.except).toEqual([
      holidayExceptionKey({
        date: "2026-12-28",
        title: "Ponto facultativo · fim de ano",
      }),
    ]);
  });

  it("R2-P1-8: createWorkspace, changeModel e saveHoliday validam breakStart com validateShift", () => {
    const badShift = {
      start: "08:00",
      end: "17:00",
      breakMinutes: 60,
      breakStart: "18:00",
    };
    const ws = makeComposedWorkspace(
      ["Ana", "Bruno", "Carla"],
      {
        open: [...Array(6).fill({ start: "08:00", end: "17:00" }), null],
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
    );
    expect(() =>
      saveHoliday(ws, {
        id: "h-bad",
        date: "2026-12-29",
        title: "Especial inválido",
        level: "custom",
        verification: "confirmed",
        operation: "special_hours",
        specialHours: badShift,
      }),
    ).toThrow(/almoço/i);

    const legacyWs = createWorkspace({
      companyName: "Legado",
      names: ["Ana", "Bruno", "Carla"],
      mode: "5X2",
      startDate: "2026-11-16",
      slotEmployees: [0, 1, 2],
      weekdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
      saturdayShift: { start: "08:00", end: "17:00", breakMinutes: 60 },
      holidayScope: "national",
    });
    expect(() =>
      changeModel(legacyWs, {
        mode: "5X2",
        effectiveFrom: "2027-01-04",
        weekdayShift: badShift,
      }),
    ).toThrow(/almoço/i);
  });

  it("R2-P1-9 e R2-P1-10: companyGaps detecta buraco na manhã de segunda e shiftSpans nunca sobrepõe almoço e overtime", () => {
    const briefNight: TeamBrief = {
      open: Array(7).fill({ start: "22:00", end: "04:00" }),
      atOnce: [1, 1, 1, 1, 1, 1, 1],
      workDays: 5,
      breakMinutes: 15,
      surplus: "exact",
    };
    const briefDay: TeamBrief = {
      open: Array(7).fill({ start: "06:00", end: "22:00" }),
      atOnce: [1, 1, 1, 1, 1, 1, 1],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      surplus: "exact",
    };
    const start = "2026-12-14";
    const teamNight = makeComposedWorkspace(["N1", "N2"], briefNight, {
      startDate: start,
    });
    const teamDay = makeComposedWorkspace(["D1", "D2", "D3", "D4"], briefDay, {
      startDate: start,
    });
    const nextMonday = "2026-12-21";
    const gaps = companyGaps(
      [
        teamOverview("t1", teamNight, nextMonday),
        teamOverview("t2", teamDay, nextMonday),
      ],
      nextMonday,
    );
    expect(gaps.find((g) => g.date === nextMonday)).toEqual({
      date: nextMonday,
      from: "04:00",
      to: "06:00",
    });

    // shiftSpans sem sobreposição com overtimeAt="start" e almoço às 08:00
    const spans = shiftSpans({
      start: "07:00",
      end: "18:00",
      breakMinutes: 60,
      breakStart: "08:00",
      overtimeMinutes: 120,
      overtimeAt: "start",
    });
    for (let i = 1; i < spans.length; i++)
      expect(spans[i].start).toBeGreaterThanOrEqual(spans[i - 1].end);
    expect(spans).toEqual([
      { start: 420, end: 480, kind: "overtime" },
      { start: 480, end: 540, kind: "lunch" },
      { start: 540, end: 1080, kind: "work" },
    ]);
  });

  it("R2-P1-16: planStaffing 24h mantém 5 pessoas ótimas com todas as pausas dentro do limite de 6 h contínuas (CLT art. 71)", () => {
    const result = planStaffing({
      days: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        periods: [{ start: "00:00", end: "24:00", posts: 1 }],
      })),
      weeklyHoursPerPerson: 40,
      maxDailyHours: 8,
      maxDaysPerWeek: 5,
      minRestHours: 11,
      breakMinutes: 60,
      reserveFraction: 0.15,
    });
    expect(result.status).toBe("verified");
    expect(result.scheduledPeople).toBe(5);
    for (const shift of result.shifts) {
      expect(shift.breakStartMinute).not.toBeNull();
      expect(shift.breakEndMinute).not.toBeNull();
      const before = shift.breakStartMinute! - shift.startMinute;
      const after = shift.endMinute - shift.breakEndMinute!;
      expect(before).toBeLessThanOrEqual(6 * 60);
      expect(after).toBeLessThanOrEqual(6 * 60);
      expect(before).toBeGreaterThanOrEqual(60);
      expect(after).toBeGreaterThanOrEqual(60);
    }
  });

  it("R2-P2-2, R2-P2-3 e R2-P2-7: idleHoursBeforeHiring em compostas, reportText com intervalo diferente e schema rejeita dayoff cross-week/weeklyLimits órfão", () => {
    const brief: TeamBrief = {
      open: Array(7).fill({ start: "08:00", end: "17:00" }),
      atOnce: [1, 1, 1, 1, 1, 1, 1],
      workDays: 5,
      breakMinutes: 60,
      surplus: "exact",
    };
    let ws = makeComposedWorkspace(["Ana", "Bruno", "Carla", "Davi"], brief, {
      weeklyHours: 42,
    });
    const idle = idleHoursBeforeHiring(getLiveWeek(ws, BASE_MONDAY));
    expect(idle).not.toBeNull();
    expect(idle!.minutes).toBeGreaterThan(0);

    // reportText exibe intervalo individual diferente mesmo sem breakStart
    ws = setStandingShift(
      ws,
      ["F1"],
      { start: "08:00", end: "17:00", breakMinutes: 30 },
      "2026-12-28",
      TODAY,
    );
    const text = reportText(getLiveWeek(ws, "2026-12-28"), 1);
    expect(text).toContain("Ana (intervalo 30 min)");

    // schema rejeita dayoff com compensateDate em outra semana
    const forgedDayOff: AppData = {
      ...ws,
      events: [
        ...ws.events,
        {
          id: "cross-dayoff",
          kind: "dayoff",
          date: "2026-12-21",
          employeeId: "F1",
          compensateDate: "2026-12-29",
          createdAt: "2026-12-18T12:00:00.000Z",
          reason: "Teste",
        },
      ],
    };
    expect(() => validateData(forgedDayOff)).toThrow(/Folga avulsa inválida/);

    // schema rejeita chave órfã em version.weeklyLimits
    const forgedLimit: AppData = structuredClone(ws);
    forgedLimit.modelVersions[0].weeklyLimits = { INEXISTENTE: 30 };
    expect(() => validateData(forgedLimit)).toThrow(/não existe na equipe/);
  });
});

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("Fuzzer de estresse extremo — 200 cenários variados (zero violações CLT / limites / crashes)", () => {
  it("200 workspaces aleatórios cumprem interjornada >= 11 h, limite semanal, validação, publicação e backup", () => {
    const rng = mulberry32(20261222);
    const pick = <T>(arr: readonly T[]): T =>
      arr[Math.floor(rng() * arr.length)];
    const randInt = (lo: number, hi: number) =>
      lo + Math.floor(rng() * (hi - lo + 1));

    const anomalies: string[] = [];
    let tested = 0;
    let publishedCount = 0;

    const OPEN_TEMPLATES: {
      label: string;
      open: (OpenHours | null)[];
      split?: 1 | 2 | 3 | "staggered";
    }[] = [
      {
        label: "std-8-17-6d",
        open: [...Array(6).fill({ start: "08:00", end: "17:00" }), null],
        split: 1,
      },
      {
        label: "std-8-18-7d",
        open: Array(7).fill({ start: "08:00", end: "18:00" }),
        split: 1,
      },
      {
        label: "long-fri-40h",
        open: [
          { start: "08:00", end: "17:00" },
          { start: "08:00", end: "17:00" },
          { start: "08:00", end: "17:00" },
          { start: "08:00", end: "17:00" },
          { start: "08:00", end: "18:00" },
          { start: "08:00", end: "17:00" },
          null,
        ],
        split: 1,
      },
      {
        label: "staggered-10h",
        open: Array(7).fill({ start: "08:00", end: "18:00" }),
        split: "staggered",
      },
      {
        label: "staggered-12h",
        open: [...Array(6).fill({ start: "08:00", end: "20:00" }), null],
        split: "staggered",
      },
      {
        label: "2turn-16h",
        open: Array(7).fill({ start: "06:00", end: "22:00" }),
        split: 2,
      },
      {
        label: "2turn-short-sat",
        open: [
          ...Array(5).fill({ start: "06:00", end: "22:00" }),
          { start: "08:00", end: "13:00" },
          null,
        ],
        split: 2,
      },
      {
        label: "2turn-overnight",
        open: Array(7).fill({ start: "10:00", end: "02:00" }),
        split: 2,
      },
      {
        label: "3turn-24h-00",
        open: Array(7).fill({ start: "00:00", end: "00:00" }),
        split: 3,
      },
      {
        label: "3turn-24h-06",
        open: Array(7).fill({ start: "06:00", end: "06:00" }),
        split: 3,
      },
      {
        label: "overnight-single",
        open: Array(7).fill({ start: "22:00", end: "06:00" }),
        split: 1,
      },
      {
        label: "short-4d",
        open: [
          null,
          null,
          null,
          { start: "10:00", end: "19:00" },
          { start: "10:00", end: "19:00" },
          { start: "10:00", end: "19:00" },
          { start: "10:00", end: "19:00" },
        ],
        split: 1,
      },
    ];

    for (let s = 0; s < 200; s++) {
      const tpl = pick(OPEN_TEMPLATES);
      const openDaysCount = tpl.open.filter(Boolean).length;
      const workDays = Math.min(openDaysCount, pick([3, 4, 5, 6] as const));
      const weeklyHours = pick([36, 40, 42, 44] as const);
      const startDate = pick(["2026-11-16", "2026-12-21", "2027-12-20"] as const);
      const rhythm: RestRhythm = pick(["fixed", "rotating", "hybrid"] as const);
      const everyWeeks =
        rhythm === "fixed"
          ? 1
          : rhythm === "rotating"
            ? pick([1, 2, 3, 4] as const) // inclusive 3 para testar sanitização!
            : pick([2, 3, 4] as const);
      const surplus: SurplusChoice = pick([
        "exact",
        "reinforce",
        "half-days",
      ] as const);
      const breakMinutes = pick([0, 30, 60, 90] as const);
      const teamSize = randInt(2, 16);
      const atOnceBase = randInt(
        1,
        Math.min(4, Math.max(1, Math.floor(teamSize / 2))),
      );
      const atOnce = tpl.open.map((h) =>
        h ? Math.max(1, atOnceBase + (rng() < 0.25 ? 1 : 0)) : 0,
      );
      const names = Array.from({ length: teamSize }, (_, i) => `P${i + 1}`);
      const memberIds = names.map((_, i) => `F${i + 1}`);
      const peopleRules: NonNullable<TeamBrief["people"]> = {};
      const memberLimits: (number | undefined)[] = names.map(() => undefined);
      const memberLunches: ({ start: string; minutes: number } | undefined)[] =
        names.map(() => undefined);

      if (teamSize >= 4 && rng() < 0.35) {
        peopleRules[memberIds[teamSize - 1]] = {
          relief: true,
          workDays: randInt(1, Math.min(3, workDays)),
        };
      }
      if (teamSize >= 3 && rng() < 0.3)
        memberLimits[0] = pick([24, 30, 36] as const);
      if (
        teamSize >= 3 &&
        rng() < 0.25 &&
        tpl.split === 1 &&
        tpl.label === "std-8-17-6d"
      )
        memberLunches[0] = { start: "12:00", minutes: 30 };

      const brief: TeamBrief = {
        open: tpl.open,
        atOnce,
        workDays,
        breakMinutes,
        split: tpl.split,
        surplus,
        ...(Object.keys(peopleRules).length ? { people: peopleRules } : {}),
      };
      const members = names.map((name, i) => ({
        id: memberIds[i],
        name,
        ...(memberLimits[i] !== undefined
          ? { maxWeeklyHours: memberLimits[i] }
          : {}),
        ...(memberLunches[i] ? { lunch: memberLunches[i] } : {}),
      }));

      let plan;
      try {
        plan = planTeam(brief, {
          members,
          startDate,
          weeklyHours,
          rhythm,
          everyWeeks,
          sundayWeeks: tpl.open[6] ? pick([0, 2, 3] as const) : 0,
          draft: false,
        });
      } catch {
        continue;
      }
      tested++;
      try {
        const rule = ruleOfPlan(plan, startDate);
        let ws = createWorkspace({
          companyName: `Fuzz ${s}`,
          names,
          mode: rule.mode,
          startDate,
          slotEmployees: names.map((_, i) => i),
          weekdayShift: rule.dayShifts![0],
          saturdayShift: rule.dayShifts![5],
          dayShifts: rule.dayShifts,
          coverage: rule.coverage,
          contractWeeklyHours: weeklyHours,
          employeeWeeklyHours: memberLimits,
          holidayScope: "national",
          sundayRestWeeks: tpl.open[6] ? 3 : 0,
          rule,
          holidayPolicy: { mode: "open", optional: "open" },
        });
        if (memberLunches[0]) {
          ws = {
            ...ws,
            settings: {
              ...ws.settings,
              personRoutines: [
                {
                  employeeId: ws.employees[0].id,
                  effectiveFrom: startDate,
                  lunch: memberLunches[0],
                },
              ],
            },
          };
        }
        validateData(ws);

        for (let wOff = 0; wOff < 4; wOff++) {
          const mon = addDays(startDate, wOff * 7);
          const wk = getLiveWeek(ws, mon);
          for (const emp of wk.employees) {
            const cap = wk.weeklyLimits?.[emp.id];
            if (cap !== undefined && wk.minutes[emp.id] > cap * 60) {
              anomalies.push(
                `[S${s}:${tpl.label} w${wOff}] ${emp.name} passou do limite: ${wk.minutes[emp.id]}m > ${cap * 60}m`,
              );
            }
          }
          const restIssues = wk.issues.filter(
            (i) => i.code === "rest_interval" || i.code === "consecutive_days",
          );
          if (wOff > 0 && restIssues.length > 0 && tpl.split !== 1) {
            anomalies.push(
              `[S${s}:${tpl.label} w${wOff}] ${restIssues.map((i) => `${i.code}@${i.date}`).join(", ")} (rhythm=${rhythm}, everyWeeks=${everyWeeks}, surplus=${surplus}, n=${teamSize}, workDays=${workDays})`,
            );
          }
          for (const d of wk.days) dayMap(wk, d.date);
          reportText(wk, 1);
        }

        const w0 = getLiveWeek(ws, startDate);
        const canPublish = !w0.issues.some(
          (i) =>
            (i.severity === "error" && !i.authorized) ||
            i.code === "holiday_pending",
        );
        if (canPublish) {
          const pub = publishWeek(ws, startDate);
          parseBackup(JSON.stringify(createBackup(pub)));
          publishedCount++;
          if (s % 5 === 0 && w0.employees.length >= 2) {
            const rev = startRevision(pub, startDate);
            const prevSwap = previewSwap(rev, {
              monday: startDate,
              employeeA: w0.employees[0].id,
              employeeB: w0.employees[1].id,
            });
            if (!prevSwap.blocked) {
              const swapped = applySwap(rev, prevSwap, {
                compensate: false,
                acceptPending: true,
              });
              validateData(swapped);
              const w0After = getLiveWeek(swapped, startDate);
              if (
                !w0After.issues.some(
                  (i) => i.severity === "error" && !i.authorized,
                )
              ) {
                const pub2 = publishWeek(swapped, startDate);
                parseBackup(JSON.stringify(createBackup(pub2)));
              }
            }
          }
        }
      } catch (err) {
        anomalies.push(`[S${s}:${tpl.label}] CRASH: ${(err as Error).message}`);
      }
    }

    expect(tested).toBeGreaterThan(150);
    expect(publishedCount).toBeGreaterThan(50);
    expect(anomalies).toEqual([]);
  }, 60_000);
});
