import { addDays, isCivilDate, requireMonday } from "./dates";
import { isCoverageIssue } from "./dayTurns";
import {
  engineIndex,
  getLiveWeek,
  getWeek,
  latestPublication,
} from "./engine";
import { isRestDay } from "./rotation";
import type { AppData, SwapInput, Week } from "./types";
import {
  staffingOperatingDays,
  validateStaffingInput,
  type StaffingInput,
} from "./staffing";

export type BusinessSector =
  "lottery" | "retail" | "food" | "dairy" | "industry" | "other";
export interface DemandObservation {
  date: string;
  volume: number;
}
export interface EmployeePreference {
  employeeId: string;
  preferredOffDays: number[];
  unavailableDays: number[];
}
export interface ContinuousInput {
  posts: number;
  hoursPerDay: number;
  daysPerWeek: number;
  weeklyHoursPerPerson: number;
  /** Fraction of paid weekly time unavailable for covering a post. */
  reserveFraction: number;
}
export interface PlanningSettings {
  sector: BusinessSector;
  observations: DemandObservation[];
  minutesPerTask: number;
  productiveHoursPerDay: number;
  occupancyTarget: number;
  demandQuantile: number;
  minimumStaff: number;
  operatingDays: number[];
  preferences: EmployeePreference[];
  continuous?: ContinuousInput;
  /** Opening periods and staff limits; a separate, reproducible staffing study. */
  staffing?: StaffingInput;
}
export interface DemandDayEstimate {
  weekday: number;
  open: boolean;
  samples: number;
  mean: number | null;
  quantile: number | null;
  recommendedStaff: number | null;
  /** Describes sample amount, never a statistical probability. */
  confidence: "none" | "initial" | "observed";
  min: number | null;
  max: number | null;
}
export interface DemandEstimate {
  days: DemandDayEstimate[];
  busiestDays: number[];
  warnings: string[];
}

export function defaultPlanningSettings(): PlanningSettings {
  return {
    sector: "other",
    observations: [],
    minutesPerTask: 5,
    productiveHoursPerDay: 7,
    occupancyTarget: 0.8,
    demandQuantile: 0.8,
    minimumStaff: 1,
    operatingDays: [0, 1, 2, 3, 4, 5],
    preferences: [],
  };
}

function range(value: number, min: number, max: number, name: string): void {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new Error(`${name}: informe um valor entre ${min} e ${max}.`);
}
function weekdays(days: number[], name: string): void {
  if (
    !Array.isArray(days) ||
    days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
    new Set(days).size !== days.length
  )
    throw new Error(`${name}: escolha dias diferentes, de segunda a domingo.`);
}
export function validatePreferences(preferences: EmployeePreference[]): void {
  if (!Array.isArray(preferences) || preferences.length > 10000)
    throw new Error("Confira a lista de preferências.");
  const ids = new Set<string>();
  for (const preference of preferences) {
    if (
      !preference.employeeId ||
      ["__proto__", "prototype", "constructor"].includes(
        preference.employeeId,
      ) ||
      ids.has(preference.employeeId)
    )
      throw new Error(
        "Cada pessoa deve aparecer uma única vez nas preferências.",
      );
    ids.add(preference.employeeId);
    weekdays(preference.preferredOffDays, "Preferência de folga");
    weekdays(preference.unavailableDays, "Indisponibilidade");
  }
}
export function validatePlanningSettings(settings: PlanningSettings): void {
  if (
    !["lottery", "retail", "food", "dairy", "industry", "other"].includes(
      settings.sector,
    )
  )
    throw new Error("Escolha um tipo de negócio válido.");
  range(
    settings.minutesPerTask,
    0.1,
    1440,
    "Minutos por atendimento ou tarefa",
  );
  range(
    settings.productiveHoursPerDay,
    0.1,
    16,
    "Horas produtivas por pessoa/dia",
  );
  range(settings.occupancyTarget, 0.1, 1, "Fração da capacidade utilizada");
  range(settings.demandQuantile, 0.5, 0.99, "Percentil de planejamento");
  range(settings.minimumStaff, 0, 10000, "Mínimo de pessoas");
  if (!Number.isInteger(settings.minimumStaff))
    throw new Error("O mínimo de pessoas deve ser inteiro.");
  weekdays(settings.operatingDays, "Dias de funcionamento");
  if (!settings.operatingDays.length)
    throw new Error("Escolha pelo menos um dia de funcionamento.");
  if (
    !Array.isArray(settings.observations) ||
    settings.observations.length > 3660
  )
    throw new Error("Use até 3.660 registros de movimento.");
  const dates = new Set<string>();
  for (const observation of settings.observations) {
    if (!isCivilDate(observation.date) || dates.has(observation.date))
      throw new Error("Use uma data válida e apenas um registro por dia.");
    range(observation.volume, 0, 10000000, "Volume observado");
    dates.add(observation.date);
  }
  validatePreferences(settings.preferences);
  if (settings.continuous) continuousStaffing(settings.continuous);
  if (settings.staffing) validateStaffingInput(settings.staffing);
}

/** Inverse empirical CDF (nearest rank); no normality or queueing assumption. */
export function empiricalQuantile(
  values: number[],
  probability: number,
): number {
  range(probability, 0, 1, "Percentil");
  if (
    !values.length ||
    values.some((value) => !Number.isFinite(value) || value < 0)
  )
    throw new Error(
      "O percentil precisa de observações finitas e não negativas.",
    );
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(probability * sorted.length) - 1)];
}

/** Avoid a spurious extra employee at an integer boundary due to IEEE-754. */
function ceilingCapacity(workload: number, capacity: number): number {
  const ratio = workload / capacity;
  const nearest = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(1, Math.abs(ratio));
  return Math.abs(ratio - nearest) <= tolerance ? nearest : Math.ceil(ratio);
}

/** Descriptive workload sizing; does not promise a queueing service level. */
export function estimateDemand(settings: PlanningSettings): DemandEstimate {
  validatePlanningSettings(settings);
  const operatingDays = settings.staffing
    ? staffingOperatingDays(settings.staffing)
    : settings.operatingDays;
  const groups = Array.from({ length: 7 }, () => [] as number[]);
  for (const row of settings.observations) {
    const weekday = (new Date(`${row.date}T12:00:00Z`).getUTCDay() + 6) % 7;
    groups[weekday].push(row.volume);
  }
  const days = groups.map((values, weekday): DemandDayEstimate => {
    const open = operatingDays.includes(weekday);
    const mean = values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null;
    const quantile = values.length
      ? empiricalQuantile(values, settings.demandQuantile)
      : null;
    return {
      weekday,
      open,
      samples: values.length,
      mean,
      quantile,
      recommendedStaff: !open
        ? 0
        : quantile === null
          ? null
          : Math.max(
              settings.minimumStaff,
              ceilingCapacity(
                quantile * settings.minutesPerTask,
                60 * settings.productiveHoursPerDay * settings.occupancyTarget,
              ),
            ),
      confidence: !values.length
        ? "none"
        : values.length < 8
          ? "initial"
          : "observed",
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
    };
  });
  const comparable = days.filter((day) => day.open && day.mean !== null);
  const largestMean = comparable.length
    ? Math.max(...comparable.map((day) => day.mean!))
    : null;
  const warnings = [
    "Estimativa por volume diário: picos dentro do dia, funções diferentes e pausas simultâneas podem exigir mais pessoas.",
    "O percentil descreve os registros informados; não é uma garantia de atendimento futuro nem de tempo de espera.",
  ];
  if (days.some((day) => day.open && !day.samples))
    warnings.unshift(
      "Há dias abertos sem registros. Ainda não é possível comparar a semana inteira.",
    );
  if (days.some((day) => day.open && day.samples > 0 && day.samples < 8))
    warnings.push(
      "Amostra inicial: reúna pelo menos 8 observações comparáveis de cada dia da semana e valide nas semanas seguintes. Esse marco é orientação de coleta, não precisão comprovada.",
    );
  if (days.some((day) => !day.open && day.samples > 0))
    warnings.push(
      "Registros em dias configurados como fechados ficam fora do dimensionamento. Confira o funcionamento.",
    );
  return {
    days,
    busiestDays: comparable
      .filter((day) => day.mean === largestMean)
      .map((day) => day.weekday),
    warnings,
  };
}

/** Expanding-window evaluation: a target observation never trains its forecast. */
export function backtestDemand(settings: PlanningSettings) {
  validatePlanningSettings(settings);
  const operatingDays = settings.staffing
    ? staffingOperatingDays(settings.staffing)
    : settings.operatingDays;
  const history = Array.from({ length: 7 }, () => [] as number[]);
  let evaluated = 0,
    absoluteError = 0,
    pinball = 0,
    covered = 0;
  for (const row of [...settings.observations].sort((a, b) =>
    a.date.localeCompare(b.date),
  )) {
    const weekday = (new Date(`${row.date}T12:00:00Z`).getUTCDay() + 6) % 7;
    if (!operatingDays.includes(weekday)) continue;
    const prior = history[weekday];
    if (prior.length >= 4) {
      const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
      const quantile = empiricalQuantile(prior, settings.demandQuantile);
      const error = row.volume - quantile;
      evaluated++;
      absoluteError += Math.abs(row.volume - mean);
      pinball +=
        error >= 0
          ? settings.demandQuantile * error
          : (settings.demandQuantile - 1) * error;
      if (row.volume <= quantile) covered++;
    }
    prior.push(row.volume);
  }
  return {
    evaluated,
    mae: evaluated ? absoluteError / evaluated : null,
    pinballLoss: evaluated ? pinball / evaluated : null,
    observedQuantileCoverage: evaluated ? covered / evaluated : null,
    warnings: [
      evaluated
        ? "Avaliação histórica em ordem temporal, usando ao menos quatro registros anteriores do mesmo dia da semana. O resultado não garante desempenho futuro."
        : "Registre pelo menos cinco ocorrências do mesmo dia da semana para iniciar a avaliação temporal.",
      "MAE avalia a média como previsão de volume; perda quantílica avalia o percentil escolhido. Quanto menores, melhor, comparando a mesma série e o mesmo percentil.",
    ],
  };
}

/** Conservation of post-hours: a necessary lower bound, not a feasible roster. */
export function continuousStaffing(input: ContinuousInput) {
  range(input.posts, 1, 10000, "Postos simultâneos");
  if (!Number.isInteger(input.posts))
    throw new Error("A quantidade de postos deve ser inteira.");
  range(input.hoursPerDay, 0.1, 24, "Horas de funcionamento por dia");
  range(input.daysPerWeek, 1, 7, "Dias de funcionamento por semana");
  if (!Number.isInteger(input.daysPerWeek))
    throw new Error("A quantidade de dias deve ser inteira.");
  range(input.weeklyHoursPerPerson, 0.1, 168, "Horas semanais por pessoa");
  range(input.reserveFraction, 0, 0.8, "Fração de horas indisponíveis");
  const weeklyPostHours = input.posts * input.hoursPerDay * input.daysPerWeek;
  const availableHoursPerPerson =
    input.weeklyHoursPerPerson * (1 - input.reserveFraction);
  const fte = weeklyPostHours / availableHoursPerPerson;
  return {
    weeklyPostHours,
    availableHoursPerPerson,
    fte,
    minimumPeople: Math.max(
      input.posts,
      ceilingCapacity(weeklyPostHours, availableHoursPerPerson),
    ),
    warnings: [
      "Limite inferior por horas: a existência de uma escala viável depende de turnos, descansos, intervalos, habilidades e regras aplicáveis.",
      "A reserva representa horas não disponíveis para cobrir postos; estime com dados de férias, ausências e treinamento, sem contar duas vezes os mesmos períodos.",
      "O aplicativo ainda não monta turnos simultâneos nem escala 12×36. Use este cálculo para estudar a equipe necessária.",
    ],
  };
}

export interface PreferenceEvaluation {
  requested: number;
  satisfied: number;
  conflicts: { employeeId: string; weekday: number }[];
  unmet: { employeeId: string; weekday: number }[];
}
export function evaluatePreferences(
  week: Week,
  preferences: EmployeePreference[],
): PreferenceEvaluation {
  validatePreferences(preferences);
  const result: PreferenceEvaluation = {
    requested: 0,
    satisfied: 0,
    conflicts: [],
    unmet: [],
  };
  const ids = new Set(week.employees.map((employee) => employee.id));
  for (const preference of preferences) {
    if (!ids.has(preference.employeeId)) continue;
    for (const weekday of preference.preferredOffDays) {
      result.requested++;
      const day = week.days[weekday];
      // An absence is not a granted rest preference: only a rest slot or closure is.
      if (day.closed || day.off.includes(preference.employeeId))
        result.satisfied++;
      else result.unmet.push({ employeeId: preference.employeeId, weekday });
    }
    for (const weekday of preference.unavailableDays) {
      if (week.days[weekday].working.includes(preference.employeeId))
        result.conflicts.push({ employeeId: preference.employeeId, weekday });
    }
  }
  return result;
}

export interface PreferenceSwapSuggestion {
  input: SwapInput;
  satisfiedBefore: number;
  satisfiedAfter: number;
  hoursDelta: Record<string, number>;
  warnings: string[];
}
export interface PreferenceSuggestions {
  suggestions: PreferenceSwapSuggestion[];
  evaluated: number;
  reason?: string;
}

/** Exhaustive single-pair neighborhood, not a globally optimal roster solver. */
export function suggestPreferenceSwaps(
  data: AppData,
  monday: string,
  preferences: EmployeePreference[],
): PreferenceSuggestions {
  requireMonday(monday);
  validatePreferences(preferences);
  const result: PreferenceSuggestions = { suggestions: [], evaluated: 0 };
  const frozen = (date: string) =>
    Boolean(latestPublication(data, date) && !data.revisions.includes(date));
  if (frozen(monday) || frozen(addDays(monday, 7)))
    return {
      ...result,
      reason:
        "A semana atual ou a seguinte está publicada. Abra a revisão necessária antes de estudar trocas que afetem essa transição.",
    };
  const before = getWeek(data, monday);
  // Persisted availability is effective-dated. Standalone, hypothetical inputs
  // without persisted planning remain immediately applicable to this study.
  if (data.settings.planning || data.settings.availabilityVersions) {
    const index = engineIndex(data);
    preferences = preferences.map((preference) => ({
      ...preference,
      unavailableDays: before.days
        .filter((day) => index.absent(preference.employeeId, day.date))
        .map((day) => day.weekday),
    }));
  }
  const evaluation = evaluatePreferences(before, preferences);
  if (!evaluation.unmet.length)
    return {
      ...result,
      reason:
        "As preferências de folga registradas já estão atendidas nesta semana.",
    };
  if (before.issues.some((issue) => issue.code === "stale_swap"))
    return {
      ...result,
      reason: "Revise as trocas incompatíveis antes de buscar novas sugestões.",
    };
  const ids = before.employees.map((employee) => employee.id).sort();
  const preferenceById = new Map(
    preferences.map((preference) => [preference.employeeId, preference]),
  );
  const score = (assignments: Record<string, number>) =>
    preferences.reduce(
      (sum, preference) =>
        sum +
        (Object.hasOwn(assignments, preference.employeeId)
          ? preference.preferredOffDays.filter(
              (day) =>
                before.days[day].closed ||
                isRestDay(assignments[preference.employeeId], day),
            ).length
          : 0),
      0,
    );
  for (let a = 0; a < ids.length; a++)
    for (let b = a + 1; b < ids.length; b++) {
      result.evaluated++;
      const employeeA = ids[a],
        employeeB = ids[b];
      const beforeA = before.assignments[employeeA],
        beforeB = before.assignments[employeeB];
      if (beforeA === beforeB) continue;
      const assignments = {
        ...before.assignments,
        [employeeA]: beforeB,
        [employeeB]: beforeA,
      };
      if (score(assignments) <= evaluation.satisfied) continue;
      const changedIds = [employeeA, employeeB];
      const unsafe = before.days.some((day) => {
        if (
          day.closed ||
          isRestDay(beforeA, day.weekday) === isRestDay(beforeB, day.weekday)
        )
          return false;
        if (
          day.holiday &&
          (day.holiday.operation === "needs_review" ||
            day.holiday.verification !== "confirmed")
        )
          return true;
        return changedIds.some(
          (id) =>
            !isRestDay(assignments[id], day.weekday) &&
            (day.unavailable.includes(id) ||
              preferenceById.get(id)?.unavailableDays.includes(day.weekday)),
        );
      });
      if (unsafe) continue;
      const draft: AppData = {
        ...data,
        events: [
          ...data.events,
          {
            kind: "swap",
            id: "planning-preview",
            createdAt: "2026-01-01T00:00:00.000Z",
            reason: "Prévia consultiva de preferências",
            monday,
            equity: "pending",
            steps: [{ monday, employeeA, employeeB, beforeA, beforeB }],
          },
        ],
      };
      const after = getLiveWeek(draft, monday);
      const next = getLiveWeek(draft, addDays(monday, 7));
      if (
        [after, next].some((week) =>
          week.issues.some(
            (issue) =>
              issue.code === "stale_swap" ||
              (changedIds.includes(issue.employeeId ?? "") &&
                [
                  "contract_hours",
                  "rest_interval",
                  "consecutive_days",
                ].includes(issue.code)),
          ),
        )
      )
        continue;
      if (
        after.days.some(
          (day, index) =>
            day.working.length < before.days[index].working.length,
        )
      )
        continue;
      const afterEvaluation = evaluatePreferences(after, preferences);
      if (
        afterEvaluation.conflicts.length ||
        afterEvaluation.satisfied <= evaluation.satisfied
      )
        continue;
      const warnings = [
        "Sugestão de uma troca nesta semana; não é uma solução ótima global. Confira a prévia antes de confirmar.",
        "A equidade de horas ao longo do ciclo e preferências em compensações futuras precisam de revisão própria.",
      ];
      if (after.issues.some((issue) => isCoverageIssue(issue)))
        warnings.push(
          "A cobertura já insuficiente continua pendente; esta troca não resolve a falta de pessoas.",
        );
      result.suggestions.push({
        input: {
          monday,
          employeeA,
          employeeB,
          reason: "Ajuste de folgas para atender preferências da equipe",
        },
        satisfiedBefore: evaluation.satisfied,
        satisfiedAfter: afterEvaluation.satisfied,
        hoursDelta: Object.fromEntries(
          changedIds.map((id) => [id, after.minutes[id] - before.minutes[id]]),
        ),
        warnings,
      });
    }
  result.suggestions.sort(
    (a, b) =>
      b.satisfiedAfter - a.satisfiedAfter ||
      Object.values(a.hoursDelta).reduce(
        (sum, value) => sum + Math.abs(value),
        0,
      ) -
        Object.values(b.hoursDelta).reduce(
          (sum, value) => sum + Math.abs(value),
          0,
        ) ||
      a.input.employeeA.localeCompare(b.input.employeeA) ||
      a.input.employeeB.localeCompare(b.input.employeeB),
  );
  result.suggestions = result.suggestions.slice(0, 3);
  if (!result.suggestions.length)
    result.reason =
      "Nenhuma troca simples melhorou as preferências com os critérios verificados. Rever o modelo, os horários ou a equipe pode abrir outras possibilidades.";
  return result;
}
