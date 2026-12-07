import { restAvoidAt } from "./profileInsights";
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
import { liquidMinutes, validateWeeklyHours } from "./hours";
import {
  closedOn,
  dayShiftsOf,
  defaultCoverage,
  defaultCoverageFor,
  modelForWeek,
  employeesForWeek,
  isWeeklyModel,
  legacyDayShifts,
  rotationSequence,
  validatePattern,
  MODEL_LABELS,
} from "./rotation";
import {
  closedMaskOf,
  daysOfMask,
  distributeRest,
  maskOf,
  orderForRotation,
  validateRestPlan,
  withKeptLoad,
} from "./restPlan";
import {
  cloneData,
  audit,
  authorizeCoverage,
  newId,
  now,
  previewSource,
  samePreviewSource,
} from "./shared";
import { validateCostSettings, validateDailyLimit } from "./overtime";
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
  dayShifts.forEach((shift) => liquidMinutes(shift));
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
    createdAt: now(),
  });
  const affected = new Set(
    data.events.flatMap((event) =>
      event.kind === "swap" && !event.reversedBy
        ? event.steps
            .filter(
              (step) =>
                step.monday >= change.effectiveFrom &&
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
  audit(
    next,
    "model_change",
    `${MODEL_LABELS[change.mode]} e horários agendados a partir de ${formatDate(change.effectiveFrom)}. Semanas publicadas preservadas.`,
    previous,
    next.modelVersions.at(-1),
  );
  return next;
}
export function changeTeam(
  data: AppData,
  people: { id: string; name: string }[],
  effectiveFrom: string,
): AppData {
  const previous = modelForWeek(data, effectiveFrom);
  rotationSequence(previous.mode, people.length);
  const names = people.map((p) =>
    p.name.normalize("NFC").trim().replace(/\s+/g, " "),
  );
  if (
    names.some((n) => !n || n.length > 100) ||
    new Set(
      names.map((n) =>
        n.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR"),
      ),
    ).size !== names.length
  )
    throw new Error(
      "Preencha nomes diferentes, com até 100 caracteres por pessoa.",
    );
  if (
    new Set(people.map((p) => p.id)).size !== people.length ||
    people.some(
      (p) => !p.id || ["__proto__", "prototype", "constructor"].includes(p.id),
    )
  )
    throw new Error("Identificadores da equipe inválidos.");
  if (
    effectiveFrom <=
    data.modelVersions
      .map((v) => v.effectiveFrom)
      .sort()
      .at(-1)!
  )
    throw new Error(
      "Escolha uma segunda-feira após a última mudança agendada.",
    );
  if (
    data.events.some(
      (event) =>
        event.kind === "swap" &&
        !event.reversedBy &&
        event.steps.some((step) => step.monday >= effectiveFrom),
    )
  )
    throw new Error(
      "Há trocas ou compensações a partir desta data. Escolha uma data posterior ou desfaça esses ajustes antes de mudar a equipe.",
    );
  const next = changeModel(data, { mode: previous.mode, effectiveFrom });
  const version = next.modelVersions.at(-1)!;
  version.startingPositions = Object.fromEntries(
    people.map((p, index) => [p.id, index]),
  );
  if (version.restPlan) {
    // Agreed fixed rest days follow the people who stay; newcomers fill the gaps.
    // Rotating plans are collective, so they are redistributed for the new size.
    const plan = version.restPlan;
    const closed = closedMaskOf(plan.openDays);
    const minimums = previous.coverage.map((value) =>
      Math.min(value, people.length),
    );
    const agreed = people.map((person) =>
      plan.rhythm !== "rotating" &&
      Object.hasOwn(previous.startingPositions, person.id)
        ? daysOfMask(
            plan.slots[previous.startingPositions[person.id]] & ~closed,
          )
        : null,
    );
    const rows = distributeRest(
      plan.openDays.filter((day) => !plan.weekendDays?.includes(day)),
      plan.openDays.length - plan.workDays,
      people.length,
      minimums,
      agreed,
    );
    const slots = rows.map((row) => closed | maskOf(row));
    const { turnSlots, ...kept } = plan;
    const redistributed = validateRestPlan(
      {
        ...kept,
        slots: plan.rhythm === "rotating" ? orderForRotation(slots) : slots,
      },
      people.length,
    );
    version.restPlan = turnSlots
      ? withKeptLoad(
          redistributed,
          restAvoidAt(next, effectiveFrom, version.startingPositions),
        )
      : redistributed;
    version.coverage = minimums;
  } else {
    // Rotations 01/02 keep the manager's minimums too (capped at the new team
    // size): a hire or a departure never lets the team define the need.
    const fallback = defaultCoverage(
      previous.mode,
      people.length,
      previous.weeklyPattern,
    );
    version.coverage = previous.coverage.map((value, day) =>
      closedOn(previous, day)
        ? 0
        : Math.max(1, Math.min(value || fallback[day], people.length)),
    );
  }
  next.employees = next.employees.map((e) => ({ ...e, active: false }));
  people.forEach((person, index) => {
    const existing = next.employees.find((e) => e.id === person.id);
    if (existing)
      Object.assign(existing, {
        active: true,
        position: index,
        name: names[index],
      });
    else
      next.employees.push({
        id: person.id,
        name: names[index],
        position: index,
        active: true,
        createdAt: now(),
      });
  });
  audit(
    next,
    "team_change",
    `Equipe com ${people.length} pessoas a partir de ${formatDate(effectiveFrom)}. Histórico preservado.`,
    previous.startingPositions,
    version.startingPositions,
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
    liquidMinutes(holiday.specialHours);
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
export function updateSettings(
  data: AppData,
  settings: Partial<AppSettings>,
  names?: Record<string, string>,
  weeklyLimits?: Record<string, number | undefined>,
): AppData {
  const next = cloneData(data);
  next.settings = { ...next.settings, ...settings, timezone: "America/Bahia" };
  // Dated hours have their own action: a form opened earlier must not drop them.
  if (data.settings.standingShifts)
    next.settings.standingShifts = structuredClone(data.settings.standingShifts);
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
  audit(
    next,
    "settings",
    "Equipe e preferências atualizadas. Publicações anteriores preservadas.",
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
