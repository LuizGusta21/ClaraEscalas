import { isCivilDate, requireMonday } from "./dates";
import { holidayCatalog } from "./holidays";
import { validateShift, validateWeeklyHours } from "./hours";
import {
  defaultCoverage,
  isWeeklyModel,
  legacyDayShifts,
  rotationSequence,
  validatePattern,
} from "./rotation";
import {
  buildRestPlan,
  planCoverage,
  validateRestPlan,
  withKeptLoad,
  type RestPlanDraft,
} from "./restPlan";
import { validateSundayRule } from "./sundayRules";
import { segmentOf, validateSegment, weekdayPriority } from "./segments";
import { DEFAULT_COSTS } from "./overtime";
import { divisorFor } from "./laborLaw";
import { validateDemandProfile, type DemandProfile } from "./demandProfile";
import { validateRoutine } from "./personRoutines";
import type {
  AppData,
  Holiday,
  HolidayPolicy,
  HolidayScope,
  Model,
  PersonRoutine,
  RestPlan,
  RestRhythm,
  RuleChange,
  Shift,
  WeeklyPattern,
} from "./types";

export interface SetupRestInput {
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays?: number[];
  /** Only for CUSTOM; regimes define their own work days. */
  workDays?: number;
  /** Optional rest bitmasks per slot (agreed fixed rest days). */
  slots?: number[];
  /** hybrid: swap weekday rests on the weekend turn ("Manter carga cheia"). */
  keepLoad?: boolean;
}

export interface SetupInput {
  experienceLevel?: "essential" | "guided" | "complete";
  companyName: string;
  names: string[];
  mode: Model;
  /** Legacy weekly configuration (work days + distribution) before 2.1. */
  weeklyPattern?: WeeklyPattern;
  startDate: string;
  /** Slot index maps to an employee index in names, in SEQUENCES order. */
  slotEmployees: number[];
  weekdayShift: Shift;
  saturdayShift: Shift;
  /** Seven shifts, Monday … Sunday; overrides the weekday/Saturday pair. */
  dayShifts?: Shift[];
  /** Weekly regimes: days the business opens. */
  openDays?: number[];
  /** Minimum people per weekday; zero on closed days. */
  coverage?: number[];
  /** Weekly regimes: rest rhythm. Without it, the legacy pattern is used. */
  rest?: SetupRestInput;
  contractWeeklyHours?: number;
  employeeWeeklyHours?: (number | undefined)[];
  holidayScope: HolidayScope;
  /** Businesses open on Sunday: Sunday off at least every N weeks (0: off). */
  sundayRestWeeks?: number;
  /** Type of business (segments.ts): rests go to its calmer weekdays first. */
  businessSegment?: string;
  /** Average monthly salary, for cost estimates only (management). */
  monthlySalary?: number;
  /**
   * Schedule composed from the need of each day (2.15), ready from
   * planShape.ruleOfPlan: it replaces the regime, hours, rests and minimums
   * above. The composer stays out of this module, which the engine loads.
   */
  rule?: RuleChange;
  /** Movement answered in the signup (2.15). */
  demandProfile?: DemandProfile;
  /** What happens on the holidays, decided in the signup (2.15). */
  holidayPolicy?: Pick<HolidayPolicy, "mode" | "optional" | "except">;
  /** Dates the manager added or decided one by one in the signup (2.15). */
  holidays?: Holiday[];
  /** The collective agreement allows six work days a week (2.15 signup). */
  sixDaysAgreement?: boolean;
  /** Individual lunch or overtime routines set during signup. */
  personRoutines?: PersonRoutine[];
}

export const REGIME_WORK_DAYS: Partial<Record<Model, number>> = {
  "5X2": 5,
  "4X3": 4,
  "6X1": 6,
};

/** Even, sustainable default: people available per open day, at least one. */
export function suggestedMinimums(
  openDays: number[],
  workDays: number,
  count: number,
): number[] {
  const perDay = Math.max(
    1,
    Math.floor(
      (count * Math.min(workDays, openDays.length)) /
        Math.max(1, openDays.length),
    ),
  );
  return Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day) ? Math.min(count, perDay) : 0,
  );
}

/** Rest plan for a setup draft (also used by previews before saving). */
export function setupRestPlan(
  input: Pick<
    SetupInput,
    "mode" | "openDays" | "rest" | "coverage" | "names" | "businessSegment"
  >,
): RestPlan | undefined {
  if (!isWeeklyModel(input.mode) || !input.rest) return undefined;
  const count = input.names.length;
  const openDays = [...(input.openDays ?? [0, 1, 2, 3, 4, 5])].sort(
    (a, b) => a - b,
  );
  const workDays = REGIME_WORK_DAYS[input.mode] ?? input.rest.workDays ?? 5;
  const draft: RestPlanDraft = {
    openDays,
    workDays,
    rhythm: input.rest.rhythm,
    everyWeeks: input.rest.rhythm === "fixed" ? 1 : input.rest.everyWeeks,
    ...(input.rest.rhythm === "hybrid"
      ? { weekendDays: input.rest.weekendDays ?? [6] }
      : {}),
  };
  if (input.rest.slots) {
    const agreed = validateRestPlan(
      {
        ...draft,
        ...(draft.weekendDays ? { weekendDays: draft.weekendDays } : {}),
        slots: input.rest.slots,
      },
      count,
    );
    return input.rest.keepLoad ? withKeptLoad(agreed) : agreed;
  }
  return buildRestPlan(
    { ...draft, keepLoad: input.rest.keepLoad },
    count,
    input.coverage ?? suggestedMinimums(openDays, workDays, count),
    [],
    weekdayPriority(undefined, input.businessSegment) ?? [],
  );
}

/** Stored holiday decisions are applied separately by getHolidays. */
export function scopedHolidayCatalog(
  year: number,
  scope: HolidayScope = "vitoria-da-conquista",
): Holiday[] {
  return holidayCatalog(year).filter(
    (holiday) =>
      scope === "vitoria-da-conquista" ||
      holiday.level === "national" ||
      (scope === "bahia" && holiday.level === "state"),
  );
}

function cleanName(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Builds an independent workspace; persistence performs the atomic replacement. */
export function createWorkspace(input: SetupInput): AppData {
  if (
    input.experienceLevel !== undefined &&
    !["essential", "guided", "complete"].includes(input.experienceLevel)
  )
    throw new Error("Escolha um nível de uso válido.");
  const companyName = cleanName(input.companyName);
  if (!companyName || companyName.length > 200)
    throw new Error("Informe o nome da unidade, com até 200 caracteres.");
  const count = input.names.length;
  const { rule } = input;
  const mode = rule?.mode ?? input.mode;
  const restPlan = rule?.restPlan
    ? validateRestPlan(rule.restPlan, count)
    : setupRestPlan(input);
  rotationSequence(mode, count, restPlan ? undefined : input.weeklyPattern);
  const names = input.names.map(cleanName);
  if (names.some((name) => !name || name.length > 100))
    throw new Error("Preencha todos os nomes, com até 100 caracteres cada.");
  const uniqueNames = new Set(
    names.map((name) =>
      name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR"),
    ),
  );
  if (uniqueNames.size !== count)
    throw new Error("Use nomes diferentes para identificar cada pessoa.");
  const weeklyPattern = restPlan
    ? undefined
    : validatePattern(mode, input.weeklyPattern);
  if (
    !isCivilDate(input.startDate) ||
    input.startDate < "2000-01-01" ||
    input.startDate > "2099-12-31"
  )
    throw new Error("Escolha uma data válida entre 2000 e 2099.");
  requireMonday(input.startDate);
  if (rule && rule.effectiveFrom !== input.startDate)
    throw new Error("A escala montada começa em outra data. Confira o início.");
  if (
    input.slotEmployees.length !== count ||
    input.slotEmployees.some(
      (position) =>
        !Number.isInteger(position) || position < 0 || position >= count,
    ) ||
    new Set(input.slotEmployees).size !== count
  )
    throw new Error("Selecione cada pessoa uma única vez na escala inicial.");
  const givenShifts = rule?.dayShifts ?? input.dayShifts;
  const dayShifts = givenShifts
    ? givenShifts.map((shift) => ({ ...shift }))
    : legacyDayShifts(input.weekdayShift, input.saturdayShift);
  if (dayShifts.length !== 7)
    throw new Error("Informe o horário dos sete dias da semana.");
  dayShifts.forEach((shift) => validateShift(shift));
  validateShift(input.weekdayShift);
  validateShift(input.saturdayShift);
  rule?.turns?.forEach((turn) =>
    turn.shifts.forEach((shift) => {
      if (shift) validateShift(shift);
    }),
  );
  const closed = (day: number) =>
    restPlan
      ? !restPlan.openDays.includes(day)
      : isWeeklyModel(mode)
        ? !weeklyPattern!.staggered && !weeklyPattern!.workDays.includes(day)
        : day === 6;
  const givenCoverage = rule?.coverage ?? input.coverage;
  const coverage = givenCoverage
    ? [...givenCoverage]
    : restPlan
      ? planCoverage(restPlan)
      : defaultCoverage(mode, count, weeklyPattern);
  if (
    coverage.length !== 7 ||
    coverage.some(
      (value, day) =>
        !Number.isInteger(value) ||
        value < 0 ||
        // The need answered in the signup may be more than the team of today.
        (value > count && !rule?.brief) ||
        (closed(day) && value !== 0),
    )
  )
    throw new Error(
      "Confira o mínimo de pessoas: de zero até o tamanho da equipe, e zero nos dias fechados.",
    );
  if (input.employeeWeeklyHours && input.employeeWeeklyHours.length !== count)
    throw new Error("Confira o limite semanal de cada pessoa.");
  input.employeeWeeklyHours?.forEach(validateWeeklyHours);
  if (
    input.contractWeeklyHours !== undefined &&
    (!Number.isFinite(input.contractWeeklyHours) ||
      input.contractWeeklyHours <= 0 ||
      input.contractWeeklyHours > 168)
  )
    throw new Error(
      "Informe uma carga contratual maior que zero e até 168 horas.",
    );
  if (
    !["vitoria-da-conquista", "bahia", "national"].includes(input.holidayScope)
  )
    throw new Error("Selecione a região dos feriados.");
  validateSundayRule(input.sundayRestWeeks);
  validateSegment(input.businessSegment);
  validateDemandProfile(input.demandProfile);
  if (
    input.monthlySalary !== undefined &&
    (!Number.isFinite(input.monthlySalary) ||
      input.monthlySalary <= 0 ||
      input.monthlySalary > 10_000_000)
  )
    throw new Error("Informe um salário maior que zero ou deixe em branco.");

  input.personRoutines?.forEach((routine) => validateRoutine(routine));
  const createdAt = new Date().toISOString();
  const year = Number(input.startDate.slice(0, 4));
  const employees = names.map((name, position) => ({
    id: `F${position + 1}`,
    name,
    position,
    active: true,
    createdAt,
    ...(input.employeeWeeklyHours?.[position] !== undefined
      ? { maxWeeklyHours: input.employeeWeeklyHours[position] }
      : {}),
  }));
  return {
    schemaVersion: 2,
    revision: 0,
    employees,
    modelVersions: [
      {
        id: crypto.randomUUID(),
        mode,
        effectiveFrom: input.startDate,
        anchorMonday: input.startDate,
        startingPositions: Object.fromEntries(
          input.slotEmployees.map((employeeIndex, slot) => [
            employees[employeeIndex].id,
            slot,
          ]),
        ),
        weekdayShift: {
          ...(givenShifts ? dayShifts[0] : input.weekdayShift),
        },
        saturdayShift: {
          ...(givenShifts ? dayShifts[5] : input.saturdayShift),
        },
        // Only explicit per-day hours are stored; the legacy pair is read as before.
        ...(givenShifts ? { dayShifts } : {}),
        coverage,
        ...(weeklyPattern ? { weeklyPattern } : {}),
        ...(restPlan ? { restPlan } : {}),
        ...(rule?.brief ? { brief: structuredClone(rule.brief) } : {}),
        ...(rule?.turns ? { turns: structuredClone(rule.turns) } : {}),
        createdAt,
      },
    ],
    events: [],
    // The calendar is always rebuilt by getHolidays: with a standing answer,
    // only what was decided one by one needs to be stored.
    holidays: input.holidayPolicy
      ? structuredClone(input.holidays ?? [])
      : [
          ...scopedHolidayCatalog(year, input.holidayScope),
          ...scopedHolidayCatalog(year + 1, input.holidayScope),
        ],
    dismissedHolidays: [],
    publications: [],
    revisions: [],
    overrides: [],
    audit: [],
    settings: {
      experienceLevel: input.experienceLevel ?? "essential",
      showInsights: true,
      companyName,
      timezone: "America/Bahia",
      compensationWindowWeeks: 12,
      contractWeeklyHours: input.contractWeeklyHours,
      nameStyle: "full",
      publicNote: "Em caso de dúvida, converse com a administração.",
      demo: false,
      setupCompletedAt: createdAt,
      holidayScope: input.holidayScope,
      ...(input.holidayPolicy
        ? {
            holidayPolicy: {
              mode: input.holidayPolicy.mode,
              optional: input.holidayPolicy.optional,
              ...(input.holidayPolicy.except?.length
                ? { except: [...input.holidayPolicy.except] }
                : {}),
              updatedAt: createdAt,
            },
          }
        : {}),
      ...(input.demandProfile
        ? { demandProfile: structuredClone(input.demandProfile) }
        : {}),
      ...(input.sixDaysAgreement
        ? { laborAgreement: { sixDays: true, updatedAt: createdAt } }
        : {}),
      ...(input.personRoutines?.length
        ? { personRoutines: structuredClone(input.personRoutines) }
        : {}),
      ...(input.sundayRestWeeks !== undefined
        ? { sundayRestWeeks: input.sundayRestWeeks }
        : {}),
      ...(segmentOf(input.businessSegment)
        ? { businessSegment: input.businessSegment }
        : {}),
      ...(input.monthlySalary !== undefined ||
      (input.contractWeeklyHours !== undefined &&
        divisorFor(input.contractWeeklyHours) !== DEFAULT_COSTS.monthlyDivisor)
        ? {
            costs: {
              ...DEFAULT_COSTS,
              // Hour value from the contract journey (44 h → 220, 42 h →
              // 210, 40 h → 200), a reference to confirm with the accountant.
              ...(input.contractWeeklyHours !== undefined
                ? {
                    monthlyDivisor: Math.min(
                      400,
                      Math.max(1, divisorFor(input.contractWeeklyHours)),
                    ),
                  }
                : {}),
              salaries: {},
              ...(input.monthlySalary !== undefined
                ? { defaultMonthlySalary: input.monthlySalary }
                : {}),
            },
          }
        : {}),
    },
  };
}
