import { standingShiftOn } from "./standingShifts";
import { addDays, DAY_NAMES } from "./dates";
import { scopedHolidayCatalog } from "./setup";
import {
  liquidMinutes,
  timeMinutes,
  shiftDuration,
  formatHours,
} from "./hours";
import {
  baseAssignments,
  closedOn,
  cycleWeekFor,
  employeesForWeek,
  modelForWeek,
  isRestDay,
  shiftForWeekday,
  weekRestInfo,
} from "./rotation";
import type {
  AppData,
  Holiday,
  Issue,
  ModelVersion,
  Publication,
  RestDay,
  ScheduleDay,
  Shift,
  SwapEvent,
  DayOffEvent,
  SwapStep,
  Week,
} from "./types";

/** Active one-off decisions per date: day hours, individual hours and extra duty. */
export interface DayAdjustments {
  day?: Shift;
  person: Map<string, Shift>;
  extra: Set<string>;
  dayOff: Set<string>;
  /** Day offs of this date, to grant cover and compensation when they apply. */
  granted: DayOffEvent[];
}

/**
 * Lookups over one state of the data, built lazily and shared by the weeks of
 * one computation (a screen, a preview, an analysis). Without it, each week
 * rescanned every event for every person and day, and rebuilt the holiday
 * catalog for every date: the cost grew with the history.
 *
 * An index is only valid while its data is not changed. Domain functions edit
 * clones in place (push events, mark reversals), so an index is never cached
 * across calls: create one per computation, or pass one to read-only loops.
 */
export interface EngineIndex {
  readonly data: AppData;
  absent(employeeId: string, date: string): boolean;
  holiday(date: string): Holiday | undefined;
  latest(monday: string): Publication | undefined;
  /** Snapshot that freezes the week: latest publication, unless under revision. */
  frozen(monday: string): Week | undefined;
  revising(monday: string): boolean;
  model(monday: string): ModelVersion;
  adjustments(): Map<string, DayAdjustments>;
  assignments(monday: string): {
    assignments: Record<string, RestDay>;
    issues: Issue[];
  };
  unsafe(event: SwapEvent): boolean;
}
export function engineIndex(data: AppData): EngineIndex {
  let absences: Map<string, { start: string; end: string }[]> | undefined;
  let availability:
    NonNullable<AppData["settings"]["availabilityVersions"]> | undefined;
  let publications: Map<string, Publication> | undefined;
  let revisions: Set<string> | undefined;
  let adjustments: Map<string, DayAdjustments> | undefined;
  let swapSteps: Map<string, SwapStep[]> | undefined;
  const holidays = new Map<number, Map<string, Holiday>>();
  const models = new Map<string, ModelVersion>();
  const assignments = new Map<
    string,
    { assignments: Record<string, RestDay>; issues: Issue[] }
  >();
  const unsafe = new Map<SwapEvent, boolean>();
  const preferencesOn = (date: string) => {
    if (data.settings.availabilityVersions) {
      // Same choice as before: the latest version that already applies.
      availability ??= [...data.settings.availabilityVersions].sort((a, b) =>
        b.effectiveFrom.localeCompare(a.effectiveFrom),
      );
      return availability.find((version) => version.effectiveFrom <= date)
        ?.preferences;
    }
    return date >= (data.settings.planningEffectiveFrom ?? "0000-01-01")
      ? data.settings.planning?.preferences
      : undefined;
  };
  const index: EngineIndex = {
    data,
    absent(employeeId, date) {
      const recurring = preferencesOn(date)?.some(
        (preference) =>
          preference.employeeId === employeeId &&
          preference.unavailableDays.includes(
            (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7,
          ),
      );
      if (recurring) return true;
      if (!absences) {
        absences = new Map();
        for (const event of data.events)
          if (event.kind === "absence" && !event.reversedBy) {
            const list = absences.get(event.employeeId);
            if (list) list.push(event);
            else absences.set(event.employeeId, [event]);
          }
      }
      return Boolean(
        absences
          .get(employeeId)
          ?.some((event) => event.start <= date && event.end >= date),
      );
    },
    holiday(date) {
      const year = Number(date.slice(0, 4));
      let byDate = holidays.get(year);
      if (!byDate) {
        byDate = new Map();
        // getHolidays is sorted; the first holiday of a date is the one used.
        for (const holiday of getHolidays(data, year))
          if (!byDate.has(holiday.date)) byDate.set(holiday.date, holiday);
        holidays.set(year, byDate);
      }
      return byDate.get(date);
    },
    latest(monday) {
      if (!publications) {
        publications = new Map();
        for (const publication of data.publications) {
          const current = publications.get(publication.weekMonday);
          if (!current || publication.version > current.version)
            publications.set(publication.weekMonday, publication);
        }
      }
      return publications.get(monday);
    },
    revising(monday) {
      revisions ??= new Set(data.revisions);
      return revisions.has(monday);
    },
    frozen(monday) {
      const publication = index.latest(monday);
      return publication && !index.revising(monday)
        ? publication.snapshot
        : undefined;
    },
    model(monday) {
      let version = models.get(monday);
      if (!version) {
        version = modelForWeek(data, monday);
        models.set(monday, version);
      }
      return version;
    },
    adjustments() {
      adjustments ??= adjustmentsByDate(data);
      return adjustments;
    },
    assignments(monday) {
      let result = assignments.get(monday);
      if (!result) {
        if (!swapSteps) {
          // Steps per week, in decision order, exactly as the events list them.
          swapSteps = new Map();
          for (const event of data.events) {
            if (event.kind !== "swap" || event.reversedBy) continue;
            for (const step of event.steps) {
              const list = swapSteps.get(step.monday);
              if (list) list.push(step);
              else swapSteps.set(step.monday, [step]);
            }
          }
        }
        result = applySwapSteps(
          baseAssignments(data, monday),
          swapSteps.get(monday) ?? [],
          monday,
        );
        assignments.set(monday, result);
      }
      // Callers may edit what they receive; the cached week stays intact.
      return {
        assignments: { ...result.assignments },
        issues: [...result.issues],
      };
    },
    unsafe(event) {
      let value = unsafe.get(event);
      if (value === undefined) {
        value = unsafeIn(index, event);
        unsafe.set(event, value);
      }
      return value;
    },
  };
  return index;
}
const indexFor = (data: AppData, index?: EngineIndex) =>
  index?.data === data ? index : engineIndex(data);
function applySwapSteps(
  assignments: Record<string, RestDay>,
  steps: SwapStep[],
  monday: string,
): { assignments: Record<string, RestDay>; issues: Issue[] } {
  const issues: Issue[] = [];
  for (const step of steps) {
    if (
      assignments[step.employeeA] !== step.beforeA ||
      assignments[step.employeeB] !== step.beforeB
    ) {
      issues.push({
        code: "stale_swap",
        severity: "error",
        date: monday,
        message:
          "Uma troca anterior precisa ser revista porque a regra do rodízio mudou.",
      });
      continue;
    }
    [assignments[step.employeeA], assignments[step.employeeB]] = [
      assignments[step.employeeB],
      assignments[step.employeeA],
    ];
  }
  return { assignments, issues };
}
export function adjustmentsByDate(data: AppData): Map<string, DayAdjustments> {
  const result = new Map<string, DayAdjustments>();
  const entry = (date: string) => {
    let value = result.get(date);
    if (!value) {
      value = {
        person: new Map(),
        extra: new Set(),
        dayOff: new Set(),
        granted: [],
      };
      result.set(date, value);
    }
    return value;
  };
  // Events are kept in decision order, so a later decision for the same date wins.
  for (const event of data.events) {
    if (event.reversedBy) continue;
    if (event.kind === "shift") {
      if (event.employeeId)
        entry(event.date).person.set(event.employeeId, event.shift);
      else entry(event.date).day = event.shift;
    } else if (event.kind === "extra")
      entry(event.date).extra.add(event.employeeId);
    else if (event.kind === "dayoff") {
      const day = entry(event.date);
      day.dayOff.add(event.employeeId);
      day.extra.delete(event.employeeId);
      day.granted.push(event);
    }
  }
  return result;
}
/**
 * Cover and compensation exist only while the day off itself applies: if the
 * person is now absent, resting or the day is closed, nobody works instead.
 */
function grantedExtras(
  adjustments: Map<string, DayAdjustments>,
  monday: string,
  applies: (event: DayOffEvent, weekday: number) => boolean,
): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const add = (date: string, id: string) =>
    result.set(date, (result.get(date) ?? new Set()).add(id));
  for (let weekday = 0; weekday < 7; weekday++)
    for (const event of adjustments.get(addDays(monday, weekday))?.granted ??
      []) {
      if (!applies(event, weekday)) continue;
      if (event.coverId) add(event.date, event.coverId);
      if (event.compensateDate) add(event.compensateDate, event.employeeId);
    }
  return result;
}
/** Hours of one person on a day of a computed or published week. */
export function shiftOfPerson(day: ScheduleDay, employeeId: string): Shift {
  return day.personShifts?.[employeeId] ?? day.shift;
}
export function sameShift(a?: Shift, b?: Shift): boolean {
  return Boolean(
    a &&
    b &&
    a.start === b.start &&
    a.end === b.end &&
    a.breakMinutes === b.breakMinutes,
  );
}

export function latestPublication(
  data: AppData,
  monday: string,
): Publication | undefined {
  // Highest version of the week; among equal versions, the first one listed.
  let latest: Publication | undefined;
  for (const publication of data.publications)
    if (
      publication.weekMonday === monday &&
      (!latest || publication.version > latest.version)
    )
      latest = publication;
  return latest;
}
export function getHolidays(data: AppData, year: number): Holiday[] {
  const rows = new Map(
    (year >= 1583 && year <= 9999
      ? scopedHolidayCatalog(year, data.settings.holidayScope)
      : []
    ).map((h) => [h.id, h]),
  );
  for (const holiday of data.holidays) {
    rows.delete(holiday.id);
    if (holiday.date.startsWith(`${year}-`)) rows.set(holiday.id, holiday);
  }
  const dismissed = new Set(data.dismissedHolidays);
  return [...rows.values()]
    .filter((h) => !dismissed.has(h.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
/** One question; loops over many people or dates should share an EngineIndex. */
export function isAbsent(
  data: AppData,
  employeeId: string,
  date: string,
  index?: EngineIndex,
): boolean {
  if (index?.data === data) return index.absent(employeeId, date);
  const availability = data.settings.availabilityVersions
    ? [...data.settings.availabilityVersions]
        .filter((version) => version.effectiveFrom <= date)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]
        ?.preferences
    : date >= (data.settings.planningEffectiveFrom ?? "0000-01-01")
      ? data.settings.planning?.preferences
      : undefined;
  const recurring = availability?.some(
    (preference) =>
      preference.employeeId === employeeId &&
      preference.unavailableDays.includes(
        (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7,
      ),
  );
  return (
    Boolean(recurring) ||
    data.events.some(
      (event) =>
        event.kind === "absence" &&
        !event.reversedBy &&
        event.employeeId === employeeId &&
        event.start <= date &&
        event.end >= date,
    )
  );
}
export function assignmentsForWeek(
  data: AppData,
  monday: string,
  index?: EngineIndex,
): { assignments: Record<string, RestDay>; issues: Issue[] } {
  return indexFor(data, index).assignments(monday);
}
export function compensationUnsafe(
  data: AppData,
  event: SwapEvent,
  index?: EngineIndex,
): boolean {
  return indexFor(data, index).unsafe(event);
}
function unsafeIn(index: EngineIndex, event: SwapEvent): boolean {
  if (event.equity === "pending") return true;
  const invalid = event.steps.slice(1).some((step) => {
    const frozen = index.frozen(step.monday);
    if (!frozen && index.assignments(step.monday).issues.length > 0)
      return true;
    const dates = Array.from({ length: 7 }, (_, d) => d)
      .filter((d) => isRestDay(step.beforeA, d) !== isRestDay(step.beforeB, d))
      .map((d) => addDays(step.monday, d));
    return dates.some((date) => {
      if (frozen) {
        const day = frozen.days.find((entry) => entry.date === date)!;
        return (
          day.closed ||
          (day.holiday &&
            (day.holiday.operation === "needs_review" ||
              day.holiday.verification !== "confirmed")) ||
          day.unavailable.includes(step.employeeA) ||
          day.unavailable.includes(step.employeeB)
        );
      }
      const holiday = index.holiday(date);
      return (
        (holiday &&
          (holiday.operation === "closed" ||
            holiday.operation === "needs_review" ||
            holiday.verification !== "confirmed")) ||
        index.absent(step.employeeA, date) ||
        index.absent(step.employeeB, date)
      );
    });
  });
  if (invalid) return true;
  const delta: Record<string, number> = {};
  const adjustments = index.adjustments();
  for (const step of event.steps) {
    const version = index.model(step.monday);
    const frozen = index.frozen(step.monday);
    const minutesOn = (weekday: number, employeeId: string) => {
      if (frozen) {
        const day = frozen.days[weekday];
        return day.closed || day.unavailable.includes(employeeId)
          ? 0
          : liquidMinutes(shiftOfPerson(day, employeeId));
      }
      const date = addDays(step.monday, weekday);
      const holiday = index.holiday(date);
      if (holiday?.operation === "closed" || index.absent(employeeId, date))
        return 0;
      const adjusted = adjustments.get(date);
      return liquidMinutes(
        adjusted?.person.get(employeeId) ??
          adjusted?.day ??
          (holiday?.operation === "special_hours" && holiday.specialHours
            ? holiday.specialHours
            : shiftForWeekday(version, weekday)),
      );
    };
    for (let day = 0; day < 7; day++) {
      const difference =
        Number(isRestDay(step.beforeA, day)) -
        Number(isRestDay(step.beforeB, day));
      if (
        !difference ||
        (frozen ? frozen.days[day].closed : closedOn(version, day))
      )
        continue;
      delta[step.employeeA] =
        (delta[step.employeeA] ?? 0) +
        difference * minutesOn(day, step.employeeA);
      delta[step.employeeB] =
        (delta[step.employeeB] ?? 0) -
        difference * minutesOn(day, step.employeeB);
    }
  }
  return Object.values(delta).some((minutes) => minutes !== 0);
}
export function coverageFingerprint(week: Week): string {
  return JSON.stringify(
    week.days.map((day) => [day.date, day.closed, day.minimum, day.working]),
  );
}
export function coverageAuthorizationFingerprint(
  data: AppData,
  week: Week,
): string {
  // Decisions that change who is at work. One-off hours do not change coverage.
  const decisions = data.events
    .filter(
      (event) =>
        !event.reversedBy &&
        (event.kind === "swap"
          ? event.steps.some((step) => step.monday === week.monday)
          : event.kind === "absence"
            ? event.start <= addDays(week.monday, 6) && event.end >= week.monday
            : (event.kind === "extra" || event.kind === "dayoff") &&
              event.date >= week.monday &&
              event.date <= addDays(week.monday, 6)),
    )
    .map((event) => event.id);
  return JSON.stringify({
    coverage: coverageFingerprint(week),
    decisions,
    modelVersionId: week.modelVersionId,
  });
}
export function fingerprint(week: Week): string {
  return JSON.stringify({
    monday: week.monday,
    model: week.model,
    companyName: week.companyName,
    publicNote: week.publicNote,
    nameStyle: week.nameStyle,
    ...(week.weeklyPattern ? { weeklyPattern: week.weeklyPattern } : {}),
    ...(week.weeklyLimits && Object.keys(week.weeklyLimits).length
      ? { weeklyLimits: week.weeklyLimits }
      : {}),
    employees: week.employees.map((employee) => ({
      id: employee.id,
      name: employee.name,
    })),
    days: week.days.map((day) => ({
      date: day.date,
      working: day.working,
      off: day.off,
      unavailable: day.unavailable,
      closed: day.closed,
      shift: day.shift,
      minimum: day.minimum,
      coverageAuthorized: day.issues.some(
        (issue) => issue.code === "coverage" && issue.authorized,
      ),
      holiday: day.holiday
        ? { title: day.holiday.title, operation: day.holiday.operation }
        : undefined,
      // Added only when present, so fingerprints of earlier weeks are unchanged.
      ...(day.personShifts && Object.keys(day.personShifts).length
        ? { personShifts: day.personShifts }
        : {}),
      ...(day.extra?.length ? { extra: day.extra } : {}),
      ...(day.dayOff?.length ? { dayOff: day.dayOff } : {}),
    })),
  });
}
/**
 * The computed week. Pass an index only from read-only loops over the same
 * data (several weeks of one screen); otherwise one is created for this call.
 */
export function getLiveWeek(
  data: AppData,
  monday: string,
  index?: EngineIndex,
): Week {
  const ix = indexFor(data, index);
  const version = ix.model(monday);
  const { assignments, issues } = ix.assignments(monday);
  const employees = employeesForWeek(data, monday);
  const ids = employees.map((employee) => employee.id);
  const weeklyLimits: Record<string, number> = {};
  const minutes: Record<string, number> = Object.fromEntries(
    ids.map((id) => [id, 0]),
  );
  const holidayOn = ix.holiday;
  const adjustments = ix.adjustments();
  const priorMonday = addDays(monday, -7);
  const hasPrior = data.modelVersions.some(
    (entry) => entry.effectiveFrom <= priorMonday,
  );
  const priorFrozen = hasPrior ? ix.frozen(priorMonday) : undefined;
  const priorVersion = hasPrior ? ix.model(priorMonday) : undefined;
  const priorAssignments = hasPrior
    ? ix.assignments(priorMonday).assignments
    : {};
  const priorGranted = grantedExtras(
    adjustments,
    priorMonday,
    (event, weekday) =>
      priorVersion !== undefined &&
      !closedOn(priorVersion, weekday) &&
      holidayOn(event.date)?.operation !== "closed" &&
      Object.hasOwn(priorAssignments, event.employeeId) &&
      !isRestDay(priorAssignments[event.employeeId], weekday) &&
      !ix.absent(event.employeeId, event.date),
  );
  const priorDays = priorVersion
    ? Array.from({ length: 7 }, (_, d) => {
        const date = addDays(priorMonday, d);
        const frozen = priorFrozen?.days[d];
        const holiday = holidayOn(date);
        const adjusted = adjustments.get(date);
        const shift =
          frozen?.shift ??
          adjusted?.day ??
          (holiday?.operation === "special_hours" && holiday.specialHours
            ? holiday.specialHours
            : shiftForWeekday(priorVersion, d));
        return {
          date,
          frozen,
          closed: closedOn(priorVersion, d) || holiday?.operation === "closed",
          shiftOf: (id: string): Shift =>
            frozen
              ? shiftOfPerson(frozen, id)
              : (adjusted?.person.get(id) ??
                (adjusted?.day || holiday?.operation === "special_hours"
                  ? shift
                  : (standingShiftOn(data.settings.standingShifts, id, date) ??
                    shift))),
          dayOff: (id: string) =>
            frozen
              ? Boolean(frozen.dayOff?.includes(id))
              : Boolean(adjusted?.dayOff.has(id)),
          extra: (id: string) =>
            frozen
              ? Boolean(frozen.extra?.includes(id))
              : Boolean(
                  adjusted?.extra.has(id) || priorGranted.get(date)?.has(id),
                ),
        };
      })
    : [];
  const granted = grantedExtras(adjustments, monday, (event, weekday) => {
    const closed =
      closedOn(version, weekday) ||
      holidayOn(event.date)?.operation === "closed";
    return (
      !closed &&
      event.employeeId in assignments &&
      !isRestDay(assignments[event.employeeId], weekday) &&
      !ix.absent(event.employeeId, event.date)
    );
  });
  const days = Array.from({ length: 7 }, (_, weekday) => {
    const date = addDays(monday, weekday);
    const holiday = holidayOn(date);
    const adjusted = adjustments.get(date);
    const closed =
      closedOn(version, weekday) || holiday?.operation === "closed";
    const shift = {
      ...(adjusted?.day ??
        (holiday?.operation === "special_hours" && holiday.specialHours
          ? holiday.specialHours
          : shiftForWeekday(version, weekday))),
    };
    const resting = ids.filter((id) => isRestDay(assignments[id], weekday));
    const unavailable = ids.filter((id) => ix.absent(id, date));
    // An extra duty never puts an absent person to work, nor opens a closed day.
    const extra = closed
      ? []
      : resting.filter(
          (id) =>
            (adjusted?.extra.has(id) || granted.get(date)?.has(id)) &&
            !unavailable.includes(id),
        );
    const dayOff = closed
      ? []
      : ids.filter(
          (id) =>
            adjusted?.dayOff.has(id) &&
            !resting.includes(id) &&
            !unavailable.includes(id),
        );
    const off = [
      ...resting.filter((id) => !extra.includes(id)),
      ...dayOff,
    ];
    const working = closed
      ? []
      : ids.filter((id) => !off.includes(id) && !unavailable.includes(id));
    const personShifts: Record<string, Shift> = {};
    for (const id of working) {
      // One-off hours first, then the person's own hours on ordinary days.
      const individual =
        adjusted?.person.get(id) ??
        (adjusted?.day || holiday?.operation === "special_hours"
          ? undefined
          : standingShiftOn(data.settings.standingShifts, id, date));
      if (individual && !sameShift(individual, shift))
        personShifts[id] = { ...individual };
      else if (adjusted?.person.has(id))
        personShifts[id] = { ...adjusted.person.get(id)! };
    }
    const minimum = closed ? 0 : (version.coverage[weekday] ?? 0);
    const dayIssues: Issue[] = [];
    if (
      holiday &&
      (holiday.operation === "needs_review" ||
        holiday.verification !== "confirmed")
    )
      dayIssues.push({
        code: "holiday_pending",
        severity: "warning",
        date,
        message:
          holiday.verification !== "confirmed"
            ? `${holiday.title}: confirme a data no calendário oficial e o funcionamento da unidade.`
            : `${holiday.title}: confirme o funcionamento da unidade.`,
      });
    if (!closed && working.length < minimum)
      dayIssues.push({
        code: "coverage",
        severity: "error",
        date,
        message: `${DAY_NAMES[weekday]}: ${working.length} ${working.length === 1 ? "pessoa" : "pessoas"} em serviço; mínimo de ${minimum}.`,
      });
    if (!closed) {
      for (const id of working)
        minutes[id] += liquidMinutes(personShifts[id] ?? shift);
      const shortBreak = (value: Shift) => {
        const planned = liquidMinutes(value);
        return (
          (planned > 360 && value.breakMinutes < 60) ||
          (planned > 240 && value.breakMinutes < 15)
        );
      };
      if (shortBreak(shift) || Object.values(personShifts).some(shortBreak))
        dayIssues.push({
          code: "break_review",
          severity: "warning",
          date,
          message:
            "Revise o intervalo previsto com as regras e os contratos aplicáveis.",
        });
    }
    return {
      date,
      weekday,
      label: DAY_NAMES[weekday],
      working,
      off,
      unavailable,
      closed,
      holiday: holiday
        ? { ...structuredClone(holiday), note: undefined }
        : undefined,
      shift,
      ...(Object.keys(personShifts).length ? { personShifts } : {}),
      ...(extra.length ? { extra } : {}),
      ...(dayOff.length ? { dayOff } : {}),
      minimum,
      issues: dayIssues,
    };
  });
  const activeSwaps = data.events.filter(
    (e): e is SwapEvent => e.kind === "swap" && !e.reversedBy,
  );
  const pending = activeSwaps.filter(
    (event) => event.monday <= monday && ix.unsafe(event),
  );
  if (pending.length > 0)
    issues.push({
      code: "equity_pending",
      severity: "warning",
      message: `${pending.length} ${pending.length === 1 ? "ajuste com equidade pendente" : "ajustes com equidade pendente"}. Revise as compensações futuras.`,
    });
  for (const employee of employees) {
    const limit = employee.maxWeeklyHours ?? data.settings.contractWeeklyHours;
    if (limit !== undefined) weeklyLimits[employee.id] = limit;
    if (limit && minutes[employee.id] > limit * 60)
      issues.push({
        code: "contract_hours",
        severity: "warning",
        employeeId: employee.id,
        message: `${employee.name}: ${formatHours(minutes[employee.id])} previstas; limite de ${limit}h por semana. Excesso de ${formatHours(Math.round(minutes[employee.id] - limit * 60))}. Ajuste os horários ou a escala.`,
      });
    // Inspect the complete preceding week, including Sunday and night shifts.
    let priorEnd: number | undefined;
    let consecutive = 0;
    priorDays.forEach((day, d) => {
      const worked = day.frozen
        ? day.frozen.working.includes(employee.id)
        : Object.hasOwn(priorAssignments, employee.id) &&
          !day.closed &&
          !ix.absent(employee.id, day.date) &&
          !day.dayOff(employee.id) &&
          (!isRestDay(priorAssignments[employee.id], d) ||
            day.extra(employee.id));
      consecutive = worked ? consecutive + 1 : 0;
      if (worked) {
        const own = day.shiftOf(employee.id);
        priorEnd = (d - 7) * 1440 + timeMinutes(own.start) + shiftDuration(own);
      }
    });
    for (let dayIndex = 0; dayIndex < days.length; dayIndex++) {
      const current = days[dayIndex];
      if (!current.working.includes(employee.id)) {
        consecutive = 0;
        continue;
      }
      consecutive++;
      if (consecutive === 7)
        issues.push({
          code: "consecutive_days",
          severity: "warning",
          date: current.date,
          employeeId: employee.id,
          message: `${employee.name}: sete ou mais dias consecutivos de trabalho. Revise as folgas, inclusive na mudança de semana.`,
        });
      const own = shiftOfPerson(current, employee.id);
      const start = dayIndex * 1440 + timeMinutes(own.start);
      if (priorEnd !== undefined && start - priorEnd < 660) {
        issues.push({
          code: "rest_interval",
          severity: "warning",
          date: current.date,
          employeeId: employee.id,
          message: `${employee.name}: revise o descanso entre as jornadas.`,
        });
      }
      priorEnd = start + shiftDuration(own);
    }
  }
  const restRhythm = weekRestInfo(version);
  const week: Week = {
    monday,
    model: version.mode,
    modelVersionId: version.id,
    ...(version.weeklyPattern
      ? { weeklyPattern: structuredClone(version.weeklyPattern) }
      : {}),
    ...(restRhythm ? { restRhythm } : {}),
    cycleWeek: cycleWeekFor(version, monday),
    companyName: data.settings.companyName,
    publicNote: data.settings.publicNote,
    nameStyle: data.settings.nameStyle,
    employees,
    days,
    assignments,
    minutes,
    weeklyLimits,
    issues,
    adjusted: data.events.some(
      (e) =>
        !e.reversedBy &&
        ((e.kind === "swap" && e.steps.some((s) => s.monday === monday)) ||
          (e.kind === "absence" &&
            e.start <= addDays(monday, 6) &&
            e.end >= monday) ||
          ((e.kind === "shift" ||
            e.kind === "extra" ||
            e.kind === "dayoff") &&
            e.date >= monday &&
            e.date <= addDays(monday, 6))),
    ),
    equityPending: pending.length > 0,
  };
  // The decision context does not depend on the issues: computed once, if needed.
  let context: string | undefined;
  const authorization = data.overrides.find(
    (override) =>
      override.monday === monday &&
      override.fingerprint ===
        (context ??= coverageAuthorizationFingerprint(data, week)),
  );
  for (const day of days) {
    if (authorization)
      for (const issue of day.issues)
        if (issue.code === "coverage") issue.authorized = true;
    issues.push(...day.issues);
  }
  return week;
}
export function getWeek(
  data: AppData,
  monday: string,
  index?: EngineIndex,
): Week {
  const ix = indexFor(data, index);
  const frozen = ix.frozen(monday);
  return frozen ? structuredClone(frozen) : getLiveWeek(data, monday, ix);
}
export function assertEditable(data: AppData, monday: string): void {
  if (latestPublication(data, monday) && !data.revisions.includes(monday))
    throw new Error(
      "Esta semana já foi publicada. Crie uma revisão antes de alterar.",
    );
}
export function publicationStatus(
  data: AppData,
  monday: string,
): { label: string; version: number; changed: boolean; published: boolean } {
  const publication = latestPublication(data, monday);
  if (!publication)
    return {
      label: "Não publicado",
      version: 1,
      changed: false,
      published: false,
    };
  const changed =
    data.revisions.includes(monday) &&
    fingerprint(getLiveWeek(data, monday)) !== publication.fingerprint;
  return {
    label: changed
      ? `Publicar revisão v${publication.version + 1}`
      : `Publicado v${publication.version}`,
    version: publication.version + (changed ? 1 : 0),
    changed,
    published: true,
  };
}
