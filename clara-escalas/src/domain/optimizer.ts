import { addDays, formatDate, mondayOf, requireMonday } from "./dates";
import { hasTurns, isCoverageIssue, missingPeople } from "./dayTurns";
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
  turnOnWeekday,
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
  const { assignments, turns } = assignmentsForWeek(data, monday);
  const beforeA = assignments[employeeA];
  const beforeB = assignments[employeeB];
  const turnDiff =
    beforeA === beforeB &&
    turns !== undefined &&
    turns[employeeA] !== undefined &&
    turns[employeeB] !== undefined &&
    turns[employeeA] !== turns[employeeB];
  return {
    monday,
    employeeA,
    employeeB,
    beforeA,
    beforeB,
    ...(turnDiff
      ? { beforeTurnA: turns[employeeA], beforeTurnB: turns[employeeB] }
      : {}),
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
  const sameTurns =
    step.beforeTurnA === undefined ||
    step.beforeTurnB === undefined ||
    step.beforeTurnA === step.beforeTurnB;
  if (step.beforeA === step.beforeB && sameTurns)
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
  const turnDiffers = (d: number) =>
    step.beforeTurnA !== undefined &&
    step.beforeTurnB !== undefined &&
    !isRestDay(step.beforeA, d) &&
    !isRestDay(step.beforeB, d) &&
    turnOnWeekday(step.beforeTurnA, d) !== turnOnWeekday(step.beforeTurnB, d);
  const dates = Array.from({ length: 7 }, (_, d) => d)
    .filter(
      (d) =>
        isRestDay(step.beforeA, d) !== isRestDay(step.beforeB, d) ||
        turnDiffers(d),
    )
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
function turnSummary(week: Week, employeeId: string): string | undefined {
  const labels: string[] = [];
  for (const day of week.days) {
    if (!hasTurns(day)) continue;
    const found = day.turns!.find((turn) => turn.people.includes(employeeId));
    if (found && !labels.includes(found.label)) labels.push(found.label);
  }
  return labels.length ? labels.join(" / ") : undefined;
}
function changesFor(before: Week, after: Week): AssignmentChange[] {
  return before.employees.flatMap((employee) => {
    const restChanged =
      before.assignments[employee.id] !== after.assignments[employee.id];
    const beforeTurn = turnSummary(before, employee.id);
    const afterTurn = turnSummary(after, employee.id);
    const turnChanged = beforeTurn !== afterTurn;
    const minutesChanged =
      before.minutes[employee.id] !== after.minutes[employee.id];
    if (!restChanged && !turnChanged && !minutesChanged) return [];
    return [
      {
        monday: before.monday,
        employeeId: employee.id,
        before: before.assignments[employee.id],
        after: after.assignments[employee.id],
        beforeMinutes: before.minutes[employee.id],
        afterMinutes: after.minutes[employee.id],
        ...(turnChanged ? { beforeTurn, afterTurn } : {}),
      },
    ];
  });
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
  const plan = effectivePlan(version);
  return (
    !isWeeklyModel(version.mode) ||
    (plan?.rhythm === "rotating" && !plan.table)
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
  const proposedFirst = blocked ? data : withSteps(data, [step]);
  const after = blocked ? before : getLiveWeek(proposedFirst, input.monday);
  blocked ||= after.issues.some(
    (issue) => issue.severity === "error" && !isCoverageIssue(issue),
  );
  const nextMonday = addDays(input.monday, 7);
  const nextWarnings = blocked
    ? []
    : (() => {
        const pair = [input.employeeA, input.employeeB];
        const key = (issue: Issue) =>
          `${issue.code}|${issue.employeeId ?? ""}|${issue.date ?? ""}`;
        const relevant = (week: Week) =>
          week.issues.filter(
            (issue) =>
              pair.includes(issue.employeeId ?? "") &&
              (issue.code === "consecutive_days" ||
                (issue.code === "rest_interval" && issue.date === nextMonday)),
          );
        const known = new Set(
          relevant(getLiveWeek(data, nextMonday)).map(key),
        );
        return relevant(getLiveWeek(proposedFirst, nextMonday)).filter(
          (issue) => !known.has(key(issue)),
        );
      })();
  const compensation = blocked ? [] : findCompensation(data, step);
  const changes = changesFor(before, after);
  let proposed = proposedFirst;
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
    issues: [...issues, ...after.issues, ...nextWarnings],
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
        week.issues.some((issue) => isCoverageIssue(issue)),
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
  const deficit = current.days.reduce((sum, day) => sum + missingPeople(day), 0);
  if (!deficit) return [];
  const ids = current.employees.map((employee) => employee.id).sort();
  const nextMonday = addDays(monday, 7);
  const riskKey = (issue: Issue) =>
    `${issue.code}|${issue.employeeId ?? ""}|${issue.date ?? ""}`;
  const riskIssues = (week: Week) =>
    week.issues.filter(
      (issue) =>
        issue.code === "rest_interval" || issue.code === "consecutive_days",
    );
  const baseRisks = new Set([
    ...riskIssues(current).map(riskKey),
    ...riskIssues(getLiveWeek(data, nextMonday)).map(riskKey),
  ]);
  const result: { input: SwapInput; deficit: number; newRisks: number }[] = [];
  for (let a = 0; a < ids.length; a++)
    for (let b = a + 1; b < ids.length; b++) {
      const step = stepFor(data, monday, ids[a], ids[b]);
      if (hardStepIssues(data, step).length) continue;
      const simulated = withSteps(data, [step]);
      const after = getLiveWeek(simulated, monday);
      const worsened = after.days.some(
        (day, index) => missingPeople(day) > missingPeople(current.days[index]),
      );
      const afterDeficit = after.days.reduce(
        (sum, day) => sum + missingPeople(day),
        0,
      );
      if (afterDeficit < deficit && !worsened) {
        const afterNext = getLiveWeek(simulated, nextMonday);
        const newRisks = [
          ...riskIssues(after),
          ...riskIssues(afterNext),
        ].filter((issue) => !baseRisks.has(riskKey(issue))).length;
        result.push({
          input: {
            monday: mondayOf(monday),
            employeeA: ids[a],
            employeeB: ids[b],
            reason: "Sugestão para reduzir déficit de cobertura",
          },
          deficit: afterDeficit,
          newRisks,
        });
      }
    }
  const clean = result.filter((item) => item.newRisks === 0);
  const ranked = (clean.length ? clean : result).sort(
    (a, b) => a.newRisks - b.newRisks || a.deficit - b.deficit,
  );
  return ranked.map((item) => item.input).slice(0, 3);
}
