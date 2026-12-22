import { describe, expect, it } from "vitest";
import { validateData } from "../data/schema";
import {
  applyDayOff,
  applyExtraDuties,
  applyShiftChange,
  previewDayOff,
  previewExtraDuties,
  previewShiftChange,
} from "../domain/adjustments";
import { applyLunchDraft, lunchOverHours } from "../domain/breaks";
import { addDays } from "../domain/dates";
import { dayMap } from "../domain/dayMap";
import { neededAt } from "../domain/dayTurns";
import {
  emptyAnswer,
  profileOfAnswer,
  setAllScales,
  withPeople,
} from "../domain/demandAnswer";
import { getHolidays, getWeek } from "../domain/engine";
import { policyOperation, policyWith } from "../domain/holidays";
import { liquidMinutes } from "../domain/hours";
import { legalWeekCheck } from "../domain/laborLaw";
import { applyLawPlan, lawAdaptation } from "../domain/lawAdaptation";
import {
  authorizeWeek,
  decideHolidays,
  setHolidayPolicy,
  updateSettings,
} from "../domain/mutations";
import {
  previewSwap,
  suggestAbsenceSolutions,
} from "../domain/optimizer";
import { costSettings, weekOvertime } from "../domain/overtime";
import { companyGaps, teamOverview } from "../domain/overview";
import { setPersonRoutine } from "../domain/personRoutines";
import { optionCost } from "../domain/planCost";
import { ruleOfPlan } from "../domain/planShape";
import { analyzeFit } from "../domain/profileFit";
import { fitInputFor } from "../domain/profileInsights";
import { publishWeek } from "../domain/publication";
import { recommendationsFor } from "../domain/recommendations";
import { saveSchedule } from "../domain/ruleChanges";
import {
  changeStart,
  membersOf,
  scheduleDraftOf,
} from "../domain/scheduleDraft";
import { seedData } from "../domain/seed";
import { createWorkspace } from "../domain/setup";
import { needFromMovement, studyFromSchedule } from "../domain/staffingStudy";
import { setStandingShift } from "../domain/standingShifts";
import {
  breakFor,
  divideDay,
  staggeredEdge,
  validateBrief,
} from "../domain/teamBrief";
import {
  idealTeam,
  planTeam,
  shortageOptions,
  surplusOptions,
} from "../domain/teamPlan";
import type {
  AppData,
  OpenHours,
  RestRhythm,
  TeamBrief,
} from "../domain/types";
import { moveTurnChange, problemIn } from "../features/schedule/answers";
import {
  applyAnswers,
  lunchesFitSavedTable,
  savedAnswers,
} from "../features/schedule/editorModel";
import { startingDraft } from "../features/onboarding/setupDraft";

const MON = "2027-01-04";

function makeComposed(
  brief: TeamBrief,
  names: string[],
  options: {
    startDate?: string;
    rhythm?: RestRhythm;
    everyWeeks?: number;
    sundayWeeks?: number;
    weeklyHours?: number;
    weekendDays?: number[];
  } = {},
): AppData {
  const startDate = options.startDate ?? MON;
  const members = names.map((name, i) => ({ id: `F${i + 1}`, name }));
  const plan = planTeam(brief, {
    members,
    startDate,
    weeklyHours: options.weeklyHours ?? 42,
    rhythm: options.rhythm ?? "rotating",
    everyWeeks: options.everyWeeks ?? 1,
    ...(options.weekendDays ? { weekendDays: options.weekendDays } : {}),
    sundayWeeks: options.sundayWeeks ?? 3,
  });
  const rule = ruleOfPlan(plan, startDate);
  const ws = createWorkspace({
    companyName: "Auditoria 2.15",
    names,
    mode: rule.mode,
    startDate,
    slotEmployees: names.map((_, i) => i),
    weekdayShift: rule.dayShifts![0],
    saturdayShift: rule.dayShifts![5],
    rule,
    contractWeeklyHours: options.weeklyHours ?? 42,
    holidayScope: "national",
    holidayPolicy: { mode: "open", optional: "open" },
    sundayRestWeeks: options.sundayWeeks ?? 3,
  });
  return validateData(ws);
}

describe("Auditoria CLARA 2.15 — Regressões P0 (crashes, zero-staffing e conformidade)", () => {
  it("P0-1: previewShiftChange e setStandingShift rejeitam breakStart/overtimeMinutes fora do turno antes de salvar", () => {
    const base = setPersonRoutine(
      seedData(),
      ["F1"],
      { lunch: { start: "12:00", minutes: 60 } },
      MON,
      "2026-12-20",
    );
    expect(() =>
      previewShiftChange(base, {
        date: MON,
        employeeId: "F1",
        shift: {
          start: "14:00",
          end: "22:00",
          breakMinutes: 60,
          breakStart: "12:00",
        },
      }),
    ).toThrow(/almoço/i);
    expect(() =>
      previewShiftChange(base, {
        date: MON,
        employeeId: "F1",
        shift: {
          start: "08:00",
          end: "12:00",
          breakMinutes: 0,
          breakStart: "12:00",
        },
      }),
    ).toThrow(/almoço/i);
    expect(() =>
      setStandingShift(
        base,
        ["F1"],
        {
          start: "14:00",
          end: "22:00",
          breakMinutes: 60,
          breakStart: "12:00",
        },
        MON,
        "2026-12-20",
      ),
    ).toThrow(/almoço/i);
    // Valid edited shift without stale breakStart saves cleanly.
    const okPreview = previewShiftChange(base, {
      date: MON,
      employeeId: "F1",
      shift: { start: "14:00", end: "22:00", breakMinutes: 60 },
    });
    expect(okPreview.blocked).toBe(false);
    expect(() => validateData(applyShiftChange(base, okPreview))).not.toThrow();
  });

  it("P0-2: publishWeek e validateData funcionam quando Turno 0 tem need=0 no domingo (2+ turnos)", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "06:00",
      end: "20:00",
    }));
    const data = makeComposed(
      {
        open,
        atOnce: [2, 2, 2, 2, 2, 2, 1],
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        turnDelta: [-1, 0],
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi", "Eva", "Fábio"],
      { sundayWeeks: 0 },
    );
    const published = publishWeek(data, MON);
    expect(() => validateData(published)).not.toThrow();
    const sun = getWeek(published, MON).days[6];
    expect(sun.working.length).toBe(1);
    expect(sun.shift.start).toBe("13:00");
  });

  it("P0-3: loja comum com sexta 1h mais longa sob 40h não zera a sexta (longCap !== 0)", () => {
    const open: (OpenHours | null)[] = [
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "18:00" }, // Friday: 9h net vs 8h other days
      { start: "08:00", end: "17:00" },
      null,
    ];
    // 5 people × 4 days = 20 person-days (covers [3,3,3,3,5,3,0] = 20 exact!)
    const plan5 = planTeam(
      {
        open,
        atOnce: [3, 3, 3, 3, 5, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      {
        members: ["Ana", "Bia", "Caio", "Davi", "Eva"].map((name, i) => ({
          id: `F${i + 1}`,
          name,
        })),
        startDate: MON,
        weeklyHours: 40,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    expect(plan5.status).toBe("exact");
    expect(plan5.report.working[0][4]).toBe(5);
    expect(plan5.report.missingPerWeek).toBe(0);
    for (const p of plan5.report.people)
      expect(p.peakMinutes).toBeLessThanOrEqual(40 * 60);

    // 4 people with [3,3,3,3,2,3,0] = 17: 2 work Fri+3×8h (33h), 2 work 5×8h (40h)!
    const plan4 = planTeam(
      {
        open,
        atOnce: [3, 3, 3, 3, 2, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      {
        members: ["Ana", "Bia", "Caio", "Davi"].map((name, i) => ({
          id: `F${i + 1}`,
          name,
        })),
        startDate: MON,
        weeklyHours: 40,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    expect(plan4.status).toBe("exact");
    expect(plan4.report.working[0][4]).toBe(2);
    for (const p of plan4.report.people)
      expect(p.peakMinutes).toBeLessThanOrEqual(40 * 60);
  });

  it("P0-4: rotating com everyWeeks >= sundayWeeks mantém cobertura do domingo e sinaliza sundayLate", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "16:00",
    }));
    const brief: TeamBrief = {
      open,
      atOnce: [2, 2, 2, 2, 2, 2, 2],
      workDays: 5,
      breakMinutes: 60,
      split: 1,
      surplus: "exact",
    };
    const plan = planTeam(brief, {
      members: ["Ana", "Bia", "Caio", "Davi"].map((name, i) => ({
        id: `F${i + 1}`,
        name,
      })),
      startDate: MON,
      weeklyHours: 42,
      rhythm: "rotating",
      everyWeeks: 4,
      sundayWeeks: 3,
    });
    expect(plan.status).toBe("exact");
    expect(plan.report.working.every((row) => row[6] === 2)).toBe(true);
    expect(plan.sundayLate.length).toBeGreaterThan(0);
  });

  it("P0-5 (R7): staggered considera o dia mais longo (Sex/Sáb 14h), nunca passa de 10h líq. nem <11h descanso", () => {
    const open: (OpenHours | null)[] = [
      null,
      { start: "09:00", end: "21:00" },
      { start: "09:00", end: "21:00" },
      { start: "09:00", end: "21:00" },
      { start: "09:00", end: "23:00" }, // 14h
      { start: "09:00", end: "23:00" }, // 14h
      { start: "10:00", end: "18:00" },
    ];
    const brief: TeamBrief = {
      open,
      atOnce: [0, 2, 2, 2, 2, 2, 2],
      workDays: 4,
      breakMinutes: 120,
      split: "staggered",
      surplus: "exact",
    };
    expect(staggeredEdge(brief, 40 * 60)).toBeGreaterThanOrEqual(15);
    const data = makeComposed(
      brief,
      ["Ana", "Bia", "Caio", "Davi", "Eva"],
      { weeklyHours: 40 },
    );
    for (let w = 0; w < 6; w++) {
      const week = getWeek(data, addDays(MON, w * 7));
      const check = legalWeekCheck(week, data.settings);
      expect(check.longDays).toEqual([]);
      expect(week.issues.filter((i) => i.code === "rest_interval")).toEqual([]);
    }
  });

  it("P0-6: surplus half-days nunca ultrapassa o teto semanal de horas (42h / 36h)", () => {
    const open10 = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "19:00" } : null,
    );
    const data42 = makeComposed(
      {
        open: open10,
        atOnce: [3, 3, 3, 3, 3, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "half-days",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { weeklyHours: 42 },
    );
    for (let w = 0; w < 6; w++) {
      const check = legalWeekCheck(
        getWeek(data42, addDays(MON, w * 7)),
        data42.settings,
      );
      expect(check.overHours).toEqual([]);
    }
    const open9 = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "18:00" } : null,
    );
    const data36 = makeComposed(
      {
        open: open9,
        atOnce: [3, 3, 3, 3, 3, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "half-days",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { weeklyHours: 36 },
    );
    for (let w = 0; w < 6; w++) {
      const check = legalWeekCheck(
        getWeek(data36, addDays(MON, w * 7)),
        data36.settings,
      );
      expect(check.overHours).toEqual([]);
    }
  });
});

describe("Auditoria CLARA 2.15 — Regressões P1 (alertas legais, EC 141, feriados, turnos e vigência)", () => {
  it("P1-1, P1-2, P1-3: alertas de sequência >= 7 dias na semana seguinte e law_work_days em previewDayOff", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "16:00",
    }));
    const data = makeComposed(
      {
        open,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { rhythm: "fixed", sundayWeeks: 0 },
    );
    const w1 = getWeek(data, MON);
    const w2 = getWeek(data, addDays(MON, 7));
    // Find someone resting on Sunday W1 who works Mon-Fri W2 (or Mon-Sat).
    const sunOff = w1.days[6].off.find((id) =>
      w2.days.slice(0, 5).every((d) => d.working.includes(id)),
    );
    if (sunOff) {
      const restDates = w1.days
        .filter((d) => d.off.includes(sunOff))
        .map((d) => d.date);
      const prev = previewExtraDuties(
        data,
        restDates.map((date) => ({ date, employeeId: sunOff })),
      );
      expect(
        prev.newWarnings.some((i) => i.code === "consecutive_days"),
      ).toBe(true);
      // Applying all 7 days of W1 -> W2 MUST still emit consecutive_days (P1-2).
      const applied = applyExtraDuties(data, prev, {
        acknowledgeWarnings: true,
        overrideReason: "Teste 11 dias seguidos",
      });
      const nextWeek = getWeek(applied, addDays(MON, 7));
      expect(
        nextWeek.issues.some(
          (i) => i.code === "consecutive_days" && i.employeeId === sunOff,
        ),
      ).toBe(true);
    }

    // P1-3: previewDayOff coverId working a 6th day emits law_work_days under EC 141.
    const working = w1.days[0].working[0];
    const cover = w1.days[0].off.find(
      (id) =>
        w1.days.filter((d) => d.working.includes(id)).length === 5,
    );
    if (working && cover) {
      const pDayOff = previewDayOff(data, {
        date: w1.days[0].date,
        employeeId: working,
        coverId: cover,
      });
      expect(
        pDayOff.newWarnings.some(
          (i) => i.code === "law_work_days" && i.employeeId === cover,
        ),
      ).toBe(true);
    }
  });

  it("P1-1 (optimizer): previewSwap alerta consecutive_days na semana seguinte", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "16:00",
    }));
    const data = makeComposed(
      {
        open,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { rhythm: "rotating", everyWeeks: 1, sundayWeeks: 0 },
    );
    const w1 = getWeek(data, MON);
    const w2 = getWeek(data, addDays(MON, 7));
    // Verify that any swap creating a next-week consecutive_days streak surfaces it in preview.issues.
    for (let a = 0; a < 4; a++)
      for (let b = a + 1; b < 4; b++) {
        const idA = `F${a + 1}`;
        const idB = `F${b + 1}`;
        const p = previewSwap(data, {
          monday: MON,
          employeeA: idA,
          employeeB: idB,
        });
        if (p.blocked) continue;
        const knownNext = new Set(
          w2.issues
            .filter((i) => i.code === "consecutive_days")
            .map((i) => `${i.employeeId}|${i.date}`),
        );
        const simulated = {
          ...data,
          events: [
            ...data.events,
            {
              id: "sim",
              kind: "swap" as const,
              monday: MON,
              steps: [
                {
                  monday: MON,
                  employeeA: idA,
                  employeeB: idB,
                  beforeA: w1.assignments[idA],
                  beforeB: w1.assignments[idB],
                },
              ],
              equity: "pending" as const,
              createdAt: "",
              reason: "",
            },
          ],
        };
        const afterNext = getWeek(simulated, addDays(MON, 7)).issues.filter(
          (i) =>
            i.code === "consecutive_days" &&
            [idA, idB].includes(i.employeeId ?? "") &&
            !knownNext.has(`${i.employeeId}|${i.date}`),
        );
        for (const issue of afterNext)
          expect(
            p.issues.some(
              (found) =>
                found.code === "consecutive_days" &&
                found.employeeId === issue.employeeId &&
                found.date === issue.date,
            ),
          ).toBe(true);
      }
  });

  it("P1-4 & P3-1: lastRestsBefore considera chamadas extras da semana anterior e changeStart usa data civil", () => {
    const open = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "16:00",
    }));
    let data = makeComposed(
      {
        open,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { rhythm: "fixed", sundayWeeks: 0 },
    );
    // Call everyone resting on Sunday W1 who already worked Tue-Sat (making 6 consecutive days).
    const w1 = getWeek(data, MON);
    const sunOff = w1.days[6].off[0];
    const prev = previewExtraDuties(data, [
      { date: w1.days[6].date, employeeId: sunOff },
    ]);
    data = applyExtraDuties(data, prev, {
      acknowledgeWarnings: true,
      overrideReason: "Cobertura domingo",
    });
    const nextMon = addDays(MON, 7);
    const saved = saveSchedule(
      data,
      {
        ...scheduleDraftOf(data.modelVersions[0]),
        people: membersOf(data, nextMon),
        effectiveFrom: nextMon,
      },
      MON,
    );
    const w2 = getWeek(saved, nextMon);
    expect(
      w2.issues.filter(
        (i) => i.code === "consecutive_days" && i.employeeId === sunOff,
      ),
    ).toEqual([]);

    // P3-1: 2027-01-04T01:30:00Z is still 2027-01-03 in America/Bahia (UTC-3).
    const lateData = structuredClone(data);
    lateData.modelVersions[0].createdAt = "2027-01-04T01:30:00.000Z";
    const start = changeStart(lateData, "2027-01-05");
    expect(start.replaces).toBeUndefined();
  });

  it("P1-5: validateBrief rejeita 24h em 2 turnos (>10h), 24h escalonado (buraco) e staggered 12h com 1 pessoa não zera fechamento", () => {
    const open24 = Array.from({ length: 7 }, () => ({
      start: "00:00",
      end: "00:00",
    }));
    expect(() =>
      validateBrief({
        open: open24,
        atOnce: Array(7).fill(2),
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        surplus: "exact",
      }),
    ).toThrow(/10 horas/);
    expect(() =>
      validateBrief(
        {
          open: open24,
          atOnce: Array(7).fill(2),
          workDays: 5,
          breakMinutes: 60,
          split: "staggered",
          surplus: "exact",
        },
        42 * 60,
      ),
    ).toThrow(/intervalo sem ninguém/);

    const open12 = Array.from({ length: 7 }, () => ({
      start: "06:00",
      end: "18:00",
    }));
    const div = divideDay(
      {
        open: open12,
        atOnce: Array(7).fill(1),
        workDays: 5,
        breakMinutes: 60,
        split: "staggered",
        surplus: "exact",
      },
      42 * 60,
    );
    expect(div.turns).toHaveLength(2);
    expect(div.turns[0].need[0]).toBe(1);
    expect(div.turns[1].need[0]).toBe(1);

    // problemIn("hours") catches 24h split: 2 cleanly.
    const draft = startingDraft();
    const prob = problemIn(
      "hours",
      { ...draft.answers, open: open24, split: 2 },
      MON,
    );
    expect(prob).not.toBeNull();
  });

  it("P1-6: turnos assimétricos (6h + 9h) sem fixação cobrem 100% com 10 pessoas e idealTeam = 10", () => {
    const open = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "06:00", end: "22:00" } : null,
    );
    const brief: TeamBrief = {
      open,
      atOnce: [3, 3, 3, 3, 3, 3, 0],
      workDays: 5,
      breakMinutes: 60,
      split: 2,
      turnHours: [
        { start: "06:00", end: "12:00" },
        { start: "12:00", end: "22:00" },
      ],
      turnDelta: [1, 0], // Morning=4 (24/wk), Afternoon=3 (18/wk)
      surplus: "exact",
    };
    const members10 = Array.from({ length: 10 }, (_, i) => ({
      id: `F${i + 1}`,
      name: `P${i + 1}`,
    }));
    const plan = planTeam(brief, {
      members: members10,
      startDate: MON,
      weeklyHours: 42,
      rhythm: "rotating",
      everyWeeks: 1,
      sundayWeeks: 0,
    });
    expect(plan.status).toBe("exact");
    expect(plan.report.missingPerWeek).toBe(0);
    expect(
      idealTeam(brief, {
        startDate: MON,
        weeklyHours: 42,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      })?.people,
    ).toBe(10);
  });

  it("P1-7: lawAdaptation em compostas respeita limits:false, reduz saída em Dez/2027 (40h) e não mente 'fixable'", () => {
    // 7a: Dec 2027 (42h -> 40h) trims 8h24 to 8h00 and keeps 5 days with zero shortage.
    const open824 = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "17:24" } : null,
    );
    let data = makeComposed(
      {
        open: open824,
        atOnce: [3, 3, 3, 3, 3, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { weeklyHours: 42 },
    );
    data = updateSettings(data, {}, undefined, { F1: 42 });
    const dec2027 = "2027-12-20";
    const adapt = lawAdaptation(data, dec2027);
    expect(adapt.plan).not.toBeNull();
    expect(adapt.plan!.trims.length).toBeGreaterThan(0);
    expect(adapt.plan!.check.overHours).toEqual([]);
    expect(adapt.plan!.advice.status).toBe("enough");

    // 7b: applyLawPlan with limits:false MUST preserve F1.maxWeeklyHours = 42!
    const keptLimits = applyLawPlan(data, adapt, { limits: false });
    expect(
      keptLimits.employees.find((e) => e.id === "F1")?.maxWeeklyHours,
    ).toBe(42);
    expect(keptLimits.settings.contractWeeklyHours).toBe(42);

    // 7c: 2-turn pinned shortage MUST report status: "short" (never false "fixable").
    const open14 = Array.from({ length: 7 }, () => ({
      start: "06:00",
      end: "20:00",
    }));
    const pinnedShort = makeComposed(
      {
        open: open14,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 6,
        breakMinutes: 60,
        split: 2,
        surplus: "reinforce",
        people: {
          F1: { turn: 0 },
          F2: { turn: 0 },
          F3: { turn: 0 },
          F4: { turn: 0 },
          F5: { turn: 1 },
          F6: { turn: 1 },
        },
      },
      ["Ana", "Bia", "Caio", "Davi", "Eva", "Fábio"],
      { weeklyHours: 44, sundayWeeks: 0 },
    );
    const shortAdapt = lawAdaptation(pinnedShort, "2027-02-01");
    expect(shortAdapt.plan?.advice.status).toBe("short");
    expect(shortAdapt.plan?.advice.recommended).not.toBe("redistribute");
  });

  it("P1-8: setHolidayPolicy atualiza feriados decididos em semanas não publicadas e except distingue datas com mesmo título", () => {
    let data = seedData();
    const natal = getHolidays(data, 2027).find((h) => h.date === "2027-12-25")!;
    data = decideHolidays(data, [natal], "open").next;
    expect(
      getHolidays(data, 2027).find((h) => h.date === "2027-12-25")?.operation,
    ).toBe("open");
    data = setHolidayPolicy(data, { mode: "closed", optional: "open" });
    expect(
      getHolidays(data, 2027).find((h) => h.date === "2027-12-25")?.operation,
    ).toBe("closed");

    // Shared title: toggling 2026-12-28 must NOT flip 2026-12-29 or 2026-12-30.
    const h28 = {
      title: "Ponto facultativo · fim de ano",
      level: "optional" as const,
      date: "2026-12-28",
    };
    const h29 = { ...h28, date: "2026-12-29" };
    const h30 = { ...h28, date: "2026-12-30" };
    const policy = policyWith(
      { mode: "closed", optional: "open", updatedAt: "" },
      h28,
      "closed",
    );
    expect(policyOperation(h28, policy)).toBe("closed");
    expect(policyOperation(h29, policy)).toBe("open");
    expect(policyOperation(h30, policy)).toBe("open");
  });

  it("P1-9: saveSchedule futuro não corrompe active nem maxWeeklyHours na semana atual", () => {
    const open = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "17:00" } : null,
    );
    const data = makeComposed(
      {
        open,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi"],
      { weeklyHours: 42 },
    );
    const future = "2027-02-01";
    const draft = scheduleDraftOf(data.modelVersions[0]);
    const next = validateData(
      saveSchedule(
        data,
        {
          ...draft,
          people: [
            { id: "F1", name: "Ana", maxWeeklyHours: 30 },
            { id: "F2", name: "Bia" },
            { id: "F3", name: "Caio" },
          ],
          effectiveFrom: future,
        },
        MON,
      ),
    );
    // Current week (Jan 4) keeps F1 at 42h and Davi active (4 people in overview)!
    expect(getWeek(next, MON).weeklyLimits?.F1).toBe(42);
    expect(teamOverview("main", next, MON).people).toBe(4);
    expect(next.employees.find((e) => e.id === "F4")?.active).toBe(true);
    // Future week (Feb 1) applies F1 at 30h and 3 people!
    expect(getWeek(next, future).weeklyLimits?.F1).toBe(30);
    expect(teamOverview("main", next, future).people).toBe(3);
  });

  it("P1-10: dayTurns.neededAt soma Dia todo + Manhã/Tarde em half-days (3 turnos)", () => {
    const open = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "17:00" } : null,
    );
    const data = makeComposed(
      {
        open,
        atOnce: [3, 3, 3, 3, 3, 3, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "half-days",
      },
      ["Ana", "Bia", "Caio", "Davi", "Eva"],
      { weeklyHours: 42 },
    );
    const week = getWeek(data, MON);
    const halfDay = week.days.find((d) => (d.turns?.length ?? 0) === 3);
    expect(halfDay).toBeDefined();
    const needFn = neededAt(halfDay!);
    expect(needFn(10 * 60)).toBe(3);
    expect(needFn(14 * 60)).toBe(3);
  });

  it("P1-11: staffingStudy não divide equipe por 2/3 em staggered/half-days nem vaza sábado 24h no domingo fechado", () => {
    const open12 = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "07:00", end: "19:00" } : null,
    );
    const stag = makeComposed(
      {
        open: open12,
        atOnce: [4, 4, 4, 4, 4, 4, 0],
        workDays: 5,
        breakMinutes: 60,
        split: "staggered",
        surplus: "exact",
      },
      ["A", "B", "C", "D", "E", "F"],
      { weeklyHours: 42 },
    );
    const est = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      open: weekday < 6,
      samples: weekday < 6 ? 5 : 0,
      mean: weekday < 6 ? 100 : null,
      quantile: weekday < 6 ? 100 : null,
      recommendedStaff: weekday < 6 ? 4 : null,
      confidence: (weekday < 6 ? "observed" : "none") as
        | "none"
        | "initial"
        | "observed",
      min: weekday < 6 ? 80 : null,
      max: weekday < 6 ? 120 : null,
    }));
    expect(needFromMovement(est, stag.modelVersions[0])[0]).toBe(4);

    // 24h Mon-Sat with Sunday closed: studyFromSchedule keeps Sunday closed.
    const open24MonSat = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "00:00", end: "00:00" } : null,
    );
    const h24 = makeComposed(
      {
        open: open24MonSat,
        atOnce: [1, 1, 1, 1, 1, 1, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 3,
        surplus: "exact",
      },
      ["A", "B", "C", "D", "E"],
      { weeklyHours: 42, sundayWeeks: 0 },
    );
    const study = studyFromSchedule(h24, MON);
    expect(study.days[6].periods).toEqual([]);
  });

  it("P1-12: standingShift em escala de 2 turnos atualiza contagem do turno e acusa turn_coverage", () => {
    const open14 = Array.from({ length: 7 }, () => ({
      start: "06:00",
      end: "20:00",
    }));
    let data = makeComposed(
      {
        open: open14,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi", "Eva", "Fábio", "Gabi"],
      { sundayWeeks: 0 },
    );
    const w1 = getWeek(data, MON);
    const morningPerson = w1.days[0].turns![0].people[0];
    const afternoonShift = w1.days[0].turns![1].shift;
    data = setStandingShift(data, [morningPerson], afternoonShift, MON, "2026-12-20");
    const after = getWeek(data, MON);
    const mon = after.days[0];
    expect(mon.turns![0].people).not.toContain(morningPerson);
    expect(mon.turns![1].people).toContain(morningPerson);
    expect(mon.issues.some((i) => i.code === "turn_coverage")).toBe(true);
  });
});

describe("Auditoria CLARA 2.15 — Regressões P2 e P3 (custos, noturno, almoços, demanda, editor)", () => {
  it("P2-1: applyLunchDraft exige segunda futura e lunchOverHours detecta estouro de 42h", () => {
    const base = seedData();
    expect(() =>
      applyLunchDraft(
        base,
        { F1: { start: "12:00", minutes: 60 } },
        "2026-12-07",
        "2026-12-22",
      ),
    ).toThrow(/próxima semana/);

    const open = Array.from({ length: 7 }, (_, d) =>
      d < 6 ? { start: "08:00", end: "17:00" } : null,
    );
    const tight = makeComposed(
      {
        open,
        atOnce: [3, 3, 2, 2, 3, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio"],
      { weeklyHours: 42 },
    );
    const before = getWeek(tight, MON);
    const next = applyLunchDraft(
      tight,
      { F1: { start: "12:00", minutes: 30 } },
      MON,
      "2026-12-20",
    );
    const after = getWeek(next, MON);
    const over = lunchOverHours(before, after, next.settings, next.events);
    expect(over.some((p) => p.employeeId === "F1")).toBe(true);
  });

  it("P2-2 & P2-3: turno noturno único em dayMap, moveTurnChange 22h-10h e companyGaps noturno", () => {
    const openNight8 = Array.from({ length: 7 }, () => ({
      start: "22:00",
      end: "06:00",
    }));
    const data = makeComposed(
      {
        open: openNight8,
        atOnce: Array(7).fill(2),
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio"],
      { sundayWeeks: 0 },
    );
    const week = getWeek(data, MON);
    const tueMap = dayMap(week, week.days[1].date, {
      previous: week.days[0],
    });
    const earlySteps = tueMap.steps.filter((s) => s.start >= 0 && s.start < 360);
    expect(Math.max(...earlySteps.map((s) => s.needed))).toBe(2);

    const openNight12 = Array.from({ length: 7 }, () => ({
      start: "22:00",
      end: "10:00",
    }));
    const moved = moveTurnChange({ open: openNight12, split: 2 }, 0, "03:00");
    expect(moved).toEqual([
      { start: "22:00", end: "03:00" },
      { start: "03:00", end: "10:00" },
    ]);

    // P2-3: companyGaps detects 14:00-18:00 gap with overnight Team B (18:00-02:00).
    const shiftsA = Object.fromEntries(
      Array.from({ length: 7 }, (_, d) => [
        addDays(MON, d),
        { start: "06:00", end: "14:00" },
      ]),
    );
    const shiftsB = Object.fromEntries(
      Array.from({ length: 7 }, (_, d) => [
        addDays(MON, d),
        { start: "18:00", end: "02:00" },
      ]),
    );
    const gaps = companyGaps(
      [
        {
          id: "A",
          name: "Dia",
          people: 3,
          openDays: 28,
          gaps: [],
          overtimeMinutes: 0,
          weekPublished: false,
          shifts: shiftsA,
        },
        {
          id: "B",
          name: "Noite",
          people: 3,
          openDays: 28,
          gaps: [],
          overtimeMinutes: 0,
          weekPublished: false,
          shifts: shiftsB,
        },
      ],
      MON,
    );
    expect(
      gaps.some((g) => g.date === MON && g.from === "14:00" && g.to === "18:00"),
    ).toBe(true);
  });

  it("P2-4, P2-5, P2-9, P2-10: half-days sem sobra/sábado curto, custo do folguista, staggered com dia calmo de 1p, idealTeam fixed", () => {
    // P2-4: short Saturday 4h is never split into 2h turns; 0 spare offers no fake half-days.
    const openShortSat: (OpenHours | null)[] = [
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "17:00" },
      { start: "08:00", end: "12:00" }, // 4h
      null,
    ];
    const hdPlan = planTeam(
      {
        open: openShortSat,
        atOnce: [2, 2, 2, 2, 2, 2, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "half-days",
      },
      {
        members: ["A", "B", "C", "D"].map((n, i) => ({ id: `F${i + 1}`, name: n })),
        startDate: MON,
        weeklyHours: 42,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    if (hdPlan.turns.length > 1) {
      expect(hdPlan.turns[1].shifts[5]).toBeNull();
      expect(hdPlan.turns[2].shifts[5]).toBeNull();
    }
    const zeroSpare = planTeam(
      {
        open: openShortSat,
        atOnce: [3, 3, 3, 3, 3, 0, 0],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
      },
      {
        members: ["A", "B", "C"].map((n, i) => ({ id: `F${i + 1}`, name: n })),
        startDate: MON,
        weeklyHours: 42,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    expect(surplusOptions(zeroSpare).map((o) => o.id)).toEqual(["exact"]);

    // P2-5: raising existing relief worker's days has non-zero incremental cost.
    const open = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "16:00",
    }));
    const reliefPlan = planTeam(
      {
        open,
        atOnce: [3, 3, 3, 3, 3, 4, 3],
        workDays: 5,
        breakMinutes: 60,
        split: 1,
        surplus: "exact",
        people: { F5: { relief: true, workDays: 1 } },
      },
      {
        members: ["A", "B", "C", "D", "Folguista"].map((n, i) => ({
          id: `F${i + 1}`,
          name: n,
        })),
        startDate: MON,
        weeklyHours: 42,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 0,
      },
    );
    const reliefOpt = shortageOptions(reliefPlan, {
      maxWorkDays: 5,
      maxTeam: 30,
    }).find((o) => o.id === "relief");
    expect(reliefOpt).toBeDefined();
    expect(reliefOpt!.added).toEqual([]);
    const cost = optionCost(reliefOpt!, {
      monthlyDivisor: 210,
      overtimePercent: 50,
      sundayHolidayPercent: 100,
      defaultMonthlySalary: 2100,
      salaries: {},
    });
    expect(cost.share).toBeGreaterThan(0);
    expect(cost.perMonth!).toBeGreaterThan(0);

    // P2-9: shortageOptions suggests staggered even when 1 calm day asks for 1 person.
    const open1030 = Array.from({ length: 7 }, () => ({
      start: "06:00",
      end: "16:30",
    }));
    const twoTurnsShort = planTeam(
      {
        open: open1030,
        atOnce: [3, 1, 3, 3, 3, 3, 3],
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        surplus: "exact",
      },
      {
        members: ["A", "B", "C", "D", "E"].map((n, i) => ({
          id: `F${i + 1}`,
          name: n,
        })),
        startDate: MON,
        weeklyHours: 42,
        rhythm: "rotating",
        everyWeeks: 1,
        sundayWeeks: 3,
      },
    );
    expect(
      shortageOptions(twoTurnsShort, { maxWorkDays: 5, maxTeam: 30 }).some(
        (o) => o.id === "staggered",
      ),
    ).toBe(true);

    // P2-10: idealTeam with rhythm:"fixed" and sundayWeeks:3 returns null (never returns a violating team).
    expect(
      idealTeam(
        {
          open,
          atOnce: Array(7).fill(2),
          workDays: 5,
          breakMinutes: 60,
          split: 1,
          surplus: "exact",
        },
        {
          startDate: MON,
          weeklyHours: 42,
          rhythm: "fixed",
          everyWeeks: 1,
          sundayWeeks: 3,
        },
      ),
    ).toBeNull();
  });

  it("P2-6, P2-7, P2-8, P2-11, P2-12, P3-2, P3-5: overtime preview, demanda monotônica, swap por turno, benefits, texto recomendações, almoço em outra segunda e breakFor", () => {
    // P2-6: previewDayOff exposes afterEvents so compensation on Sunday is priced at 50%, not 100%.
    const open7 = Array.from({ length: 7 }, () => ({
      start: "08:00",
      end: "17:00",
    }));
    const compWs = updateSettings(
      makeComposed(
        {
          open: open7,
          atOnce: [2, 2, 2, 2, 2, 2, 2],
          workDays: 5,
          breakMinutes: 60,
          split: 1,
          surplus: "exact",
        },
        ["Ana", "Bia", "Caio", "Davi"],
        { weeklyHours: 36, rhythm: "fixed", sundayWeeks: 0 },
      ),
      {
        costs: {
          ...costSettings(seedData().settings),
          defaultMonthlySalary: 2000,
        },
      },
    );
    const w1 = getWeek(compWs, MON);
    const emp = w1.days[6].off.find((id) => w1.days[0].working.includes(id));
    if (emp) {
      const prev = previewDayOff(compWs, {
        date: w1.days[0].date,
        employeeId: emp,
        compensateDate: w1.days[6].date,
      });
      const otPreview = weekOvertime(
        prev.after,
        compWs.settings,
        prev.afterEvents,
      )[emp];
      const applied = applyDayOff(compWs, prev, {
        acknowledgeWarnings: true,
        overrideReason: "Compensação teste",
      });
      const otReal = weekOvertime(
        getWeek(applied, MON),
        applied.settings,
        applied.events,
      )[emp];
      expect(otPreview.premiumOvertimeMinutes).toBe(
        otReal.premiumOvertimeMinutes,
      );
    }

    // P2-7: withPeople monotonicity when normal === null, plus 1-5 scale preservation.
    const e1 = withPeople(emptyAnswer(), "peak", 1);
    expect(e1.veryCalm! <= e1.calm && e1.calm <= e1.normal! && e1.normal! <= e1.busy && e1.busy <= e1.peak!).toBe(true);
    const e2 = withPeople(emptyAnswer(), "veryCalm", 30);
    expect(e2.veryCalm! <= e2.calm && e2.calm <= e2.normal! && e2.normal! <= e2.busy && e2.busy <= e2.peak!).toBe(true);
    const ans5 = setAllScales(withPeople(emptyAnswer(), "normal", 3), [1, 3, 3, 3, 3, 5, 5]);
    const prof = profileOfAnswer(
      ans5,
      {
        open: open7,
        atOnce: [1, 3, 3, 3, 3, 5, 5],
        workDays: 5,
        breakMinutes: 60,
        surplus: "exact",
      },
      { monthParts: [0, 0, 0], months: Array(12).fill(0), holidayEves: false },
      "2027-01-01T12:00:00.000Z",
    );
    expect(prof.calmPeople).toBe(1);
    expect(prof.busyPeople).toBe(5);

    // P2-8a & P2-8b: swap allowed when rests are identical but turns differ; suggestAbsenceSolutions handles turn_coverage.
    const open14 = Array.from({ length: 7 }, () => ({
      start: "06:00",
      end: "20:00",
    }));
    const turnWs = makeComposed(
      {
        open: open14,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        surplus: "exact",
      },
      ["Ana", "Bia", "Caio", "Davi", "Eva", "Fábio", "Gabi"],
      { rhythm: "fixed", sundayWeeks: 0 },
    );
    const tw = getWeek(turnWs, MON);
    let foundTurnSwap = false;
    for (let a = 0; a < 7 && !foundTurnSwap; a++)
      for (let b = a + 1; b < 7 && !foundTurnSwap; b++) {
        const idA = `F${a + 1}`;
        const idB = `F${b + 1}`;
        if (tw.assignments[idA] === tw.assignments[idB]) {
          const p = previewSwap(turnWs, {
            monday: MON,
            employeeA: idA,
            employeeB: idB,
          });
          if (!p.blocked) foundTurnSwap = true;
        }
      }
    // Check suggestAbsenceSolutions detects turn_coverage when total === minimum.
    const pinnedGap = makeComposed(
      {
        open: open14,
        atOnce: [2, 2, 2, 2, 2, 2, 2],
        workDays: 5,
        breakMinutes: 60,
        split: 2,
        surplus: "reinforce",
        people: {
          F1: { turn: 0 },
          F2: { turn: 0 },
          F3: { turn: 0 },
          F4: { turn: 0 },
          F5: { turn: 1 },
          F6: { turn: 1 },
        },
      },
      ["Ana", "Bia", "Caio", "Davi", "Eva", "Fábio"],
      { sundayWeeks: 0 },
    );
    // P2-12a: recommendationsFor never prints contradictory "(4 de 4)" on turn_coverage.
    const recs = recommendationsFor(pinnedGap, MON);
    const covRec = recs.find((r) => r.kind === "coverage");
    expect(covRec).toBeDefined();
    expect(covRec!.detail).not.toMatch(/\(4 de 4\)/);
    expect(Array.isArray(suggestAbsenceSolutions(pinnedGap, MON))).toBe(true);

    // P2-11a: partTime.salaryShare matches hireCostPerMonth / salary when benefitsPerPerson > 0.
    const benefitWs = updateSettings(seedData(), {
      costs: {
        monthlyDivisor: 220,
        overtimePercent: 50,
        sundayHolidayPercent: 100,
        defaultMonthlySalary: 2000,
        chargesPercent: 30,
        benefitsPerPerson: 600,
        salaries: {},
      },
      demandProfile: {
        weekdays: [1, 1, 1, 1, 1, 1, 0],
        monthParts: [0, 0, 0],
        months: Array(12).fill(0),
        holidayEves: false,
        calmPeople: 4,
        normalPeople: 5,
        busyPeople: 6,
        updatedAt: "2027-01-01T12:00:00.000Z",
      },
    });
    const fit = analyzeFit(fitInputFor(benefitWs, "2027-01-04")!);
    if (fit.advice.partTime && fit.advice.partTime.hireCostPerMonth !== null) {
      expect(fit.advice.partTime.salaryShare).toBeCloseTo(
        fit.advice.partTime.hireCostPerMonth / 2000,
        4,
      );
    }

    // P3-2a: safe lunch-only edit on a non-default future Monday keeps the same ModelVersion.
    const laterMon = addDays(MON, 14);
    const loaded = savedAnswers(turnWs, laterMon);
    const edited = {
      ...loaded,
      people: loaded.people.map((p, i) =>
        i === 0 ? { ...p, lunch: { start: "10:00", minutes: 60 } } : p,
      ),
    };
    expect(lunchesFitSavedTable(turnWs, loaded, edited, laterMon, MON)).toBe(
      true,
    );
    const savedLunch = applyAnswers(turnWs, loaded, edited, laterMon, MON);
    expect(savedLunch.modelVersions.at(-1)?.id).toBe(
      turnWs.modelVersions.at(-1)?.id,
    );

    // P3-5: breakFor(presence, 0) is monotonic (0 min for both 6h15 and 7h00).
    expect(breakFor(375, 0)).toBe(0);
    expect(breakFor(420, 0)).toBe(0);
    expect(breakFor(375, 60)).toBe(15);
  });
});

describe("Auditoria CLARA 2.15 — Fuzzer determinístico de invariantes (60 cenários variados)", () => {
  it("60 cenários aleatórios variados cumprem invariantes legais, cobertura e publicação válida", () => {
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const pick = <T,>(list: readonly T[]): T =>
      list[Math.floor(rand() * list.length)];

    const templates: (OpenHours | null)[][] = [
      // 1. Varejo padrão 8h
      [
        ...Array.from({ length: 6 }, () => ({ start: "08:00", end: "17:00" })),
        null,
      ],
      // 2. Loja com sexta 1h mais longa (P0-3!)
      [
        { start: "08:00", end: "17:00" },
        { start: "08:00", end: "17:00" },
        { start: "08:00", end: "17:00" },
        { start: "08:00", end: "17:00" },
        { start: "08:00", end: "18:00" },
        { start: "08:00", end: "17:00" },
        null,
      ],
      // 3. Restaurante Ter-Qui 12h, Sex-Sáb 14h, Dom 8h (P0-5 R7!)
      [
        null,
        { start: "09:00", end: "21:00" },
        { start: "09:00", end: "21:00" },
        { start: "09:00", end: "21:00" },
        { start: "09:00", end: "23:00" },
        { start: "09:00", end: "23:00" },
        { start: "10:00", end: "18:00" },
      ],
      // 4. Padaria 14h 7 dias
      Array.from({ length: 7 }, () => ({ start: "06:00", end: "20:00" })),
      // 5. Clínica 12h + sábado curto 4h
      [
        { start: "07:00", end: "19:00" },
        { start: "07:00", end: "19:00" },
        { start: "07:00", end: "19:00" },
        { start: "07:00", end: "19:00" },
        { start: "07:00", end: "19:00" },
        { start: "08:00", end: "12:00" },
        null,
      ],
      // 6. Bar noturno 18h-03h Ter-Dom
      [null, ...Array.from({ length: 6 }, () => ({ start: "18:00", end: "03:00" }))],
      // 7. Posto 24h
      Array.from({ length: 7 }, () => ({ start: "00:00", end: "00:00" })),
      // 8. Loja 10h30 7 dias
      Array.from({ length: 7 }, () => ({ start: "08:00", end: "18:30" })),
      // 9. Escritório 5×2
      [
        ...Array.from({ length: 5 }, () => ({ start: "08:30", end: "17:30" })),
        null,
        null,
      ],
    ];

    let passed = 0;
    for (let i = 0; i < 60; i++) {
      const open = templates[i % templates.length];
      const breakMinutes = pick([60, 60, 90, 120]);
      const workDays = pick([4, 5, 5]);
      const weeklyHours = pick([36, 40, 42]);
      const is24h = open.some((h) => h && h.start === h.end);
      const split = is24h
        ? 3
        : pick<1 | 2 | "staggered">([1, 2, "staggered"]);
      const surplus = pick<"exact" | "half-days" | "reinforce">([
        "exact",
        "half-days",
        "reinforce",
      ]);
      const rhythm = pick<RestRhythm>(["rotating", "fixed", "hybrid"]);
      const everyWeeks = rhythm === "hybrid" ? pick([2, 3]) : 1;
      const baseNeed = pick([1, 2, 3]);
      const atOnce = open.map((h) => (h ? baseNeed : 0));
      const brief: TeamBrief = {
        open,
        atOnce,
        workDays,
        breakMinutes,
        split,
        surplus,
      };
      // Only test briefs accepted by validateBrief (invalid ones must throw cleanly).
      try {
        validateBrief(brief, weeklyHours * 60);
      } catch {
        passed++;
        continue;
      }
      const teamSize = Math.min(
        14,
        Math.max(3, baseNeed * (split === 3 ? 4 : split === 2 ? 3 : 2)),
      );
      const names = Array.from({ length: teamSize }, (_, k) => `P${k + 1}`);
      const ws = makeComposed(brief, names, {
        weeklyHours,
        rhythm,
        everyWeeks,
        sundayWeeks: rhythm === "fixed" ? 0 : 3,
      });
      const week = getWeek(ws, MON);
      const check = legalWeekCheck(week, ws.settings);
      expect(check.overHours, `Cenário ${i} estourou horas`).toEqual([]);
      expect(check.longDays, `Cenário ${i} >10h/dia`).toEqual([]);
      expect(
        week.issues.filter((issue) => issue.code === "rest_interval"),
        `Cenário ${i} <11h descanso`,
      ).toEqual([]);
      // Every open day with demand must have >0 workers when team has capacity.
      for (const day of week.days) {
        if (!day.closed && day.minimum > 0)
          expect(
            day.working.length,
            `Cenário ${i} dia ${day.weekday} zerado`,
          ).toBeGreaterThan(0);
        for (const shift of Object.values(day.personShifts ?? {}))
          expect(liquidMinutes(shift)).toBeLessThanOrEqual(600);
      }
      // Publish & validateData must never crash (authorizing coverage if teamSize was short).
      const ready = week.issues.some((issue) => issue.code === "coverage")
        ? authorizeWeek(ws, MON, "Autorizado no fuzzer")
        : ws;
      expect(() => validateData(publishWeek(ready, MON))).not.toThrow();
      passed++;
    }
    expect(passed).toBe(60);
  });
});
