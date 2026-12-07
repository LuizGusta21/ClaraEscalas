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
  minimum: number;
  issues: Issue[];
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
export interface AppSettings {
  standingShifts?: StandingShift[];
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
}
