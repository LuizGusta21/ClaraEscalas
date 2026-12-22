/**
 * Working-time law in force by date (CLARA 2.12).
 *
 * Emenda Constitucional 141/2026, promulgated on 16/10/2026, made the 5×2
 * week the general rule: from 16/12/2026 a week has at most 42 hours in five
 * working days (two rest days), and from 16/12/2027 at most 40 hours, 8 a day,
 * with no salary reduction. Another arrangement, such as 6×1, needs a
 * collective agreement (convenção ou acordo coletivo), with the rest
 * compensated in the same calendar month. A complementary law may still bring
 * transitional rules for MEI, micro and small businesses.
 *
 * Source checked on 19/12/2026: Agência Brasil, 16/10/2026, "Congresso
 * promulga emenda do fim da 6x1; escala 5x2 começa em 60 dias". The text of
 * the amendment itself was not read, so the step dates may be off by one day;
 * weeks that contain a step already use the new limit (the safer reading).
 *
 * These are planning references: the app warns and suggests, it never
 * certifies compliance with the Constitution, the CLT or an agreement.
 */
import { addDays } from "./dates";
import { shiftOfPerson } from "./engine";
import { liquidMinutes } from "./hours";
import { compensationDays, isCalledDay } from "./overtime";
import { audit, cloneData, now } from "./shared";
import type { AdjustmentEvent, AppData, AppSettings, Week } from "./types";

export const EC141 = {
  label: "EC 141/2026",
  promulgated: "2026-10-16",
  /** Weekly limit in force from each date on. */
  steps: [
    { from: "2026-12-16", weeklyHours: 42 },
    { from: "2027-12-16", weeklyHours: 40 },
  ],
} as const;
/** Weekly limit before EC 141/2026 (CF, art. 7º, XIII). */
export const PREVIOUS_WEEKLY_HOURS = 44;
/** Work days per week under EC 141/2026 without a collective agreement. */
export const EC141_WORK_DAYS = 5;
/** Net hours in a day before it passes 8 h plus 2 h of overtime (CLT, art. 59). */
export const LONG_DAY_MINUTES = 10 * 60;

/** Weekly hour limit in force on a date. */
export function legalWeeklyHoursOn(date: string): number {
  let hours: number = PREVIOUS_WEEKLY_HOURS;
  for (const step of EC141.steps) if (date >= step.from) hours = step.weeklyHours;
  return hours;
}
/** The first EC 141 step is in force on this date. */
export const underEc141 = (date: string) => date >= EC141.steps[0].from;

export interface WeekLaw {
  /** Weekly limit for the week: the one in force on its Sunday (stricter). */
  weeklyHours: number;
  /** EC 141 applies to the week (five work days, two rest days). */
  ec141: boolean;
  /** Work days a person may have in the week. */
  maxWorkDays: number;
  /** A collective agreement allows six work days (informed by the manager). */
  agreement: boolean;
  /** A step that starts inside this week, if any. */
  changesOn?: string;
  /** The next step after this week. */
  next?: { from: string; weeklyHours: number };
}
export function weekLaw(
  monday: string,
  settings?: Pick<AppSettings, "laborAgreement">,
): WeekLaw {
  const sunday = addDays(monday, 6);
  const ec141 = underEc141(sunday);
  const agreement = Boolean(settings?.laborAgreement?.sixDays);
  const changesOn = EC141.steps.find(
    (step) => step.from > monday && step.from <= sunday,
  )?.from;
  const next = EC141.steps.find((step) => step.from > sunday);
  return {
    weeklyHours: legalWeeklyHoursOn(sunday),
    ec141,
    maxWorkDays: ec141 && !agreement ? EC141_WORK_DAYS : 6,
    agreement,
    ...(changesOn ? { changesOn } : {}),
    ...(next ? { next: { from: next.from, weeklyHours: next.weeklyHours } } : {}),
  };
}

/**
 * Saves whether a collective agreement allows six work days a week (informed
 * by the manager; the app does not check the agreement). Its own action, kept
 * by settings forms opened earlier.
 */
export function setLaborAgreement(data: AppData, sixDays: boolean): AppData {
  const next = cloneData(data);
  const before = next.settings.laborAgreement;
  next.settings.laborAgreement = { sixDays, updatedAt: now() };
  audit(
    next,
    "labor_agreement",
    sixDays
      ? "Informado: acordo ou convenção coletiva permite 6 dias de trabalho por semana."
      : "Informado: sem acordo coletivo para 6 dias; a escala segue 5 dias por pessoa (EC 141/2026).",
    before,
    next.settings.laborAgreement,
  );
  return next;
}

/** Net minutes per day when the weekly limit is spread over `workDays` days. */
export function evenDailyMinutes(weeklyHours: number, workDays = 5): number {
  return Math.floor((weeklyHours * 60) / Math.max(1, workDays));
}
/**
 * Usual monthly divisor of the hourly wage for a weekly journey: weekly hours
 * ÷ 6 × 30 (44 h → 220, 42 h → 210, 40 h → 200; TST, Súmula 431 for 40 h).
 * A reference to confirm with the accountant.
 */
export function divisorFor(weeklyHours: number): number {
  return Math.round((weeklyHours / 6) * 30);
}

/**
 * The hourly divisor when the contract hours change to `hours` (CLARA 2.14):
 * it follows the hours (44 h → 220, 42 h → 210, 40 h → 200) while it is the
 * usual one for the hours before (no contract hours: 44 h); a divisor the
 * manager set apart stays. Null when the divisor does not change.
 */
export function followingDivisor(
  settings: Pick<AppSettings, "contractWeeklyHours" | "costs">,
  hours: number | undefined,
): { from: number; to: number } | null {
  const before = settings.contractWeeklyHours;
  if (hours === undefined || hours === before || !Number.isFinite(hours) || hours <= 0)
    return null;
  const from = settings.costs?.monthlyDivisor ?? divisorFor(PREVIOUS_WEEKLY_HOURS);
  if (from !== divisorFor(before ?? PREVIOUS_WEEKLY_HOURS)) return null;
  const to = divisorFor(hours);
  return to === from || to < 1 || to > 400 ? null : { from, to };
}

export interface LegalPerson {
  employeeId: string;
  name: string;
  /** Net minutes scheduled in the week, planned overtime and calls included. */
  minutes: number;
  /** Planned overtime agreed with the person (it is paid as overtime). */
  plannedMinutes: number;
  /**
   * Minutes of calls on a rest day (extra duty, covering someone's day off):
   * overtime, paid as such. The day worked to compensate a day off is not a
   * call: it replaces a regular day.
   */
  calledMinutes: number;
  /** The regular journey the law limits: minutes − planned overtime − calls. */
  regularMinutes: number;
  /** Regular minutes above the weekly limit. */
  overMinutes: number;
  workDays: number;
  /** Longest day of the week, net minutes. */
  longestDayMinutes: number;
}
export interface LegalWeekCheck extends WeekLaw {
  people: LegalPerson[];
  /** Regular journey above the weekly limit. */
  overHours: LegalPerson[];
  /** More work days than the law allows without an agreement. */
  extraDays: LegalPerson[];
  /** A day longer than 10 net hours. */
  longDays: LegalPerson[];
}

/**
 * Reads a computed or published week against the law of that week. Planned
 * overtime and calls on a rest day (CLARA 2.14) are counted apart: they are
 * overtime, allowed when paid, and the work days still count them. `events`
 * tells a call from the day worked to compensate a day off (that one is a
 * regular day); without them, every extra day is read as a call.
 */
export function legalWeekCheck(
  week: Week,
  settings?: Pick<AppSettings, "laborAgreement">,
  events: readonly AdjustmentEvent[] = [],
): LegalWeekCheck {
  const law = weekLaw(week.monday, settings);
  const limit = law.weeklyHours * 60;
  const compensation = compensationDays(events);
  const people = week.employees.map((employee): LegalPerson => {
    let minutes = 0,
      planned = 0,
      called = 0,
      workDays = 0,
      longest = 0;
    for (const day of week.days) {
      if (day.closed || !day.working.includes(employee.id)) continue;
      const shift = shiftOfPerson(day, employee.id);
      const net = liquidMinutes(shift);
      const agreed = Math.min(net, shift.overtimeMinutes ?? 0);
      minutes += net;
      planned += agreed;
      if (isCalledDay(day, employee.id, compensation)) called += net - agreed;
      workDays++;
      longest = Math.max(longest, net);
    }
    const regular = minutes - planned - called;
    return {
      employeeId: employee.id,
      name: employee.name,
      minutes,
      plannedMinutes: planned,
      calledMinutes: called,
      regularMinutes: regular,
      overMinutes: Math.max(0, regular - limit),
      workDays,
      longestDayMinutes: longest,
    };
  });
  return {
    ...law,
    people,
    overHours: people.filter((person) => person.overMinutes > 0),
    extraDays: people.filter((person) => person.workDays > law.maxWorkDays),
    longDays: people.filter(
      (person) => person.longestDayMinutes > LONG_DAY_MINUTES,
    ),
  };
}

/** Plain-language state of a week for the screens ("ok" when nothing to fix). */
export function legalWeekHeadline(check: LegalWeekCheck): {
  tone: "ok" | "warn";
  title: string;
  detail: string;
} {
  const total = check.people.length;
  const parts: string[] = [];
  // "1 de 5 pessoas passa", "2 de 5 pessoas passam": the noun follows the
  // total, the verb the count.
  const of = (count: number, one: string, many: string) =>
    `${count} de ${total} ${total === 1 ? "pessoa" : "pessoas"} ${count === 1 ? one : many}`;
  if (check.overHours.length)
    parts.push(
      `${of(check.overHours.length, "passa", "passam")} de ${check.weeklyHours} h de jornada normal`,
    );
  if (check.extraDays.length)
    parts.push(
      `${of(check.extraDays.length, "trabalha", "trabalham")} mais de ${check.maxWorkDays} dias`,
    );
  if (check.longDays.length)
    parts.push(
      `${of(check.longDays.length, "tem", "têm")} dia acima de 10 h`,
    );
  if (!parts.length)
    return {
      tone: "ok",
      title: check.ec141
        ? `Dentro da nova jornada: até ${check.weeklyHours} h e ${check.maxWorkDays} dias por pessoa`
        : `Dentro do limite de ${check.weeklyHours} h por semana`,
      detail: check.next
        ? `A partir de ${check.next.from.split("-").reverse().join("/")}, o limite passa a ${check.next.weeklyHours} h por semana.`
        : "",
    };
  return {
    tone: "warn",
    title: `Nesta semana, ${parts.join("; ")}.`,
    detail: check.ec141
      ? `Pela EC 141/2026, a jornada é de até ${check.weeklyHours} h por semana em 5 dias, sem redução de salário. O que passar disso é hora extra paga.${check.agreement ? "" : " Seis dias por semana só com acordo ou convenção coletiva."}`
      : `Limite de ${check.weeklyHours} h por semana.`,
  };
}
