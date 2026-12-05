import { formatDate } from "./dates";
import { fingerprint, getLiveWeek, latestPublication } from "./engine";
import { cloneData, audit, newId, now } from "./shared";
import type { AppData, Publication } from "./types";
export function reportFileName(
  monday: string,
  model: string,
  version: number,
): string {
  return `clara_escala_${monday}_modelo-${model}_v${String(version).padStart(2, "0")}.png`;
}
export function publishWeek(
  data: AppData,
  monday: string,
  reportGeneratedAt?: string,
): AppData {
  const previous = latestPublication(data, monday);
  if (previous && !data.revisions.includes(monday)) return data;
  const week = getLiveWeek(data, monday);
  const material = fingerprint(week);
  const blocked = week.issues.find(
    (issue) =>
      (issue.severity === "error" && !issue.authorized) ||
      issue.code === "holiday_pending",
  );
  if (blocked)
    throw new Error(`Revise a escala antes de publicar: ${blocked.message}`);
  if (previous?.fingerprint === material) {
    const next = cloneData(data);
    next.revisions = next.revisions.filter((date) => date !== monday);
    return next;
  }
  const next = cloneData(data),
    version = (previous?.version ?? 0) + 1;
  const publication: Publication = {
    id: newId(),
    weekMonday: monday,
    version,
    publishedAt: now(),
    reportGeneratedAt,
    publishedBy: "Gestor",
    modelVersionId: week.modelVersionId,
    snapshot: structuredClone(week),
    fingerprint: material,
    fileName: reportFileName(monday, week.model, version),
  };
  next.publications.push(publication);
  next.revisions = next.revisions.filter((date) => date !== monday);
  audit(
    next,
    "publication",
    `Semana de ${formatDate(monday)} marcada como publicada pelo gestor — v${version}.`,
    previous ? { version: previous.version } : undefined,
    { version },
  );
  return next;
}
