import type { PlanningSettings } from "./planning";
import type { DemandProfile } from "./demandProfile";

export type Model = "M1" | "M2" | "5X2" | "4X3" | "6X1" | "CUSTOM";
export type HolidayScope = "vitoria-da-conquista" | "bahia" | "national";
/** Legacy weekday (1,2,3,5), or 128 + a seven-day rest bitmask. */
export type RestDay = number;
export interface WeeklyPattern {
  workDays: number[];
  staggered: boolean;
}
export interface Employee {
  id: string;
  name: string;
  position: number;
  active: boolean;
  createdAt: string;
  maxWeeklyHours?: number;
  /** Free label that groups people on screen. */
  team?: string;
}
export interface Shift {
  start: string;
  end: string;
  breakMinutes: number;
  /**
   * Start of the break (lunch), HH:mm, inside the shift (2.12). Absent: the
   * break has a length but no position, as before.
   */
  breakStart?: string;
  /**
   * Planned overtime already inside this shift, in minutes (2.12): it always
   * counts as overtime, whatever the daily and weekly limits. Absent = 0.
   */
  overtimeMinutes?: number;
  /** Planned overtime comes before the entry ("start"); absent: after the exit. */
  overtimeAt?: "start";
}
/**
 * fixed: each position keeps the same rest days every week.
 * rotating: people move through the rest slots every `everyWeeks` weeks.
 * hybrid: fixed weekday rest plus a weekend turn every `everyWeeks` weeks.
 */
export type RestRhythm = "fixed" | "rotating" | "hybrid";
export interface RestPlan {
  /** Days the business opens (0 = Monday … 6 = Sunday). Closed days are rest for everyone. */
  openDays: number[];
  /** Work days per person per week (1–6), never more than the open days. */
  workDays: number;
  rhythm: RestRhythm;
  /** fixed: 1 · rotating: 1, 2 or 4 · hybrid: 2, 3 or 4. */
  everyWeeks: number;
  /** Complete weekly rest bitmask per rotation position (bit d = weekday d), in a regular week. */
  slots: number[];
  /** hybrid: weekend days granted on the person's turn (5 = Saturday, 6 = Sunday). */
  weekendDays?: number[];
  /**
   * hybrid, "keep full load": rest bitmask of each position on its weekend turn,
   * where weekday rests are swapped for the weekend when runs stay within six.
   * Absent: the turn adds the weekend on top of the weekday rest.
   */
  turnSlots?: number[];
  /**
   * Plan composed from the people each day needs (2.15): the complete rest
   * bitmask of every position in every arrangement of the cycle
   * (`table[block][position]`). When present it is the only source of the
   * rests: `slots` repeats its first arrangement and `workDays` is a ceiling,
   * not an exact count.
   */
  table?: number[][];
  /**
   * Composed plan with more than one turn a day: the turn of each position on
   * each weekday, two bits per weekday, same shape as `table`.
   */
  turnTable?: number[][];
}
/** A part of the opening hours covered by some of the people (2.15). */
export interface ScheduleTurn {
  /** Name on screen: "Manhã", "Tarde", "Dia todo"… */
  label: string;
  /** Hours on each weekday (Monday … Sunday); null when it does not happen. */
  shifts: (Shift | null)[];
  /** People needed in the turn on each weekday. */
  need: number[];
}
export interface OpenHours {
  start: string;
  end: string;
}
/** What sets one person apart from the rule of the team (2.15). */
export interface PersonRule {
  /** Most work days a week, when it is not the team's. */
  workDays?: number;
  /** Weekdays always off, agreed with the person. */
  restDays?: number[];
  /** "Folguista": works only what the others leave open. */
  relief?: boolean;
  /** The turn the person always works, by its place in `ModelVersion.turns`. */
  turn?: number;
}
/**
 * exact: the people each day needs, never more; the days left over become rest.
 * reinforce: everyone works the days of the regime; the busy days get the extra.
 * half-days: everyone works the days of the regime, some of them for half a day.
 */
export type SurplusChoice = "exact" | "reinforce" | "half-days";
/**
 * The manager's answers a composed schedule comes from (2.15). They are the
 * single home of the rule: hours, coverage and rests of the version are always
 * the result of these answers, so the two can never disagree.
 */
export interface TeamBrief {
  /** Opening hours on each weekday (Monday … Sunday); null when closed. */
  open: (OpenHours | null)[];
  /** People needed at the same time on each weekday; zero when closed. */
  atOnce: number[];
  /** Regime of the team: most work days a week (1–6). */
  workDays: number;
  /** Lunch of the shifts longer than six hours, in minutes. */
  breakMinutes: number;
  /**
   * How the opening hours are divided: whole turns a day, or "staggered" (one
   * team, half opens and half closes). Absent: CLARA's suggestion.
   */
  split?: 1 | 2 | 3 | "staggered";
  /** Hours the manager gave to the turns of the usual opening hours. */
  turnHours?: OpenHours[];
  /** More or fewer people in each turn than `atOnce` ("à tarde, uma a menos"). */
  turnDelta?: number[];
  surplus: SurplusChoice;
  /** Only the people who differ from the team. */
  people?: Record<string, PersonRule>;
  /** Which of the equally good suggestions was accepted (0: the first one). */
  variant?: number;
}
export interface ModelVersion {
  id: string;
  mode: Model;
  effectiveFrom: string;
  anchorMonday: string;
  startingPositions: Record<string, number>;
  /** Legacy summary: Monday shift. Kept for older readers and backups. */
  weekdayShift: Shift;
  /** Legacy summary: Saturday shift. Kept for older readers and backups. */
  saturdayShift: Shift;
  /** One shift per weekday (Monday … Sunday). Absent in versions created before 2.1. */
  dayShifts?: Shift[];
  coverage: number[];
  weeklyPattern?: WeeklyPattern;
  /** Weekly regimes created from 2.1 on; older versions derive an identical fixed plan. */
  restPlan?: RestPlan;
  /** The answers of a schedule composed from the need of each day (2.15). */
  brief?: TeamBrief;
  /** The turns of the day, when there is more than one (2.15). */
  turns?: ScheduleTurn[];
  /** Individual weekly hour limits in force from this version on (null clears an earlier limit, 2.15). */
  weeklyLimits?: Record<string, number | null>;
  /** Team weekly contract hours in force from this version on (null clears an earlier limit, 2.15). */
  contractWeeklyHours?: number | null;
  createdAt: string;
}
/** Week-level description of the rest arrangement, kept in snapshots for display. */
export interface WeekRestInfo {
  rhythm: RestRhythm;
  everyWeeks: number;
  openDays: number[];
  workDays: number;
  weekendDays?: number[];
  /** Weeks until the arrangement repeats for everyone. */
  cycleLength: number;
  /** Composed from the need of each day (2.15): `workDays` is a ceiling. */
  composed?: boolean;
}
export interface Holiday {
  id: string;
  date: string;
  title: string;
  level: "national" | "state" | "municipal" | "optional" | "custom";
  sourceUrl?: string;
  referenceYear?: number;
  verification: "confirmed" | "projected" | "needs_review";
  operation: "open" | "special_hours" | "closed" | "needs_review";
  specialHours?: Shift;
  note?: string;
  validatedBy?: string;
}
export interface Issue {
  code: string;
  severity: "warning" | "error";
  message: string;
  date?: string;
  employeeId?: string;
  authorized?: boolean;
}
export interface ScheduleDay {
  date: string;
  weekday: number;
  label: string;
  working: string[];
  off: string[];
  unavailable: string[];
  closed: boolean;
  holiday?: Holiday;
  shift: Shift;
  /** Individual hours decided for this date (overrides `shift` for that person). */
  personShifts?: Record<string, Shift>;
  /** People called in on a rest day (also listed in `working`, removed from `off`). */
  extra?: string[];
  /** Would work by the rotation but got a one-off day off (also listed in off). */
  dayOff?: string[];
  /** The turns of the day with the people of each one (2.15, two or more). */
  turns?: DayTurn[];
  minimum: number;
  issues: Issue[];
}
export interface DayTurn {
  label: string;
  shift: Shift;
  /** People needed in the turn. */
  minimum: number;
  /** Who works in it, among `working`. */
  people: string[];
}
export interface Week {
  monday: string;
  model: Model;
  modelVersionId: string;
  weeklyPattern?: WeeklyPattern;
  restRhythm?: WeekRestInfo;
  cycleWeek: number;
  companyName: string;
  publicNote: string;
  nameStyle: "full" | "first";
  employees: Employee[];
  days: ScheduleDay[];
  assignments: Record<string, RestDay>;
  minutes: Record<string, number>;
  /** Limits in effect when generated; retained in published snapshots. */
  weeklyLimits?: Record<string, number>;
  issues: Issue[];
  adjusted: boolean;
  equityPending: boolean;
}
export type WeekSnapshot = Week;
export interface SwapStep {
  monday: string;
  employeeA: string;
  employeeB: string;
  beforeA: RestDay;
  beforeB: RestDay;
  /** Encoded turn-of-week before the swap when trading turns with identical rests (2.15). */
  beforeTurnA?: number;
  beforeTurnB?: number;
}
interface EventBase {
  id: string;
  createdAt: string;
  reason: string;
  reversedBy?: string;
}
export interface SwapEvent extends EventBase {
  kind: "swap";
  monday: string;
  steps: SwapStep[];
  equity: "balanced" | "pending";
}
export interface AbsenceEvent extends EventBase {
  kind: "absence";
  employeeId: string;
  start: string;
  end: string;
  category: "Falta" | "Afastamento" | "Férias" | "Outro";
  privateNote: string;
}
export interface ReversalEvent extends EventBase {
  kind: "reversal";
  targetId: string;
}
/** One-off hours for a date: everyone (no employeeId) or one person. */
export interface ShiftEvent extends EventBase {
  kind: "shift";
  date: string;
  employeeId?: string;
  shift: Shift;
}
/** A person works on a rest day of the rotation (planned overtime/extra duty). */
export interface ExtraEvent extends EventBase {
  kind: "extra";
  date: string;
  employeeId: string;
  /** Turn the person was called for, by its place in `ModelVersion.turns` (2.15). */
  turn?: number;
}
/**
 * A one-off day off. Optionally someone resting that day covers it, and the
 * person works one of their own rest days of the same week instead. One record,
 * so undoing it reverts the three together.
 */
export interface DayOffEvent extends EventBase {
  kind: "dayoff";
  date: string;
  employeeId: string;
  coverId?: string;
  compensateDate?: string;
}
export type AdjustmentEvent =
  | SwapEvent
  | AbsenceEvent
  | ReversalEvent
  | ShiftEvent
  | ExtraEvent
  | DayOffEvent;
export interface CoverageOverride {
  id: string;
  monday: string;
  reason: string;
  createdAt: string;
  fingerprint: string;
}
export interface Publication {
  id: string;
  weekMonday: string;
  version: number;
  publishedAt: string;
  reportGeneratedAt?: string;
  publishedBy: string;
  modelVersionId: string;
  snapshot: Week;
  fingerprint: string;
  fileName: string;
}
export interface AuditEvent {
  id: string;
  at: string;
  type: string;
  description: string;
  actor: string;
  before?: unknown;
  after?: unknown;
}
/**
 * Management-only planning estimate. Never copied to Week snapshots or team reports.
 * Values are monthly base salaries in BRL; percentages are overtime premiums.
 */
export interface CostSettings {
  defaultMonthlySalary?: number;
  salaries?: Record<string, number>;
  monthlyDivisor: number;
  overtimePercent: number;
  sundayHolidayPercent: number;
  /**
   * Employer charges and provisions on pay (FGTS, vacations, 13th salary,
   * employer social security…), as a percentage. Applies to salaries and
   * overtime alike. Absent = 0 (estimate on base pay, as before 2.5).
   */
  chargesPercent?: number;
  /** Habitual overtime also raises the paid weekly rest (≈ +1/6). */
  overtimeReflex?: boolean;
  /**
   * The collective agreement pays the Sunday/holiday premium on overtime of
   * every Sunday worked (CLARA 2.14). Absent: only a Sunday worked on the
   * person's rest (a call) uses it; official holidays always do.
   */
  everySundayPremium?: boolean;
  /**
   * Monthly benefits per person in BRL (transport and meal vouchers, health
   * plan…), on top of salary and charges (CLARA 2.14). Only the cost of hiring
   * uses it, pro rata for part-time; overtime does not add benefits.
   */
  benefitsPerPerson?: number;
}
/** What the manager prefers when the schedule misses people (2.5). */
export type ShortfallPreference = "overtime" | "hire" | "fewer";
/**
 * Answers that tune the coverage advice (management only; never in team
 * reports or snapshots).
 */
export interface StaffingPolicy {
  whenShort: ShortfallPreference;
  /** Overtime hours per person per week the manager accepts (1–20). */
  maxWeeklyOvertimeHours: number;
  /** Accepts a part-time person who works on the others' rest days. */
  partTimeOk: boolean;
  updatedAt: string;
}
/** A person's own usual hours from a Monday on; null = back to the unit's. */
export interface StandingShift {
  employeeId: string;
  effectiveFrom: string;
  shift: Shift | null;
}
/** Planned overtime every week, agreed with the person (2.12). */
export interface RoutineOvertime {
  /** Minutes per day (5 to 120: CLT, art. 59, allows up to 2 h a day). */
  minutes: number;
  /** Weekdays it applies to (0 = Monday … 6 = Sunday), when the person works. */
  weekdays: number[];
  /** Stays after the end, or comes before the start. */
  at: "end" | "start";
}
/**
 * A person's fixed routine from a Monday on (2.12): own lunch time and
 * planned overtime. Dated and append-only like the standing shifts; the latest
 * row on or before a date is the routine of that date, and a row without
 * lunch and overtime brings the person back to the usual hours.
 */
export interface PersonRoutine {
  employeeId: string;
  effectiveFrom: string;
  /** Own lunch: start time and length. Absent: the break of the hours. */
  lunch?: { start: string; minutes: number };
  overtime?: RoutineOvertime;
}
/**
 * Collective agreement (convenção ou acordo coletivo) of the team, as the
 * manager informs it (2.12). Since EC 141/2026, working six days a week needs
 * one; the app only reads this answer, it never checks the agreement.
 */
export interface LaborAgreement {
  sixDays: boolean;
  updatedAt: string;
}
/**
 * Standing answer for the dates of the holiday calendar (2.15): what happens
 * on every date nobody decided one by one, this year and the next ones. A
 * decision on a single date (`AppData.holidays`) always wins over it.
 */
export interface HolidayPolicy {
  /** Holidays (national, state and municipal). */
  mode: "open" | "closed";
  /** Optional days of the public service: ordinary days for a company. */
  optional: "open" | "closed";
  /** Names in the calendar with the opposite decision ("Natal"). */
  except?: string[];
  updatedAt: string;
}
export interface AppSettings {
  standingShifts?: StandingShift[];
  /** Own lunch time and planned overtime per person (2.12). */
  personRoutines?: PersonRoutine[];
  /** Collective agreement that allows six work days a week (2.12). */
  laborAgreement?: LaborAgreement;
  experienceLevel?: "essential" | "guided" | "complete";
  /** Net hours per day after which planned hours count as overtime. */
  dailyHoursLimit?: number;
  /**
   * Businesses open on Sunday: each person gets a Sunday without work at least
   * once every N weeks (2, 3 or 7); 0 turns the follow-up off. Absent = 3.
   */
  sundayRestWeeks?: number;
  /**
   * How busy each weekday, part of the month and month usually is, as the
   * manager described it (management only; never in team reports).
   */
  demandProfile?: DemandProfile;
  /** How the manager wants missing people handled (2.5, optional). */
  staffingPolicy?: StaffingPolicy;
  /** Type of business (segments.ts): starting pattern for the movement. */
  businessSegment?: string;
  costs?: CostSettings;
  showInsights?: boolean;
  planning?: PlanningSettings;
  planningEffectiveFrom?: string;
  availabilityVersions?: {
    effectiveFrom: string;
    preferences: { employeeId: string; unavailableDays: number[] }[];
  }[];
  companyName: string;
  timezone: "America/Bahia";
  compensationWindowWeeks: number;
  contractWeeklyHours?: number;
  nameStyle: "full" | "first";
  publicNote: string;
  demo: boolean;
  setupCompletedAt?: string;
  holidayScope?: HolidayScope;
  /** What happens on the holidays, decided once (2.15). Absent: one by one. */
  holidayPolicy?: HolidayPolicy;
}
export interface AppData {
  /** 1: up to 2.0 · 2: per-day hours, rest rhythms, one-off hours and costs. */
  schemaVersion: 1 | 2;
  revision: number;
  employees: Employee[];
  modelVersions: ModelVersion[];
  events: AdjustmentEvent[];
  holidays: Holiday[];
  dismissedHolidays: string[];
  publications: Publication[];
  revisions: string[];
  overrides: CoverageOverride[];
  audit: AuditEvent[];
  settings: AppSettings;
}
export interface SwapInput {
  monday: string;
  employeeA: string;
  employeeB: string;
  reason?: string;
}
export interface AssignmentChange {
  monday: string;
  employeeId: string;
  before: RestDay;
  after: RestDay;
  beforeMinutes: number;
  afterMinutes: number;
  /** Human-readable turn summary before/after when turns changed (2.15). */
  beforeTurn?: string;
  afterTurn?: string;
}
export interface SwapPreview {
  input: SwapInput;
  before: Week;
  after: Week;
  changes: AssignmentChange[];
  compensation: SwapStep[];
  equity: "balanced" | "pending";
  issues: Issue[];
  blocked: boolean;
  source: PreviewSource;
}
export interface SwapOptions {
  compensate: boolean;
  acceptPending: boolean;
  overrideReason?: string;
}
export interface AbsenceInput {
  employeeId: string;
  start: string;
  end: string;
  category: AbsenceEvent["category"];
  privateNote?: string;
}
export interface AbsencePreview {
  input: AbsenceInput;
  before: Week[];
  after: Week[];
  issues: Issue[];
  blocked: boolean;
  source: PreviewSource;
}
/** The data and input a preview was computed from (see samePreviewSource). */
export interface PreviewSource {
  readonly data: AppData;
  readonly input: string;
  readonly shape: string;
}
export interface RuleChange {
  mode: Model;
  effectiveFrom: string;
  anchorMonday?: string;
  weekdayShift?: Shift;
  saturdayShift?: Shift;
  /** Seven shifts, Monday … Sunday. Takes precedence over weekday/saturday. */
  dayShifts?: Shift[];
  coverage?: number[];
  weeklyPattern?: WeeklyPattern;
  /** Weekly regimes: open days, work days and rest rhythm. */
  restPlan?: RestPlan;
  /** Composed schedule (2.15): the answers and the turns they give. */
  brief?: TeamBrief;
  turns?: ScheduleTurn[];
  /** Team weekly contract hours for this version (2.15). */
  contractWeeklyHours?: number | null;
}
