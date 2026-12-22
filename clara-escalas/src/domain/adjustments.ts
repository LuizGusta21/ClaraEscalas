import { addDays, formatDate, isCivilDate, mondayOf } from "./dates";
import { isCoverageIssue } from "./dayTurns";
import {
  getLiveWeek,
  latestPublication,
  sameShift,
  shiftOfPerson,
} from "./engine";
import { shiftLabel, validateShift } from "./hours";
import { employeesForWeek, modelForWeek } from "./rotation";
import { weekOvertime } from "./overtime";
import { weekLaw } from "./laborLaw";
import {
  cloneData,
  audit,
  authorizeCoverage,
  newId,
  now,
  previewSource,
  samePreviewSource,
} from "./shared";
import type {
  AdjustmentEvent,
  AppData,
  Issue,
  PreviewSource,
  Shift,
  Week,
} from "./types";

export interface ShiftChangeInput {
  date: string;
  /** Omit to change the hours of everyone working on the date. */
  employeeId?: string;
  shift: Shift;
  reason?: string;
}
export interface ExtraDutyInput {
  date: string;
  employeeId: string;
  /** Turn to fill (2.15); absent: the one that misses more people. */
  turn?: number;
}
export interface DayOffInput {
  date: string;
  employeeId: string;
  coverId?: string;
  compensateDate?: string;
  reason?: string;
}
export interface PersonImpact {
  employeeId: string;
  name: string;
  before: string;
  after: string;
  beforeMinutes: number;
  afterMinutes: number;
  beforeOvertime: number;
  afterOvertime: number;
}
export interface DayChangePreview {
  kind: "shift" | "extra" | "dayoff";
  monday: string;
  before: Week;
  after: Week;
  people: PersonImpact[];
  /** Rest or consecutive-day warnings created by this change. */
  newWarnings: Issue[];
  issues: Issue[];
  blocked: boolean;
  source: PreviewSource;
  shiftInput?: ShiftChangeInput;
  extraInputs?: ExtraDutyInput[];
  dayOffInput?: DayOffInput;
  /** Simulated events used for accurate overtime preview (2.15). */
  afterEvents?: AdjustmentEvent[];
}

function publishedIssue(data: AppData, monday: string): Issue[] {
  return latestPublication(data, monday) && !data.revisions.includes(monday)
    ? [
        {
          code: "published",
          severity: "error",
          date: monday,
          message: `A semana de ${formatDate(monday)} já foi enviada à equipe. Abra uma revisão para mudar; a versão enviada fica guardada.`,
        },
      ]
    : [];
}
function dayLabel(week: Week, weekday: number, employeeId: string): string {
  const day = week.days[weekday];
  if (day.closed) return "Unidade fechada";
  if (day.unavailable.includes(employeeId)) return "Ausente";
  if (!day.working.includes(employeeId))
    return day.dayOff?.includes(employeeId) ? "Folga avulsa" : "Folga";
  return `${shiftLabel(shiftOfPerson(day, employeeId))}${day.extra?.includes(employeeId) ? " · chamada extra" : ""}`;
}
function restWarnings(week: Week, ids: string[]): Issue[] {
  return week.issues.filter(
    (issue) =>
      ids.includes(issue.employeeId ?? "") &&
      ["rest_interval", "consecutive_days", "contract_hours"].includes(
        issue.code,
      ),
  );
}
const issueKey = (issue: Issue) =>
  `${issue.code}|${issue.employeeId ?? ""}|${issue.date ?? ""}`;

function impacts(
  data: AppData,
  simulated: AppData,
  before: Week,
  after: Week,
  weekdays: number[],
  ids: string[],
): PersonImpact[] {
  const overtimeBefore = weekOvertime(before, data.settings, data.events);
  const overtimeAfter = weekOvertime(after, data.settings, simulated.events);
  return ids.map((id) => ({
    employeeId: id,
    name: before.employees.find((e) => e.id === id)?.name ?? id,
    before: weekdays.map((d) => dayLabel(before, d, id)).join(" · "),
    after: weekdays.map((d) => dayLabel(after, d, id)).join(" · "),
    beforeMinutes: before.minutes[id] ?? 0,
    afterMinutes: after.minutes[id] ?? 0,
    beforeOvertime: overtimeBefore[id]?.overtimeMinutes ?? 0,
    afterOvertime: overtimeAfter[id]?.overtimeMinutes ?? 0,
  }));
}
function newWarningsOf(
  data: AppData,
  simulated: AppData,
  monday: string,
  ids: string[],
  before: Week,
  after: Week,
): Issue[] {
  const next = addDays(monday, 7);
  const known = new Set([
    ...restWarnings(before, ids).map(issueKey),
    ...restWarnings(getLiveWeek(data, next), ids).map(issueKey),
  ]);
  return [
    ...restWarnings(after, ids),
    ...restWarnings(getLiveWeek(simulated, next), ids).filter(
      (issue) =>
        (issue.date === next && issue.code === "rest_interval") ||
        issue.code === "consecutive_days",
    ),
  ].filter((issue) => !known.has(issueKey(issue)));
}

/** Preview one-off hours for a date or for one person on that date. */
export function previewShiftChange(
  data: AppData,
  input: ShiftChangeInput,
): DayChangePreview {
  if (!isCivilDate(input.date)) throw new Error("Escolha uma data válida.");
  validateShift(input.shift);
  const monday = mondayOf(input.date);
  const weekday = Math.round(
    (Date.parse(`${input.date}T12:00:00Z`) -
      Date.parse(`${monday}T12:00:00Z`)) /
      86_400_000,
  );
  const before = getLiveWeek(data, monday);
  const day = before.days[weekday];
  const issues: Issue[] = [...publishedIssue(data, monday)];
  if (
    input.employeeId &&
    !employeesForWeek(data, monday).some((e) => e.id === input.employeeId)
  )
    throw new Error("Selecione uma pessoa da equipe desta semana.");
  if (day.closed)
    issues.push({
      code: "closed_day",
      severity: "error",
      date: input.date,
      message:
        "A unidade está fechada neste dia. Para abrir, revise o funcionamento ou o feriado.",
    });
  else if (input.employeeId && !day.working.includes(input.employeeId))
    issues.push({
      code: "not_working",
      severity: "error",
      date: input.date,
      message:
        "Esta pessoa não trabalha neste dia. Para chamá-la, use “Chamar para trabalhar”.",
    });
  const current = input.employeeId
    ? shiftOfPerson(day, input.employeeId)
    : day.shift;
  if (sameShift(current, input.shift))
    issues.push({
      code: "same_shift",
      severity: "error",
      date: input.date,
      message: "O horário escolhido é igual ao atual.",
    });
  const simulated: AppData = {
    ...data,
    events: [
      ...data.events,
      {
        id: "preview-shift",
        kind: "shift",
        date: input.date,
        ...(input.employeeId ? { employeeId: input.employeeId } : {}),
        shift: { ...input.shift },
        createdAt: "",
        reason: "",
      },
    ],
  };
  const after = getLiveWeek(simulated, monday);
  const ids = input.employeeId ? [input.employeeId] : day.working;
  const newWarnings = newWarningsOf(
    data,
    simulated,
    monday,
    ids,
    before,
    after,
  );
  return {
    kind: "shift",
    monday,
    before,
    after,
    people: impacts(data, simulated, before, after, [weekday], ids),
    newWarnings,
    issues: [...issues, ...newWarnings],
    blocked: issues.some((issue) => issue.severity === "error"),
    source: previewSource(data, input),
    shiftInput: input,
    afterEvents: simulated.events,
  };
}

export function applyShiftChange(
  data: AppData,
  preview: DayChangePreview,
): AppData {
  const input = preview.shiftInput;
  if (!input) throw new Error("Prévia inválida.");
  const fresh = previewShiftChange(data, input);
  if (!samePreviewSource(preview.source, data, input))
    throw new Error("A escala mudou desde a prévia. Confira novamente.");
  if (fresh.blocked)
    throw new Error(
      fresh.issues.find((issue) => issue.severity === "error")?.message ??
        "Não foi possível mudar o horário.",
    );
  const next = cloneData(data);
  next.events.push({
    id: newId(),
    kind: "shift",
    date: input.date,
    ...(input.employeeId ? { employeeId: input.employeeId } : {}),
    shift: { ...input.shift },
    createdAt: now(),
    reason: input.reason?.trim() || "Horário ajustado pelo gestor",
  });
  const who = input.employeeId
    ? data.employees.find((e) => e.id === input.employeeId)?.name
    : "toda a equipe";
  audit(
    next,
    "shift_change",
    `Horário de ${who} em ${formatDate(input.date)}: ${shiftLabel(input.shift)}, intervalo ${input.shift.breakMinutes} min.`,
    undefined,
    { date: input.date, employeeId: input.employeeId, shift: input.shift },
  );
  return next;
}

/** Preview calling people on rest days. All inputs must belong to the same week. */
/**
 * EC 141/2026 (CLARA 2.12): a call that gives someone more work days than the
 * law allows without a collective agreement needs the manager to confirm.
 * Only in the preview; the engine and published weeks are unchanged.
 */
function lawWorkDayWarnings(
  data: AppData,
  monday: string,
  inputs: ExtraDutyInput[],
  before: Week,
  after: Week,
): Issue[] {
  const law = weekLaw(monday, data.settings);
  if (!law.ec141 || law.agreement) return [];
  const days = (week: Week, id: string) =>
    week.days.filter((day) => day.working.includes(id)).length;
  return [...new Set(inputs.map((input) => input.employeeId))].flatMap((id) => {
    const count = days(after, id);
    if (count <= law.maxWorkDays || count <= days(before, id)) return [];
    const name = after.employees.find((employee) => employee.id === id)?.name ?? "A pessoa";
    return [
      {
        code: "law_work_days",
        severity: "warning" as const,
        date: inputs.find((input) => input.employeeId === id)!.date,
        employeeId: id,
        message: `${name} trabalharia ${count} dias nesta semana. Pela EC 141/2026, sem acordo ou convenção coletiva, são até ${law.maxWorkDays} dias: compense com folga no mesmo mês ou pague a folga trabalhada em dobro (TST, Súmula 146).`,
      },
    ];
  });
}

/**
 * With more than one turn a day (2.15), each call goes to the turn that is
 * missing more people; with nobody missing, the person keeps their usual turn.
 */
function withTurns(
  data: AppData,
  before: Week,
  inputs: ExtraDutyInput[],
): ExtraDutyInput[] {
  const { turns } = modelForWeek(data, before.monday);
  if (!turns) return inputs;
  const gaps = new Map<string, number[]>();
  return inputs.map((input) => {
    const day = before.days.find((entry) => entry.date === input.date);
    if (input.turn !== undefined || !day?.turns) return input;
    const missing =
      gaps.get(input.date) ??
      turns.map((turn) => {
        const entry = day.turns!.find((item) => item.label === turn.label);
        return entry ? entry.minimum - entry.people.length : 0;
      });
    gaps.set(input.date, missing);
    const turn = missing.indexOf(Math.max(...missing));
    if (missing[turn] <= 0) return input;
    missing[turn]--;
    return { ...input, turn };
  });
}

export function previewExtraDuties(
  data: AppData,
  inputs: ExtraDutyInput[],
): DayChangePreview {
  if (!inputs.length) throw new Error("Escolha quem vai cobrir.");
  for (const input of inputs)
    if (!isCivilDate(input.date)) throw new Error("Escolha uma data válida.");
  const monday = mondayOf(inputs[0].date);
  if (inputs.some((input) => mondayOf(input.date) !== monday))
    throw new Error("Planeje as chamadas de uma semana por vez.");
  const keys = inputs.map((input) => `${input.date}|${input.employeeId}`);
  if (new Set(keys).size !== keys.length)
    throw new Error("A mesma pessoa foi escolhida duas vezes no mesmo dia.");
  const before = getLiveWeek(data, monday);
  const issues: Issue[] = [...publishedIssue(data, monday)];
  const weekdays = new Set<number>();
  for (const input of inputs) {
    const weekday = before.days.findIndex((day) => day.date === input.date);
    const day = before.days[weekday];
    weekdays.add(weekday);
    if (!before.employees.some((e) => e.id === input.employeeId))
      throw new Error("Selecione uma pessoa da equipe desta semana.");
    if (day.closed)
      issues.push({
        code: "closed_day",
        severity: "error",
        date: input.date,
        message: `${day.label}: a unidade está fechada.`,
      });
    else if (day.unavailable.includes(input.employeeId))
      issues.push({
        code: "absence_conflict",
        severity: "error",
        date: input.date,
        message: "Esta pessoa está ausente nesta data e não pode ser chamada.",
      });
    else if (day.dayOff?.includes(input.employeeId))
      issues.push({
        code: "day_off",
        severity: "error",
        date: input.date,
        message:
          "Esta pessoa está de folga avulsa. Para ela vir, cancele a folga.",
      });
    else if (!day.off.includes(input.employeeId))
      issues.push({
        code: "already_working",
        severity: "error",
        date: input.date,
        message: "Esta pessoa já trabalha neste dia.",
      });
  }
  const simulated: AppData = {
    ...data,
    events: [
      ...data.events,
      ...withTurns(data, before, inputs).map((input, index) => ({
        id: `preview-extra-${index}`,
        kind: "extra" as const,
        date: input.date,
        employeeId: input.employeeId,
        ...(input.turn !== undefined ? { turn: input.turn } : {}),
        createdAt: "",
        reason: "",
      })),
    ],
  };
  const after = getLiveWeek(simulated, monday);
  const ids = [...new Set(inputs.map((input) => input.employeeId))];
  const newWarnings = [
    ...newWarningsOf(data, simulated, monday, ids, before, after),
    ...lawWorkDayWarnings(data, monday, inputs, before, after),
  ];
  return {
    kind: "extra",
    monday,
    before,
    after,
    people: impacts(data, simulated, before, after, [...weekdays].sort(), ids),
    newWarnings,
    issues: [
      ...issues,
      ...newWarnings,
      ...after.issues.filter((i) => isCoverageIssue(i)),
    ],
    blocked: issues.some((issue) => issue.severity === "error"),
    source: previewSource(data, inputs),
    extraInputs: inputs,
    afterEvents: simulated.events,
  };
}

export function applyExtraDuties(
  data: AppData,
  preview: DayChangePreview,
  options: { acknowledgeWarnings?: boolean; overrideReason?: string } = {},
): AppData {
  const inputs = preview.extraInputs;
  if (!inputs) throw new Error("Prévia inválida.");
  const fresh = previewExtraDuties(data, inputs);
  if (!samePreviewSource(preview.source, data, inputs))
    throw new Error("A escala mudou desde a prévia. Confira novamente.");
  if (fresh.blocked)
    throw new Error(
      fresh.issues.find((issue) => issue.severity === "error")?.message ??
        "Não foi possível registrar a chamada.",
    );
  if (fresh.newWarnings.length && !options.acknowledgeWarnings)
    throw new Error(
      "Confirme que você viu os alertas de descanso e horas antes de chamar.",
    );
  const next = cloneData(data);
  for (const input of withTurns(data, fresh.before, inputs))
    next.events.push({
      id: newId(),
      kind: "extra",
      date: input.date,
      employeeId: input.employeeId,
      ...(input.turn !== undefined ? { turn: input.turn } : {}),
      createdAt: now(),
      reason: "Chamada para cobrir a escala (hora extra planejada)",
    });
  authorizeCoverage(
    next,
    [getLiveWeek(next, fresh.monday)],
    options.overrideReason,
  );
  const names = inputs
    .map(
      (input) =>
        `${data.employees.find((e) => e.id === input.employeeId)?.name} em ${formatDate(input.date)}`,
    )
    .join("; ");
  audit(
    next,
    "extra_duty",
    `Chamada extra registrada: ${names}.`,
    undefined,
    inputs,
  );
  return next;
}

/** Preview a one-off day off, with optional cover and compensation. */
export function previewDayOff(
  data: AppData,
  input: DayOffInput,
): DayChangePreview {
  const { date, employeeId, coverId, compensateDate } = input;
  if (!isCivilDate(date)) throw new Error("Escolha uma data válida.");
  const monday = mondayOf(date);
  const before = getLiveWeek(data, monday);
  const weekday = before.days.findIndex((day) => day.date === date);
  const day = before.days[weekday];
  if (!before.employees.some((e) => e.id === employeeId))
    throw new Error("Selecione uma pessoa da equipe desta semana.");
  const issues: Issue[] = [...publishedIssue(data, monday)];
  const refuse = (code: string, message: string) =>
    issues.push({ code, severity: "error", date, message });
  if (!day.working.includes(employeeId))
    refuse("not_working", "Esta pessoa não trabalha neste dia.");
  else if (day.extra?.includes(employeeId))
    refuse(
      "called_in",
      "Esta pessoa veio por chamada ou compensação. Cancele esse ajuste.",
    );
  // An absent person never covers: the engine would not put them to work and
  // the day would stay short without anyone noticing (CLARA 2.14).
  if (coverId !== undefined && day.unavailable.includes(coverId))
    refuse(
      "invalid_cover",
      "Quem cobre está ausente neste dia. Escolha outra pessoa de folga.",
    );
  else if (
    coverId !== undefined &&
    (coverId === employeeId ||
      !day.off.includes(coverId) ||
      day.dayOff?.includes(coverId))
  )
    refuse(
      "invalid_cover",
      "Quem cobre precisa ser outra pessoa que esteja de folga neste dia.",
    );
  const weekdays = [weekday];
  if (compensateDate !== undefined) {
    const index = before.days.findIndex((d) => d.date === compensateDate);
    const other = before.days[index];
    if (other && index !== weekday && other.unavailable.includes(employeeId))
      refuse(
        "invalid_compensation",
        "A pessoa está ausente no dia escolhido para compensar. Escolha outro dia de folga dela.",
      );
    else if (
      index === weekday ||
      !other ||
      other.closed ||
      !other.off.includes(employeeId) ||
      other.dayOff?.includes(employeeId)
    )
      refuse(
        "invalid_compensation",
        "Compense em um dia de folga da própria pessoa, na mesma semana.",
      );
    else weekdays.push(index);
  }
  const simulated: AppData = {
    ...data,
    events: [
      ...data.events,
      {
        id: "preview-dayoff",
        kind: "dayoff",
        date,
        employeeId,
        ...(coverId ? { coverId } : {}),
        ...(compensateDate ? { compensateDate } : {}),
        createdAt: "",
        reason: "",
      },
    ],
  };
  const after = getLiveWeek(simulated, monday);
  const ids = coverId ? [employeeId, coverId] : [employeeId];
  const newWarnings = [
    ...newWarningsOf(data, simulated, monday, ids, before, after),
    ...(coverId
      ? lawWorkDayWarnings(
          data,
          monday,
          [{ date, employeeId: coverId }],
          before,
          after,
        )
      : []),
  ];
  return {
    kind: "dayoff",
    monday,
    before,
    after,
    // The day worked instead of the day off is a compensation, not overtime.
    people: impacts(data, simulated, before, after, weekdays.sort(), ids).map(
      (person) =>
        compensateDate && person.employeeId === employeeId
          ? {
              ...person,
              after: person.after.replace("chamada extra", "compensação"),
            }
          : person,
    ),
    newWarnings,
    issues: [
      ...issues,
      ...newWarnings,
      ...after.issues.filter((i) => isCoverageIssue(i)),
    ],
    blocked: issues.some((issue) => issue.severity === "error"),
    source: previewSource(data, input),
    dayOffInput: input,
    afterEvents: simulated.events,
  };
}

export function applyDayOff(
  data: AppData,
  preview: DayChangePreview,
  options: { acknowledgeWarnings?: boolean; overrideReason?: string } = {},
): AppData {
  const input = preview.dayOffInput;
  if (!input) throw new Error("Prévia inválida.");
  const fresh = previewDayOff(data, input);
  if (!samePreviewSource(preview.source, data, input))
    throw new Error("A escala mudou desde a prévia. Confira novamente.");
  if (fresh.blocked)
    throw new Error(
      fresh.issues.find((issue) => issue.severity === "error")?.message ??
        "Não foi possível registrar a folga.",
    );
  if (fresh.newWarnings.length && !options.acknowledgeWarnings)
    throw new Error(
      "Confirme que você viu os alertas de descanso e horas desta folga.",
    );
  const next = cloneData(data);
  next.events.push({
    id: newId(),
    kind: "dayoff",
    date: input.date,
    employeeId: input.employeeId,
    ...(input.coverId ? { coverId: input.coverId } : {}),
    ...(input.compensateDate ? { compensateDate: input.compensateDate } : {}),
    createdAt: now(),
    reason: input.reason?.trim() || "Folga avulsa dada pelo gestor",
  });
  authorizeCoverage(
    next,
    [getLiveWeek(next, fresh.monday)],
    options.overrideReason,
  );
  const nameOf = (id: string) => data.employees.find((e) => e.id === id)?.name;
  audit(
    next,
    "day_off",
    `Folga avulsa de ${nameOf(input.employeeId)} em ${formatDate(input.date)}${input.coverId ? `; ${nameOf(input.coverId)} cobre` : ""}${input.compensateDate ? `; compensa em ${formatDate(input.compensateDate)}` : ""}.`,
    undefined,
    input,
  );
  return next;
}
