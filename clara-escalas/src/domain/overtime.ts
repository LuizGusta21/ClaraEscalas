import { liquidMinutes } from "./hours";
import { chargesFactor, DSR_REFLEX } from "./laborRules";
import type {
  AppData,
  AppSettings,
  CostSettings,
  ScheduleDay,
  Week,
} from "./types";

/**
 * Planned overtime, as a management estimate on scheduled hours.
 *
 * Daily excess is counted first. Hours above the weekly limit count only from
 * the regular hours that remain, so the same hour is never counted twice. Each
 * overtime minute belongs to the day on which it is planned: on Sundays and
 * holidays it uses the Sunday/holiday premium. This is not payroll: no DSR,
 * night premium, social charges, time clock or collective agreement rules.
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
  /** Sunday or a holiday date that is worked. */
  premium: boolean;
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

/** Core rule shared by weeks, scenarios and tests. Days must be in calendar order. */
export function overtimeOf(
  days: DayHours[],
  weeklyLimitMinutes?: number,
  dailyLimitMinutes?: number,
): OvertimeResult {
  let regularSoFar = 0;
  const result: OvertimeDay[] = days.map((day) => {
    const dailyExcess =
      dailyLimitMinutes !== undefined
        ? Math.max(0, day.minutes - dailyLimitMinutes)
        : 0;
    const regular = day.minutes - dailyExcess;
    const before = regularSoFar;
    regularSoFar += regular;
    const weeklyExcess =
      weeklyLimitMinutes !== undefined
        ? Math.max(
            0,
            Math.min(
              regular,
              regularSoFar - Math.max(before, weeklyLimitMinutes),
            ),
          )
        : 0;
    return { ...day, overtimeMinutes: dailyExcess + weeklyExcess };
  });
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

export function isPremiumDay(day: Pick<ScheduleDay, "weekday" | "holiday">) {
  return day.weekday === 6 || Boolean(day.holiday);
}

/** Minutes one person works on a computed or published day. */
export function personDayMinutes(day: ScheduleDay, employeeId: string): number {
  if (day.closed || !day.working.includes(employeeId)) return 0;
  return liquidMinutes(day.personShifts?.[employeeId] ?? day.shift);
}

export interface PersonWeekOvertime extends OvertimeResult {
  employeeId: string;
  weeklyLimitMinutes?: number;
  dailyLimitMinutes?: number;
}

/** Overtime of every person in a week, using the limits stored with that week. */
export function weekOvertime(
  week: Week,
  settings: Pick<AppSettings, "dailyHoursLimit">,
): Record<string, PersonWeekOvertime> {
  const dailyLimitMinutes =
    settings.dailyHoursLimit !== undefined
      ? Math.round(settings.dailyHoursLimit * 60)
      : undefined;
  return Object.fromEntries(
    week.employees.map((employee) => {
      const limit = week.weeklyLimits?.[employee.id];
      const weeklyLimitMinutes =
        limit !== undefined ? Math.round(limit * 60) : undefined;
      const result = overtimeOf(
        week.days.map((day) => ({
          date: day.date,
          weekday: day.weekday,
          minutes: personDayMinutes(day, employee.id),
          premium: isPremiumDay(day),
        })),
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
/** Monthly employer cost of a salary (salary plus the optional charges). */
export function employerCost(
  salary: number,
  costs: Pick<CostSettings, "chargesPercent">,
): number {
  return salary * chargesFactor(costs.chargesPercent);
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
 * Overtime hours per month that cost one monthly salary, with the same
 * premium and reflex (charges apply to both sides and cancel out).
 */
export function breakEvenHours(
  costs: Pick<CostSettings, "monthlyDivisor" | "overtimePercent" | "overtimeReflex">,
): number {
  return (
    costs.monthlyDivisor /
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
    const result = weekOvertime(week, data.settings);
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
