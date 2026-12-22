import { assignmentsForWeek, getLiveWeek } from "./engine";
import { previewAbsence } from "./mutations";
import { applySwap, previewSwap } from "./optimizer";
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
  AbsenceInput,
  AbsencePreview,
  AppData,
  Issue,
  PreviewSource,
  SwapInput,
  SwapPreview,
  Week,
} from "./types";

export interface AbsenceSolutionPreview {
  absence: AbsencePreview;
  swap: SwapPreview;
  after: Week[];
  issues: Issue[];
  blocked: boolean;
  source: PreviewSource;
}
function withAbsence(
  data: AppData,
  input: AbsenceInput,
  temporary: boolean,
): AppData {
  const next = cloneData(data);
  next.events.push({
    ...input,
    kind: "absence",
    id: temporary ? "solution-absence" : newId(),
    createdAt: temporary ? "2026-11-16T12:00:00.000Z" : now(),
    reason: "Indisponibilidade registrada com solução aprovada",
    privateNote: input.privateNote?.trim() ?? "",
  });
  return next;
}
/** Simulate the absence and a proposed swap as one decision, without authorizing a temporary deficit. */
export function previewAbsenceSolution(
  data: AppData,
  input: AbsenceInput,
  swapInput: SwapInput,
): AbsenceSolutionPreview {
  const absence = previewAbsence(data, input);
  const draft = withAbsence(data, input, true);
  const swap = previewSwap(draft, swapInput);
  const { turns } = assignmentsForWeek(draft, swapInput.monday);
  const beforeA = swap.before.assignments[swapInput.employeeA];
  const beforeB = swap.before.assignments[swapInput.employeeB];
  const turnDiff =
    beforeA === beforeB &&
    turns !== undefined &&
    turns[swapInput.employeeA] !== undefined &&
    turns[swapInput.employeeB] !== undefined &&
    turns[swapInput.employeeA] !== turns[swapInput.employeeB];
  const primary = {
    monday: swapInput.monday,
    employeeA: swapInput.employeeA,
    employeeB: swapInput.employeeB,
    beforeA,
    beforeB,
    ...(turnDiff
      ? {
          beforeTurnA: turns[swapInput.employeeA],
          beforeTurnB: turns[swapInput.employeeB],
        }
      : {}),
  };
  if (!swap.blocked)
    draft.events.push({
      id: "solution-swap",
      kind: "swap",
      monday: swapInput.monday,
      steps: [primary, ...swap.compensation],
      equity: swap.compensation.length ? "balanced" : "pending",
      createdAt: "2026-11-16T12:00:00.000Z",
      reason: "Prévia da solução",
    });
  const mondays = [
    ...new Set([
      ...absence.after.map((w) => w.monday),
      swapInput.monday,
      ...swap.compensation.map((s) => s.monday),
    ]),
  ].sort();
  const after = mondays.map((monday) => getLiveWeek(draft, monday));
  const hard = [
    ...absence.issues.filter((i) => i.code === "published"),
    ...swap.issues.filter((i) =>
      [
        "published",
        "absence_conflict",
        "same_rest",
        "invalid_pair",
        "stale_swap",
      ].includes(i.code),
    ),
  ];
  return {
    absence,
    swap,
    after,
    issues: [...hard, ...after.flatMap((w) => w.issues)],
    blocked: absence.blocked || swap.blocked,
    source: previewSource(data, { input, swapInput }),
  };
}
export function applyAbsenceSolution(
  data: AppData,
  preview: AbsenceSolutionPreview,
  options: { acceptPending: boolean; overrideReason?: string },
): AppData {
  if (
    !samePreviewSource(preview.source, data, {
      input: preview.absence.input,
      swapInput: preview.swap.input,
    })
  )
    throw new Error(
      "A escala mudou desde a prévia. Confira a solução novamente.",
    );
  const fresh = previewAbsenceSolution(
    data,
    preview.absence.input,
    preview.swap.input,
  );
  if (fresh.blocked)
    throw new Error(
      fresh.issues.find((i) => i.severity === "error")?.message ??
        "Esta solução precisa ser revisada.",
    );
  let next = withAbsence(data, preview.absence.input, false);
  const swap = previewSwap(next, preview.swap.input);
  next = applySwap(next, swap, {
    compensate: true,
    acceptPending: options.acceptPending,
    overrideReason: options.overrideReason,
  });
  authorizeCoverage(
    next,
    fresh.after.map((w) => getLiveWeek(next, w.monday)),
    options.overrideReason,
  );
  const person = data.employees.find(
    (e) => e.id === preview.absence.input.employeeId,
  )!;
  audit(
    next,
    "absence_solution",
    `Indisponibilidade de ${person.name} registrada junto com a troca aprovada. Cobertura final conferida.`,
    undefined,
    {
      employeeId: person.id,
      start: preview.absence.input.start,
      end: preview.absence.input.end,
    },
  );
  return next;
}
