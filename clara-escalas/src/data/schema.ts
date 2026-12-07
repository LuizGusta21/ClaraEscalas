import {
  rotationSequence,
  MIN_TEAM,
  MAX_TEAM,
  isRestDay,
  isClosedWeekday,
  validatePattern,
  isWeeklyModel,
  closedOn,
  effectivePlan,
  restAssignmentFor,
  shiftForWeekday,
} from "../domain/rotation";
import { z } from "zod";
import type { AppData } from "../domain/types";
import { coverageFingerprint, fingerprint, sameShift } from "../domain/engine";
import { liquidMinutes } from "../domain/hours";
import { validateStaffingInput } from "../domain/staffing";
import { closedMaskOf, validateRestPlan } from "../domain/restPlan";
import { validateCostSettings, validateDailyLimit } from "../domain/overtime";
import { isCivilDate, weekdayOf, weeksBetween } from "../domain/dates";
import {
  validateDemandProfile,
  type DemandProfile,
} from "../domain/demandProfile";
import { validateStaffingPolicy } from "../domain/staffingPolicy";
import { segmentOf } from "../domain/segments";

const text = z.string().max(2000);
const id = z
  .string()
  .min(1)
  .max(150)
  .refine(
    (value) => !["__proto__", "prototype", "constructor"].includes(value),
    "Identificador reservado.",
  );
const timestamp = z.string().datetime({ offset: true });
// Same rule as before (a real calendar date at noon UTC), with the memoized
// date helpers: workspaces hold thousands of dates and are checked on every save.
const civilDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => isCivilDate(value), "Data inválida.");
const monday = civilDate.refine(
  (value) => isCivilDate(value) && weekdayOf(value) === 0,
  "A referência deve ser uma segunda-feira.",
);
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const shift = z
  .object({
    start: clock,
    end: clock,
    breakMinutes: z.number().int().min(0).max(960),
  })
  .refine((value) => {
    try {
      liquidMinutes(value);
      return true;
    } catch {
      return false;
    }
  }, "Horário inválido: confira entrada, saída e intervalo.");
const model = z.enum(["M1", "M2", "5X2", "4X3", "6X1", "CUSTOM"]);
const weeklyPattern = z
  .object({
    workDays: z.array(z.number().int().min(0).max(6)).min(1).max(6),
    staggered: z.boolean(),
  })
  .refine(
    (v) => new Set(v.workDays).size === v.workDays.length,
    "Jornada com dias repetidos.",
  );
const restDay = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(5),
  z.number().int().min(129).max(254),
]);
const weekdayList = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, "Dias repetidos.");
const restPlanSchema = z.object({
  openDays: weekdayList,
  workDays: z.number().int().min(1).max(6),
  rhythm: z.enum(["fixed", "rotating", "hybrid"]),
  everyWeeks: z.number().int().min(1).max(4),
  slots: z.array(z.number().int().min(0).max(127)).min(MIN_TEAM).max(MAX_TEAM),
  weekendDays: z.array(z.number().int().min(5).max(6)).min(1).max(2).optional(),
  turnSlots: z
    .array(z.number().int().min(0).max(127))
    .min(MIN_TEAM)
    .max(MAX_TEAM)
    .optional(),
});
const weekRestInfo = z.object({
  rhythm: z.enum(["fixed", "rotating", "hybrid"]),
  everyWeeks: z.number().int().min(1).max(4),
  openDays: weekdayList,
  workDays: z.number().int().min(1).max(6),
  weekendDays: z.array(z.number().int().min(5).max(6)).min(1).max(2).optional(),
  cycleLength: z
    .number()
    .int()
    .min(1)
    .max(MAX_TEAM * 4),
});
const employee = z.object({
  id,
  name: z.string().trim().min(1).max(100),
  position: z
    .number()
    .int()
    .min(0)
    .max(MAX_TEAM - 1),
  active: z.boolean(),
  createdAt: timestamp,
  maxWeeklyHours: z.number().positive().max(168).optional(),
  team: z.string().trim().min(1).max(40).optional(),
});
const employees = z
  .array(employee)
  .min(MIN_TEAM)
  .max(MAX_TEAM)
  .refine(
    (items) =>
      new Set(items.map((e) => e.id)).size === items.length &&
      new Set(items.map((e) => e.position)).size === items.length &&
      items.every((e) => e.active),
    "Equipe inválida: confira pessoas, IDs e posições.",
  );
const roster = z
  .array(employee)
  .min(MIN_TEAM)
  .max(10000)
  .refine(
    (items) =>
      new Set(items.map((e) => e.id)).size === items.length &&
      items.filter((e) => e.active).length >= MIN_TEAM &&
      items.filter((e) => e.active).length <= MAX_TEAM,
    "Equipe inválida.",
  );
const holiday = z
  .object({
    id,
    date: civilDate,
    title: z.string().trim().min(1).max(200),
    level: z.enum(["national", "state", "municipal", "optional", "custom"]),
    sourceUrl: z
      .string()
      .max(2048)
      .refine((value) => {
        try {
          return ["https:", "http:"].includes(new URL(value).protocol);
        } catch {
          return false;
        }
      }, "Fonte deve ser um endereço http ou https.")
      .optional(),
    referenceYear: z.number().int().min(1).max(9999).optional(),
    verification: z.enum(["confirmed", "projected", "needs_review"]),
    operation: z.enum(["open", "special_hours", "closed", "needs_review"]),
    specialHours: shift.optional(),
    note: text.optional(),
    validatedBy: text.optional(),
  })
  .refine(
    (value) =>
      value.operation !== "special_hours" || Boolean(value.specialHours),
    "Informe o horário especial.",
  );
const issue = z.object({
  code: z.string().min(1).max(100),
  severity: z.enum(["warning", "error"]),
  message: text,
  date: civilDate.optional(),
  employeeId: id.optional(),
  authorized: z.boolean().optional(),
});
const peopleIds = z
  .array(id)
  .max(MAX_TEAM)
  .refine(
    (items) => new Set(items).size === items.length,
    "Colaborador duplicado.",
  );
const scheduleDay = z
  .object({
    date: civilDate,
    weekday: z.number().int().min(0).max(6),
    label: text,
    working: peopleIds,
    off: peopleIds,
    unavailable: peopleIds,
    closed: z.boolean(),
    holiday: holiday.optional(),
    shift,
    personShifts: z.record(id, shift).optional(),
    extra: peopleIds.optional(),
    dayOff: peopleIds.optional(),
    minimum: z.number().int().min(0).max(MAX_TEAM),
    issues: z.array(issue),
  })
  .refine(
    (day) =>
      (!day.closed || day.working.length === 0) &&
      day.working.every(
        (person) =>
          !day.off.includes(person) && !day.unavailable.includes(person),
      ) &&
      (day.extra ?? []).every((person) => day.working.includes(person)) &&
      (day.dayOff ?? []).every((person) => day.off.includes(person)) &&
      Object.keys(day.personShifts ?? {}).every((person) =>
        day.working.includes(person),
      ),
    "A escala contém trabalho em folga, ausência ou dia fechado.",
  );
const week = z
  .object({
    monday,
    model,
    modelVersionId: id,
    weeklyPattern: weeklyPattern.optional(),
    restRhythm: weekRestInfo.optional(),
    cycleWeek: z
      .number()
      .int()
      .min(1)
      .max(MAX_TEAM * 4),
    companyName: text,
    publicNote: text,
    nameStyle: z.enum(["full", "first"]),
    employees,
    days: z.array(scheduleDay).length(7),
    assignments: z.record(id, restDay),
    minutes: z.record(id, z.number().int().min(0).max(10080)),
    weeklyLimits: z.record(id, z.number().positive().max(168)).optional(),
    issues: z.array(issue),
    adjusted: z.boolean(),
    equityPending: z.boolean(),
  })
  .superRefine((value, ctx) => {
    const ids = new Set(value.employees.map((person) => person.id));
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const samePeople = (a: string[], b: string[]) => {
      if (a.length !== b.length) return false;
      const set = new Set(b);
      return a.every((person) => set.has(person));
    };
    if (Object.keys(value.weeklyLimits ?? {}).some((key) => !ids.has(key)))
      fail("Limite semanal associado a uma pessoa fora da escala.");
    if (
      Object.keys(value.assignments).length !== ids.size ||
      Object.keys(value.minutes).length !== ids.size ||
      [...Object.keys(value.assignments), ...Object.keys(value.minutes)].some(
        (key) => !ids.has(key),
      )
    )
      fail("Colaboradores da escala inconsistentes.");
    const rhythm = value.restRhythm;
    if (rhythm) {
      // Plans from 2.1: the exact multiset is checked against the rule in appDataSchema.
      if (!isWeeklyModel(value.model))
        fail("Ritmo de folgas incompatível com o modelo da publicação.");
      const closedMask = closedMaskOf(rhythm.openDays);
      if (
        Object.values(value.assignments).some(
          (rest) => rest < 128 || ((rest - 128) & closedMask) !== closedMask,
        )
      )
        fail("Folgas inconsistentes com os dias de funcionamento.");
    } else
      try {
        validatePattern(value.model, value.weeklyPattern);
        const sequence = rotationSequence(
          value.model,
          Math.max(MIN_TEAM, Math.min(MAX_TEAM, ids.size)),
          value.weeklyPattern,
        );
        const expected = [...sequence].sort((a, b) => a - b);
        const actual = Object.values(value.assignments).sort((a, b) => a - b);
        if (JSON.stringify(expected) !== JSON.stringify(actual))
          fail(
            "A distribuição de folgas não corresponde ao modelo da publicação.",
          );
      } catch (error) {
        fail((error as Error).message);
      }
    if (value.days.some((day, index) => day.weekday !== index))
      fail(
        "A semana deve conter os sete dias, de segunda a domingo, em ordem.",
      );
    for (const day of value.days) {
      const expected = new Date(`${value.monday}T12:00:00Z`);
      if (Number.isNaN(expected.valueOf())) continue;
      expected.setUTCDate(expected.getUTCDate() + day.weekday);
      if (
        day.date !== expected.toISOString().slice(0, 10) ||
        [...day.working, ...day.off, ...day.unavailable].some(
          (person) => !ids.has(person),
        )
      )
        fail("Dia ou colaborador inválido na escala.");
      const extra = day.extra ?? [];
      const extraSet = new Set(extra);
      const unavailableSet = new Set(day.unavailable);
      const resting = [...ids].filter((person) =>
        isRestDay(value.assignments[person], day.weekday),
      );
      const restingSet = new Set(resting);
      const dayOff = day.dayOff ?? [];
      if (
        dayOff.some(
          (person) => restingSet.has(person) || unavailableSet.has(person),
        )
      )
        fail("Folga avulsa em quem já folgava ou estava ausente.");
      const expectedOff = [
        ...resting.filter((person) => !extraSet.has(person)),
        ...dayOff,
      ];
      const offSet = new Set(expectedOff);
      const expectedWorking = day.closed
        ? []
        : [...ids].filter(
            (person) => !offSet.has(person) && !unavailableSet.has(person),
          );
      if (
        !samePeople(day.off, expectedOff) ||
        !samePeople(day.working, expectedWorking) ||
        extra.some(
          (person) => !restingSet.has(person) || unavailableSet.has(person),
        )
      )
        fail(
          "Folgas e pessoas em serviço não correspondem às decisões da escala.",
        );
      const closedByRule = rhythm
        ? !rhythm.openDays.includes(day.weekday)
        : isClosedWeekday(value.model, day.weekday, value.weeklyPattern);
      if (
        day.closed !== (closedByRule || day.holiday?.operation === "closed") ||
        (day.closed && day.minimum !== 0)
      )
        fail("Funcionamento inconsistente com os dias de trabalho.");
      if (day.holiday && day.holiday.date !== day.date)
        fail("Feriado com data diferente do dia da escala.");
      if (
        !day.closed &&
        day.working.length < day.minimum &&
        !day.issues.some(
          (entry) => entry.code === "coverage" && entry.severity === "error",
        )
      )
        fail("O déficit de cobertura precisa permanecer visível.");
    }
    const workingSets = value.days.map((day) => new Set(day.working));
    for (const person of ids) {
      const total = value.days.reduce(
        (sum, day, index) =>
          sum +
          (workingSets[index].has(person)
            ? (() => {
                try {
                  return liquidMinutes(day.personShifts?.[person] ?? day.shift);
                } catch {
                  return NaN;
                }
              })()
            : 0),
        0,
      );
      if (value.minutes[person] !== total)
        fail("Horas planejadas inconsistentes com os dias em serviço.");
    }
  });
const step = z
  .object({
    monday,
    employeeA: id,
    employeeB: id,
    beforeA: restDay,
    beforeB: restDay,
  })
  .refine(
    (value) =>
      value.employeeA !== value.employeeB && value.beforeA !== value.beforeB,
    "Selecione duas pessoas com folgas diferentes.",
  );
const base = {
  id,
  createdAt: timestamp,
  reason: text,
  reversedBy: id.optional(),
};
const weekdays = z
  .array(z.number().int().min(0).max(6))
  .max(7)
  .refine(
    (days) => new Set(days).size === days.length,
    "Não repita dias da semana.",
  );
export const staffingInputSchema = z
  .object({
    days: z
      .array(
        z.object({
          weekday: z.number().int().min(0).max(6),
          periods: z
            .array(
              z.object({
                start: z.string().max(5),
                end: z.string().max(5),
                posts: z.number().int().min(1).max(30),
              }),
            )
            .max(12),
        }),
      )
      .length(7),
    weeklyHoursPerPerson: z.number(),
    maxDailyHours: z.number(),
    maxDaysPerWeek: z.number().int(),
    minRestHours: z.number(),
    breakMinutes: z.number().int(),
    reserveFraction: z.number(),
  })
  .superRefine((value, context) => {
    try {
      validateStaffingInput(value);
    } catch (cause) {
      context.addIssue({ code: "custom", message: (cause as Error).message });
    }
  });
export const planningSettingsSchema = z.object({
  sector: z.enum(["lottery", "retail", "food", "dairy", "industry", "other"]),
  observations: z
    .array(
      z.object({ date: civilDate, volume: z.number().min(0).max(10000000) }),
    )
    .max(3660)
    .refine(
      (rows) => new Set(rows.map((row) => row.date)).size === rows.length,
      "Registre um total por data.",
    ),
  minutesPerTask: z.number().min(0.1).max(1440),
  productiveHoursPerDay: z.number().min(0.1).max(16),
  occupancyTarget: z.number().min(0.1).max(1),
  demandQuantile: z.number().min(0.5).max(0.99),
  minimumStaff: z.number().int().min(0).max(10000),
  operatingDays: weekdays.refine(
    (days) => days.length > 0,
    "Selecione pelo menos um dia de funcionamento.",
  ),
  preferences: z
    .array(
      z.object({
        employeeId: id,
        preferredOffDays: weekdays,
        unavailableDays: weekdays,
      }),
    )
    .max(10000)
    .refine(
      (rows) => new Set(rows.map((row) => row.employeeId)).size === rows.length,
      "Preferência duplicada para a mesma pessoa.",
    ),
  continuous: z
    .object({
      posts: z.number().int().min(1).max(10000),
      hoursPerDay: z.number().min(0.1).max(24),
      daysPerWeek: z.number().int().min(1).max(7),
      weeklyHoursPerPerson: z.number().min(0.1).max(168),
      reserveFraction: z.number().min(0).max(0.8),
    })
    .optional(),
  staffing: staffingInputSchema.optional(),
});
const event = z.discriminatedUnion("kind", [
  z.object({
    ...base,
    kind: z.literal("swap"),
    monday,
    steps: z
      .array(step)
      .min(1)
      .max(MAX_TEAM - 1),
    equity: z.enum(["balanced", "pending"]),
  }),
  z
    .object({
      ...base,
      kind: z.literal("absence"),
      employeeId: id,
      start: civilDate,
      end: civilDate,
      category: z.enum(["Falta", "Afastamento", "Férias", "Outro"]),
      privateNote: text,
    })
    .refine(
      (value) =>
        value.end >= value.start &&
        Date.parse(`${value.end}T12:00:00Z`) -
          Date.parse(`${value.start}T12:00:00Z`) <=
          366 * 86_400_000,
      "Período de ausência inválido; o máximo é um ano.",
    ),
  z.object({ ...base, kind: z.literal("reversal"), targetId: id }),
  z.object({
    ...base,
    kind: z.literal("shift"),
    date: civilDate,
    employeeId: id.optional(),
    shift,
  }),
  z.object({
    ...base,
    kind: z.literal("extra"),
    date: civilDate,
    employeeId: id,
  }),
  z.object({
    ...base,
    kind: z.literal("dayoff"),
    date: civilDate,
    employeeId: id,
    coverId: id.optional(),
    compensateDate: civilDate.optional(),
  }),
]);
const money = z.number().positive().max(10_000_000);
const costsSchema = z
  .object({
    defaultMonthlySalary: money.optional(),
    salaries: z.record(id, money).optional(),
    monthlyDivisor: z.number().min(1).max(400),
    overtimePercent: z.number().min(0).max(300),
    sundayHolidayPercent: z.number().min(0).max(300),
    chargesPercent: z.number().min(0).max(150).optional(),
    overtimeReflex: z.boolean().optional(),
  })
  .superRefine((value, context) => {
    try {
      validateCostSettings(value);
    } catch (cause) {
      context.addIssue({ code: "custom", message: (cause as Error).message });
    }
  });
// The movement profile is a perception the manager answers in one minute; its
// validation lives with the domain so screens and imports share the messages.
const profileLevel = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
const profilePeople = z.number().int().min(1).max(MAX_TEAM);
const demandProfileSchema = z
  .object({
    weekdays: z.array(profileLevel).length(7),
    monthParts: z.array(profileLevel).length(3),
    months: z.array(profileLevel).length(12),
    holidayEves: z.boolean(),
    calmPeople: profilePeople,
    normalPeople: profilePeople,
    busyPeople: profilePeople,
    note: z.string().max(500).optional(),
    updatedAt: timestamp,
  })
  .superRefine((value, context) => {
    try {
      validateDemandProfile(value as DemandProfile);
    } catch (cause) {
      context.addIssue({ code: "custom", message: (cause as Error).message });
    }
  });

// Answers about missing people (2.5); validated by the domain function too.
const staffingPolicySchema = z
  .object({
    whenShort: z.enum(["overtime", "hire", "fewer"]),
    maxWeeklyOvertimeHours: z.number().min(0).max(20),
    partTimeOk: z.boolean(),
    updatedAt: timestamp,
  })
  .superRefine((value, context) => {
    try {
      validateStaffingPolicy(value);
    } catch (cause) {
      context.addIssue({ code: "custom", message: (cause as Error).message });
    }
  });

export const appDataSchema = z
  .object({
    schemaVersion: z.union([z.literal(1), z.literal(2)]),
    revision: z.number().int().min(0),
    employees: roster,
    modelVersions: z
      .array(
        z.object({
          id,
          mode: model,
          weeklyPattern: weeklyPattern.optional(),
          restPlan: restPlanSchema.optional(),
          effectiveFrom: monday,
          anchorMonday: monday,
          startingPositions: z.record(
            id,
            z
              .number()
              .int()
              .min(0)
              .max(MAX_TEAM - 1),
          ),
          weekdayShift: shift,
          saturdayShift: shift,
          dayShifts: z.array(shift).length(7).optional(),
          coverage: z.array(z.number().int().min(0).max(MAX_TEAM)).length(7),
          createdAt: timestamp,
        }),
      )
      .min(1),
    events: z.array(event),
    holidays: z.array(holiday),
    dismissedHolidays: z.array(id),
    publications: z.array(
      z.object({
        id,
        weekMonday: monday,
        version: z.number().int().min(1),
        publishedAt: timestamp,
        reportGeneratedAt: timestamp.optional(),
        publishedBy: text,
        modelVersionId: id,
        snapshot: week,
        fingerprint: z.string().min(1),
        fileName: z.string().min(1).max(300),
      }),
    ),
    revisions: z.array(monday),
    overrides: z.array(
      z.object({
        id,
        monday,
        reason: z.string().trim().min(5).max(2000),
        createdAt: timestamp,
        fingerprint: z.string().min(1),
      }),
    ),
    audit: z.array(
      z.object({
        id,
        at: timestamp,
        type: text,
        description: text,
        actor: text,
        before: z.unknown().optional(),
        after: z.unknown().optional(),
      }),
    ),
    settings: z.object({
      experienceLevel: z.enum(["essential", "guided", "complete"]).optional(),
      showInsights: z.boolean().optional(),
      dailyHoursLimit: z.number().min(1).max(24).optional(),
      sundayRestWeeks: z
        .number()
        .int()
        .refine(
          (value) => [0, 2, 3, 7].includes(value),
          "Regra de domingo livre inválida.",
        )
        .optional(),
      demandProfile: demandProfileSchema.optional(),
      staffingPolicy: staffingPolicySchema.optional(),
      businessSegment: z
        .string()
        .refine((value) => Boolean(segmentOf(value)), "Tipo de negócio inválido.")
        .optional(),
      costs: costsSchema.optional(),
      planning: planningSettingsSchema.optional(),
      planningEffectiveFrom: civilDate.optional(),
      standingShifts: z
        .array(
          z.object({
            employeeId: id,
            effectiveFrom: monday,
            shift: shift.nullable(),
          }),
        )
        .max(10000)
        .optional(),
      availabilityVersions: z
        .array(
          z.object({
            effectiveFrom: monday,
            preferences: z
              .array(z.object({ employeeId: id, unavailableDays: weekdays }))
              .max(10000)
              .refine(
                (rows) =>
                  new Set(rows.map((row) => row.employeeId)).size ===
                  rows.length,
                "Indisponibilidade duplicada.",
              ),
          }),
        )
        .max(10000)
        .refine(
          (rows) =>
            new Set(rows.map((row) => row.effectiveFrom)).size === rows.length,
          "Vigência repetida.",
        )
        .optional(),
      companyName: z.string().trim().min(1).max(200),
      timezone: z.literal("America/Bahia"),
      compensationWindowWeeks: z.number().int().min(1).max(26),
      contractWeeklyHours: z.number().positive().max(168).optional(),
      nameStyle: z.enum(["full", "first"]),
      publicNote: text,
      demo: z.boolean(),
      setupCompletedAt: timestamp.optional(),
      holidayScope: z
        .enum(["vitoria-da-conquista", "bahia", "national"])
        .optional(),
    }),
  })
  .superRefine((value, ctx) => {
    const ids = new Set(value.employees.map((person) => person.id));
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (
      value.settings.planning?.preferences.some(
        (preference) => !ids.has(preference.employeeId),
      )
    )
      fail("Preferência vinculada a uma pessoa que não existe na equipe.");
    if (
      value.settings.availabilityVersions?.some((version) =>
        version.preferences.some(
          (preference) => !ids.has(preference.employeeId),
        ),
      )
    )
      fail(
        "Indisponibilidade vinculada a uma pessoa que não existe na equipe.",
      );
    try {
      validateDailyLimit(value.settings.dailyHoursLimit);
      validateCostSettings(value.settings.costs, ids);
    } catch (error) {
      fail((error as Error).message);
    }
    for (const collection of [
      value.modelVersions,
      value.events,
      value.holidays,
      value.publications,
      value.overrides,
      value.audit,
    ])
      if (new Set(collection.map((item) => item.id)).size !== collection.length)
        fail("IDs duplicados no arquivo.");
    for (const version of value.modelVersions) {
      if (
        Object.keys(version.startingPositions).length < MIN_TEAM ||
        Object.keys(version.startingPositions).length > MAX_TEAM ||
        Object.keys(version.startingPositions).some((key) => !ids.has(key)) ||
        new Set(Object.values(version.startingPositions)).size !==
          Object.keys(version.startingPositions).length ||
        Object.values(version.startingPositions).some(
          (position) =>
            position >= Object.keys(version.startingPositions).length,
        )
      )
        fail("Posições do rodízio inconsistentes.");
      const count = Object.keys(version.startingPositions).length;
      if (version.restPlan) {
        if (!isWeeklyModel(version.mode))
          fail("Os rodízios 01 e 02 não usam ritmo de folgas configurável.");
        try {
          validateRestPlan(version.restPlan, count);
        } catch (error) {
          fail((error as Error).message);
        }
        const expected =
          version.mode === "5X2"
            ? 5
            : version.mode === "4X3"
              ? 4
              : version.mode === "6X1"
                ? 6
                : undefined;
        if (expected !== undefined && version.restPlan.workDays !== expected)
          fail("Os dias de trabalho não correspondem ao regime.");
      } else {
        try {
          validatePattern(version.mode, version.weeklyPattern);
        } catch (error) {
          fail((error as Error).message);
        }
        if (isWeeklyModel(version.mode) && !version.weeklyPattern)
          fail("A jornada precisa incluir seus dias de trabalho.");
      }
      if (
        version.coverage.some(
          (n, day) => n > count || (n !== 0 && closedOn(version, day)),
        )
      )
        fail("Confira a cobertura da equipe e dos dias fechados.");
    }
    if (
      new Set(value.modelVersions.map((version) => version.effectiveFrom))
        .size !== value.modelVersions.length
    )
      fail("Vigências de modelos duplicadas.");
    if (
      new Set(value.revisions).size !== value.revisions.length ||
      value.revisions.some(
        (date) =>
          !value.publications.some(
            (publication) => publication.weekMonday === date,
          ),
      )
    )
      fail("Revisão sem publicação original ou duplicada.");
    // Lookups shared by the checks below (every entry of an id, as before).
    const eventsById = new Map<string, (typeof value.events)[number][]>();
    for (const entry of value.events) {
      const list = eventsById.get(entry.id);
      if (list) list.push(entry);
      else eventsById.set(entry.id, [entry]);
    }
    if (
      value.settings.standingShifts?.some((row) => !ids.has(row.employeeId))
    )
      fail("Jornada de colaborador inexistente.");
    for (const item of value.events) {
      if (item.kind === "absence" && !ids.has(item.employeeId))
        fail("Ausência de colaborador inexistente.");
      if (item.kind === "extra" && !ids.has(item.employeeId))
        fail("Chamada extra de colaborador inexistente.");
      if (
        item.kind === "dayoff" &&
        (!ids.has(item.employeeId) ||
          (item.coverId !== undefined &&
            (!ids.has(item.coverId) || item.coverId === item.employeeId)) ||
          item.compensateDate === item.date)
      )
        fail("Folga avulsa inválida.");
      if (item.kind === "shift" && item.employeeId && !ids.has(item.employeeId))
        fail("Horário de colaborador inexistente.");
      if (
        item.kind === "swap" &&
        item.steps.some(
          (entry) => !ids.has(entry.employeeA) || !ids.has(entry.employeeB),
        )
      )
        fail("Troca de colaborador inexistente.");
      if (
        item.kind === "swap" &&
        (item.monday !== item.steps[0]?.monday ||
          item.steps.slice(1).some((entry) => entry.monday <= item.monday))
      )
        fail("A compensação precisa acontecer depois da troca original.");
      if (item.kind === "swap" && item.equity === "balanced") {
        const balance = new Map<string, number>();
        for (const entry of item.steps)
          for (const [person, before, after] of [
            [entry.employeeA, entry.beforeA, entry.beforeB],
            [entry.employeeB, entry.beforeB, entry.beforeA],
          ] as const) {
            balance.set(
              `${person}:${before}`,
              (balance.get(`${person}:${before}`) ?? 0) - 1,
            );
            balance.set(
              `${person}:${after}`,
              (balance.get(`${person}:${after}`) ?? 0) + 1,
            );
          }
        if ([...balance.values()].some((amount) => amount !== 0))
          fail(
            "A troca foi marcada como equilibrada sem recompor os dias de folga.",
          );
      }
      if (
        item.kind === "reversal" &&
        !(eventsById.get(item.targetId) ?? []).some(
          (entry) => entry.kind !== "reversal" && entry.reversedBy === item.id,
        )
      )
        fail("Reversão sem alteração original correspondente.");
      if (
        item.reversedBy &&
        !(eventsById.get(item.reversedBy) ?? []).some(
          (entry) => entry.kind === "reversal" && entry.targetId === item.id,
        )
      )
        fail("Reversão inconsistente.");
    }
    if (
      new Set(
        value.publications.map((item) => `${item.weekMonday}:${item.version}`),
      ).size !== value.publications.length
    )
      fail("Versões publicadas duplicadas.");
    // One-off decisions keep their record even after a later reversal.
    const decidedByDate = new Map<string, (typeof value.events)[number][]>();
    for (const event of value.events)
      if ("date" in event && event.date !== undefined) {
        const dates = [event.date];
        if (event.kind === "dayoff" && event.compensateDate)
          dates.push(event.compensateDate);
        for (const date of dates) {
          const list = decidedByDate.get(date);
          if (list) list.push(event);
          else decidedByDate.set(date, [event]);
        }
      }
    // Override decision contexts, parsed once instead of once per publication.
    const overrideContexts = new Map<string, unknown>();
    const contextOf = (raw: string): unknown => {
      if (!overrideContexts.has(raw)) {
        let parsed: unknown = undefined;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = undefined;
        }
        overrideContexts.set(raw, parsed);
      }
      return overrideContexts.get(raw);
    };
    for (const publication of value.publications) {
      const snapshot = publication.snapshot;
      const rule = value.modelVersions.find(
        (version) => version.id === publication.modelVersionId,
      );
      if (
        publication.weekMonday !== snapshot.monday ||
        publication.modelVersionId !== snapshot.modelVersionId ||
        !rule ||
        rule.mode !== snapshot.model ||
        JSON.stringify(rule.weeklyPattern) !==
          JSON.stringify(snapshot.weeklyPattern) ||
        snapshot.employees.some((person) => !ids.has(person.id))
      )
        fail("Publicação com referência inconsistente.");
      if (publication.fingerprint !== fingerprint(snapshot))
        fail("O conteúdo da publicação não corresponde à versão preservada.");
      const allIssues = [
        ...snapshot.issues,
        ...snapshot.days.flatMap((day) => day.issues),
      ];
      let coverageKey: string | undefined;
      const coverageOf = () => (coverageKey ??= coverageFingerprint(snapshot));
      const authorization = value.overrides.some((entry) => {
        if (entry.monday !== snapshot.monday) return false;
        // Historical snapshots retain the decision context from publication time;
        // later reversals must not rewrite the earlier authorization.
        if (entry.fingerprint === coverageOf()) return true;
        const context = contextOf(entry.fingerprint);
        if (
          !context ||
          typeof context !== "object" ||
          !("coverage" in context) ||
          !("modelVersionId" in context) ||
          !("decisions" in context)
        )
          return false;
        return (
          context.coverage === coverageOf() &&
          context.modelVersionId === snapshot.modelVersionId &&
          Array.isArray(context.decisions) &&
          context.decisions.every(
            (decision) =>
              typeof decision === "string" && eventsById.has(decision),
          )
        );
      });
      if (
        allIssues.some(
          (entry) =>
            entry.authorized && (entry.code !== "coverage" || !authorization),
        )
      )
        fail("Exceção de cobertura sem autorização correspondente.");
      if (
        allIssues.some(
          (entry) =>
            entry.code === "holiday_pending" ||
            (entry.severity === "error" && !entry.authorized),
        )
      )
        fail("A publicação contém um conflito sem autorização.");
      if (rule && snapshot.restRhythm) {
        // Swaps exchange rest sets, so the multiset must equal the rule's base week.
        const plan = effectivePlan(rule);
        const weekIndex = weeksBetween(rule.anchorMonday, snapshot.monday);
        const expected = snapshot.employees
          .map((person) =>
            plan && Object.hasOwn(rule.startingPositions, person.id)
              ? restAssignmentFor(
                  rule,
                  rule.startingPositions[person.id],
                  weekIndex,
                )
              : -1,
          )
          .sort((a, b) => a - b);
        const actual = Object.values(snapshot.assignments).sort(
          (a, b) => a - b,
        );
        if (JSON.stringify(expected) !== JSON.stringify(actual))
          fail(
            "A distribuição de folgas não corresponde ao modelo da publicação.",
          );
      }
      for (const day of snapshot.days) {
        const decided = decidedByDate.get(day.date) ?? [];
        if (day.holiday?.operation === "needs_review")
          fail("Uma publicação não pode conter funcionamento pendente.");
        if (!rule) continue;
        const plannedShift =
          day.holiday?.operation === "special_hours"
            ? day.holiday.specialHours
            : shiftForWeekday(rule, day.weekday);
        const dayDecisions = decided.filter(
          (event) =>
            event.kind === "shift" &&
            event.date === day.date &&
            !event.employeeId,
        );
        if (
          (!sameShift(day.shift, plannedShift) &&
            !dayDecisions.some(
              (event) =>
                event.kind === "shift" && sameShift(event.shift, day.shift),
            )) ||
          day.minimum !== (day.closed ? 0 : rule.coverage[day.weekday])
        )
          fail(
            "Horário ou cobertura da publicação diverge da regra preservada.",
          );
        for (const [person, personShift] of Object.entries(
          day.personShifts ?? {},
        ))
          if (
            !value.settings.standingShifts?.some(
              (row) =>
                row.employeeId === person &&
                row.effectiveFrom <= day.date &&
                row.shift !== null &&
                sameShift(row.shift, personShift),
            ) &&
            !decided.some(
              (event) =>
                event.kind === "shift" &&
                event.date === day.date &&
                event.employeeId === person &&
                sameShift(event.shift, personShift),
            )
          )
            fail("Horário individual publicado sem decisão registrada.");
        for (const person of day.extra ?? [])
          if (
            !decided.some((event) =>
              event.kind === "extra"
                ? event.date === day.date && event.employeeId === person
                : event.kind === "dayoff" &&
                  ((event.date === day.date && event.coverId === person) ||
                    (event.compensateDate === day.date &&
                      event.employeeId === person)),
            )
          )
            fail("Chamada extra publicada sem decisão registrada.");
        for (const person of day.dayOff ?? [])
          if (
            !decided.some(
              (event) =>
                event.kind === "dayoff" &&
                event.date === day.date &&
                event.employeeId === person,
            )
          )
            fail("Folga avulsa publicada sem decisão registrada.");
      }
      if (
        publication.version > 1 &&
        !value.publications.some(
          (entry) =>
            entry.weekMonday === publication.weekMonday &&
            entry.version === publication.version - 1,
        )
      )
        fail("Falta uma versão anterior no histórico de publicação.");
    }
  });

/**
 * Validates current and earlier data. Version 1 is read without rewriting the
 * past: per-day hours and rest plans are derived from the legacy fields at read
 * time, so published weeks, fingerprints and positions stay byte-identical. The
 * returned envelope is marked as version 2 so that older app versions refuse it
 * instead of silently dropping the new fields.
 */
export function validateData(value: unknown): AppData {
  const parsed = appDataSchema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      `Dados inválidos: ${parsed.error.issues[0]?.message ?? "estrutura não reconhecida"}`,
    );
  return { ...(parsed.data as AppData), schemaVersion: 2 };
}

export interface BackupCounts {
  employees: number;
  adjustments: number;
  publications: number;
  holidays: number;
}
export interface BackupEnvelope {
  format: "clara-backup";
  /** 1: backups up to 2.0, still accepted and converted on import. */
  schemaVersion: 1 | 2;
  createdAt: string;
  counts: BackupCounts;
  data: AppData;
}
export const backupCounts = (data: AppData): BackupCounts => ({
  employees: data.employees.filter((person) => person.active).length,
  adjustments: data.events.length,
  publications: data.publications.length,
  holidays: data.holidays.length,
});

export function createBackup(data: AppData): BackupEnvelope {
  const validated = validateData(data);
  return {
    format: "clara-backup",
    schemaVersion: 2,
    createdAt: new Date().toISOString(),
    counts: backupCounts(validated),
    data: validated,
  };
}

export function parseBackup(input: string): BackupEnvelope {
  if (input.length > 25_000_000)
    throw new Error("Este arquivo é grande demais. O limite é 25 MB.");
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error("Arquivo inválido. Selecione um backup JSON do CLARA.");
  }
  const envelope = z
    .object({
      format: z.literal("clara-backup"),
      schemaVersion: z.union([z.literal(1), z.literal(2)]),
      createdAt: timestamp,
      data: z.unknown(),
    })
    .safeParse(value);
  if (!envelope.success)
    throw new Error("Este arquivo não é um backup compatível do CLARA.");
  const data = validateData(envelope.data.data);
  return {
    ...envelope.data,
    schemaVersion: 2,
    data,
    counts: backupCounts(data),
  };
}
