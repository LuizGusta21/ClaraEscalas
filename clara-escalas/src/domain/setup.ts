import { isCivilDate, requireMonday } from "./dates";
import { holidayCatalog } from "./holidays";
import { liquidMinutes, validateWeeklyHours } from "./hours";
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
import type {
  AppData,
  Holiday,
  HolidayScope,
  Model,
  RestPlan,
  RestRhythm,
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
  const restPlan = setupRestPlan(input);
  rotationSequence(
    input.mode,
    count,
    restPlan ? undefined : input.weeklyPattern,
  );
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
    : validatePattern(input.mode, input.weeklyPattern);
  if (
    !isCivilDate(input.startDate) ||
    input.startDate < "2000-01-01" ||
    input.startDate > "2099-12-31"
  )
    throw new Error("Escolha uma data válida entre 2000 e 2099.");
  requireMonday(input.startDate);
  if (
    input.slotEmployees.length !== count ||
    input.slotEmployees.some(
      (position) =>
        !Number.isInteger(position) || position < 0 || position >= count,
    ) ||
    new Set(input.slotEmployees).size !== count
  )
    throw new Error("Selecione cada pessoa uma única vez na escala inicial.");
  const dayShifts = input.dayShifts
    ? input.dayShifts.map((shift) => ({ ...shift }))
    : legacyDayShifts(input.weekdayShift, input.saturdayShift);
  if (dayShifts.length !== 7)
    throw new Error("Informe o horário dos sete dias da semana.");
  dayShifts.forEach((shift) => liquidMinutes(shift));
  liquidMinutes(input.weekdayShift);
  liquidMinutes(input.saturdayShift);
  const closed = (day: number) =>
    restPlan
      ? !restPlan.openDays.includes(day)
      : isWeeklyModel(input.mode)
        ? !weeklyPattern!.staggered && !weeklyPattern!.workDays.includes(day)
        : day === 6;
  const coverage = input.coverage
    ? [...input.coverage]
    : restPlan
      ? planCoverage(restPlan)
      : defaultCoverage(input.mode, count, weeklyPattern);
  if (
    coverage.length !== 7 ||
    coverage.some(
      (value, day) =>
        !Number.isInteger(value) ||
        value < 0 ||
        value > count ||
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
  if (
    input.monthlySalary !== undefined &&
    (!Number.isFinite(input.monthlySalary) ||
      input.monthlySalary <= 0 ||
      input.monthlySalary > 10_000_000)
  )
    throw new Error("Informe um salário maior que zero ou deixe em branco.");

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
        mode: input.mode,
        effectiveFrom: input.startDate,
        anchorMonday: input.startDate,
        startingPositions: Object.fromEntries(
          input.slotEmployees.map((employeeIndex, slot) => [
            employees[employeeIndex].id,
            slot,
          ]),
        ),
        weekdayShift: {
          ...(input.dayShifts ? dayShifts[0] : input.weekdayShift),
        },
        saturdayShift: {
          ...(input.dayShifts ? dayShifts[5] : input.saturdayShift),
        },
        // Only explicit per-day hours are stored; the legacy pair is read as before.
        ...(input.dayShifts ? { dayShifts } : {}),
        coverage,
        ...(weeklyPattern ? { weeklyPattern } : {}),
        ...(restPlan ? { restPlan } : {}),
        createdAt,
      },
    ],
    events: [],
    holidays: [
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
      ...(input.sundayRestWeeks !== undefined
        ? { sundayRestWeeks: input.sundayRestWeeks }
        : {}),
      ...(segmentOf(input.businessSegment)
        ? { businessSegment: input.businessSegment }
        : {}),
      ...(input.monthlySalary !== undefined
        ? {
            costs: {
              ...DEFAULT_COSTS,
              salaries: {},
              defaultMonthlySalary: input.monthlySalary,
            },
          }
        : {}),
    },
  };
}
