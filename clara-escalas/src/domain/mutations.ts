import {
  addDays,
  civilStamp,
  formatDate,
  isCivilDate,
  mondayOf,
  requireMonday,
  todayCivil,
} from "./dates";
import {
  assertEditable,
  compensationUnsafe,
  engineIndex,
  getHolidays,
  getLiveWeek,
  latestPublication,
} from "./engine";
import { validateShift, validateWeeklyHours } from "./hours";
import {
  closedOn,
  dayShiftsOf,
  defaultCoverageFor,
  modelForWeek,
  employeesForWeek,
  isWeeklyModel,
  legacyDayShifts,
  validatePattern,
  MODEL_LABELS,
} from "./rotation";
import { validateRestPlan } from "./restPlan";
import {
  cloneData,
  audit,
  authorizeCoverage,
  newId,
  now,
  previewSource,
  samePreviewSource,
} from "./shared";
import {
  DEFAULT_COSTS,
  validateCostSettings,
  validateDailyLimit,
} from "./overtime";
import { holidayExceptionKey } from "./holidays";
import { followingDivisor } from "./laborLaw";
import { validateSundayRule } from "./sundayRules";
import { validateDemandProfile } from "./demandProfile";
import { validateStaffingPolicy } from "./staffingPolicy";
import { validateSegment } from "./segments";
import type {
  AbsenceInput,
  AbsencePreview,
  AppData,
  AppSettings,
  Holiday,
  HolidayPolicy,
  Issue,
  RuleChange,
  Week,
} from "./types";

function absenceWeeks(input: AbsenceInput): string[] {
  if (
    !isCivilDate(input.start) ||
    !isCivilDate(input.end) ||
    input.end < input.start
  )
    throw new Error("Confira o início e o fim da indisponibilidade.");
  if (civilStamp(input.end) - civilStamp(input.start) > 366 * 86_400_000)
    throw new Error("Registre períodos de até um ano por vez.");
  const weeks: string[] = [];
  for (
    let monday = mondayOf(input.start);
    monday <= input.end;
    monday = addDays(monday, 7)
  )
    weeks.push(monday);
  return weeks;
}
export function previewAbsence(
  data: AppData,
  input: AbsenceInput,
): AbsencePreview {
  const mondays = absenceWeeks(input);
  const issues: Issue[] = [];
  if (
    !employeesForWeek(data, mondayOf(input.start)).some(
      (employee) => employee.id === input.employeeId,
    )
  )
    throw new Error("Selecione uma pessoa da equipe.");
  if (!["Falta", "Afastamento", "Férias", "Outro"].includes(input.category))
    throw new Error("Selecione uma categoria válida.");
  for (const monday of mondays)
    if (latestPublication(data, monday) && !data.revisions.includes(monday))
      issues.push({
        code: "published",
        severity: "error",
        date: monday,
        message: `Crie uma revisão da semana de ${formatDate(monday)} antes de registrar esta indisponibilidade.`,
      });
  const simulated: AppData = {
    ...data,
    events: [
      ...data.events,
      {
        ...input,
        privateNote: input.privateNote ?? "",
        kind: "absence",
        id: "preview",
        createdAt: "",
        reason: "Indisponibilidade",
      },
    ],
  };
  const before = mondays.map((monday) => getLiveWeek(data, monday));
  const after = mondays.map((monday) => getLiveWeek(simulated, monday));
  return {
    input,
    before,
    after,
    issues: [...issues, ...after.flatMap((week) => week.issues)],
    blocked: issues.some((issue) => issue.severity === "error"),
    source: previewSource(data, input),
  };
}
export function applyAbsence(
  data: AppData,
  preview: AbsencePreview,
  overrideReason?: string,
): AppData {
  const fresh = previewAbsence(data, preview.input);
  if (!samePreviewSource(preview.source, data, preview.input))
    throw new Error(
      "A escala mudou desde a prévia. Revise o impacto novamente.",
    );
  if (fresh.blocked)
    throw new Error(
      fresh.issues.find((issue) => issue.code === "published")?.message ??
        "Não foi possível registrar.",
    );
  const next = cloneData(data);
  next.events.push({
    ...preview.input,
    id: newId(),
    kind: "absence",
    privateNote: preview.input.privateNote?.trim() ?? "",
    createdAt: now(),
    reason: "Indisponibilidade registrada pelo gestor",
  });
  authorizeCoverage(next, fresh.after, overrideReason);
  const name = data.employees.find(
    (employee) => employee.id === preview.input.employeeId,
  )?.name;
  audit(
    next,
    "absence",
    `Indisponibilidade de ${name}, de ${formatDate(preview.input.start)} a ${formatDate(preview.input.end)}.`,
    undefined,
    {
      employeeId: preview.input.employeeId,
      start: preview.input.start,
      end: preview.input.end,
      category: preview.input.category,
    },
  );
  return next;
}
export function startRevision(data: AppData, monday: string): AppData {
  requireMonday(monday);
  const publication = latestPublication(data, monday);
  if (!publication) throw new Error("Esta semana ainda não foi publicada.");
  if (data.revisions.includes(monday)) return data;
  const next = cloneData(data);
  next.revisions.push(monday);
  audit(
    next,
    "revision",
    `Revisão aberta para a semana de ${formatDate(monday)}. A versão ${publication.version} permanece preservada.`,
  );
  return next;
}
function firstEffectiveFrom(data: AppData): string {
  return data.modelVersions.map((version) => version.effectiveFrom).sort()[0];
}

export function earliestRuleChangeDate(
  data: AppData,
  today = todayCivil(),
): string {
  const nextWeek = addDays(mondayOf(today), 7);
  const afterStart = addDays(firstEffectiveFrom(data), 7);
  return nextWeek > afterStart ? nextWeek : afterStart;
}

/**
 * A rule change never leaves a swap pointing at rests that no longer exist,
 * nor a compensation that stopped balancing.
 */
export function assertSwapsKept(
  data: AppData,
  next: AppData,
  effectiveFrom: string,
): void {
  const affected = new Set(
    data.events.flatMap((event) =>
      event.kind === "swap" && !event.reversedBy
        ? event.steps
            .filter(
              (step) =>
                step.monday >= effectiveFrom &&
                (!latestPublication(data, step.monday) ||
                  data.revisions.includes(step.monday)),
            )
            .map((step) => step.monday)
        : [],
    ),
  );
  for (const monday of affected)
    if (
      getLiveWeek(next, monday).issues.some(
        (issue) => issue.code === "stale_swap",
      )
    )
      throw new Error(
        `Esta mudança invalida uma troca na semana de ${formatDate(monday)}. Desfaça ou revise a troca antes de mudar as regras.`,
      );
  // Both states are only read here: one set of lookups each, for every swap.
  const before = engineIndex(data);
  const after = engineIndex(next);
  for (const event of data.events) {
    if (
      event.kind === "swap" &&
      !event.reversedBy &&
      !compensationUnsafe(data, event, before) &&
      compensationUnsafe(next, event, after)
    ) {
      throw new Error(
        `Esta mudança invalida a compensação da troca de ${formatDate(event.monday)}. Desfaça a troca e confira uma nova compensação antes de mudar as regras.`,
      );
    }
  }
}

export function changeModel(data: AppData, change: RuleChange): AppData {
  requireMonday(change.effectiveFrom);
  if (change.effectiveFrom <= mondayOf(todayCivil()))
    throw new Error(
      "Escolha uma segunda-feira futura para a mudança de regras.",
    );
  const initialDate = firstEffectiveFrom(data);
  if (change.effectiveFrom < initialDate)
    throw new Error(
      `A mudança não pode começar antes da escala inicial, em ${formatDate(initialDate)}.`,
    );
  const anchorMonday = change.anchorMonday ?? change.effectiveFrom;
  requireMonday(anchorMonday);
  if (
    data.modelVersions.some(
      (version) => version.effectiveFrom === change.effectiveFrom,
    )
  )
    throw new Error(
      "Já existe uma regra agendada para esta segunda-feira. Escolha outra vigência.",
    );
  const previous = modelForWeek(data, change.effectiveFrom);
  // Since 2.15 the answers rule: hours, minimums and rests of a schedule made
  // from them are never edited apart (ruleChanges.saveSchedule).
  if (previous.brief)
    throw new Error(
      "Esta escala é montada com as suas respostas. Mude em Configurações, na parte Escala.",
    );
  const count = Object.keys(previous.startingPositions).length;
  // Explicit per-day hours win; the legacy pair maps to Monday–Friday + Sunday and Saturday.
  const dayShifts = change.dayShifts
    ? change.dayShifts.map((shift) => ({ ...shift }))
    : change.weekdayShift || change.saturdayShift
      ? legacyDayShifts(
          change.weekdayShift ?? previous.weekdayShift,
          change.saturdayShift ?? previous.saturdayShift,
        )
      : dayShiftsOf(previous);
  if (dayShifts.length !== 7)
    throw new Error("Informe o horário dos sete dias da semana.");
  dayShifts.forEach((shift) => validateShift(shift));
  if (change.restPlan && !isWeeklyModel(change.mode))
    throw new Error(
      "Os rodízios 01 e 02 já definem as folgas. Escolha um regime semanal para configurar o ritmo das folgas.",
    );
  const sameMode = change.mode === previous.mode;
  const restPlan = change.restPlan
    ? validateRestPlan(change.restPlan, count)
    : sameMode && !change.weeklyPattern && previous.restPlan
      ? structuredClone(previous.restPlan)
      : undefined;
  if (
    restPlan &&
    ["5X2", "4X3", "6X1"].includes(change.mode) &&
    restPlan.workDays !==
      (change.mode === "5X2" ? 5 : change.mode === "4X3" ? 4 : 6)
  )
    throw new Error(
      "Os dias de trabalho não correspondem ao regime escolhido. Confira o regime.",
    );
  const weeklyPattern = restPlan
    ? undefined
    : validatePattern(
        change.mode,
        change.weeklyPattern ?? (sameMode ? previous.weeklyPattern : undefined),
      );
  const rules = {
    mode: change.mode,
    startingPositions: previous.startingPositions,
    ...(weeklyPattern ? { weeklyPattern } : {}),
    ...(restPlan ? { restPlan } : {}),
  };
  const coverage =
    change.coverage ??
    (sameMode && !change.weeklyPattern && !change.restPlan
      ? previous.coverage
      : defaultCoverageFor(rules));
  if (
    coverage.length !== 7 ||
    coverage.some(
      (number) => !Number.isInteger(number) || number < 0 || number > count,
    ) ||
    coverage.some((n, day) => n !== 0 && closedOn(rules, day))
  )
    throw new Error(
      "A cobertura não pode superar o tamanho da equipe e deve ser zero nos dias fechados.",
    );
  const next = cloneData(data);
  if (Object.hasOwn(change, "contractWeeklyHours")) {
    validateWeeklyHours(change.contractWeeklyHours ?? undefined);
    for (const version of next.modelVersions)
      if (
        version.effectiveFrom < change.effectiveFrom &&
        !Object.hasOwn(version, "contractWeeklyHours")
      )
        version.contractWeeklyHours = data.settings.contractWeeklyHours ?? null;
  }
  next.modelVersions.push({
    id: newId(),
    mode: change.mode,
    effectiveFrom: change.effectiveFrom,
    anchorMonday,
    startingPositions: { ...previous.startingPositions },
    weekdayShift: { ...dayShifts[0] },
    saturdayShift: { ...dayShifts[5] },
    dayShifts,
    coverage: [...coverage],
    ...(weeklyPattern ? { weeklyPattern } : {}),
    ...(restPlan ? { restPlan } : {}),
    ...(Object.hasOwn(change, "contractWeeklyHours")
      ? { contractWeeklyHours: change.contractWeeklyHours }
      : {}),
    createdAt: now(),
  });
  assertSwapsKept(data, next, change.effectiveFrom);
  audit(
    next,
    "model_change",
    `${MODEL_LABELS[change.mode]} e horários agendados a partir de ${formatDate(change.effectiveFrom)}. Semanas publicadas preservadas.`,
    previous,
    next.modelVersions.at(-1),
  );
  return next;
}
export function saveHoliday(data: AppData, holiday: Holiday): AppData {
  if (!isCivilDate(holiday.date) || !holiday.title.trim())
    throw new Error("Informe uma data e um nome para o feriado.");
  if (
    !["open", "special_hours", "closed", "needs_review"].includes(
      holiday.operation,
    )
  )
    throw new Error("Escolha o funcionamento da unidade.");
  assertEditable(data, mondayOf(holiday.date));
  const previous = data.holidays.find((entry) => entry.id === holiday.id);
  if (previous && previous.date !== holiday.date)
    assertEditable(data, mondayOf(previous.date));
  const duplicate = getHolidays(data, Number(holiday.date.slice(0, 4))).find(
    (entry) => entry.date === holiday.date && entry.id !== holiday.id,
  );
  if (duplicate)
    throw new Error(
      `Já existe ${duplicate.title} nesta data. Edite o funcionamento dessa data na lista.`,
    );
  if (holiday.operation === "special_hours") {
    if (!holiday.specialHours) throw new Error("Informe o horário especial.");
    validateShift(holiday.specialHours);
  }
  if (holiday.sourceUrl && !/^https?:\/\//.test(holiday.sourceUrl))
    throw new Error("A fonte deve ser um endereço http ou https.");
  const next = cloneData(data);
  const saved = {
    ...holiday,
    id: holiday.id || newId(),
    title: holiday.title.trim(),
    validatedBy: "Gestor",
  };
  next.holidays = [
    ...next.holidays.filter((entry) => entry.id !== saved.id),
    saved,
  ];
  next.dismissedHolidays = next.dismissedHolidays.filter(
    (id) => id !== saved.id,
  );
  audit(
    next,
    "holiday",
    `Funcionamento de ${holiday.title} em ${formatDate(holiday.date)} revisado pelo gestor.`,
    previous,
    saved,
  );
  return next;
}
export function removeHoliday(data: AppData, holidayId: string): AppData {
  const catalogYear = /^catalog-(\d{4})-/.exec(holidayId)?.[1];
  const entry =
    data.holidays.find((holiday) => holiday.id === holidayId) ??
    (catalogYear
      ? getHolidays(data, Number(catalogYear)).find(
          (holiday) => holiday.id === holidayId,
        )
      : undefined);
  if (!entry) throw new Error("A data não foi encontrada.");
  assertEditable(data, mondayOf(entry.date));
  const next = cloneData(data);
  next.holidays = next.holidays.filter((holiday) => holiday.id !== holidayId);
  next.dismissedHolidays.push(holidayId);
  audit(
    next,
    "holiday_removed",
    `${entry.title} removido do calendário operacional.`,
    entry,
  );
  return next;
}

/** Result of one decision for many calendar dates. */
export interface HolidayDecision {
  next: AppData;
  /** Dates that now follow the decision. */
  decided: Holiday[];
  /** Dates of weeks already published without a revision: left as they were. */
  skipped: Holiday[];
}
/**
 * One decision for many dates (CLARA 2.14): "abrimos em todas" or "fechamos
 * em todas". Each date keeps its name and class and becomes the manager's
 * decision (confirmed by them). A date in a week already published without a
 * revision is never changed silently: it is left out and listed.
 */
export function decideHolidays(
  data: AppData,
  holidays: readonly Holiday[],
  operation: "open" | "closed",
): HolidayDecision {
  const decided: Holiday[] = [];
  const skipped: Holiday[] = [];
  const seen = new Set<string>();
  for (const holiday of holidays) {
    if (seen.has(holiday.id) || !isCivilDate(holiday.date)) continue;
    seen.add(holiday.id);
    const monday = mondayOf(holiday.date);
    if (latestPublication(data, monday) && !data.revisions.includes(monday)) {
      skipped.push(holiday);
      continue;
    }
    const saved: Holiday = {
      ...holiday,
      operation,
      verification: "confirmed",
      validatedBy: "Gestor",
    };
    delete saved.specialHours;
    decided.push(saved);
  }
  if (!decided.length) return { next: data, decided, skipped };
  const next = cloneData(data);
  const ids = new Set(decided.map((holiday) => holiday.id));
  next.holidays = [
    ...next.holidays.filter((holiday) => !ids.has(holiday.id)),
    ...decided,
  ];
  next.dismissedHolidays = next.dismissedHolidays.filter((id) => !ids.has(id));
  audit(
    next,
    "holiday",
    `${decided.length} ${decided.length === 1 ? "data marcada" : "datas marcadas"} pelo gestor como ${operation === "open" ? "“Aberta normalmente”" : "“Unidade fechada”"}: ${decided.map((holiday) => `${holiday.title} (${formatDate(holiday.date)})`).join(", ")}.`,
    holidays.filter((holiday) => ids.has(holiday.id)),
    decided,
  );
  return { next, decided, skipped };
}

/**
 * Standing rule for calendar holidays across all years (CLARA 2.15). Weeks
 * already published keep their frozen snapshot; optional `clearTitle` removes
 * unlocked single-date catalog overrides of that holiday so the yearly rule
 * applies cleanly everywhere.
 */
export function setHolidayPolicy(
  data: AppData,
  policy: Pick<HolidayPolicy, "mode" | "optional" | "except">,
  options: { clearTitle?: string; keepDecided?: boolean } = {},
): AppData {
  if (
    (policy.mode !== "open" && policy.mode !== "closed") ||
    (policy.optional !== "open" && policy.optional !== "closed")
  )
    throw new Error("Escolha se a unidade abre ou fecha nos feriados.");
  const except = [...new Set(policy.except ?? [])]
    .map((title) => title.trim())
    .filter(Boolean)
    .sort();
  const next = cloneData(data);
  const previous = data.settings.holidayPolicy;
  const saved: HolidayPolicy = {
    mode: policy.mode,
    optional: policy.optional,
    ...(except.length ? { except } : {}),
    updatedAt: now(),
  };
  next.settings.holidayPolicy = saved;
  if (options.clearTitle) {
    next.holidays = next.holidays.filter((holiday) => {
      if (
        !holiday.id.startsWith("catalog-") ||
        (holiday.title !== options.clearTitle &&
          holidayExceptionKey(holiday) !== options.clearTitle) ||
        holiday.specialHours
      )
        return true;
      const monday = mondayOf(holiday.date);
      return (
        Boolean(latestPublication(data, monday)) &&
        !data.revisions.includes(monday)
      );
    });
  } else if (!options.keepDecided) {
    // Clearing unlocked plain catalog decisions ensures a general policy change
    // actually takes effect on years where `decideHolidays` already wrote rows.
    next.holidays = next.holidays.filter((holiday) => {
      if (!holiday.id.startsWith("catalog-") || holiday.specialHours)
        return true;
      const monday = mondayOf(holiday.date);
      return (
        Boolean(latestPublication(data, monday)) &&
        !data.revisions.includes(monday)
      );
    });
  }
  const modeWord = saved.mode === "open" ? "abre" : "fecha";
  const optWord = saved.optional === "open" ? "abre" : "fecha";
  audit(
    next,
    "holiday",
    `Regra geral de feriados atualizada: ${modeWord} nos feriados oficiais e ${optWord} nos pontos facultativos${except.length ? ` (${except.length} ${except.length === 1 ? "exceção" : "exceções"} por nome)` : ""}.`,
    previous,
    saved,
  );
  return next;
}
export function updateSettings(
  data: AppData,
  settings: Partial<AppSettings>,
  names?: Record<string, string>,
  weeklyLimits?: Record<string, number | undefined>,
  options?: { preserveVersionLimits?: boolean },
): AppData {
  const next = cloneData(data);
  next.settings = { ...next.settings, ...settings, timezone: "America/Bahia" };
  // The hourly divisor follows the contract hours while it is the usual one
  // and this change does not set another (CLARA 2.14): 44 h → 42 h takes the
  // divisor from 220 to 210, so the hour is not priced below its value.
  const divisor = followingDivisor(
    data.settings,
    next.settings.contractWeeklyHours,
  );
  const divisorFollows =
    divisor !== null &&
    (next.settings.costs?.monthlyDivisor ?? divisor.from) === divisor.from;
  if (divisorFollows)
    next.settings.costs = {
      ...DEFAULT_COSTS,
      ...next.settings.costs,
      salaries: { ...(next.settings.costs?.salaries ?? {}) },
      monthlyDivisor: divisor.to,
    };
  // Dated hours have their own action: a form opened earlier must not drop them.
  if (data.settings.standingShifts)
    next.settings.standingShifts = structuredClone(data.settings.standingShifts);
  if (data.settings.personRoutines)
    next.settings.personRoutines = structuredClone(data.settings.personRoutines);
  if (data.settings.laborAgreement)
    next.settings.laborAgreement = { ...data.settings.laborAgreement };
  if (
    !next.settings.companyName.trim() ||
    next.settings.companyName.length > 200
  )
    throw new Error("Informe um nome de unidade com até 200 caracteres.");
  if (
    !Number.isInteger(next.settings.compensationWindowWeeks) ||
    next.settings.compensationWindowWeeks < 1 ||
    next.settings.compensationWindowWeeks > 26
  )
    throw new Error("A janela de compensação deve ter entre 1 e 26 semanas.");
  if (
    next.settings.contractWeeklyHours !== undefined &&
    (!Number.isFinite(next.settings.contractWeeklyHours) ||
      next.settings.contractWeeklyHours <= 0 ||
      next.settings.contractWeeklyHours > 168)
  )
    throw new Error(
      "Informe uma carga contratual maior que zero e até 168 horas.",
    );
  if (next.settings.publicNote.length > 500)
    throw new Error("Use uma observação pública com até 500 caracteres.");
  validateDailyLimit(next.settings.dailyHoursLimit);
  validateSundayRule(next.settings.sundayRestWeeks);
  validateDemandProfile(next.settings.demandProfile);
  validateStaffingPolicy(next.settings.staffingPolicy);
  validateSegment(next.settings.businessSegment);
  validateCostSettings(
    next.settings.costs,
    new Set(next.employees.map((employee) => employee.id)),
  );
  if (names)
    next.employees = next.employees.map((employee) => {
      const name = (names[employee.id] ?? employee.name).trim();
      if (!name || name.length > 100)
        throw new Error(
          "Cada pessoa precisa de um nome com até 100 caracteres.",
        );
      return { ...employee, name };
    });
  if (weeklyLimits)
    next.employees = next.employees.map((employee) => {
      if (!Object.hasOwn(weeklyLimits, employee.id)) return employee;
      const maxWeeklyHours = weeklyLimits[employee.id];
      validateWeeklyHours(maxWeeklyHours);
      const updated = { ...employee };
      if (maxWeeklyHours === undefined) delete updated.maxWeeklyHours;
      else updated.maxWeeklyHours = maxWeeklyHours;
      return updated;
    });
  if (!options?.preserveVersionLimits) {
    const active = modelForWeek(next, mondayOf(todayCivil()));
    for (const version of next.modelVersions) {
      if (version.effectiveFrom < active.effectiveFrom) continue;
      if (
        Object.hasOwn(settings, "contractWeeklyHours") &&
        Object.hasOwn(version, "contractWeeklyHours")
      )
        version.contractWeeklyHours = next.settings.contractWeeklyHours ?? null;
      if (weeklyLimits && version.weeklyLimits) {
        for (const [empId, maxWeeklyHours] of Object.entries(weeklyLimits))
          if (Object.hasOwn(version.startingPositions, empId))
            version.weeklyLimits[empId] = maxWeeklyHours ?? null;
      }
    }
  }
  audit(
    next,
    "settings",
    `Equipe e preferências atualizadas.${divisorFollows ? ` O divisor da hora passou de ${divisor.from} para ${divisor.to} (${next.settings.contractWeeklyHours} h por semana).` : ""} Publicações anteriores preservadas.`,
    { employees: data.employees, settings: data.settings },
    { employees: next.employees, settings: next.settings },
  );
  return next;
}
export interface UndoPreview {
  eventId: string;
  /** What is undone, so the dialog explains it in its own words. */
  kind: "swap" | "absence" | "shift" | "extra" | "dayoff";
  description: string;
  before: Week[];
  after: Week[];
  blocked: boolean;
  issues: Issue[];
}
/**
 * Preview of undoing the last adjustment, or a chosen one (`eventId`). Any
 * absence, call or one-off hours can be undone on its own (they are layers on
 * the week); a swap is blocked when a later swap depends on it (stale swap).
 */
export function previewUndo(data: AppData, eventId?: string): UndoPreview {
  const active = data.events.filter(
    (event) => event.kind !== "reversal" && !event.reversedBy,
  );
  const target = eventId
    ? active.find((event) => event.id === eventId)
    : active.at(-1);
  if (!target || target.kind === "reversal")
    throw new Error(
      eventId
        ? "Este ajuste já foi desfeito ou não existe mais."
        : "Não há ajuste para desfazer.",
    );
  const chosen = Boolean(eventId) && target !== active.at(-1);
  const nameOf = (id: string) =>
    data.employees.find((employee) => employee.id === id)?.name ?? "a pessoa";
  const absenceLabel = (category: string) =>
    category === "Férias"
      ? "as férias"
      : category === "Afastamento"
        ? "o afastamento"
        : category === "Falta"
          ? "a falta"
          : "a ausência";
  const mondays =
    target.kind === "swap"
      ? [...new Set(target.steps.map((step) => step.monday))]
      : target.kind === "absence"
        ? absenceWeeks(target)
        : target.kind === "dayoff" && target.compensateDate
          ? [
              ...new Set([
                mondayOf(target.date),
                mondayOf(target.compensateDate),
              ]),
            ]
          : [mondayOf(target.date)];
  const simulated = cloneData(data);
  simulated.events.find((event) => event.id === target.id)!.reversedBy =
    "preview";
  const before = mondays.map((monday) => getLiveWeek(data, monday)),
    after = mondays.map((monday) => getLiveWeek(simulated, monday));
  const issues: Issue[] = mondays
    .filter(
      (monday) =>
        latestPublication(data, monday) && !data.revisions.includes(monday),
    )
    .map((monday) => ({
      code: "published",
      severity: "error",
      date: monday,
      message: `Crie uma revisão da semana de ${formatDate(monday)} para desfazer este ajuste.`,
    }));
  issues.push(
    ...after.flatMap((week) =>
      week.issues.filter((issue) => issue.code === "stale_swap"),
    ),
  );
  return {
    eventId: target.id,
    kind: target.kind,
    description:
      target.kind === "swap"
        ? chosen
          ? "Desfazer esta troca e suas compensações"
          : "Desfazer a última troca e suas compensações"
        : target.kind === "absence"
          ? chosen
            ? `Desfazer ${absenceLabel(target.category)} de ${nameOf(target.employeeId)} (${formatDate(target.start)}${target.end !== target.start ? ` a ${formatDate(target.end)}` : ""})`
            : "Desfazer a última indisponibilidade"
          : target.kind === "dayoff"
            ? `Desfazer a folga avulsa de ${nameOf(target.employeeId)} em ${formatDate(target.date)}`
          : target.kind === "shift"
            ? `Desfazer a mudança de horário de ${formatDate(target.date)}${chosen && target.employeeId ? ` (${nameOf(target.employeeId)})` : ""}`
            : `Desfazer a chamada extra de ${formatDate(target.date)}${chosen ? ` (${nameOf(target.employeeId)})` : ""}`,
    before,
    after,
    blocked: issues.length > 0,
    issues: [...issues, ...after.flatMap((week) => week.issues)],
  };
}
export function undoLast(
  data: AppData,
  overrideReason?: string,
  eventId?: string,
): AppData {
  const preview = previewUndo(data, eventId);
  if (preview.blocked) throw new Error(preview.issues[0].message);
  const next = cloneData(data),
    id = newId();
  next.events.find((event) => event.id === preview.eventId)!.reversedBy = id;
  next.events.push({
    id,
    kind: "reversal",
    targetId: preview.eventId,
    createdAt: now(),
    reason: eventId
      ? "Ajuste desfeito pelo gestor"
      : "Último ajuste desfeito pelo gestor",
  });
  authorizeCoverage(next, preview.after, overrideReason);
  audit(next, "reversal", preview.description, { targetId: preview.eventId });
  return next;
}

/**
 * The manager runs a week below the minimum on purpose (nobody else to call,
 * someone still being hired): an authorized exception with a reason, so the
 * week can be marked as sent. The gap stays visible ("Exceção autorizada")
 * and the authorization lapses when the week's coverage or decisions change.
 * The reason stays in the management history, never in the team report.
 */
export function authorizeWeek(
  data: AppData,
  monday: string,
  reason: string,
): AppData {
  requireMonday(monday);
  assertEditable(data, monday);
  const next = cloneData(data);
  authorizeCoverage(next, [getLiveWeek(next, monday)], reason);
  return next;
}
