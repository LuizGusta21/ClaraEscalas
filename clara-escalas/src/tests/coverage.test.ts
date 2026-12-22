import { describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { addDays } from "../domain/dates";
import { getLiveWeek, getWeek } from "../domain/engine";
import { legacyDayShifts, MODEL_LABELS } from "../domain/rotation";
import { changeModel, updateSettings } from "../domain/mutations";
import { diagnoseCapacity, suggestOvertimeCover } from "../domain/capacity";
import { capacityHeadline } from "../features/capacity/headline";
import {
  acceptedMinimums,
  adviseCoverageFor,
  applyCoverCalls,
  moreDaysRuleChange,
  planCoverCalls,
} from "../domain/coveragePlan";
import {
  adviseCoverage,
  salaryShareText,
  strategyCostText,
} from "../domain/coverageAdvisor";
import { coverageCaseFor } from "../domain/coveragePlan";
import { sundayOverview } from "../domain/sundays";
import {
  breakEvenHours,
  DEFAULT_COSTS,
  employerCost,
  overtimeCost,
} from "../domain/overtime";
import { CHARGE_PRESETS, chargePresetOf } from "../domain/laborRules";
import {
  applySegment,
  SEGMENTS,
  segmentOf,
  weekdayPriority,
} from "../domain/segments";
import { startingProfile } from "../domain/demandProfile";
import { validateData } from "../data/schema";
import { publishWeek } from "../domain/publication";
import {
  canUse,
  EXPERT_HELP,
  expertHelpOffer,
  FEATURE_TIERS,
  featureLabel,
  type Feature,
} from "../domain/plans";
import type { AppData, Model, RestRhythm } from "../domain/types";

const START = "2027-01-04";
const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };
const SALARY = 2000;

function workspace(
  options: {
    names?: string[];
    mode?: Model;
    openDays?: number[];
    need?: number;
    coverage?: number[];
    rhythm?: RestRhythm;
    everyWeeks?: number;
    workDays?: number;
    hours?: number;
    salary?: number;
    segment?: string;
  } = {},
): AppData {
  const names = options.names ?? ["Ana", "Bia"];
  const mode = options.mode ?? "6X1";
  const openDays = options.openDays ?? [0, 1, 2, 3, 4, 5, 6];
  const weekly = mode !== "M1" && mode !== "M2";
  const rhythm = options.rhythm ?? "rotating";
  const input: SetupInput = {
    companyName: "Unidade",
    names,
    mode,
    startDate: START,
    slotEmployees: names.map((_, index) => index),
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays: weekly ? openDays : [0, 1, 2, 3, 4, 5],
    holidayScope: "national",
    ...(weekly
      ? {
          rest: {
            rhythm,
            everyWeeks:
              rhythm === "fixed"
                ? 1
                : (options.everyWeeks ?? (rhythm === "hybrid" ? 3 : 1)),
            workDays: options.workDays ?? 5,
            ...(rhythm === "hybrid" ? { weekendDays: [6] } : {}),
          },
        }
      : {}),
    coverage:
      options.coverage ??
      Array.from({ length: 7 }, (_, day) =>
        (weekly ? openDays : [0, 1, 2, 3, 4, 5]).includes(day)
          ? Math.min(names.length, options.need ?? 2)
          : 0,
      ),
    contractWeeklyHours: options.hours ?? 44,
    ...(options.salary !== undefined ? { monthlySalary: options.salary } : {}),
    ...(options.segment ? { businessSegment: options.segment } : {}),
  };
  return createWorkspace(input);
}

describe("O caso relatado: 2 pessoas que precisam trabalhar juntas", () => {
  it("6×1 aberto todos os dias e mínimo de 2: não diz que dá conta e mostra o caminho", () => {
    const data = workspace({ salary: SALARY });
    const week = getLiveWeek(data, START);
    expect(week.days.filter((day) => day.working.length < 2)).toHaveLength(2);
    const headline = capacityHeadline(diagnoseCapacity(data, START));
    expect(headline.tone).toBe("bad");
    const advice = adviseCoverageFor(data, START);
    expect(advice.status).toBe("short");
    expect(advice.headline).toBe(
      "Faltam 2 dias de trabalho por semana para ter o mínimo",
    );
    // Overtime cannot cover without removing someone's weekly rest.
    const overtime = advice.strategies.find((s) => s.kind === "overtime")!;
    expect(overtime.covers).toBe(false);
    // Nobody can be called: the card says so instead of "sem custo".
    expect(strategyCostText(overtime)).toBe("nenhuma chamada possível");
    expect(advice.cautions.join(" ")).toContain("CLT, art. 67");
    // A part-time person on two days costs less than one more salary.
    expect(advice.recommended).toBe("part-time");
    const part = advice.strategies[0];
    expect(part.kind).toBe("part-time");
    expect(part.newPersonHours).toEqual([16]);
    expect(part.salaryShare).toBeCloseTo(16 / 44, 6);
    expect(part.costPerMonth).toBeCloseTo((16 / 44) * SALARY, 6);
    const hire = advice.strategies.find((s) => s.kind === "hire")!;
    expect(hire.newPeople).toBe(1);
    expect(hire.costPerMonth).toBe(SALARY);
    expect(advice.strategies.find((s) => s.kind === "fewer")?.covers).toBe(
      false,
    );
    // The real planner never removes the only weekly rest either.
    const plan = planCoverCalls(data, START, 4);
    expect(plan.calls).toBe(0);
    expect(plan.weeks.every((week) => week.skipped === "partial")).toBe(true);
  });

  it("com o domingo livre a cada 3 semanas (sugestão do cadastro), a conta do texto fecha", () => {
    // In the free-Sunday week the weekday rest stays: 5 work days that week.
    const data = workspace({
      salary: SALARY,
      rhythm: "hybrid",
      everyWeeks: 3,
      workDays: 6,
    });
    const advice = adviseCoverageFor(data, START);
    expect(advice.status).toBe("short");
    // The free Sundays belong to the rhythm: no reorganization removes them.
    expect(advice.structuralMissing).toBeCloseTo(2 + 2 / 3, 9);
    expect(advice.workedPersonDays).toBeCloseTo(12 - 2 / 3, 9);
    expect(advice.missingNow).toBeCloseTo(2 + 2 / 3, 9);
    expect(advice.headline).toBe(
      "Faltam 2,7 dias de trabalho por semana para ter o mínimo",
    );
    expect(advice.detail).toBe(
      "O mínimo pede 14 dias de trabalho por semana; 2 pessoas × 6 dias entregam 12, ou 11,3 em média com as folgas a mais (como o domingo livre). 4 de 7 dias abertos têm o mínimo em todas as semanas.",
    );
    // The part-time person covers the real weeks, free Sundays included.
    const part = advice.strategies.find((s) => s.kind === "part-time")!;
    expect(part.covers).toBe(true);
    expect(part.partTimeBasis).toBe("current");
    expect(advice.recommended).toBe("part-time");
  });

  it("5×2 de segunda a sábado e mínimo de 2, com acordo coletivo: hora extra cobre e mostra quanto custa", () => {
    // With a collective agreement for six days (EC 141/2026), the advice of
    // 2.11 holds: calling on the 6th day is the cheapest way.
    const data = workspace({
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      salary: SALARY,
    });
    data.settings.laborAgreement = {
      sixDays: true,
      updatedAt: "2026-12-19T12:00:00.000Z",
    };
    const advice = adviseCoverageFor(data, START);
    expect(advice.status).toBe("short");
    const overtime = advice.strategies.find((s) => s.kind === "overtime")!;
    expect(overtime.covers).toBe(true);
    // Each person works the 6th day: 48 h against 44 h → 4 h of overtime.
    expect(overtime.maxPersonOvertimeHoursPerWeek).toBeCloseTo(4, 6);
    expect(overtime.overtimeHoursPerWeek).toBeCloseTo(8, 6);
    const expected = 8 * (52 / 12) * (SALARY / 220) * 1.5;
    expect(overtime.costPerMonth).toBeCloseTo(expected, 6);
    expect(advice.recommended).toBe("overtime");
    const more = advice.strategies.find((s) => s.kind === "more-days")!;
    expect(more.workDays).toBe(6);
    expect(more.covers).toBe(true);
    expect(more.cautions.join(" ")).toContain("acordo ou convenção coletiva");
    expect(advice.cautions.join(" ")).toContain("Súmula 291");
  });

  it("o mesmo caso sem acordo coletivo (EC 141/2026): não propõe 6 dias de trabalho", () => {
    const data = workspace({
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      salary: SALARY,
    });
    const advice = adviseCoverageFor(data, START);
    expect(advice.status).toBe("short");
    // No "6×1": five work days a week is the limit without an agreement.
    expect(advice.strategies.some((s) => s.kind === "more-days")).toBe(false);
    // Calling on the 6th day every week stays visible, outside the law.
    const overtime = advice.strategies.find((s) => s.kind === "overtime")!;
    expect(overtime.covers).toBe(true);
    expect(overtime.withinPolicy).toBe(false);
    expect(overtime.cautions.join(" ")).toContain("EC 141/2026");
    expect(advice.recommended).not.toBe("overtime");
    expect(advice.recommended).not.toBe("more-days");
    const chosen = advice.strategies.find(
      (s) => s.kind === advice.recommended,
    )!;
    expect(chosen.covers).toBe(true);
    expect(advice.tips.join(" ")).toContain("acordo ou convenção coletiva");
    // Before EC 141 (November 2026) the same team still gets the 2.11 advice.
    const before = workspace({
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      salary: SALARY,
    });
    const nov = adviseCoverage({
      ...coverageCaseFor(before, START),
      law: { ec141: false, weeklyHours: 44, maxWorkDays: 6, agreement: false },
    });
    expect(nov.recommended).toBe("overtime");
    expect(nov.strategies.some((s) => s.kind === "more-days")).toBe(true);
  });

  it("o plano de hora extra vira chamadas auditáveis que cobrem as semanas", () => {
    const data = workspace({
      mode: "5X2",
      openDays: [0, 1, 2, 3, 4, 5],
      salary: SALARY,
    });
    const plan = planCoverCalls(data, START, 4);
    expect(plan.calls).toBe(8);
    expect(plan.overtimeMinutes).toBe(4 * 2 * 4 * 60);
    expect(plan.cost).toBeCloseTo(32 * (SALARY / 220) * 1.5, 6);
    // In 2027 without an agreement, a 6th work day goes beyond EC 141/2026:
    // the plan names who and when, and saving needs the manager's "ciente".
    expect(plan.lawWorkDays).toBe(5);
    expect(plan.lawNotes).toHaveLength(8);
    expect(plan.lawNotes.every((note) => note.workDays === 6)).toBe(true);
    expect(() => applyCoverCalls(data, plan)).toThrow("EC 141/2026");
    const next = applyCoverCalls(data, plan, { acknowledgeLaw: true });
    expect(() => validateData(next)).not.toThrow();
    expect(next.events.filter((event) => event.kind === "extra")).toHaveLength(
      8,
    );
    expect(next.audit.some((entry) => entry.type === "extra_duty")).toBe(true);
    for (let week = 0; week < 4; week++) {
      const live = getLiveWeek(next, addDays(START, week * 7));
      for (const day of live.days.filter((item) => !item.closed))
        expect(day.working.length).toBeGreaterThanOrEqual(day.minimum);
      expect(
        live.issues.some((issue) => issue.code === "consecutive_days"),
      ).toBe(false);
    }
    // The original data is untouched.
    expect(data.events).toHaveLength(0);
  });

  it("passar para 6×1 cobre todos os dias a partir da segunda escolhida", () => {
    for (const mode of ["5X2", "M2"] as Model[]) {
      const data = workspace({ mode, openDays: [0, 1, 2, 3, 4, 5] });
      const from = "2027-02-01";
      const change = moreDaysRuleChange(data, START, 6, from);
      expect(change.mode).toBe("6X1");
      const next = changeModel(data, change);
      expect(() => validateData(next)).not.toThrow();
      for (let week = 0; week < 6; week++) {
        const live = getLiveWeek(next, addDays(from, week * 7));
        for (const day of live.days.filter((item) => !item.closed))
          expect(day.working.length).toBe(2);
      }
      // Weeks before the change keep the old rule.
      expect(getLiveWeek(next, START).model).toBe(mode);
      expect(adviseCoverageFor(next, from).status).toBe("enough");
    }
  });

  it("não chama ninguém na única folga, mesmo quando o rodízio já emendava 7 dias", () => {
    const data = workspace();
    for (let week = 0; week < 6; week++) {
      const monday = addDays(START, week * 7);
      const result = suggestOvertimeCover(data, monday);
      expect(result.suggestions).toHaveLength(0);
    }
  });
});

describe("Preferências do gestor e custos completos", () => {
  it("quem prefere ficar com menos gente vê essa opção sugerida", () => {
    const data = updateSettings(
      workspace({ mode: "5X2", openDays: [0, 1, 2, 3, 4, 5] }),
      {
        staffingPolicy: {
          whenShort: "fewer",
          maxWeeklyOvertimeHours: 10,
          partTimeOk: true,
          updatedAt: new Date().toISOString(),
        },
      },
    );
    expect(adviseCoverageFor(data, START).recommended).toBe("fewer");
  });

  it("limite de hora extra baixo tira a hora extra da sugestão", () => {
    const data = updateSettings(
      workspace({ mode: "5X2", openDays: [0, 1, 2, 3, 4, 5] }),
      {
        staffingPolicy: {
          whenShort: "overtime",
          maxWeeklyOvertimeHours: 2,
          partTimeOk: true,
          updatedAt: new Date().toISOString(),
        },
      },
    );
    const advice = adviseCoverageFor(data, START);
    const overtime = advice.strategies.find((s) => s.kind === "overtime")!;
    expect(overtime.withinPolicy).toBe(false);
    expect(overtime.cautions[0]).toContain("acima das 2 h que você aceita");
    expect(advice.recommended).toBe("part-time");
    // Without part-time either, the full hire is the way.
    const strict = updateSettings(data, {
      staffingPolicy: { ...data.settings.staffingPolicy!, partTimeOk: false },
    });
    expect(adviseCoverageFor(strict, START).recommended).toBe("hire");
  });

  it("encargos e reflexo entram nos dois lados da conta", () => {
    const costs = {
      ...DEFAULT_COSTS,
      salaries: {},
      defaultMonthlySalary: SALARY,
      chargesPercent: 29,
      overtimeReflex: true,
    };
    const plain = overtimeCost(60, 0, {
      ...DEFAULT_COSTS,
      defaultMonthlySalary: SALARY,
    });
    expect(overtimeCost(60, 0, costs)).toBeCloseTo(plain! * 1.29 * (7 / 6), 9);
    expect(employerCost(SALARY, costs)).toBeCloseTo(SALARY * 1.29, 9);
    // Charges cancel in the break-even; the reflex does not.
    expect(breakEvenHours(costs)).toBeCloseTo(220 / (1.5 * (7 / 6)), 9);
    expect(breakEvenHours(DEFAULT_COSTS)).toBeCloseTo(220 / 1.5, 9);
    expect(chargePresetOf(29)).toBe("simples");
    expect(chargePresetOf(62)).toBe("presumido");
    expect(chargePresetOf(undefined)).toBe("none");
    expect(chargePresetOf(40)).toBe("custom");
    expect(CHARGE_PRESETS.map((preset) => preset.percent)).toEqual([0, 29, 62]);
    const data = updateSettings(workspace(), { costs });
    const advice = adviseCoverageFor(data, START);
    const hire = advice.strategies.find((s) => s.kind === "hire")!;
    expect(hire.costPerMonth).toBeCloseTo(SALARY * 1.29, 6);
    expect(hire.salaryShare).toBeCloseTo(1.29, 9);
  });

  it("textos de custo sem salário falam em parte de um salário", () => {
    expect(salaryShareText(0)).toBe("sem custo");
    expect(salaryShareText(0.36)).toBe("≈ 36% de um salário");
    expect(salaryShareText(1)).toBe("≈ 1 salário");
    expect(salaryShareText(1.6)).toBe("≈ 1,6 salários");
  });
});

describe("Tipo de negócio e cadastro", () => {
  it("as folgas e a falta de gente vão para os dias calmos do ramo", () => {
    // Restaurants: Monday and Tuesday are calmer.
    const data = workspace({ segment: "restaurante" });
    expect(data.settings.businessSegment).toBe("restaurante");
    const week = getLiveWeek(data, START);
    const short = week.days
      .filter((day) => day.working.length < 2)
      .map((d) => d.weekday);
    expect(short).toEqual([0, 1]);
    // Bars: Monday to Wednesday calmer, Sunday usual.
    const bar = getLiveWeek(workspace({ segment: "bar" }), START);
    for (const day of bar.days.filter((item) => item.working.length < 2))
      expect(segmentOf("bar")!.weekdays[day.weekday]).toBe(-1);
  });

  it("guarda o salário só em custos e recusa ramo ou salário inválidos", () => {
    const data = workspace({ salary: 1800 });
    expect(data.settings.costs?.defaultMonthlySalary).toBe(1800);
    expect(data.employees.some((employee) => "salary" in employee)).toBe(false);
    expect(() => workspace({ segment: "inexistente" })).toThrow(
      "Escolha um tipo de negócio da lista.",
    );
    expect(() => workspace({ salary: -1 })).toThrow("salário");
  });

  it("cada ramo tem os níveis completos e aplica no questionário sem mexer nas pessoas", () => {
    const profile = startingProfile(
      [2, 2, 2, 2, 2, 3, 0],
      [0, 1, 2, 3, 4, 5],
      "2027-01-01T00:00:00.000Z",
    );
    for (const segment of SEGMENTS) {
      expect(segment.weekdays).toHaveLength(7);
      expect(segment.monthParts).toHaveLength(3);
      expect(segment.months).toHaveLength(12);
      for (const level of [
        ...segment.weekdays,
        ...segment.monthParts,
        ...segment.months,
      ])
        expect([-1, 0, 1]).toContain(level);
      const applied = applySegment(profile, segment, [0, 1, 2, 3, 4, 5]);
      expect(applied.weekdays[6]).toBe(0);
      expect(applied.normalPeople).toBe(profile.normalPeople);
      expect(applied.busyPeople).toBe(profile.busyPeople);
    }
    expect(new Set(SEGMENTS.map((segment) => segment.id)).size).toBe(
      SEGMENTS.length,
    );
    expect(weekdayPriority(undefined, "outro")).toBeUndefined();
    expect(
      weekdayPriority({ weekdays: [1, 0, 0, 0, 0, 0, 0] }, "padaria"),
    ).toEqual([1, 0, 0, 0, 0, 0, 0]);
  });
});

describe("Dados, privacidade e planos", () => {
  it("o esquema aceita as respostas novas e recusa valores fora dos limites", () => {
    const base = updateSettings(workspace({ salary: SALARY }), {
      businessSegment: "padaria",
      staffingPolicy: {
        whenShort: "hire",
        maxWeeklyOvertimeHours: 8,
        partTimeOk: false,
        updatedAt: new Date().toISOString(),
      },
    });
    const withCharges = updateSettings(base, {
      costs: {
        ...base.settings.costs!,
        chargesPercent: 29,
        overtimeReflex: true,
      },
    });
    const valid = validateData(structuredClone(withCharges));
    expect(valid.settings.staffingPolicy?.whenShort).toBe("hire");
    expect(valid.settings.businessSegment).toBe("padaria");
    expect(valid.settings.costs?.chargesPercent).toBe(29);
    expect(valid.settings.costs?.overtimeReflex).toBe(true);
    const broken = structuredClone(withCharges);
    broken.settings.staffingPolicy!.maxWeeklyOvertimeHours = 50;
    expect(() => validateData(broken)).toThrow();
    const charges = structuredClone(withCharges);
    charges.settings.costs!.chargesPercent = 200;
    expect(() => validateData(charges)).toThrow();
    const segment = structuredClone(withCharges);
    segment.settings.businessSegment = "xyz";
    expect(() => validateData(segment)).toThrow();
    expect(() =>
      updateSettings(withCharges, {
        staffingPolicy: {
          ...withCharges.settings.staffingPolicy!,
          whenShort: "x" as never,
        },
      }),
    ).toThrow("Escolha o que fazer quando faltar gente.");
  });

  it("nada da conta de custos ou das respostas entra na publicação da equipe", () => {
    // Fully covered week (publication refuses weeks below the minimum).
    const covered = workspace({
      mode: "6X1",
      openDays: [0, 1, 2, 3, 4, 5],
      salary: SALARY,
      segment: "padaria",
    });
    const data = updateSettings(covered, {
      costs: {
        ...DEFAULT_COSTS,
        salaries: {},
        defaultMonthlySalary: SALARY,
        chargesPercent: 29,
        overtimeReflex: true,
      },
      staffingPolicy: {
        whenShort: "overtime",
        maxWeeklyOvertimeHours: 10,
        partTimeOk: true,
        updatedAt: new Date().toISOString(),
      },
    });
    const published = publishWeek(data, START);
    const snapshot = JSON.stringify(published.publications.at(-1)!.snapshot);
    for (const forbidden of [
      "chargesPercent",
      "overtimeReflex",
      "staffingPolicy",
      "businessSegment",
      "2000",
      "padaria",
    ])
      expect(snapshot).not.toContain(forbidden);
  });

  it("na fase de teste, todo recurso fica liberado e o pacote aparece só como selo", () => {
    for (const feature of Object.keys(FEATURE_TIERS) as Feature[]) {
      expect(canUse(feature)).toBe(true);
      const label = featureLabel(feature);
      if (FEATURE_TIERS[feature] === "essencial") expect(label).toBeNull();
      else expect(label).toMatch(/· liberado no teste$/);
    }
    expect(featureLabel("coverageAdvisor")).toBe("Premium · liberado no teste");
  });

  it("com a cobrança ligada, só o pacote certo libera; riscos seguem no Essencial", () => {
    expect(canUse("advancedSuggestions", "essencial", false)).toBe(false);
    expect(canUse("advancedSuggestions", "profissional", false)).toBe(false);
    expect(canUse("advancedSuggestions", "premium", false)).toBe(true);
    expect(canUse("schedule", "essencial", false)).toBe(true);
    expect(featureLabel("advancedSuggestions")).toBe(
      "Premium · liberado no teste",
    );
  });

  it("ajuda de especialista fica desligada até existir um canal real e seguro", () => {
    expect(EXPERT_HELP).toBeNull();
    expect(expertHelpOffer(null)).toBeNull();
    const help = {
      title: "Ajuda para configurar",
      description: "Uma conversa para montar a escala com você.",
      label: "Conversar",
      href: "https://exemplo.com.br/ajuda",
    };
    expect(expertHelpOffer(help)).toBe(help);
    expect(
      expertHelpOffer({ ...help, href: "mailto:ajuda@exemplo.com.br" }),
    ).not.toBeNull();
    expect(
      expertHelpOffer({ ...help, href: "javascript:alert(1)" }),
    ).toBeNull();
    expect(
      expertHelpOffer({ ...help, href: "http://exemplo.com.br" }),
    ).toBeNull();
    expect(expertHelpOffer({ ...help, href: "sem link" })).toBeNull();
    expect(expertHelpOffer({ ...help, label: " " })).toBeNull();
  });
});

describe("Escalas reais: o resumo nunca diz que dá conta quando falta gente", () => {
  it("todos os regimes, ritmos, equipes e mínimos", () => {
    const openSets = [
      [0, 1, 2, 3, 4, 5],
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4],
      [1, 2, 3, 4, 5, 6],
      [0, 2, 4, 5],
    ];
    let weeks = 0;
    for (const count of [2, 3, 5, 8, 13])
      for (const mode of ["M1", "M2", "5X2", "4X3", "6X1", "CUSTOM"] as Model[])
        for (const openDays of mode === "M1" || mode === "M2"
          ? [openSets[0]]
          : openSets)
          for (const rhythm of (mode === "M1" || mode === "M2"
            ? ["rotating"]
            : ["fixed", "rotating", "hybrid"]) as RestRhythm[])
            for (const need of [1, Math.ceil(count / 2), count - 1, count]) {
              const workDays = mode === "CUSTOM" ? 3 : 5;
              const days =
                mode === "M1" || mode === "M2" ? [0, 1, 2, 3, 4, 5] : openDays;
              const regimeDays =
                mode === "5X2"
                  ? 5
                  : mode === "4X3"
                    ? 4
                    : mode === "6X1"
                      ? 6
                      : mode === "CUSTOM"
                        ? 3
                        : 5;
              if (regimeDays > days.length) continue;
              if (
                rhythm === "hybrid" &&
                (!days.includes(6) || days.length - regimeDays < 1)
              )
                continue;
              if (
                rhythm === "hybrid" &&
                days.filter((day) => day !== 6).length <
                  days.length - regimeDays
              )
                continue;
              const names = Array.from(
                { length: count },
                (_, index) => `P${index + 1}`,
              );
              let data: AppData;
              try {
                data = workspace({
                  names,
                  mode,
                  openDays: days,
                  need,
                  rhythm,
                  workDays,
                });
              } catch (cause) {
                throw new Error(
                  `${count} ${MODEL_LABELS[mode]} ${days.join("")} ${rhythm} ${need}: ${(cause as Error).message}`,
                );
              }
              const advice = adviseCoverageFor(data, START);
              expect(adviseCoverage(coverageCaseFor(data, START)).status).toBe(
                advice.status,
              );
              // The detail adds up to the headline, extra rests included.
              expect(
                advice.neededPersonDays -
                  advice.workedPersonDays +
                  advice.surplusPersonDays,
              ).toBeCloseTo(advice.missingNow, 9);
              expect(advice.workedPersonDays).toBeLessThanOrEqual(
                advice.availablePersonDays + 1e-9,
              );
              for (let offset = 0; offset < 6; offset++) {
                const monday = addDays(START, offset * 7);
                const week = getWeek(data, monday);
                weeks++;
                for (const day of week.days.filter((item) => !item.closed)) {
                  // Every person is exactly in one list.
                  const lists = [
                    ...day.working,
                    ...day.off,
                    ...day.unavailable,
                  ];
                  expect(new Set(lists).size).toBe(lists.length);
                  expect(lists.length).toBe(count);
                }
                const open = week.days.filter(
                  (day) => !day.closed && !day.holiday,
                );
                const short = open.some(
                  (day) => day.working.length < day.minimum,
                );
                const headline = capacityHeadline(
                  diagnoseCapacity(data, monday),
                );
                if (headline.tone === "ok") expect(short).toBe(false);
                if (advice.status === "enough") expect(short).toBe(false);
              }
            }
    expect(weeks).toBeGreaterThan(2_000);
  }, 120_000);
});

describe("Cada opção, aplicada pela ação real, faz o que promete", () => {
  const modeOf = (workDays: number): Model =>
    workDays === 6
      ? "6X1"
      : workDays === 5
        ? "5X2"
        : workDays === 4
          ? "4X3"
          : "CUSTOM";
  const names = (count: number) =>
    Array.from({ length: count }, (_, index) => `P${index + 1}`);
  const below = (data: AppData, from: string, weeks = 12) => {
    let count = 0;
    for (let week = 0; week < weeks; week++)
      for (const day of getLiveWeek(data, addDays(from, week * 7)).days)
        if (!day.closed && day.working.length < day.minimum) count++;
    return count;
  };

  it("reorganizar, mais dias, menos gente e contratar: zero dia abaixo do mínimo prometido, nos três ritmos", () => {
    let checked = 0;
    for (const rhythm of ["hybrid", "rotating", "fixed"] as RestRhythm[])
      for (const openDays of [
        [0, 1, 2, 3, 4, 5, 6],
        [0, 1, 2, 3, 4, 5],
        [1, 2, 3, 4, 5, 6],
      ])
        for (const count of [2, 3, 5, 7])
          for (const workDays of [4, 5, 6])
            for (const need of [1, Math.ceil(count / 2), count - 1, count])
              for (const segment of [undefined, "loterica", "padaria"]) {
                if (need < 1 || workDays > openDays.length) continue;
                if (rhythm === "hybrid" && !openDays.includes(6)) continue;
                const setup = (people: number) =>
                  workspace({
                    names: names(people),
                    mode: modeOf(workDays),
                    openDays,
                    need,
                    rhythm,
                    workDays,
                    segment,
                  });
                let data: AppData;
                try {
                  data = setup(count);
                } catch {
                  continue;
                }
                const advice = adviseCoverageFor(data, START);
                const from = addDays(START, 14);
                for (const strategy of advice.strategies) {
                  if (strategy.kind === "hire") {
                    if (count + strategy.newPeople > 30) continue;
                    expect(
                      below(setup(count + strategy.newPeople), START),
                    ).toBe(0);
                    checked++;
                  }
                  if (
                    !["redistribute", "more-days", "fewer"].includes(
                      strategy.kind,
                    )
                  )
                    continue;
                  const days =
                    strategy.kind === "more-days"
                      ? strategy.workDays!
                      : workDays;
                  const coverage =
                    strategy.kind === "fewer"
                      ? acceptedMinimums(data, START, strategy.shortDays!)
                      : undefined;
                  const next = changeModel(
                    data,
                    moreDaysRuleChange(data, START, days, from, coverage),
                  );
                  // "Fewer" promises the lowered minimums; the others, the minimums.
                  expect(
                    below(next, from),
                    `${rhythm} ${openDays.join("")} ${count}p ${workDays}d mínimo ${need} ${segment ?? "-"}: ${strategy.kind}`,
                  ).toBe(0);
                  checked++;
                }
              }
    expect(checked).toBeGreaterThan(500);
  }, 120_000);

  it("6×1 com domingo livre: menos gente baixa o domingo também, e a escala nova cumpre", () => {
    const data = workspace({
      salary: SALARY,
      rhythm: "hybrid",
      everyWeeks: 3,
      workDays: 6,
    });
    const advice = adviseCoverageFor(data, START);
    const fewer = advice.strategies.find((s) => s.kind === "fewer")!;
    // Two weekdays and Sunday (free Sundays come on top of the weekday rest).
    expect(fewer.shortDays!.map((day) => day.weekday)).toContain(6);
    expect(fewer.shortDays).toHaveLength(3);
    expect(fewer.coveredDays).toBe(4);
    const from = addDays(START, 14);
    const next = changeModel(
      data,
      moreDaysRuleChange(
        data,
        START,
        6,
        from,
        acceptedMinimums(data, START, fewer.shortDays!),
      ),
    );
    expect(below(next, from)).toBe(0);
  });

  it("hora extra planejada nunca tira o domingo livre que a regra pede", () => {
    let planned = 0;
    for (const count of [2, 3, 4, 5, 6])
      for (const need of [count - 1, count])
        for (const workDays of [5, 6]) {
          if (need < 1) continue;
          const data = workspace({
            names: names(count),
            mode: modeOf(workDays),
            need,
            rhythm: "hybrid",
            everyWeeks: 3,
            workDays,
          });
          const breaches = (state: AppData) =>
            sundayOverview(state, START, {
              lookback: 0,
              horizon: 12,
            }).people.map((person) => person.breach ?? "");
          const before = breaches(data);
          const plan = planCoverCalls(data, START, 6);
          planned += plan.calls;
          const after = breaches(
            plan.calls
              ? applyCoverCalls(data, plan, { acknowledgeLaw: true })
              : data,
          );
          after.forEach((date, index) => {
            if (date)
              expect(before[index] && date >= before[index]).toBeTruthy();
          });
        }
    expect(planned).toBeGreaterThan(0);
  }, 120_000);

  it("o conselho também não conta com chamada no domingo livre", () => {
    // Three people in 6×1, everyone needed on Sunday: the only way to cover
    // the Sunday is to call the person on their free Sunday.
    const data = workspace({
      names: ["Ana", "Bia", "Caio"],
      need: 3,
      rhythm: "hybrid",
      everyWeeks: 3,
      workDays: 6,
    });
    const strict = adviseCoverage(coverageCaseFor(data, START));
    const loose = adviseCoverage({
      ...coverageCaseFor(data, START),
      sundayRule: 0,
    });
    const sundayCovered = (advice: typeof strict) =>
      advice.strategies.find((s) => s.kind === "overtime")?.missingPerWeek ??
      Infinity;
    expect(sundayCovered(strict)).toBeGreaterThan(sundayCovered(loose));
  });
});
