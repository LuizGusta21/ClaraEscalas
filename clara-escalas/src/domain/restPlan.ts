import { positiveModulo } from "./dates";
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

/** True when the hybrid weekend turn belongs to this position in this week. */
export function hybridTurn(
  plan: Pick<RestPlan, "everyWeeks">,
  position: number,
  weekIndex: number,
): boolean {
  return positiveModulo(weekIndex - position, plan.everyWeeks) === 0;
}

/** Days a person cannot (or would rather not) work, for the rest swap. */
export interface RestAvoid {
  unavailableDays: readonly number[];
  preferredOffDays: readonly number[];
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
  if (plan.rhythm !== "hybrid") return [];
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
  if (plan.rhythm !== "hybrid") return base;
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
  if (plan.rhythm !== "hybrid" || !plan.turnSlots) return gains;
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
  };
}

/** Minimum people working on each weekday across the whole cycle. */
export function planCoverage(plan: RestPlan): number[] {
  const count = plan.slots.length;
  const weeks = plan.rhythm === "hybrid" ? plan.everyWeeks : 1;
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
 * Ryser's greedy construction: each person takes the `rest` days with the most
 * rests still to place. It always completes when quotas do not exceed the team
 * size. Ties follow a pointer that walks around the week, so equal quotas produce
 * consecutive rest days that drift gradually from one person to the next.
 * `fixed` keeps agreed rest days of specific people and fills the others;
 * `priority` sends rests (and any shortfall) to calmer days first.
 */
export function distributeRest(
  candidateDays: readonly number[],
  rest: number,
  count: number,
  minimums: readonly number[] = [],
  fixed: readonly (readonly number[] | null | undefined)[] = [],
  priority: readonly number[] = [],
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
  const rows: number[][] = [];
  let pointer = 0;
  for (let position = 0; position < count; position++) {
    if (kept[position]) {
      rows.push(kept[position]!);
      continue;
    }
    const chosen = days
      .map((day, index) => ({
        day,
        left: remaining.get(day)!,
        distance: positiveModulo(index - pointer, days.length),
      }))
      .filter((entry) => entry.left > 0)
      .sort((a, b) => b.left - a.left || a.distance - b.distance)
      .slice(0, rest);
    if (chosen.length < rest)
      throw new Error("Não foi possível distribuir as folgas.");
    for (const entry of chosen)
      remaining.set(entry.day, remaining.get(entry.day)! - 1);
    rows.push(chosen.map((entry) => entry.day).sort((a, b) => a - b));
    pointer = positiveModulo(
      pointer + Math.max(...chosen.map((entry) => entry.distance)) + 1,
      days.length,
    );
  }
  return rows;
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

/**
 * A balanced plan for a draft; `agreed` keeps chosen rest days for
 * fixed/hybrid plans; `priority` (weekday demand level) puts rests on calmer
 * days first.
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
  const rows = distributeRest(
    candidates,
    Math.max(0, rest),
    count,
    minimums,
    draft.rhythm === "rotating" ? [] : agreed,
    priority,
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
