import { addDays, formatDate, mondayOf, requireMonday } from "./dates";
import {
  assignmentsForWeek,
  assertEditable,
  getHolidays,
  getLiveWeek,
  isAbsent,
  latestPublication,
} from "./engine";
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
  AbsencePreview,
  AppData,
  AssignmentChange,
  Issue,
  RestDay,
  SwapEvent,
  SwapInput,
  SwapOptions,
  SwapPreview,
  SwapStep,
  Week,
} from "./types";

import {
  effectivePlan,
  employeesForWeek,
  isRestDay,
  isWeeklyModel,
  modelForWeek,
} from "./rotation";

const CATEGORIES: RestDay[] = [1, 2, 3, 5];
function withSteps(data: AppData, steps: SwapStep[]): AppData {
  const event: SwapEvent = {
    id: "preview",
    kind: "swap",
    monday: steps[0].monday,
    steps,
    equity: "balanced",
    createdAt: "",
    reason: "",
  };
  return { ...data, events: [...data.events, event] };
}
function stepFor(
  data: AppData,
  monday: string,
  employeeA: string,
  employeeB: string,
): SwapStep {
  const { assignments } = assignmentsForWeek(data, monday);
  return {
    monday,
    employeeA,
    employeeB,
    beforeA: assignments[employeeA],
    beforeB: assignments[employeeB],
  };
}
function hardStepIssues(data: AppData, step: SwapStep): Issue[] {
  const issues: Issue[] = [];
  if (
    step.employeeA === step.employeeB ||
    step.beforeA === undefined ||
    step.beforeB === undefined
  )
    return [
      {
        code: "invalid_pair",
        severity: "error",
        message: "Selecione duas pessoas diferentes da equipe.",
      },
    ];
  if (step.beforeA === step.beforeB)
    return [
      {
        code: "same_rest",
        severity: "error",
        message: "Essas pessoas já têm as mesmas folgas. Escolha outra dupla.",
      },
    ];
  const conflicting = Array.from({ length: 7 }, (_, day) => day).some(
    (day) =>
      (isRestDay(step.beforeA, day) &&
        !isRestDay(step.beforeB, day) &&
        isAbsent(data, step.employeeA, addDays(step.monday, day))) ||
      (isRestDay(step.beforeB, day) &&
        !isRestDay(step.beforeA, day) &&
        isAbsent(data, step.employeeB, addDays(step.monday, day))),
  );
  if (conflicting)
    issues.push({
      code: "absence_conflict",
      severity: "error",
      message:
        "A troca colocaria uma pessoa em serviço durante uma indisponibilidade. Escolha outra dupla ou data.",
    });
  return issues;
}
function safeFutureStep(data: AppData, step: SwapStep): boolean {
  if (latestPublication(data, step.monday) || hardStepIssues(data, step).length)
    return false;
  const dates = Array.from({ length: 7 }, (_, d) => d)
    .filter((d) => isRestDay(step.beforeA, d) !== isRestDay(step.beforeB, d))
    .map((d) => addDays(step.monday, d));
  if (
    dates.some((date) =>
      getHolidays(data, Number(date.slice(0, 4))).some(
        (h) =>
          h.date === date &&
          (h.operation === "closed" ||
            h.operation === "needs_review" ||
            h.verification !== "confirmed"),
      ),
    )
  )
    return false;
  if (
    dates.some(
      (date) =>
        isAbsent(data, step.employeeA, date) ||
        isAbsent(data, step.employeeB, date),
    )
  )
    return false;
  const after = getLiveWeek(withSteps(data, [step]), step.monday);
  return !after.issues.some((issue) => issue.severity === "error");
}
function changesFor(before: Week, after: Week): AssignmentChange[] {
  return before.employees
    .filter((e) => before.assignments[e.id] !== after.assignments[e.id])
    .map((employee) => ({
      monday: before.monday,
      employeeId: employee.id,
      before: before.assignments[employee.id],
      after: after.assignments[employee.id],
      beforeMinutes: before.minutes[employee.id],
      afterMinutes: after.minutes[employee.id],
    }));
}
function balances(ids: string[], steps: SwapStep[]): number[] {
  const values = new Array(ids.length * CATEGORIES.length).fill(0) as number[];
  for (const step of steps) {
    const a = ids.indexOf(step.employeeA) * 4,
      b = ids.indexOf(step.employeeB) * 4;
    values[a + CATEGORIES.indexOf(step.beforeA)]--;
    values[a + CATEGORIES.indexOf(step.beforeB)]++;
    values[b + CATEGORIES.indexOf(step.beforeB)]--;
    values[b + CATEGORIES.indexOf(step.beforeA)]++;
  }
  return values;
}
const magnitude = (balance: number[]) =>
  balance.reduce((sum, value) => sum + Math.abs(value), 0);
function hoursBalanced(data: AppData, steps: SwapStep[]): boolean {
  const delta = Object.fromEntries(
    data.employees.map((employee) => [employee.id, 0]),
  );
  let state = data;
  for (const step of steps) {
    const before = getLiveWeek(state, step.monday);
    state = withSteps(state, [step]);
    const after = getLiveWeek(state, step.monday);
    for (const employee of data.employees)
      delta[employee.id] +=
        (after.minutes[employee.id] ?? 0) - (before.minutes[employee.id] ?? 0);
  }
  return Object.values(delta).every((minutes) => minutes === 0);
}

/** Rotating plans can meet the inverse allocation in a later week; fixed ones cannot. */
function compensable(data: AppData, monday: string): boolean {
  const version = modelForWeek(data, monday);
  return (
    !isWeeklyModel(version.mode) ||
    effectivePlan(version)?.rhythm === "rotating"
  );
}
export function findCompensation(data: AppData, initial: SwapStep): SwapStep[] {
  // Fixed weekly patterns do not rotate into the inverse allocation. Never claim
  // the legacy single-rest compensation balances a multiple-rest pattern.
  if (!compensable(data, initial.monday)) return [];
  const rotatingPlan = isWeeklyModel(modelForWeek(data, initial.monday).mode);
  const window = Math.min(
    26,
    Math.max(1, data.settings.compensationWindowWeeks),
  );
  const current = withSteps(data, [initial]);
  // Safe future exchanges preserve the team's total hours. If an absence makes
  // this exchange recover hours, no chain of those exchanges can cancel that
  // total: report pending equity without exploring an impossible search tree.
  const totalMinutes = (state: AppData) =>
    Object.values(getLiveWeek(state, initial.monday).minutes).reduce(
      (sum, minutes) => sum + minutes,
      0,
    );
  if (totalMinutes(data) !== totalMinutes(current)) return [];
  for (let offset = 1; offset <= window; offset++) {
    const monday = addDays(initial.monday, offset * 7);
    if (
      latestPublication(data, monday) ||
      !compensable(data, monday) ||
      isWeeklyModel(modelForWeek(data, monday).mode) !== rotatingPlan
    )
      continue;
    const step = stepFor(current, monday, initial.employeeA, initial.employeeB);
    if (
      step.beforeA === initial.beforeB &&
      step.beforeB === initial.beforeA &&
      safeFutureStep(current, step) &&
      hoursBalanced(data, [initial, step])
    )
      return [step];
  }
  // The bounded multi-step search balances single rest days (rotations 01/02).
  if (rotatingPlan) return [];
  // A bounded, deterministic search of at most three future exchanges. No random
  // or time-dependent cutoff: identical inputs always produce the same proposal.
  const ids = employeesForWeek(data, initial.monday)
    .map((employee) => employee.id)
    .sort();
  const candidates: { monday: string; a: string; b: string }[] = [];
  for (let offset = 1; offset <= window; offset++) {
    const monday = addDays(initial.monday, offset * 7);
    if (
      latestPublication(data, monday) ||
      isWeeklyModel(modelForWeek(data, monday).mode)
    )
      continue;
    for (let a = 0; a < ids.length; a++)
      for (let b = a + 1; b < ids.length; b++)
        candidates.push({ monday, a: ids[a], b: ids[b] });
  }
  let visited = 0;
  const search = (
    chain: SwapStep[],
    limit: number,
    candidateStart: number,
  ): SwapStep[] | undefined => {
    const balance = balances(ids, [initial, ...chain]);
    const score = magnitude(balance);
    if (score === 0)
      return hoursBalanced(data, [initial, ...chain]) ? chain : undefined;
    if (chain.length === limit || visited >= 1800) return undefined;
    const simulated = withSteps(data, [initial, ...chain]);
    for (
      let index = candidateStart;
      index < candidates.length && visited < 1800;
      index++
    ) {
      const candidate = candidates[index];
      const ai = ids.indexOf(candidate.a) * 4,
        bi = ids.indexOf(candidate.b) * 4;
      if (
        balance.slice(ai, ai + 4).every((n) => n === 0) &&
        balance.slice(bi, bi + 4).every((n) => n === 0)
      )
        continue;
      const step = stepFor(
        simulated,
        candidate.monday,
        candidate.a,
        candidate.b,
      );
      if (step.beforeA === step.beforeB) continue;
      const nextScore = magnitude(balances(ids, [initial, ...chain, step]));
      if (nextScore > score || (chain.length === limit - 1 && nextScore !== 0))
        continue;
      visited++;
      if (!safeFutureStep(simulated, step)) continue;
      const found = search([...chain, step], limit, index + 1);
      if (found) return found;
    }
    return undefined;
  };
  return search([], 2, 0) ?? search([], 3, 0) ?? [];
}
export function previewSwap(data: AppData, input: SwapInput): SwapPreview {
  requireMonday(input.monday);
  const before = getLiveWeek(data, input.monday);
  const step = stepFor(data, input.monday, input.employeeA, input.employeeB);
  const issues = hardStepIssues(data, step);
  if (
    latestPublication(data, input.monday) &&
    !data.revisions.includes(input.monday)
  )
    issues.push({
      code: "published",
      severity: "error",
      message: "Crie uma revisão para alterar esta semana publicada.",
    });
  let blocked = issues.some((issue) => issue.severity === "error");
  const after = blocked
    ? before
    : getLiveWeek(withSteps(data, [step]), input.monday);
  blocked ||= after.issues.some(
    (issue) => issue.severity === "error" && issue.code !== "coverage",
  );
  const compensation = blocked ? [] : findCompensation(data, step);
  const changes = changesFor(before, after);
  let proposed = withSteps(data, [step]);
  for (const future of compensation) {
    const previous = getLiveWeek(proposed, future.monday);
    proposed = withSteps(proposed, [future]);
    changes.push(...changesFor(previous, getLiveWeek(proposed, future.monday)));
  }
  return {
    input,
    before,
    after,
    changes,
    compensation,
    equity: compensation.length ? "balanced" : "pending",
    issues: [...issues, ...after.issues],
    blocked,
    source: previewSource(data, input),
  };
}
export function applySwap(
  data: AppData,
  preview: SwapPreview,
  options: SwapOptions,
): AppData {
  assertEditable(data, preview.input.monday);
  if (!samePreviewSource(preview.source, data, preview.input))
    throw new Error(
      "A escala mudou desde a prévia. Confira uma nova prévia antes de salvar.",
    );
  const fresh = previewSwap(data, preview.input);
  if (fresh.blocked)
    throw new Error(
      fresh.issues.find((issue) => issue.severity === "error")?.message ??
        "A troca não é válida.",
    );
  const compensation = options.compensate ? fresh.compensation : [];
  const equity = compensation.length ? "balanced" : "pending";
  if (equity === "pending" && !options.acceptPending)
    throw new Error(
      "Confirme que a equidade ficará pendente para continuar sem compensação.",
    );
  const next = cloneData(data);
  const step = stepFor(
    data,
    preview.input.monday,
    preview.input.employeeA,
    preview.input.employeeB,
  );
  const steps = [step, ...compensation];
  next.events.push({
    id: newId(),
    kind: "swap",
    monday: step.monday,
    steps,
    equity,
    reason: preview.input.reason?.trim() || "Troca de folgas pelo gestor",
    createdAt: now(),
  });
  authorizeCoverage(
    next,
    [...new Set(steps.map((item) => item.monday))].map((monday) =>
      getLiveWeek(next, monday),
    ),
    options.overrideReason,
  );
  const employeeName = (id: string) =>
    data.employees.find((employee) => employee.id === id)?.name ?? id;
  audit(
    next,
    "swap",
    `Folgas de ${employeeName(step.employeeA)} e ${employeeName(step.employeeB)} trocadas em ${formatDate(step.monday)}. ${equity === "balanced" ? "Compensação futura agendada." : "Equidade pendente."}`,
    fresh.before.assignments,
    steps,
  );
  return next;
}
export function suggestAbsenceSolutions(
  data: AppData,
  input: string | AbsencePreview,
): SwapInput[] {
  let monday: string;
  if (typeof input === "string") monday = input;
  else {
    monday =
      input.after.find((week) =>
        week.issues.some((issue) => issue.code === "coverage"),
      )?.monday ?? input.after[0].monday;
    data = {
      ...data,
      events: [
        ...data.events,
        {
          ...input.input,
          privateNote: input.input.privateNote ?? "",
          kind: "absence",
          id: "suggestion",
          createdAt: "",
          reason: "",
        },
      ],
    };
  }
  const current = getLiveWeek(data, monday);
  const deficit = current.days.reduce(
    (sum, day) => sum + Math.max(0, day.minimum - day.working.length),
    0,
  );
  if (!deficit) return [];
  const ids = current.employees.map((employee) => employee.id).sort();
  const result: { input: SwapInput; deficit: number }[] = [];
  for (let a = 0; a < ids.length; a++)
    for (let b = a + 1; b < ids.length; b++) {
      const step = stepFor(data, monday, ids[a], ids[b]);
      if (hardStepIssues(data, step).length) continue;
      const after = getLiveWeek(withSteps(data, [step]), monday);
      const worsened = after.days.some(
        (day, index) =>
          Math.max(0, day.minimum - day.working.length) >
          Math.max(
            0,
            current.days[index].minimum - current.days[index].working.length,
          ),
      );
      const afterDeficit = after.days.reduce(
        (sum, day) => sum + Math.max(0, day.minimum - day.working.length),
        0,
      );
      if (afterDeficit < deficit && !worsened)
        result.push({
          input: {
            monday: mondayOf(monday),
            employeeA: ids[a],
            employeeB: ids[b],
            reason: "Sugestão para reduzir déficit de cobertura",
          },
          deficit: afterDeficit,
        });
    }
  return result
    .sort((a, b) => a.deficit - b.deficit)
    .map((result) => result.input)
    .slice(0, 3);
}
