import { positiveModulo } from "./dates";
import { MinCostFlow, type FlowEdge } from "./minCostFlow";
import type { RestPlan, RestRhythm, WeekRestInfo } from "./types";

/**
 * Rest arrangement for weekly regimes (5×2, 4×3, 6×1, custom).
 *
 * A plan stores one weekly rest bitmask per rotation position ("slot"). Every
 * week each person gets exactly one slot, so for fixed and rotating plans the
 * number of people resting on each weekday is identical in every week: only who
 * rests changes. Results depend only on the plan, the position and the number of
 * weeks since the anchor Monday, which keeps generation deterministic and
 * idempotent. This module never reads the clock.
 */
export const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export const ROTATING_PERIODS = [1, 2, 4] as const;
export const HYBRID_PERIODS = [2, 3, 4] as const;

export const maskOf = (days: readonly number[]): number =>
  days.reduce((mask, day) => mask | (1 << day), 0);
export const daysOfMask = (mask: number): number[] =>
  ALL_WEEKDAYS.filter((day) => (mask & (1 << day)) !== 0);
export const closedMaskOf = (openDays: readonly number[]): number =>
  maskOf(ALL_WEEKDAYS.filter((day) => !openDays.includes(day)));
export const restOnOpenDays = (plan: Pick<RestPlan, "openDays" | "workDays">) =>
  plan.openDays.length - plan.workDays;

/** Longest cycle a composed plan may store, in arrangements. */
export const MAX_PLAN_BLOCKS = 30;

function allowedPeriods(rhythm: RestRhythm): readonly number[] {
  return rhythm === "rotating"
    ? ROTATING_PERIODS
    : rhythm === "hybrid"
      ? HYBRID_PERIODS
      : [1];
}

/** Validates and normalizes a plan for a team of `count` positions. */
export function validateRestPlan(plan: RestPlan, count: number): RestPlan {
  if (!plan || typeof plan !== "object")
    throw new Error("Configure os dias de funcionamento e as folgas.");
  const rawDays = Array.isArray(plan.openDays) ? plan.openDays : [];
  const openDays = [...new Set(rawDays)].sort((a, b) => a - b);
  if (
    rawDays.length < 1 ||
    rawDays.length > 7 ||
    openDays.length !== rawDays.length ||
    openDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
  )
    throw new Error(
      "Escolha de 1 a 7 dias de funcionamento, sem repetir dias.",
    );
  if (
    !Number.isInteger(plan.workDays) ||
    plan.workDays < 1 ||
    plan.workDays > 6
  )
    throw new Error(
      "Cada pessoa precisa trabalhar de 1 a 6 dias por semana e folgar pelo menos um.",
    );
  if (plan.workDays > openDays.length)
    throw new Error(
      `Cada pessoa trabalharia ${plan.workDays} dias, mas a empresa abre ${openDays.length}. Abra mais dias ou reduza os dias de trabalho.`,
    );
  if (!["fixed", "rotating", "hybrid"].includes(plan.rhythm))
    throw new Error("Escolha como as folgas funcionam.");
  if (!allowedPeriods(plan.rhythm).includes(plan.everyWeeks))
    throw new Error(
      plan.rhythm === "rotating"
        ? "As folgas podem girar a cada 1, 2 ou 4 semanas."
        : plan.rhythm === "hybrid"
          ? "O fim de semana livre pode voltar a cada 2, 3 ou 4 semanas."
          : "Folgas fixas não mudam de semana para semana.",
    );
  if (!Array.isArray(plan.slots) || plan.slots.length !== count)
    throw new Error("Confira as folgas de cada pessoa da equipe.");
  const closed = closedMaskOf(openDays);
  if (plan.table !== undefined || plan.turnTable !== undefined)
    return validateComposedPlan({ ...plan, openDays }, count);
  const rest = openDays.length - plan.workDays;
  let weekendDays: number[] | undefined;
  if (plan.rhythm === "hybrid") {
    const raw = Array.isArray(plan.weekendDays) ? plan.weekendDays : [];
    weekendDays = [...new Set(raw)].sort((a, b) => a - b);
    if (
      !weekendDays.length ||
      weekendDays.length !== raw.length ||
      weekendDays.some((day) => day !== 5 && day !== 6)
    )
      throw new Error(
        "Escolha o domingo, ou o sábado e o domingo, para o revezamento do fim de semana.",
      );
    if (weekendDays.some((day) => !openDays.includes(day)))
      throw new Error(
        "O fim de semana do revezamento precisa estar entre os dias de funcionamento.",
      );
    if (rest < 1)
      throw new Error(
        "A folga fixa precisa de pelo menos um dia de descanso em dia de funcionamento.",
      );
    if (openDays.filter((day) => !weekendDays!.includes(day)).length < rest)
      throw new Error(
        "Não há dias úteis suficientes para as folgas fixas. Abra mais dias ou mude o regime.",
      );
  }
  const weekendMask = maskOf(weekendDays ?? []);
  for (const slot of plan.slots) {
    if (!Number.isInteger(slot) || slot < 0 || slot > 127)
      throw new Error("Folga inválida na escala.");
    if ((slot & closed) !== closed)
      throw new Error("Os dias fechados são folga para toda a equipe.");
    if (daysOfMask(slot & ~closed).length !== rest)
      throw new Error(
        rest === 1
          ? "Cada pessoa precisa de exatamente 1 folga nos dias de funcionamento."
          : `Cada pessoa precisa de exatamente ${rest} folgas nos dias de funcionamento.`,
      );
    if (slot & weekendMask)
      throw new Error(
        "Na folga híbrida, a folga fixa fica em dia útil; o fim de semana entra no revezamento.",
      );
  }
  if (plan.turnSlots !== undefined) {
    const turns = plan.turnSlots;
    const valid =
      plan.rhythm === "hybrid" &&
      Array.isArray(turns) &&
      turns.length === count &&
      turns.every((mask, position) => {
        const slot = plan.slots[position];
        const extra = slot | weekendMask;
        const required = closed | weekendMask;
        const size = daysOfMask(mask).length;
        return (
          Number.isInteger(mask) &&
          (mask & required) === required &&
          (mask & ~extra) === 0 &&
          (size === daysOfMask(slot).length ||
            size === daysOfMask(extra).length)
        );
      });
    if (!valid)
      throw new Error(
        "Confira as folgas da semana do fim de semana livre na escala.",
      );
  }
  return {
    openDays,
    workDays: plan.workDays,
    rhythm: plan.rhythm,
    everyWeeks: plan.everyWeeks,
    slots: [...plan.slots],
    ...(weekendDays ? { weekendDays } : {}),
    ...(plan.turnSlots ? { turnSlots: [...plan.turnSlots] } : {}),
  };
}

/**
 * A plan composed from the need of each day (2.15): every week of the cycle is
 * written down, so a person may work fewer days than the regime. What has to
 * hold: closed days are rest, everyone rests at least one day a week and
 * `slots` repeats the first arrangement for the readers of one week.
 */
function validateComposedPlan(plan: RestPlan, count: number): RestPlan {
  const closed = closedMaskOf(plan.openDays);
  const { table, turnTable } = plan;
  const shaped = (rows: unknown, most: number): rows is number[][] =>
    Array.isArray(rows) &&
    rows.length >= 1 &&
    rows.length <= MAX_PLAN_BLOCKS &&
    rows.every(
      (row) =>
        Array.isArray(row) &&
        row.length === count &&
        row.every(
          (value) => Number.isInteger(value) && value >= 0 && value <= most,
        ),
    );
  if (!shaped(table, 127))
    throw new Error("Confira as folgas de cada pessoa em cada semana.");
  if (table.some((row) => row.some((mask) => (mask & closed) !== closed)))
    throw new Error("Os dias fechados são folga para toda a equipe.");
  if (table.some((row) => row.some((mask) => mask === 0)))
    throw new Error("Cada pessoa precisa folgar pelo menos um dia por semana.");
  if (plan.slots.some((mask, position) => mask !== table[0][position]))
    throw new Error("Confira as folgas da primeira semana da escala.");
  if (
    turnTable !== undefined &&
    (!shaped(turnTable, 2 ** 14 - 1) || turnTable.length !== table.length)
  )
    throw new Error("Confira o turno de cada pessoa em cada semana.");
  let weekendDays: number[] | undefined;
  if (plan.rhythm === "hybrid") {
    const raw = Array.isArray(plan.weekendDays) ? plan.weekendDays : [];
    weekendDays = [...new Set(raw)].sort((a, b) => a - b);
    if (
      !weekendDays.length ||
      weekendDays.some(
        (day) => (day !== 5 && day !== 6) || !plan.openDays.includes(day),
      )
    )
      throw new Error(
        "O fim de semana do revezamento precisa estar entre os dias de funcionamento.",
      );
  }
  return {
    openDays: [...plan.openDays],
    workDays: plan.workDays,
    rhythm: plan.rhythm,
    everyWeeks: plan.everyWeeks,
    slots: [...plan.slots],
    ...(weekendDays ? { weekendDays } : {}),
    table: table.map((row) => [...row]),
    ...(turnTable ? { turnTable: turnTable.map((row) => [...row]) } : {}),
  };
}

/** Arrangement of a composed plan in force `weekIndex` weeks after the anchor. */
const composedBlock = (
  plan: Pick<RestPlan, "rhythm" | "everyWeeks">,
  blocks: number,
  weekIndex: number,
): number =>
  positiveModulo(
    plan.rhythm === "rotating"
      ? Math.floor(weekIndex / plan.everyWeeks)
      : weekIndex,
    blocks,
  );

/** Turns of a position in a week (two bits per weekday); undefined with one turn. */
export function planTurnCode(
  plan: RestPlan,
  position: number,
  weekIndex: number,
): number | undefined {
  if (!plan.turnTable) return undefined;
  const row =
    plan.turnTable[composedBlock(plan, plan.turnTable.length, weekIndex)];
  return row[positiveModulo(position, row.length)];
}

/** True when the hybrid weekend turn belongs to this position in this week. */
export function hybridTurn(
  plan: Pick<RestPlan, "everyWeeks">,
  position: number,
  weekIndex: number,
): boolean {
  return positiveModulo(weekIndex - position, plan.everyWeeks) === 0;
}

/**
 * What the rest of one position should respect: days the person cannot work
 * (a rest there costs no coverage), days they would rather rest and, when a
 * plan is rebuilt, the rest days they have today (kept unless a minimum needs
 * the change).
 */
export interface RestAvoid {
  unavailableDays: readonly number[];
  preferredOffDays: readonly number[];
  keepRestDays?: readonly number[];
}

export interface KeptLoadRow {
  position: number;
  swapped: boolean;
  /** Weekdays worked on the turn that were rest days before. */
  gainedDays: number[];
  /** Why the extra rest stays: runs over six, or only unavailable days left. */
  reason?: "run" | "unavailable" | "no-weekday-rest";
}

function combinations(days: readonly number[], size: number): number[][] {
  if (size === 0) return [[]];
  return days.flatMap((day, index) =>
    combinations(days.slice(index + 1), size - 1).map((rest) => [day, ...rest]),
  );
}

/** Longest run of work days of one position: a turn week among regular ones. */
function turnRun(slot: number, turn: number, everyWeeks: number): number {
  const cycle = [turn, ...Array<number>(everyWeeks - 1).fill(slot)];
  let run = 0;
  let longest = 0;
  for (const mask of [...cycle, ...cycle, ...cycle])
    for (let day = 0; day < 7; day++) {
      run = mask & (1 << day) ? 0 : run + 1;
      longest = Math.max(longest, run);
    }
  return longest;
}

function swapTurn(
  plan: RestPlan,
  slot: number,
  avoid?: RestAvoid,
): { mask: number; gainedDays: number[]; reason?: "run" | "unavailable" | "no-weekday-rest" } {
  const weekend = maskOf(plan.weekendDays ?? []);
  const extra = slot | weekend;
  const weekdayRests = daysOfMask(
    slot & ~closedMaskOf(plan.openDays) & ~weekend,
  );
  const size = (plan.weekendDays ?? []).length;
  const fits =
    weekdayRests.length < size
      ? []
      : combinations(weekdayRests, size)
          .map((gainedDays) => {
            const mask = extra & ~maskOf(gainedDays);
            return {
              mask,
              gainedDays,
              run: turnRun(slot, mask, plan.everyWeeks),
            };
          })
          .filter((option) => option.run <= 6);
  const allowed = fits.filter(
    (option) =>
      !option.gainedDays.some((day) => avoid?.unavailableDays.includes(day)),
  );
  const disliked = (days: number[]) =>
    days.filter((day) => avoid?.preferredOffDays.includes(day)).length;
  const kept = (mask: number) => daysOfMask(mask & ~weekend).join("");
  const best = allowed.sort(
    (a, b) =>
      disliked(a.gainedDays) - disliked(b.gainedDays) ||
      a.run - b.run ||
      kept(a.mask).localeCompare(kept(b.mask)),
  )[0];
  return best
    ? { mask: best.mask, gainedDays: best.gainedDays }
    : {
        mask: extra,
        gainedDays: [],
        reason: fits.length
          ? "unavailable"
          : weekdayRests.length < size
            ? "no-weekday-rest"
            : "run",
      };
}

/** What "keep full load" does for each position of a hybrid plan. */
export function keptLoadReport(
  plan: RestPlan,
  avoid: readonly (RestAvoid | undefined)[] = [],
): KeptLoadRow[] {
  if (plan.rhythm !== "hybrid" || plan.table) return [];
  return plan.slots.map((slot, position) => {
    const { gainedDays, reason } = swapTurn(plan, slot, avoid[position]);
    return {
      position,
      swapped: !reason,
      gainedDays,
      ...(reason ? { reason } : {}),
    };
  });
}

/**
 * The plan with "keep full load" on: on the weekend turn the same number of
 * weekday rests becomes work, only while runs stay within six days.
 */
export function withKeptLoad(
  plan: RestPlan,
  avoid: readonly (RestAvoid | undefined)[] = [],
): RestPlan {
  const base: RestPlan = { ...plan };
  delete base.turnSlots;
  if (plan.rhythm !== "hybrid" || plan.table) return base;
  return {
    ...base,
    turnSlots: plan.slots.map(
      (slot, position) => swapTurn(plan, slot, avoid[position]).mask,
    ),
  };
}

/** People per weekday who work in this week thanks to "keep full load". */
export function weekdayGains(plan: RestPlan, weekIndex: number): number[] {
  const gains = Array<number>(7).fill(0);
  if (plan.rhythm !== "hybrid" || !plan.turnSlots || plan.table) return gains;
  plan.slots.forEach((slot, position) => {
    if (!hybridTurn(plan, position, weekIndex)) return;
    const extra = slot | maskOf(plan.weekendDays ?? []);
    for (const day of daysOfMask(extra & ~plan.turnSlots![position]))
      gains[day]++;
  });
  return gains;
}

/**
 * On the weekend turn the person keeps the fixed weekday rest and also rests on
 * the weekend day(s). Replacing the weekday rest by the weekend would chain the
 * previous week's work days with the next ones (up to 12 days in 6×1); keeping
 * both limits any run of work days to six.
 */
function hybridTurnMask(plan: RestPlan, base: number): number {
  return base | maskOf(plan.weekendDays ?? []);
}

const firstRest = (mask: number) => Math.min(...daysOfMask(mask));
const lastRest = (mask: number) => Math.max(...daysOfMask(mask));
/** Longest run of work days when a week resting on `a` is followed by one resting on `b`. */
export function transitionRun(a: number, b: number): number {
  return 6 - lastRest(a) + firstRest(b);
}

/**
 * Rotation order for the slots. People move to the next slot at each turn, so
 * every consecutive pair must keep runs of work days within six: the next rest
 * may start at most where the previous one ended. A bounded, deterministic
 * search finds such a cycle; when none exists (for example 6×1 rotating with all
 * seven days open), the order with the shortest worst run is kept and the week
 * alerts still show the long run.
 */
export function orderForRotation(slots: readonly number[]): number[] {
  const count = slots.length;
  if (count <= 1 || slots.some((mask) => mask === 0)) return [...slots];
  const indexes = slots
    .map((_, index) => index)
    .sort(
      (a, b) =>
        firstRest(slots[b]) - firstRest(slots[a]) ||
        lastRest(slots[b]) - lastRest(slots[a]) ||
        a - b,
    );
  const order = [indexes[0]];
  const used = new Set(order);
  let steps = 0;
  const search = (): boolean => {
    if (order.length === count)
      return transitionRun(slots[order[count - 1]], slots[order[0]]) <= 6;
    if (++steps > 20_000) return false;
    const previous = slots[order[order.length - 1]];
    for (const index of indexes) {
      if (used.has(index) || transitionRun(previous, slots[index]) > 6)
        continue;
      used.add(index);
      order.push(index);
      if (search()) return true;
      order.pop();
      used.delete(index);
    }
    return false;
  };
  if (search()) return order.map((index) => slots[index]);
  const worst = (sequence: number[]) =>
    Math.max(
      ...sequence.map((mask, index) =>
        transitionRun(mask, sequence[(index + 1) % sequence.length]),
      ),
    );
  const ascending = [...indexes].reverse().map((index) => slots[index]);
  const descending = indexes.map((index) => slots[index]);
  return worst(ascending) <= worst(descending) ? ascending : descending;
}

/** Longest run of consecutive work days any person gets over a full cycle. */
export function planLongestRun(plan: RestPlan): number {
  const weeks = planCycleLength(plan) + 1;
  let longest = 0;
  for (let position = 0; position < plan.slots.length; position++) {
    let run = 0;
    for (let week = 0; week < weeks; week++) {
      const mask = planRestMask(plan, position, week);
      for (let day = 0; day < 7; day++) {
        run = mask & (1 << day) ? 0 : run + 1;
        longest = Math.max(longest, run);
      }
    }
  }
  return longest;
}

/** Rest bitmask of a position in the week `weekIndex` weeks after the anchor. */
export function planRestMask(
  plan: RestPlan,
  position: number,
  weekIndex: number,
): number {
  const count = plan.slots.length;
  if (plan.table)
    return plan.table[composedBlock(plan, plan.table.length, weekIndex)][
      positiveModulo(position, count)
    ];
  if (plan.rhythm === "rotating") {
    const block = Math.floor(weekIndex / plan.everyWeeks);
    return plan.slots[positiveModulo(position + block, count)];
  }
  const slot = positiveModulo(position, count);
  const base = plan.slots[slot];
  return plan.rhythm === "hybrid" && hybridTurn(plan, position, weekIndex)
    ? (plan.turnSlots?.[slot] ?? hybridTurnMask(plan, base))
    : base;
}

export function planCycleLength(plan: RestPlan): number {
  if (plan.table)
    return plan.table.length * (plan.rhythm === "rotating" ? plan.everyWeeks : 1);
  return plan.rhythm === "rotating"
    ? plan.slots.length * plan.everyWeeks
    : plan.rhythm === "hybrid"
      ? plan.everyWeeks
      : 1;
}

export function restInfoOf(plan: RestPlan): WeekRestInfo {
  return {
    rhythm: plan.rhythm,
    everyWeeks: plan.everyWeeks,
    openDays: [...plan.openDays],
    workDays: plan.workDays,
    ...(plan.weekendDays ? { weekendDays: [...plan.weekendDays] } : {}),
    cycleLength: planCycleLength(plan),
    ...(plan.table ? { composed: true } : {}),
  };
}

/** Minimum people working on each weekday across the whole cycle. */
export function planCoverage(plan: RestPlan): number[] {
  const count = plan.slots.length;
  const weeks = plan.table
    ? planCycleLength(plan)
    : plan.rhythm === "hybrid"
      ? plan.everyWeeks
      : 1;
  return ALL_WEEKDAYS.map((day) => {
    if (!plan.openDays.includes(day)) return 0;
    let minimum = Infinity;
    for (let week = 0; week < weeks; week++) {
      let working = 0;
      for (let position = 0; position < count; position++)
        if ((planRestMask(plan, position, week) & (1 << day)) === 0) working++;
      minimum = Math.min(minimum, working);
    }
    return Math.max(1, minimum);
  });
}

/**
 * How many people should rest on each candidate day: `count × rest` rests are
 * placed one at a time on the day with the most room above its minimum. Ties go
 * to the calmer day when a `priority` is given (weekday demand level, lower =
 * calmer), then to the day with fewer rests, then to the earliest day. When
 * minimums cannot all be met, the shortfall is spread instead of concentrated
 * on one day, starting with the calmest days. Placing each rest where the room
 * is largest minimizes the total shortfall, max(0, Σ minimums − count × work
 * days) plus what no day can hold, and keeps the worst day as high as possible.
 */
export function restQuotas(
  candidateDays: readonly number[],
  rest: number,
  count: number,
  minimums: readonly number[] = [],
  priority: readonly number[] = [],
): Map<number, number> {
  const quota = new Map(candidateDays.map((day) => [day, 0]));
  const capacity = (day: number) =>
    count - Math.min(count, Math.max(0, minimums[day] ?? 0));
  for (let placed = 0; placed < count * rest; placed++) {
    let best = -1;
    for (const day of candidateDays) {
      const used = quota.get(day)!;
      if (used >= count) continue;
      if (best < 0) {
        best = day;
        continue;
      }
      const room = capacity(day) - used,
        bestRoom = capacity(best) - quota.get(best)!;
      const calm = priority[day] ?? 0,
        bestCalm = priority[best] ?? 0;
      if (
        room > bestRoom ||
        (room === bestRoom &&
          (calm < bestCalm || (calm === bestCalm && used < quota.get(best)!)))
      )
        best = day;
    }
    if (best < 0)
      throw new Error("Não há dias suficientes para distribuir as folgas.");
    quota.set(best, quota.get(best)! + 1);
  }
  return quota;
}

/**
 * Ryser's greedy construction for interchangeable people: each takes the
 * `rest` days with the most rests still to place (`left`, consumed). It
 * always completes when no quota exceeds the number of people. Ties follow a
 * pointer that walks around the week, so equal quotas produce consecutive rest
 * days that drift gradually from one person to the next.
 */
function ryserRows(
  days: readonly number[],
  rest: number,
  people: number,
  left: Map<number, number>,
): number[][] {
  const rows: number[][] = [];
  let pointer = 0;
  for (let person = 0; person < people; person++) {
    const chosen = days
      .map((day, index) => ({
        day,
        left: left.get(day)!,
        distance: positiveModulo(index - pointer, days.length),
      }))
      .filter((entry) => entry.left > 0)
      .sort((a, b) => b.left - a.left || a.distance - b.distance)
      .slice(0, rest);
    if (chosen.length < rest)
      throw new Error("Não foi possível distribuir as folgas.");
    for (const entry of chosen) left.set(entry.day, left.get(entry.day)! - 1);
    rows.push(chosen.map((entry) => entry.day).sort((a, b) => a - b));
    pointer = positiveModulo(
      pointer + Math.max(...chosen.map((entry) => entry.distance)) + 1,
      days.length,
    );
  }
  return rows;
}

/** The days of `days` a position should treat in a special way. */
const onDays = (values: readonly number[] | undefined, days: readonly number[]) =>
  (values ?? []).filter((day) => days.includes(day));

/** True when some position has unavailable, preferred or current rest days to respect. */
function hasSpecialPositions(
  days: readonly number[],
  count: number,
  avoid: readonly (RestAvoid | undefined)[],
): boolean {
  for (let position = 0; position < count; position++) {
    const row = avoid[position];
    if (
      row &&
      (onDays(row.unavailableDays, days).length ||
        onDays(row.preferredOffDays, days).length ||
        onDays(row.keepRestDays, days).length)
    )
      return true;
  }
  return false;
}

// Cost tiers of the aligned distribution, compared in this order: a person
// missing below a minimum, a rest left on a day the person could work while
// a day they cannot work is not a rest, a rest day that changes, a rest off a
// preferred day; then (tie-break) how full each day gets and the calmer,
// earlier day. Each tier is worth more than all the tiers below it together
// (at most a few hundred rests), and every sum stays an exact integer.
const SHORT_UNIT = 2 ** 28;
const ALIGN_UNIT = 2 ** 19;
const KEEP_UNIT = 2 ** 10;
const PREFERENCE_UNIT = 1;
const ROOM_UNIT = 2 ** 12;

/**
 * Rests placed position by position (CLARA 2.14), for fixed and hybrid plans
 * when someone has days to respect. A rest on a day the person cannot work
 * costs no coverage (they are off anyway); any other rest takes room from its
 * day. A min-cost flow places every rest at once, in this order of
 * importance:
 *
 * 1. the fewest people missing below the minimums (never worse than the plain
 *    distribution, which counts whoever cannot work as holding a place);
 * 2. the rests on the days the person cannot work, as far as they go: so the
 *    person works the contracted days (a rest moved there never costs
 *    coverage, it gives a work day back somewhere else);
 * 3. the fewest rest days that change from `keepRestDays` (the other rests
 *    move only when a minimum needs it);
 * 4. the most rests on preferred days;
 * 5. the room left spread evenly, calmer days (`priority`) and then earlier
 *    days taking rests first, as restQuotas does.
 *
 * People without anything to respect are interchangeable: they share one node
 * and get their rows from Ryser's construction.
 */
function alignedRows(
  days: readonly number[],
  rest: number,
  count: number,
  minimums: readonly number[],
  kept: readonly (number[] | null)[],
  priority: readonly number[],
  avoid: readonly (RestAvoid | undefined)[],
): number[][] {
  const unavailable = Array.from({ length: count }, (_, position) =>
    onDays(avoid[position]?.unavailableDays, days),
  );
  const keep = Array.from({ length: count }, (_, position) =>
    onDays(avoid[position]?.keepRestDays, days),
  );
  const preferred = Array.from({ length: count }, (_, position) =>
    onDays(avoid[position]?.preferredOffDays, days),
  );
  const free = kept.flatMap((row, position) => (row ? [] : [position]));
  const special = free.filter(
    (position) =>
      unavailable[position].length ||
      keep[position].length ||
      preferred[position].length,
  );
  const pool = free.filter((position) => !special.includes(position));
  // People who can work each day once agreed rests are in place; every rest a
  // free person takes on a day they could work removes one of them.
  const room = days.map((day) => {
    let available = 0;
    for (let position = 0; position < count; position++)
      if (!unavailable[position].includes(day) && !kept[position]?.includes(day))
        available++;
    return available - Math.max(0, minimums[day] ?? 0);
  });
  const rank = new Map(
    [...days]
      .sort((a, b) => (priority[a] ?? 0) - (priority[b] ?? 0) || a - b)
      .map((day, index) => [day, index]),
  );
  const source = 0;
  const poolNode = 1;
  const specialNode = (index: number) => 2 + index;
  const dayNode = (index: number) => 2 + special.length + index;
  const sink = 2 + special.length + days.length;
  const flow = new MinCostFlow(sink + 1);
  const poolEdges: FlowEdge[] = [];
  if (pool.length) {
    flow.add(source, poolNode, pool.length * rest, 0);
    days.forEach((_, index) =>
      poolEdges.push(flow.add(poolNode, dayNode(index), pool.length, 0)),
    );
  }
  const choices = special.map((position, index) => {
    flow.add(source, specialNode(index), rest, 0);
    return days.map((day, dayIndex) => {
      const blocked = unavailable[position].includes(day);
      const cost =
        (unavailable[position].length && !blocked ? ALIGN_UNIT : 0) +
        (keep[position].length && !keep[position].includes(day) ? KEEP_UNIT : 0) +
        (preferred[position].length && !preferred[position].includes(day)
          ? PREFERENCE_UNIT
          : 0);
      return {
        day,
        edge: blocked
          ? flow.add(specialNode(index), sink, 1, cost, rank.get(day)!)
          : flow.add(specialNode(index), dayNode(dayIndex), 1, cost),
      };
    });
  });
  days.forEach((day, index) => {
    // The k-th rest of the day: a person missing once the room is used up;
    // each one costs more than the last, so rests and gaps spread evenly.
    for (let k = 1; k <= free.length; k++) {
      const level = Math.min(191, Math.max(0, k - 1 - room[index] + 64)) + 1;
      flow.add(
        dayNode(index),
        sink,
        1,
        k > room[index] ? SHORT_UNIT : 0,
        level * ROOM_UNIT + rank.get(day)!,
      );
    }
  });
  if (flow.run(source, sink) !== free.length * rest)
    throw new Error("Não foi possível distribuir as folgas.");
  const left = new Map(
    days.map((day, index) => [
      day,
      pool.length ? pool.length - poolEdges[index].cap : 0,
    ]),
  );
  const poolRows = ryserRows(days, rest, pool.length, left);
  const rows: number[][] = kept.map((row) => (row ? [...row] : []));
  special.forEach((position, index) => {
    rows[position] = choices[index]
      .filter((choice) => choice.edge.cap === 0)
      .map((choice) => choice.day);
  });
  pool.forEach((position, index) => {
    rows[position] = poolRows[index];
  });
  return rows;
}

/**
 * Rests per position. Without anything to respect, restQuotas sets how many
 * people rest each day and Ryser's construction (ryserRows) gives the rows.
 * `fixed` keeps agreed rest days of specific people and fills the others;
 * `priority` sends rests (and any shortfall) to calmer days first. `avoid`
 * (fixed and hybrid plans) switches to the aligned distribution when someone
 * has unavailable, preferred or current rest days: see alignedRows. There the
 * minimums are the real ones; whoever cannot work a day is counted per person.
 */
export function distributeRest(
  candidateDays: readonly number[],
  rest: number,
  count: number,
  minimums: readonly number[] = [],
  fixed: readonly (readonly number[] | null | undefined)[] = [],
  priority: readonly number[] = [],
  avoid: readonly (RestAvoid | undefined)[] = [],
): number[][] {
  if (rest === 0) return Array.from({ length: count }, () => []);
  const days = [...candidateDays].sort((a, b) => a - b);
  if (days.length < rest)
    throw new Error("Não há dias suficientes para distribuir as folgas.");
  const kept = Array.from({ length: count }, (_, position) => {
    const agreed = fixed[position];
    return agreed &&
      agreed.length === rest &&
      agreed.every((d) => days.includes(d))
      ? [...agreed].sort((a, b) => a - b)
      : null;
  });
  if (hasSpecialPositions(days, count, avoid))
    return alignedRows(days, rest, count, minimums, kept, priority, avoid);
  const free = kept.filter((row) => !row).length;
  // Quotas for the remaining people, after discounting agreed rests.
  const used = new Map(days.map((day) => [day, 0]));
  for (const row of kept)
    for (const day of row ?? []) used.set(day, used.get(day)! + 1);
  const adjusted = Array.from(
    { length: 7 },
    (_, day) => (minimums[day] ?? 0) - (count - free) + (used.get(day) ?? 0),
  );
  const remaining = restQuotas(days, rest, free, adjusted, priority);
  const freeRows = ryserRows(days, rest, free, remaining);
  let next = 0;
  return kept.map((row) => row ?? freeRows[next++]);
}

export interface RestPlanDraft {
  openDays: number[];
  workDays: number;
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays?: number[];
  /** hybrid: swap weekday rests on the weekend turn instead of adding rest. */
  keepLoad?: boolean;
}

/** The way of resting a rule keeps when its work days change. */
export interface CoverageRestRule {
  rhythm: RestRhythm;
  everyWeeks: number;
  weekendDays?: number[];
  /** hybrid: "Manter carga cheia". */
  keepLoad?: boolean;
}

/**
 * The rest plan a rule change builds for `workDays` work days: the same
 * rhythm, the hybrid only while it stays valid (one fixed rest at least, with
 * room outside the weekend); otherwise rotating stays rotating and the rest
 * becomes fixed. No rest on open days at all is a fixed plan. It lives here,
 * not in the coverage advice, so the week's diagnosis (opening bundle) does
 * not load the whole advice (CLARA 2.14).
 */
export function ruleDraft(
  rule: CoverageRestRule | undefined,
  openDays: readonly number[],
  workDays: number,
): RestPlanDraft {
  const days = [...new Set(openDays)].sort((a, b) => a - b);
  const restLeft = days.length - workDays;
  const fixed: RestPlanDraft = {
    openDays: days,
    workDays,
    rhythm: "fixed",
    everyWeeks: 1,
  };
  if (restLeft <= 0 || !rule) return fixed;
  const weekend = rule.weekendDays ?? [6];
  if (
    rule.rhythm === "hybrid" &&
    days.filter((day) => !weekend.includes(day)).length >= restLeft
  )
    return {
      openDays: days,
      workDays,
      rhythm: "hybrid",
      everyWeeks: rule.everyWeeks,
      weekendDays: [...weekend],
      ...(rule.keepLoad ? { keepLoad: true } : {}),
    };
  return rule.rhythm === "rotating"
    ? {
        openDays: days,
        workDays,
        rhythm: "rotating",
        everyWeeks: rule.everyWeeks,
      }
    : fixed;
}

/** People of the first `count` positions who cannot work each weekday. */
export function blockedPerDay(
  avoid: readonly (RestAvoid | undefined)[],
  count: number,
  openDays: readonly number[],
): number[] {
  return ALL_WEEKDAYS.map((day) => {
    if (!openDays.includes(day)) return 0;
    let blocked = 0;
    for (let position = 0; position < count; position++)
      if (avoid[position]?.unavailableDays.includes(day)) blocked++;
    return blocked;
  });
}

/**
 * A balanced plan for a draft; `minimums` are the manager's; `agreed` keeps
 * chosen rest days for fixed/hybrid plans; `priority` (weekday demand level)
 * puts rests on calmer days first; `avoid` holds each position's unavailable,
 * preferred and current rest days. Fixed and hybrid plans place each person's
 * rest where it helps most (see alignedRows); in the rotating rhythm everyone
 * walks through every slot, so whoever cannot work a weekday holds a place
 * without covering it (the minimum of that day counts them).
 */
export function buildRestPlan(
  draft: RestPlanDraft,
  count: number,
  minimums: readonly number[] = [],
  agreed: readonly (readonly number[] | null | undefined)[] = [],
  priority: readonly number[] = [],
  avoid: readonly (RestAvoid | undefined)[] = [],
): RestPlan {
  const openDays = [...new Set(draft.openDays)].sort((a, b) => a - b);
  const rest = openDays.length - draft.workDays;
  if (rest < 0)
    throw new Error(
      `Cada pessoa trabalharia ${draft.workDays} dias, mas a empresa abre ${openDays.length}. Abra mais dias ou reduza os dias de trabalho.`,
    );
  const weekendDays =
    draft.rhythm === "hybrid"
      ? [...new Set(draft.weekendDays ?? [6])].sort((a, b) => a - b)
      : undefined;
  const candidates = openDays.filter((day) => !weekendDays?.includes(day));
  const rotating = draft.rhythm === "rotating";
  const blocked = rotating ? blockedPerDay(avoid, count, openDays) : [];
  const rows = distributeRest(
    candidates,
    Math.max(0, rest),
    count,
    rotating
      ? ALL_WEEKDAYS.map((day) => (minimums[day] ?? 0) + blocked[day])
      : minimums,
    rotating ? [] : agreed,
    priority,
    rotating ? [] : avoid,
  );
  const closed = closedMaskOf(openDays);
  const slots = rows.map((row) => closed | maskOf(row));
  const plan = validateRestPlan(
    {
      openDays,
      workDays: draft.workDays,
      rhythm: draft.rhythm,
      everyWeeks: draft.everyWeeks,
      // People walk through the slots, so their order must keep runs of work short.
      slots: draft.rhythm === "rotating" ? orderForRotation(slots) : slots,
      ...(weekendDays ? { weekendDays } : {}),
    },
    count,
  );
  return draft.keepLoad ? withKeptLoad(plan, avoid) : plan;
}

export interface ArrangementCheck {
  /** The plan the rule change builds (null in the rotating rhythm, read by quotas). */
  plan: RestPlan | null;
  /** People working each weekday, week by week over the cycle (0 when closed). */
  working: number[][];
  /** People missing below the minimum each weekday, week by week. */
  missing: number[][];
}

/**
 * What the best arrangement of `count` positions delivers (CLARA 2.14): the
 * single evaluation behind the coverage advice, the capacity diagnosis and
 * the rule change they propose, so a promise is always the plan that gets
 * saved. Fixed and hybrid plans are built by buildRestPlan and read week by
 * week, each position with its own unavailable days (a rest there costs
 * nothing). In the rotating rhythm everyone walks through every slot, so the
 * count stays conservative: whoever cannot work a weekday holds a place
 * without covering it, in every week. Positions beyond `avoid` are newcomers
 * without restrictions.
 */
export function checkArrangement(
  draft: RestPlanDraft,
  count: number,
  minimums: readonly number[],
  priority: readonly number[] = [],
  avoid: readonly (RestAvoid | undefined)[] = [],
): ArrangementCheck {
  const openDays = [...new Set(draft.openDays)].sort((a, b) => a - b);
  const need = ALL_WEEKDAYS.map((day) =>
    openDays.includes(day) ? Math.max(0, minimums[day] ?? 0) : 0,
  );
  const missingOf = (working: number[]) =>
    working.map((value, day) =>
      openDays.includes(day) ? Math.max(0, need[day] - value) : 0,
    );
  if (draft.rhythm === "rotating") {
    const rest = Math.max(0, openDays.length - draft.workDays);
    const blocked = blockedPerDay(avoid, count, openDays);
    const quotas = restQuotas(
      openDays,
      rest,
      count,
      need.map((value, day) => value + blocked[day]),
      priority,
    );
    const working = ALL_WEEKDAYS.map((day) =>
      openDays.includes(day)
        ? Math.max(0, count - (quotas.get(day) ?? 0) - blocked[day])
        : 0,
    );
    return { plan: null, working: [working], missing: [missingOf(working)] };
  }
  const plan = buildRestPlan(draft, count, need, [], priority, avoid);
  const weeks = planCycleLength(plan);
  const working = Array.from({ length: weeks }, (_, week) => {
    const masks = plan.slots.map((_, position) =>
      planRestMask(plan, position, week),
    );
    return ALL_WEEKDAYS.map((day) => {
      if (!openDays.includes(day)) return 0;
      let people = 0;
      masks.forEach((mask, position) => {
        if (
          !(mask & (1 << day)) &&
          !avoid[position]?.unavailableDays.includes(day)
        )
          people++;
      });
      return people;
    });
  });
  return { plan, working, missing: working.map(missingOf) };
}

/** Open-day rest days of each position in a regular week of a fixed or hybrid plan. */
export function slotRestDays(plan: RestPlan): number[][] {
  const closed = closedMaskOf(plan.openDays);
  return plan.slots.map((slot) => daysOfMask(slot & ~closed));
}

/** First week after `weekIndex` in which the position's rest days change. */
export function nextPlanChange(
  plan: RestPlan,
  position: number,
  weekIndex: number,
): { inWeeks: number; mask: number } | null {
  const current = planRestMask(plan, position, weekIndex);
  const horizon = planCycleLength(plan);
  for (let step = 1; step <= horizon; step++) {
    const mask = planRestMask(plan, position, weekIndex + step);
    if (mask !== current) return { inWeeks: step, mask };
  }
  return null;
}

export const PERIOD_WORDS: Record<number, string> = {
  1: "toda semana",
  2: "a cada 15 dias",
  3: "a cada 3 semanas",
  4: "a cada 4 semanas",
};

/** Everyday wording, without internal terms. */
export function rhythmLabel(
  info: Pick<WeekRestInfo, "rhythm" | "everyWeeks" | "weekendDays">,
): string {
  if (info.rhythm === "fixed") return "Folgas fixas";
  if (info.rhythm === "rotating")
    return `Folgas que giram ${PERIOD_WORDS[info.everyWeeks] ?? `a cada ${info.everyWeeks} semanas`}`;
  const weekend =
    info.weekendDays?.length === 2 ? "fim de semana livre" : "domingo livre";
  return `Folga fixa + ${weekend} ${PERIOD_WORDS[info.everyWeeks] ?? `a cada ${info.everyWeeks} semanas`}`;
}

export function rhythmShortLabel(
  info: Pick<WeekRestInfo, "rhythm" | "everyWeeks">,
): string {
  if (info.rhythm === "fixed") return "Fixa";
  if (info.rhythm === "hybrid") return "Híbrida";
  return info.everyWeeks === 1
    ? "Cíclica semanal"
    : info.everyWeeks === 2
      ? "Cíclica quinzenal"
      : "Cíclica mensal";
}
