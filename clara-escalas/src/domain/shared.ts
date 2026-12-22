import type { AppData, PreviewSource, Week } from "./types";
import { isCoverageIssue } from "./dayTurns";
import { coverageAuthorizationFingerprint, getLiveWeek } from "./engine";
export const newId = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

/**
 * Independent copy of a workspace for a decision, edited in place by the caller.
 * Published weeks never change after publication (invariant 1) and hold most of
 * the workspace after months of use, so their objects are shared instead of
 * cloned; the list itself is new, so publishing never touches the previous
 * state. Keys keep their order.
 */
export function cloneData(data: AppData): AppData {
  const copy = structuredClone({ ...data, publications: [] }) as AppData;
  copy.publications = [...data.publications];
  return copy;
}

// Counts that any in-place edit of a workspace would change.
const shapeOf = (data: AppData) =>
  [
    data.revision,
    data.events.length,
    data.publications.length,
    data.revisions.length,
    data.overrides.length,
    data.modelVersions.length,
    data.holidays.length,
    data.audit.length,
  ].join("|");
/** Records what a preview was computed from, to be checked when it is applied. */
export function previewSource(data: AppData, input: unknown): PreviewSource {
  return { data, input: JSON.stringify(input) ?? "", shape: shapeOf(data) };
}
/**
 * True when the data and input are the ones the preview was computed from.
 * Previews used to serialize the whole workspace (megabytes after a year of
 * use) twice per decision. The interface replaces its state on every save and
 * never edits it in place, so the same object, with the same shape, has the
 * same content. A different object is still compared by its full content.
 */
export function samePreviewSource(
  source: PreviewSource,
  data: AppData,
  input: unknown,
): boolean {
  if (source.input !== (JSON.stringify(input) ?? "")) return false;
  if (source.data === data) return source.shape === shapeOf(data);
  return JSON.stringify(source.data) === JSON.stringify(data);
}
export function audit(
  data: AppData,
  type: string,
  description: string,
  before?: unknown,
  after?: unknown,
): void {
  data.audit.push({
    id: newId(),
    at: now(),
    type,
    description,
    actor: "Gestor",
    before,
    after,
  });
}
export function authorizeCoverage(
  data: AppData,
  weeks: Week[],
  reason?: string,
): void {
  for (const week of weeks) {
    const actual = getLiveWeek(data, week.monday);
    const deficits = actual.issues.filter(
      (issue) => isCoverageIssue(issue) && !issue.authorized,
    );
    if (!deficits.length) continue;
    if (!reason || reason.trim().length < 5)
      throw new Error(
        "Informe uma justificativa para autorizar a cobertura abaixo do mínimo.",
      );
    data.overrides.push({
      id: newId(),
      monday: week.monday,
      reason: reason.trim(),
      createdAt: now(),
      fingerprint: coverageAuthorizationFingerprint(data, actual),
    });
    audit(
      data,
      "coverage_override",
      `Exceção autorizada em ${week.monday}: ${reason.trim()}`,
      deficits,
    );
  }
}
