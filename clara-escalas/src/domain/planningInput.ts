import { DAY_NAMES, isCivilDate, requireMonday } from "./dates";
import { liquidMinutes } from "./hours";
import { changeModel, updateSettings } from "./mutations";
import { closedOn, modelForWeek, shiftForWeekday } from "./rotation";
import {
  validatePlanningSettings,
  estimateDemand,
  type DemandObservation,
  type PlanningSettings,
} from "./planning";
import type { AppData } from "./types";

const availabilitySignature = (
  rows: { employeeId: string; unavailableDays: number[] }[],
) =>
  JSON.stringify(
    rows
      .filter((row) => row.unavailableDays.length)
      .map((row) => ({
        employeeId: row.employeeId,
        unavailableDays: [...row.unavailableDays].sort(),
      }))
      .sort((a, b) => a.employeeId.localeCompare(b.employeeId)),
  );
export const hasAvailabilityChanges = (
  data: AppData,
  planning: PlanningSettings,
) =>
  availabilitySignature(data.settings.planning?.preferences ?? []) !==
  availabilitySignature(planning.preferences);

/** A volume study can become coverage only when its capacity assumptions fit the roster. */
export function prepareDemandCoverage(
  data: AppData,
  planning: PlanningSettings,
  effectiveFrom: string,
): AppData {
  requireMonday(effectiveFrom);
  const estimate = estimateDemand(planning);
  const version = modelForWeek(data, effectiveFrom);
  if (
    estimate.days.some(
      (day) =>
        day.open === closedOn(version, day.weekday),
    )
  )
    throw new Error(
      "Os dias de funcionamento do estudo diferem do modelo de escala. Ajuste o modelo antes de aplicar os mínimos.",
    );
  const measured = estimate.days.filter(
    (day) => day.open && day.recommendedStaff !== null,
  );
  if (!measured.length)
    throw new Error(
      "Registre movimento em pelo menos um dia de funcionamento antes de aplicar mínimos.",
    );
  for (const day of measured) {
    const shift = shiftForWeekday(version, day.weekday);
    if (planning.productiveHoursPerDay * 60 > liquidMinutes(shift) + 1e-8)
      throw new Error(
        `${DAY_NAMES[day.weekday]}: as horas disponíveis do estudo superam as horas líquidas da jornada. Ajuste o estudo antes de aplicar os mínimos.`,
      );
  }
  const coverage = estimate.days.map((day, index) =>
    day.open
      ? (day.recommendedStaff ?? version.coverage[index])
      : version.coverage[index],
  );
  if (coverage.some((value) => value > 30))
    throw new Error(
      "A estimativa supera o limite de 30 pessoas deste aplicativo. Reveja capacidade e operação.",
    );
  return changeModel(data, {
    mode: version.mode,
    anchorMonday: version.anchorMonday,
    weeklyPattern: version.weeklyPattern,
    coverage,
    effectiveFrom,
  });
}

/** One complete daily total per date; ambiguous duplicates are never summed silently. */
export function parseDemandRows(
  text: string,
  existing: DemandObservation[],
): DemandObservation[] {
  const rows = text
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (!rows.length)
    throw new Error("Cole pelo menos uma linha com data e quantidade.");
  const seen = new Set(existing.map((row) => row.date));
  const parsed = rows.map((line, index) => {
    const cells = line.trim().split(/[;\t]/);
    if (cells.length !== 2)
      throw new Error(
        `Linha ${index + 1}: use data;quantidade, sem cabeçalho.`,
      );
    let date = cells[0].trim();
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(date))
      date = date.split("/").reverse().join("-");
    const raw = cells[1].trim().replace(",", ".");
    const volume = Number(raw);
    if (
      !isCivilDate(date) ||
      !/^\d+(?:\.\d+)?$/.test(raw) ||
      !Number.isFinite(volume) ||
      volume > 10000000
    )
      throw new Error(
        `Linha ${index + 1}: confira a data e uma quantidade de 0 a 10.000.000 (sem separador de milhar).`,
      );
    if (seen.has(date))
      throw new Error(
        `A data ${date} já tem um registro. Remova o anterior antes de substituí-lo.`,
      );
    seen.add(date);
    return { date, volume };
  });
  if (existing.length + parsed.length > 3660)
    throw new Error("Use até 3.660 registros de movimento.");
  return [...existing, ...parsed].sort((a, b) => a.date.localeCompare(b.date));
}

export function preparePlanning(
  data: AppData,
  planning: PlanningSettings,
  effectiveFrom: string,
): AppData {
  validatePlanningSettings(planning);
  requireMonday(effectiveFrom);
  if (!isCivilDate(effectiveFrom))
    throw new Error("Escolha uma data de início válida.");
  if (
    planning.preferences.some(
      (preference) =>
        !data.employees.some((person) => person.id === preference.employeeId),
    )
  )
    throw new Error(
      "Uma preferência pertence a uma pessoa que não existe na equipe.",
    );
  const versions = structuredClone(data.settings.availabilityVersions ?? []);
  const previous = data.settings.planning?.preferences ?? [];
  if (!versions.length && previous.some((row) => row.unavailableDays.length)) {
    versions.push({
      effectiveFrom:
        data.settings.planningEffectiveFrom ??
        data.modelVersions[0].effectiveFrom,
      preferences: previous.map(({ employeeId, unavailableDays }) => ({
        employeeId,
        unavailableDays: [...unavailableDays],
      })),
    });
  }
  const changed = hasAvailabilityChanges(data, planning);
  if (changed) {
    if (
      effectiveFrom <
      data.modelVersions.map((version) => version.effectiveFrom).sort()[0]
    )
      throw new Error(
        "A disponibilidade não pode começar antes da escala inicial.",
      );
    const latest = versions
      .map((version) => version.effectiveFrom)
      .sort()
      .at(-1);
    if (latest && effectiveFrom < latest)
      throw new Error(
        `Escolha ${latest} ou uma segunda-feira posterior à última disponibilidade agendada.`,
      );
    const preferences = planning.preferences
      .filter((row) => row.unavailableDays.length)
      .map(({ employeeId, unavailableDays }) => ({
        employeeId,
        unavailableDays: [...unavailableDays],
      }));
    const index = versions.findIndex(
      (version) => version.effectiveFrom === effectiveFrom,
    );
    if (index >= 0) versions[index] = { effectiveFrom, preferences };
    else versions.push({ effectiveFrom, preferences });
  }
  return updateSettings(data, {
    planning: structuredClone(planning),
    planningEffectiveFrom: changed
      ? effectiveFrom
      : data.settings.planningEffectiveFrom,
    availabilityVersions: versions,
  });
}
