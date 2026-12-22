import { liquidMinutes } from "./hours";
import { chargesFactor, DSR_REFLEX } from "./laborRules";
import type {
  AdjustmentEvent,
  AppData,
  AppSettings,
  CostSettings,
  Holiday,
  ScheduleDay,
  Week,
} from "./types";

/**
 * Planned overtime, as a management estimate on scheduled hours.
 *
 * Daily excess is counted first. Hours above the weekly limit count only from
 * the regular hours that remain, so the same hour is never counted twice.
 * Daily excess and agreed overtime belong to their own day: on Sundays and
 * official holidays they use the Sunday/holiday premium. The weekly excess has
 * no day of its own (CLARA 2.14): it goes first to the days worked beyond the
 * rotation (a call on a rest day, priced by that day), then to ordinary days,
 * and to Sundays and holidays only when nothing else is left. So the same
 * hours cost the same whatever the rest day of the person is. This is not
 * payroll: no DSR, night premium, social charges, time clock or collective
 * agreement rules.
 */
export const DEFAULT_COSTS: CostSettings = {
  monthlyDivisor: 220,
  overtimePercent: 50,
  sundayHolidayPercent: 100,
  salaries: {},
};
export const WEEKS_PER_MONTH = 52 / 12;

export function costSettings(
  settings: Pick<AppSettings, "costs">,
): CostSettings {
  return {
    ...DEFAULT_COSTS,
    ...settings.costs,
    salaries: { ...(settings.costs?.salaries ?? {}) },
  };
}

export function validateCostSettings(
  costs: CostSettings | undefined,
  employeeIds?: Set<string>,
): void {
  if (!costs) return;
  const money = (value: unknown) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 10_000_000;
  if (
    costs.defaultMonthlySalary !== undefined &&
    !money(costs.defaultMonthlySalary)
  )
    throw new Error(
      "Informe um salário padrão maior que zero ou deixe em branco.",
    );
  if (
    !Number.isFinite(costs.monthlyDivisor) ||
    costs.monthlyDivisor < 1 ||
    costs.monthlyDivisor > 400
  )
    throw new Error("O divisor mensal deve ficar entre 1 e 400 horas.");
  for (const value of [costs.overtimePercent, costs.sundayHolidayPercent])
    if (!Number.isFinite(value) || value < 0 || value > 300)
      throw new Error("Use adicionais de hora extra entre 0% e 300%.");
  if (
    costs.chargesPercent !== undefined &&
    (typeof costs.chargesPercent !== "number" ||
      !Number.isFinite(costs.chargesPercent) ||
      costs.chargesPercent < 0 ||
      costs.chargesPercent > 150)
  )
    throw new Error("Use encargos entre 0% e 150% do salário.");
  if (
    costs.overtimeReflex !== undefined &&
    typeof costs.overtimeReflex !== "boolean"
  )
    throw new Error("Escolha se o reflexo da hora extra entra na conta.");
  if (
    costs.everySundayPremium !== undefined &&
    typeof costs.everySundayPremium !== "boolean"
  )
    throw new Error("Escolha se a convenção paga adicional em todo domingo.");
  if (
    costs.benefitsPerPerson !== undefined &&
    (typeof costs.benefitsPerPerson !== "number" ||
      !Number.isFinite(costs.benefitsPerPerson) ||
      costs.benefitsPerPerson < 0 ||
      costs.benefitsPerPerson > 1_000_000)
  )
    throw new Error(
      "Informe os benefícios por pessoa entre R$ 0 e R$ 1.000.000, ou deixe em branco.",
    );
  for (const [id, value] of Object.entries(costs.salaries ?? {})) {
    if (!money(value))
      throw new Error("Cada salário informado precisa ser maior que zero.");
    if (employeeIds && !employeeIds.has(id))
      throw new Error(
        "Há salário vinculado a uma pessoa que não está na equipe.",
      );
  }
}

export function validateDailyLimit(value: number | undefined): void {
  if (
    value !== undefined &&
    (!Number.isFinite(value) || value < 1 || value > 24)
  )
    throw new Error("O limite diário deve ficar entre 1 e 24 horas.");
}

export interface DayHours {
  date: string;
  weekday: number;
  minutes: number;
  /** Sunday or an official holiday that is worked. */
  premium: boolean;
  /**
   * Planned overtime agreed with the person on this day (2.12): it counts as
   * overtime whatever the limits. Present only when above zero.
   */
  planned?: number;
  /**
   * Worked beyond the rotation: a call on a rest day (CLARA 2.14). The weekly
   * excess is that day's first. The day worked to compensate a day off is not
   * a call. Present only when true.
   */
  called?: boolean;
}
export interface OvertimeDay extends DayHours {
  overtimeMinutes: number;
}
export interface OvertimeResult {
  minutes: number;
  overtimeMinutes: number;
  normalOvertimeMinutes: number;
  premiumOvertimeMinutes: number;
  days: OvertimeDay[];
}

/**
 * Order in which the weekly excess takes the regular minutes of a day: calls
 * on a rest day first (an uncompensated Sunday or holiday before an ordinary
 * day), then ordinary days, then Sundays and holidays.
 */
function weeklyExcessRank(day: DayHours): number {
  if (day.called) return day.premium ? 0 : 1;
  return day.premium ? 3 : 2;
}

/**
 * Core rule shared by weeks, scenarios and tests. Days are in calendar order;
 * the totals do not depend on it.
 */
export function overtimeOf(
  days: DayHours[],
  weeklyLimitMinutes?: number,
  dailyLimitMinutes?: number,
): OvertimeResult {
  // Planned overtime and the excess over the daily limit both sit at the end
  // of the day: the larger of the two, never counted twice.
  const daily = days.map((day) =>
    Math.min(
      day.minutes,
      Math.max(
        dailyLimitMinutes !== undefined
          ? Math.max(0, day.minutes - dailyLimitMinutes)
          : 0,
        day.planned ?? 0,
      ),
    ),
  );
  const regular = days.map((day, index) => day.minutes - daily[index]);
  const weekly = days.map(() => 0);
  if (weeklyLimitMinutes !== undefined) {
    let excess = Math.max(
      0,
      regular.reduce((sum, value) => sum + value, 0) - weeklyLimitMinutes,
    );
    // Within the same rank, the latest day first.
    const order = days
      .map((_, index) => index)
      .sort(
        (a, b) =>
          weeklyExcessRank(days[a]) - weeklyExcessRank(days[b]) || b - a,
      );
    for (const index of order) {
      if (excess <= 0) break;
      weekly[index] = Math.min(regular[index], excess);
      excess -= weekly[index];
    }
  }
  const result: OvertimeDay[] = days.map((day, index) => ({
    ...day,
    overtimeMinutes: daily[index] + weekly[index],
  }));
  const overtime = result.reduce((sum, day) => sum + day.overtimeMinutes, 0);
  const premium = result
    .filter((day) => day.premium)
    .reduce((sum, day) => sum + day.overtimeMinutes, 0);
  return {
    minutes: days.reduce((sum, day) => sum + day.minutes, 0),
    overtimeMinutes: overtime,
    normalOvertimeMinutes: overtime - premium,
    premiumOvertimeMinutes: premium,
    days: result,
  };
}

/**
 * A holiday of the law (national, state or municipal). A ponto facultativo
 * or a company date is not a holiday: it is a normal day for pay (CLARA 2.14).
 */
export function isOfficialHoliday(
  holiday: Pick<Holiday, "level"> | undefined,
): boolean {
  return (
    holiday !== undefined &&
    holiday.level !== "optional" &&
    holiday.level !== "custom"
  );
}
/** Sunday or an official holiday: the days on which the premium may apply. */
export function isPremiumDay(day: Pick<ScheduleDay, "weekday" | "holiday">) {
  return day.weekday === 6 || isOfficialHoliday(day.holiday);
}
/**
 * Whether overtime on this day uses the Sunday/holiday premium (CLARA 2.14):
 * always on an official holiday; on a Sunday when it is worked on the
 * person's rest (a call, Súmula 146 TST) or when the agreement pays every
 * Sunday. A Sunday that is an ordinary day of the rotation, compensated by
 * another rest, uses the normal premium.
 */
export function premiumDay(
  day: Pick<ScheduleDay, "weekday" | "holiday">,
  called: boolean,
  costs?: Pick<CostSettings, "everySundayPremium">,
): boolean {
  return (
    isOfficialHoliday(day.holiday) ||
    (day.weekday === 6 && (called || Boolean(costs?.everySundayPremium)))
  );
}

/**
 * Days worked to compensate a day off ("date|employeeId"): they replace a
 * regular day, so they are not calls on a rest day.
 */
export function compensationDays(
  events: readonly AdjustmentEvent[],
): Set<string> {
  return new Set(
    events.flatMap((event) =>
      event.kind === "dayoff" && !event.reversedBy && event.compensateDate
        ? [`${event.compensateDate}|${event.employeeId}`]
        : [],
    ),
  );
}
/** True when the person works the day as a call on a rest day. */
export function isCalledDay(
  day: Pick<ScheduleDay, "date" | "extra">,
  employeeId: string,
  compensation: ReadonlySet<string>,
): boolean {
  return (
    Boolean(day.extra?.includes(employeeId)) &&
    !compensation.has(`${day.date}|${employeeId}`)
  );
}

/** Minutes one person works on a computed or published day. */
export function personDayMinutes(day: ScheduleDay, employeeId: string): number {
  if (day.closed || !day.working.includes(employeeId)) return 0;
  return liquidMinutes(day.personShifts?.[employeeId] ?? day.shift);
}
/** Planned overtime of one person on a day (2.12), in minutes. */
export function personDayPlanned(day: ScheduleDay, employeeId: string): number {
  if (day.closed || !day.working.includes(employeeId)) return 0;
  return (day.personShifts?.[employeeId] ?? day.shift).overtimeMinutes ?? 0;
}

export interface PersonWeekOvertime extends OvertimeResult {
  employeeId: string;
  weeklyLimitMinutes?: number;
  dailyLimitMinutes?: number;
}

/**
 * Overtime of every person in a week, using the limits stored with that week.
 * `events` tell a call on a rest day from the day worked to compensate a day
 * off; without them, every extra day is read as a call.
 */
export function weekOvertime(
  week: Week,
  settings: Pick<AppSettings, "dailyHoursLimit" | "costs">,
  events: readonly AdjustmentEvent[] = [],
): Record<string, PersonWeekOvertime> {
  const dailyLimitMinutes =
    settings.dailyHoursLimit !== undefined
      ? Math.round(settings.dailyHoursLimit * 60)
      : undefined;
  const compensation = compensationDays(events);
  return Object.fromEntries(
    week.employees.map((employee) => {
      const limit = week.weeklyLimits?.[employee.id];
      const weeklyLimitMinutes =
        limit !== undefined ? Math.round(limit * 60) : undefined;
      const result = overtimeOf(
        week.days.map((day) => {
          const planned = personDayPlanned(day, employee.id);
          const minutes = personDayMinutes(day, employee.id);
          const called =
            minutes > 0 && isCalledDay(day, employee.id, compensation);
          return {
            date: day.date,
            weekday: day.weekday,
            minutes,
            premium: premiumDay(day, called, settings.costs),
            // Only when present, so weeks without routines read as before.
            ...(planned > 0 ? { planned } : {}),
            ...(called ? { called: true } : {}),
          };
        }),
        weeklyLimitMinutes,
        dailyLimitMinutes,
      );
      return [
        employee.id,
        {
          ...result,
          employeeId: employee.id,
          weeklyLimitMinutes,
          dailyLimitMinutes,
        },
      ];
    }),
  );
}

/** Monthly salary used for an estimate: individual, else the team default. */
export function salaryOf(
  costs: CostSettings,
  employeeId?: string,
): number | undefined {
  return (
    (employeeId ? costs.salaries?.[employeeId] : undefined) ??
    costs.defaultMonthlySalary
  );
}
export function hourlyRate(
  costs: CostSettings,
  employeeId?: string,
): number | null {
  const salary = salaryOf(costs, employeeId);
  return salary === undefined ? null : salary / costs.monthlyDivisor;
}
/**
 * Multiplier on top of the overtime premium: the optional reflex on the paid
 * weekly rest and the employer charges. 1 when neither is configured.
 */
export function overtimeFactor(
  costs: Pick<CostSettings, "chargesPercent" | "overtimeReflex">,
): number {
  return (
    (1 + (costs.overtimeReflex ? DSR_REFLEX : 0)) *
    chargesFactor(costs.chargesPercent)
  );
}
/**
 * Monthly employer cost of one hire: salary plus the optional charges and
 * benefits (2.14). Part-time callers take a share of it by hours.
 */
export function employerCost(
  salary: number,
  costs: Pick<CostSettings, "chargesPercent" | "benefitsPerPerson">,
): number {
  return (
    salary * chargesFactor(costs.chargesPercent) +
    (costs.benefitsPerPerson ?? 0)
  );
}
/** Estimated cost in BRL, or null when no salary was informed. */
export function overtimeCost(
  normalMinutes: number,
  premiumMinutes: number,
  costs: CostSettings,
  employeeId?: string,
): number | null {
  const rate = hourlyRate(costs, employeeId);
  if (rate === null) return null;
  return (
    ((normalMinutes / 60) * rate * (1 + costs.overtimePercent / 100) +
      (premiumMinutes / 60) * rate * (1 + costs.sundayHolidayPercent / 100)) *
    overtimeFactor(costs)
  );
}
/**
 * Overtime hours per month that cost one hire, with the same premium and
 * reflex (charges apply to both sides and cancel out). With a salary, the
 * benefits of the hire count too (2.14): they raise the hours.
 */
export function breakEvenHours(
  costs: Pick<
    CostSettings,
    | "monthlyDivisor"
    | "overtimePercent"
    | "overtimeReflex"
    | "chargesPercent"
    | "benefitsPerPerson"
  >,
  salary?: number,
): number {
  const benefits =
    salary !== undefined && salary > 0 && costs.benefitsPerPerson
      ? costs.benefitsPerPerson / (salary * chargesFactor(costs.chargesPercent))
      : 0;
  return (
    (costs.monthlyDivisor * (1 + benefits)) /
    ((1 + costs.overtimePercent / 100) *
      (1 + (costs.overtimeReflex ? DSR_REFLEX : 0)))
  );
}

let moneyFormatter: Intl.NumberFormat | undefined;
export function formatMoney(value: number): string {
  // Same output as value.toLocaleString("pt-BR", options), without building a
  // new formatter on every call.
  moneyFormatter ??= new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
  return moneyFormatter.format(value);
}

export interface TeamOvertimeRow {
  employeeId: string;
  name: string;
  minutes: number;
  overtimeMinutes: number;
  normalOvertimeMinutes: number;
  premiumOvertimeMinutes: number;
  cost: number | null;
  hasSalary: boolean;
}
/** Overtime and estimated cost per person for a set of days (period filter by date). */
export function teamOvertime(
  data: AppData,
  weeks: Week[],
  range?: { start: string; end: string },
): {
  rows: TeamOvertimeRow[];
  overtimeMinutes: number;
  cost: number | null;
  missingSalaries: number;
} {
  const costs = costSettings(data.settings);
  const rows = new Map<string, TeamOvertimeRow>();
  for (const week of weeks) {
    const result = weekOvertime(week, data.settings, data.events);
    for (const employee of week.employees) {
      const row =
        rows.get(employee.id) ??
        ({
          employeeId: employee.id,
          name: employee.name,
          minutes: 0,
          overtimeMinutes: 0,
          normalOvertimeMinutes: 0,
          premiumOvertimeMinutes: 0,
          cost: 0,
          hasSalary: salaryOf(costs, employee.id) !== undefined,
        } satisfies TeamOvertimeRow);
      for (const day of result[employee.id].days) {
        if (range && (day.date < range.start || day.date > range.end)) continue;
        row.minutes += day.minutes;
        row.overtimeMinutes += day.overtimeMinutes;
        if (day.premium) row.premiumOvertimeMinutes += day.overtimeMinutes;
        else row.normalOvertimeMinutes += day.overtimeMinutes;
      }
      rows.set(employee.id, row);
    }
  }
  const list = [...rows.values()].map((row) => ({
    ...row,
    cost: overtimeCost(
      row.normalOvertimeMinutes,
      row.premiumOvertimeMinutes,
      costs,
      row.employeeId,
    ),
  }));
  const withOvertime = list.filter((row) => row.overtimeMinutes > 0);
  const missingSalaries = withOvertime.filter(
    (row) => row.cost === null,
  ).length;
  return {
    rows: list,
    overtimeMinutes: list.reduce((sum, row) => sum + row.overtimeMinutes, 0),
    cost:
      withOvertime.length && missingSalaries === withOvertime.length
        ? null
        : withOvertime.reduce((sum, row) => sum + (row.cost ?? 0), 0),
    missingSalaries,
  };
}
