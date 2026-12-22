import { addDays, civilStamp, mondayOf, weeksBetween } from "./dates";
import { engineIndex, getWeek, ownShiftOn } from "./engine";
import { liquidMinutes } from "./hours";
import {
  closedOn,
  isRestDay,
  isWeeklyModel,
  restAssignmentFor,
  shiftForWeekday,
  turnCodeFor,
  turnShiftOn,
} from "./rotation";
import { isCoverageIssue, missingPeople } from "./dayTurns";
import {
  compensationDays,
  costSettings,
  isCalledDay,
  personDayMinutes,
  personDayPlanned,
  teamOvertime,
} from "./overtime";
import type {
  AppData,
  Employee,
  Issue,
  RestDay,
  ScheduleDay,
  Week,
} from "./types";

export type AnalysisRange = "week" | "cycle" | "month" | "quarter";
export interface AnalysisPeriod {
  start: string;
  end: string;
  range: AnalysisRange;
}
export function analysisPeriod(
  date: string,
  range: AnalysisRange,
  cycleLength = 5,
): AnalysisPeriod {
  if (range !== "month") {
    const start = mondayOf(date);
    return {
      start,
      end: addDays(
        start,
        (range === "week" ? 7 : range === "cycle" ? cycleLength * 7 : 84) - 1,
      ),
      range,
    };
  }
  const start = `${date.slice(0, 7)}-01`;
  const next = new Date(civilStamp(start));
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: addDays(next.toISOString().slice(0, 10), -1), range };
}
export function shiftAnalysisPeriod(
  period: AnalysisPeriod,
  direction: -1 | 1,
): string {
  if (period.range === "month") {
    const date = new Date(civilStamp(period.start));
    date.setUTCMonth(date.getUTCMonth() + direction);
    return date.toISOString().slice(0, 10);
  }
  return addDays(
    period.start,
    direction *
      (period.range === "week"
        ? 7
        : period.range === "cycle"
        ? (civilStamp(period.end) - civilStamp(period.start)) / 86400000 + 1
        : 84),
  );
}
export interface AnalysisPerson {
  employee: Employee;
  minutes: number;
  baseMinutes: number;
  workDays: number;
  weekdayRest: number;
  saturdayRest: number;
  baseSaturdayRest: number;
  absenceWorkDays: number;
  closedWorkDays: number;
  /** Days worked after being called on a rotation rest day. */
  extraDays: number;
  restDays: Record<RestDay, number>;
  /** Open Sundays of the period on which the person works. */
  sundaysWorked: number;
  /** Longest run of open Sundays worked in a row inside the period. */
  sundayStreak: number;
}
export interface AnalysisDay extends ScheduleDay {
  monday: string;
  deficit: number;
  authorized: boolean;
}
export interface AnalysisIssue extends Issue {
  monday: string;
}
export interface AnalysisWeek {
  week: Week;
  days: AnalysisDay[];
  minutes: number;
  deficitDays: number;
  pendingDays: number;
  publication: "draft" | "published" | "revision";
  publicationVersion?: number;
  fullWeek: boolean;
}
export function analyzeSchedule(data: AppData, period: AnalysisPeriod) {
  const first = mondayOf(period.start);
  const count = weeksBetween(first, mondayOf(period.end)) + 1;
  const weeks: AnalysisWeek[] = [];
  const people = new Map<string, AnalysisPerson>();
  // Current run of worked Sundays per person while the weeks are read in order.
  const sundayRuns = new Map<string, number>();
  const issues: AnalysisIssue[] = [];
  // One index for every week of the period: the analysis only reads the data.
  const lookup = engineIndex(data);
  const compensation = compensationDays(data.events);
  for (let index = 0; index < count; index++) {
    const week = getWeek(data, addDays(first, index * 7), lookup);
    const version = data.modelVersions.find(
      (item) => item.id === week.modelVersionId,
    );
    if (!version)
      throw new Error("A regra de uma semana do período não foi encontrada.");
    const days = week.days
      .filter((day) => day.date >= period.start && day.date <= period.end)
      .map((day) => ({
        ...day,
        monday: week.monday,
        deficit: missingPeople(day),
        authorized: day.issues.some(
          (issue) => isCoverageIssue(issue) && issue.authorized,
        ),
      }));
    for (const employee of week.employees) {
      const person = people.get(employee.id) ?? {
        employee,
        minutes: 0,
        baseMinutes: 0,
        workDays: 0,
        weekdayRest: 0,
        saturdayRest: 0,
        baseSaturdayRest: 0,
        absenceWorkDays: 0,
        closedWorkDays: 0,
        extraDays: 0,
        restDays: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
        sundaysWorked: 0,
        sundayStreak: 0,
      };
      const position =
        version.startingPositions[employee.id] ?? employee.position;
      const weekIndex = weeksBetween(version.anchorMonday, week.monday);
      const baseRest = restAssignmentFor(version, position, weekIndex);
      const baseTurns = turnCodeFor(version, position, weekIndex);
      for (const day of days) {
        const scheduledRest = isRestDay(
          week.assignments[employee.id],
          day.weekday,
        );
        const effectiveRest =
          (scheduledRest && !day.extra?.includes(employee.id)) ||
          Boolean(day.dayOff?.includes(employee.id));
        if (effectiveRest) {
          person.restDays[day.weekday as RestDay]++;
          if (day.weekday === 5) person.saturdayRest++;
          else if (day.weekday < 5) person.weekdayRest++;
        }
        if (day.weekday === 5 && isRestDay(baseRest, 5))
          person.baseSaturdayRest++;
        if (
          !closedOn(version, day.weekday) &&
          !isRestDay(baseRest, day.weekday)
        ) {
          const base =
            turnShiftOn(version, baseTurns, day.weekday) ??
            shiftForWeekday(version, day.weekday);
          person.baseMinutes += liquidMinutes(
            ownShiftOn(data, employee.id, day.date, day.weekday, base) ?? base,
          );
        }
        if (day.working.includes(employee.id)) {
          person.minutes += personDayMinutes(day, employee.id);
          person.workDays++;
          if (isCalledDay(day, employee.id, compensation)) person.extraDays++;
        }
        if (!scheduledRest && !closedOn(version, day.weekday)) {
          if (day.closed) person.closedWorkDays++;
          else if (day.unavailable.includes(employee.id))
            person.absenceWorkDays++;
        }
        if (day.weekday === 6) {
          if (!day.closed && day.working.includes(employee.id)) {
            const run = (sundayRuns.get(employee.id) ?? 0) + 1;
            sundayRuns.set(employee.id, run);
            person.sundaysWorked++;
            person.sundayStreak = Math.max(person.sundayStreak, run);
          } else sundayRuns.set(employee.id, 0);
        }
      }
      people.set(employee.id, person);
    }
    issues.push(
      ...week.issues
        .filter(
          (issue) =>
            !issue.date ||
            issue.code === "stale_swap" ||
            (issue.date >= period.start && issue.date <= period.end),
        )
        .map((issue) => ({ ...issue, monday: week.monday })),
    );
    const publication = lookup.latest(week.monday);
    weeks.push({
      week,
      days,
      minutes: days.reduce(
        (sum, day) =>
          sum +
          day.working.reduce(
            (total, id) => total + personDayMinutes(day, id),
            0,
          ),
        0,
      ),
      deficitDays: days.filter((day) => day.deficit > 0).length,
      pendingDays: days.filter((day) =>
        day.issues.some((issue) => issue.code === "holiday_pending"),
      ).length,
      publication: data.revisions.includes(week.monday)
        ? "revision"
        : publication
          ? "published"
          : "draft",
      publicationVersion: publication?.version,
      fullWeek: days.length === 7,
    });
  }
  const days = weeks.flatMap((week) => week.days);
  const openDays = days.filter((day) => !day.closed);
  const deficitDays = openDays.filter((day) => day.deficit > 0);
  const pendingHolidayDays = days.filter((day) =>
    day.issues.some((issue) => issue.code === "holiday_pending"),
  );
  const employees = [...people.values()].sort(
    (a, b) => a.employee.position - b.employee.position,
  );
  const comparableCycle =
    !isWeeklyModel(weeks[0]?.week.model ?? "M2") &&
    weeks.length === weeks[0]?.week.employees.length &&
    weeks.every((week) => week.fullWeek) &&
    new Set(weeks.map((week) => week.week.modelVersionId)).size === 1 &&
    weeks.every(
      (week) =>
        week.week.employees.map((person) => person.id).join() ===
        weeks[0].week.employees.map((person) => person.id).join(),
    );
  const saturdaySpread =
    Math.max(0, ...employees.map((person) => person.saturdayRest)) -
    Math.min(...employees.map((person) => person.saturdayRest));
  const weekdaySpread =
    Math.max(0, ...employees.map((person) => person.weekdayRest)) -
    Math.min(...employees.map((person) => person.weekdayRest));
  const equityPending = weeks.some((week) => week.week.equityPending);
  const balancedCategories = ([1, 2, 3, 5] as RestDay[]).every(
    (day) => new Set(employees.map((person) => person.restDays[day])).size <= 1,
  );
  const balancedCycle =
    comparableCycle &&
    saturdaySpread === 0 &&
    weekdaySpread === 0 &&
    balancedCategories &&
    !equityPending;
  const compensations = data.events
    .filter(
      (event) =>
        event.kind === "swap" &&
        !event.reversedBy &&
        event.monday <= period.end &&
        (event.steps.some(
          (step) =>
            step.monday <= period.end &&
            addDays(step.monday, 6) >= period.start,
        ) ||
          lookup.unsafe(event)),
    )
    .map((event) => {
      if (event.kind !== "swap") throw new Error("Ajuste inválido.");
      return {
        id: event.id,
        monday: event.monday,
        pending: lookup.unsafe(event),
        steps: event.steps.slice(1).map((step) => step.monday),
        reason: event.reason,
      };
    });
  const contractExceedances = weeks.flatMap((row) =>
    row.fullWeek
      ? row.week.employees.flatMap((person) => {
          const limitHours = row.week.weeklyLimits?.[person.id];
          if (limitHours === undefined) return [];
          const agreed = row.week.days.reduce(
            (sum, day) => sum + personDayPlanned(day, person.id),
            0,
          );
          const regularMinutes = Math.max(
            0,
            row.week.minutes[person.id] - agreed,
          );
          if (regularMinutes <= limitHours * 60) return [];
          return [
            {
              monday: row.week.monday,
              employee: person,
              minutes: regularMinutes,
              limitHours,
              excessMinutes: Math.round(regularMinutes - limitHours * 60),
            },
          ];
        })
      : [],
  );
  const overtime = teamOvertime(
    data,
    weeks.map((row) => row.week),
    { start: period.start, end: period.end },
  );
  // What the overtime cost includes, so exports say it (CLARA 2.14).
  const costs = costSettings(data.settings);
  const costBasis = {
    chargesPercent: costs.chargesPercent || undefined,
    overtimeReflex: Boolean(costs.overtimeReflex),
  };
  const hasAttention =
    issues.length > 0 ||
    deficitDays.length > 0 ||
    contractExceedances.length > 0 ||
    (comparableCycle && !balancedCycle);
  return {
    period,
    overtime,
    costBasis,
    weeks,
    days,
    people: employees,
    issues,
    openDays: openDays.length,
    closedDays: days.length - openDays.length,
    totalMinutes: employees.reduce((sum, person) => sum + person.minutes, 0),
    baseMinutes: employees.reduce((sum, person) => sum + person.baseMinutes, 0),
    coveredDays: openDays.length - deficitDays.length,
    coveragePercent: openDays.length
      ? Math.round(
          ((openDays.length - deficitDays.length) / openDays.length) * 100,
        )
      : null,
    deficitDays,
    authorizedDeficitDays: deficitDays.filter((day) => day.authorized),
    pendingHolidayDays,
    comparableCycle,
    balancedCycle,
    saturdaySpread,
    equityPending,
    compensations,
    hasAttention,
    publishedWeeks: weeks.filter((week) => week.publication === "published")
      .length,
    revisionWeeks: weeks.filter((week) => week.publication === "revision")
      .length,
    contractWeeklyHours: data.settings.contractWeeklyHours,
    hasWeeklyLimits: weeks.some(
      (row) => Object.keys(row.week.weeklyLimits ?? {}).length > 0,
    ),
    contractExceedances,
  };
}
export type ScheduleAnalysis = ReturnType<typeof analyzeSchedule>;

/** Quoting alone does not prevent spreadsheet formula execution. */
export function csvCell(value: string | number): string {
  if (typeof value === "number")
    return `"${value.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 })}"`;
  const raw = String(value);
  const safe = /^[\s\uFEFF]*[=+@-]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
/** Header of the overtime cost column: what the estimate includes. */
export function overtimeCostHeader(basis: {
  chargesPercent?: number;
  overtimeReflex: boolean;
}): string {
  const parts = [
    basis.chargesPercent
      ? `com encargos de ${String(basis.chargesPercent).replace(".", ",")}%`
      : "sem encargos",
    ...(basis.overtimeReflex ? ["com reflexo no descanso semanal"] : []),
  ];
  return `Custo estimado (R$) — estimativa gerencial, ${parts.join(", ")}`;
}

export function analysisCsv(analysis: ScheduleAnalysis): string {
  const rows: (string | number)[][] = [
    ["CLARA · Relatório gerencial", analysis.period.start, analysis.period.end],
    [
      "Horas previstas; não são registro de ponto. Base: rodízio sem feriados, ausências ou trocas.",
    ],
    [
      "Dias abertos",
      analysis.openDays,
      "Dias cobertos",
      analysis.coveredDays,
      "Dias com déficit",
      analysis.deficitDays.length,
    ],
    [
      "Limite semanal padrão (horas); limites individuais prevalecem",
      analysis.contractWeeklyHours ?? "Não informada",
      "Ocorrências acima da referência",
      analysis.contractExceedances.length,
    ],
    [],
    [
      "Colaborador",
      "Horas previstas",
      "Horas base do modelo",
      "Diferença (horas)",
      "Dias em serviço",
      "Folgas úteis do rodízio",
      "Folgas sábado do rodízio",
      "Ausências em dias de trabalho",
      "Fechamentos em dias de trabalho",
      // Day by day, Monday to Sunday (Saturday also has its own column).
      "Folgas segunda",
      "Folgas terça",
      "Folgas quarta",
      "Folgas quinta",
      "Folgas sexta",
      "Folgas domingo",
      "Domingos trabalhados",
      "Domingos seguidos (máx.)",
    ],
    ...analysis.people.map((person) => [
      person.employee.name,
      person.minutes / 60,
      person.baseMinutes / 60,
      (person.minutes - person.baseMinutes) / 60,
      person.workDays,
      person.weekdayRest,
      person.saturdayRest,
      person.absenceWorkDays,
      person.closedWorkDays,
      person.restDays[0],
      person.restDays[1],
      person.restDays[2],
      person.restDays[3],
      person.restDays[4],
      person.restDays[6],
      person.sundaysWorked,
      person.sundayStreak,
    ]),
    [],
    [
      "Semana",
      "Colaborador acima do limite",
      "Horas previstas",
      "Limite semanal (horas)",
      "Excesso (horas)",
    ],
    ...analysis.contractExceedances.map((item) => [
      item.monday,
      item.employee.name,
      item.minutes / 60,
      item.limitHours,
      item.excessMinutes / 60,
    ]),
    [],
    [
      "Data",
      "Dia",
      "Situação",
      "Em serviço",
      "Mínimo",
      "Déficit",
      "Exceção autorizada",
      "Feriado",
      "Horas equipe",
    ],
    ...analysis.days.map((day) => [
      day.date,
      day.label,
      day.closed ? "Fechado" : "Aberto",
      day.working.length,
      day.minimum,
      day.deficit,
      day.authorized ? "Sim" : "Não",
      day.holiday?.title ?? "",
      day.working.reduce((sum, id) => sum + personDayMinutes(day, id), 0) / 60,
    ]),
    [],
    [
      "Colaborador",
      "Horas extras previstas",
      "Em dia normal",
      "Em domingo ou feriado",
      overtimeCostHeader(analysis.costBasis),
    ],
    ...analysis.overtime.rows
      .filter((row) => row.overtimeMinutes > 0)
      .map((row) => [
        row.name,
        row.overtimeMinutes / 60,
        row.normalOvertimeMinutes / 60,
        row.premiumOvertimeMinutes / 60,
        row.cost === null
          ? "Salário não informado"
          : Math.round(row.cost * 100) / 100,
      ]),
    [],
    [
      "Semana",
      "Modelo",
      "Publicação",
      "Versão",
      "Dias abaixo do mínimo",
      "Feriados pendentes",
    ],
    ...analysis.weeks.map((row) => [
      row.week.monday,
      row.week.model,
      row.publication,
      row.publicationVersion ?? "",
      row.deficitDays,
      row.pendingDays,
    ]),
    [],
    ["Semana", "Data", "Código do alerta", "Descrição", "Autorizado"],
    ...analysis.issues.map((issue) => [
      issue.monday,
      issue.date ?? "Contexto da semana completa",
      issue.code,
      issue.message,
      issue.authorized ? "Sim" : "Não",
    ]),
    [],
    ["Troca", "Compensações previstas", "Equilíbrio"],
    ...analysis.compensations.map((item) => [
      item.monday,
      item.steps.join(", "),
      item.pending ? "Pendente" : "Preservado",
    ]),
  ];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
}
