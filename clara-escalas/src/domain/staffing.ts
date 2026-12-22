/** Half-hour, repeating-week staffing study. No calendar or named roster is mutated. */
export interface StaffingPeriod {
  start: string;
  end: string;
  posts: number;
}
export interface StaffingInput {
  days: { weekday: number; periods: StaffingPeriod[] }[];
  weeklyHoursPerPerson: number;
  /** Net hours per duty, with at most one duty START per civil day. */
  maxDailyHours: number;
  maxDaysPerWeek: number;
  minRestHours: number;
  /** One unpaid, non-covering break in every generated duty. */
  breakMinutes: number;
  reserveFraction: number;
}
export interface StaffingShift {
  person: number;
  startMinute: number;
  endMinute: number;
  breakStartMinute: number | null;
  breakEndMinute: number | null;
}
export interface StaffingVerification {
  valid: boolean;
  errors: string[];
}
export interface StaffingResult {
  status: "verified" | "limited";
  lowerBound: number;
  scheduledPeople: number | null;
  recommendedPeople: number | null;
  reservePeople: number | null;
  weeklyPostHours: number;
  shifts: StaffingShift[];
  days: {
    weekday: number;
    openHours: number;
    postHours: number;
    peakPosts: number;
    peopleWorking: number;
  }[];
  gaps: {
    weekday: number;
    startMinute: number;
    endMinute: number;
    missingPosts: number;
  }[];
  warnings: string[];
  search: { candidates: number; attempts: number; optimal: boolean };
  verification: StaffingVerification;
}

const SLOT = 30,
  DAY = 48,
  WEEK = 336,
  MAX_PEOPLE = 30;
const mod = (n: number) => ((n % WEEK) + WEEK) % WEEK;
const ceil = (n: number) => Math.ceil(n - 1e-10);
export function defaultStaffingInput(): StaffingInput {
  return {
    days: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      periods: [{ start: "08:00", end: "18:00", posts: 1 }],
    })),
    weeklyHoursPerPerson: 40,
    maxDailyHours: 8,
    maxDaysPerWeek: 5,
    minRestHours: 11,
    breakMinutes: 60,
    reserveFraction: 0.15,
  };
}
/** Civil weekdays touched by opening periods, including an overnight continuation. */
export function staffingOperatingDays(input: StaffingInput): number[] {
  const days = new Set<number>();
  for (const day of input.days)
    for (const period of day.periods) {
      days.add(day.weekday);
      if (period.end < period.start && period.end !== "00:00")
        days.add((day.weekday + 1) % 7);
    }
  return [...days].sort((a, b) => a - b);
}
function time(value: string, end: boolean): number {
  if (
    typeof value !== "string" ||
    !/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(value)
  ) {
    if (end && value === "24:00") return DAY;
    throw new Error(
      "Use horários de meia em meia hora; 24:00 só pode ser o término.",
    );
  }
  return Number(value.slice(0, 2)) * 2 + Number(value.slice(3)) / SLOT;
}
function bounded(
  value: number,
  min: number,
  max: number,
  step: number,
  label: string,
) {
  if (
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    Math.abs(value / step - Math.round(value / step)) > 1e-8
  )
    throw new Error(
      `${label}: use valores entre ${min} e ${max}, em passos de ${step}.`,
    );
}
/** Builds required coverage independently of the search. Overlapping periods are rejected. */
function demand(input: StaffingInput): number[] {
  const need = Array<number>(WEEK).fill(0);
  for (const day of input.days)
    for (const period of day.periods) {
      const start = time(period.start, false),
        rawEnd = time(period.end, true);
      if (start === rawEnd)
        throw new Error(
          "Início e fim iguais não definem a duração. Para 24 horas, use 00:00 até 24:00.",
        );
      const end = rawEnd <= start ? rawEnd + DAY : rawEnd;
      for (
        let t = day.weekday * DAY + start;
        t < day.weekday * DAY + end;
        t++
      ) {
        const index = mod(t);
        if (need[index])
          throw new Error(
            "Há períodos sobrepostos, inclusive na passagem da noite para o dia seguinte. Divida os horários sem sobreposição.",
          );
        need[index] = period.posts;
      }
    }
  return need;
}
export function validateStaffingInput(input: StaffingInput): void {
  if (
    !input ||
    !Array.isArray(input.days) ||
    input.days.length !== 7 ||
    new Set(input.days.map((d) => d.weekday)).size !== 7
  )
    throw new Error("Informe os sete dias da semana, sem repetir dias.");
  for (const day of input.days) {
    bounded(day.weekday, 0, 6, 1, "Dia da semana");
    if (!Array.isArray(day.periods) || day.periods.length > 4)
      throw new Error("Use até quatro períodos em cada dia.");
    for (const period of day.periods) {
      bounded(period.posts, 1, 30, 1, "Pessoas ao mesmo tempo");
      time(period.start, false);
      time(period.end, true);
    }
  }
  bounded(input.weeklyHoursPerPerson, 1, 84, 0.5, "Horas semanais por pessoa");
  bounded(input.maxDailyHours, 1, 12, 0.5, "Horas líquidas por jornada");
  bounded(input.maxDaysPerWeek, 1, 6, 1, "Dias por pessoa na semana");
  bounded(input.minRestHours, 0, 48, 0.5, "Descanso entre jornadas");
  bounded(input.breakMinutes, 0, 120, 30, "Intervalo em minutos");
  if (
    !Number.isFinite(input.reserveFraction) ||
    input.reserveFraction < 0 ||
    input.reserveFraction > 0.8
  )
    throw new Error("A reserva deve ficar entre 0% e 80%.");
  if (!demand(input).some(Boolean))
    throw new Error("Adicione pelo menos um período de funcionamento.");
}

function shiftSlots(shift: StaffingShift): number[] {
  const result: number[] = [];
  for (let t = shift.startMinute; t < shift.endMinute; t += SLOT)
    if (
      shift.breakStartMinute === null ||
      t < shift.breakStartMinute ||
      t >= shift.breakEndMinute!
    )
      result.push(mod(t / SLOT));
  return result;
}
function coverage(shifts: StaffingShift[]): number[] {
  const covered = Array<number>(WEEK).fill(0);
  for (const shift of shifts)
    for (const slot of shiftSlots(shift)) covered[slot]++;
  return covered;
}
/** A second pass checks the actual certificate, not optimizer bookkeeping. */
export function verifyStaffingPlan(
  input: StaffingInput,
  shifts: StaffingShift[],
): StaffingVerification {
  validateStaffingInput(input);
  const errors: string[] = [];
  if (!Array.isArray(shifts) || shifts.length > MAX_PEOPLE * 6)
    return { valid: false, errors: ["Quantidade de jornadas inválida."] };
  const byPerson = new Map<number, StaffingShift[]>();
  for (const shift of shifts) {
    if (
      !Number.isInteger(shift.person) ||
      shift.person < 0 ||
      shift.person >= MAX_PEOPLE ||
      !Number.isInteger(shift.startMinute / SLOT) ||
      !Number.isInteger(shift.endMinute / SLOT) ||
      shift.startMinute < 0 ||
      shift.startMinute >= WEEK * SLOT ||
      shift.endMinute <= shift.startMinute ||
      shift.endMinute - shift.startMinute >
        input.maxDailyHours * 60 + input.breakMinutes
    ) {
      errors.push("Há uma jornada com pessoa, horário ou duração inválidos.");
      continue;
    }
    const hasBreak =
      shift.breakStartMinute !== null || shift.breakEndMinute !== null;
    if (
      input.breakMinutes === 0
        ? hasBreak
        : shift.breakStartMinute === null ||
          shift.breakEndMinute === null ||
          !Number.isInteger(shift.breakStartMinute / SLOT) ||
          !Number.isInteger(shift.breakEndMinute / SLOT) ||
          shift.breakEndMinute - shift.breakStartMinute !==
            input.breakMinutes ||
          shift.breakStartMinute < shift.startMinute + SLOT ||
          shift.breakEndMinute > shift.endMinute - SLOT
    ) {
      errors.push(
        "O intervalo deve ter a duração informada e ficar dentro da jornada, com trabalho antes e depois.",
      );
      continue;
    }
    const rows = byPerson.get(shift.person) ?? [];
    rows.push(shift);
    byPerson.set(shift.person, rows);
  }
  if (errors.length) return { valid: false, errors: [...new Set(errors)] };
  for (const [person, rows] of byPerson) {
    rows.sort((a, b) => a.startMinute - b.startMinute);
    const starts = rows.map((row) =>
      Math.floor(row.startMinute / (DAY * SLOT)),
    );
    if (new Set(starts).size !== rows.length)
      errors.push(
        `Pessoa ${person + 1}: mais de uma jornada iniciada no mesmo dia.`,
      );
    if (rows.length > input.maxDaysPerWeek)
      errors.push(`Pessoa ${person + 1}: excesso de dias na semana.`);
    const minutes = rows.reduce(
      (sum, row) => sum + row.endMinute - row.startMinute - input.breakMinutes,
      0,
    );
    if (minutes > input.weeklyHoursPerPerson * 60 + 1e-8)
      errors.push(`Pessoa ${person + 1}: excesso de horas semanais.`);
    let largestGap = 0;
    rows.forEach((row, index) => {
      const next =
        rows[(index + 1) % rows.length].startMinute +
        (index === rows.length - 1 ? WEEK * SLOT : 0);
      const gap = next - row.endMinute;
      largestGap = Math.max(largestGap, gap);
      if (gap < input.minRestHours * 60)
        errors.push(
          `Pessoa ${person + 1}: descanso entre jornadas insuficiente, incluindo a passagem entre semanas.`,
        );
    });
    if (largestGap < 24 * 60)
      errors.push(
        `Pessoa ${person + 1}: não há 24 horas contínuas livres na semana repetida.`,
      );
  }
  const need = demand(input),
    covered = coverage(shifts);
  if (need.some((value, slot) => covered[slot] < value))
    errors.push(
      "Existem horários sem a cobertura solicitada, descontando os intervalos.",
    );
  return { valid: errors.length === 0, errors: [...new Set(errors)] };
}

interface Candidate {
  start: number;
  end: number;
  pause: number | null;
  slots: number[];
  net: number;
}
function candidatesFor(input: StaffingInput, need: number[]): Candidate[] {
  const result: Candidate[] = [],
    pause = input.breakMinutes / SLOT;
  const largest = Math.min(
    input.maxDailyHours * 2,
    input.weeklyHoursPerPerson * 2,
  );
  for (let start = 0; start < WEEK; start++)
    for (let net = pause ? 2 : 1; net <= largest; net++) {
      const mid = Math.floor(net / 2);
      const clt =
        pause && net >= 4
          ? [Math.min(net - 2, 12), mid, Math.max(2, net - 12)].filter(
              (pos) =>
                pos >= 2 && pos <= net - 2 && pos <= 12 && net - pos <= 12,
            )
          : [];
      const positions: (number | null)[] = pause
        ? [...new Set([...clt, mid, net - 1, 1])].filter(
            (pos) => pos >= 1 && pos <= net - 1,
          )
        : [null];
      for (const before of positions) {
        const end = start + net + pause;
        const pauseStart = before === null ? null : start + before;
        const slots = Array.from({ length: net + pause }, (_, i) => start + i)
          .filter(
            (t) =>
              pauseStart === null || t < pauseStart || t >= pauseStart + pause,
          )
          .map(mod);
        if (slots.some((slot) => need[slot] > 0))
          result.push({ start, end, pause: pauseStart, slots, net });
      }
    }
  return result;
}
function coverDemand(
  need: number[],
  candidates: Candidate[],
  bySlot: number[][],
  overhead: number,
  cap: number,
): Candidate[] | null {
  const remaining = [...need],
    chosen: Candidate[] = [];
  while (remaining.some((value) => value > 0)) {
    if (chosen.length >= cap) return null;
    const target = remaining.findIndex((value) => value > 0);
    let best: Candidate | undefined,
      bestScore = -1,
      bestGain = -1,
      bestDistance = Infinity;
    for (const index of bySlot[target]) {
      const item = candidates[index];
      const gain = item.slots.reduce(
        (sum, slot) => sum + (remaining[slot] > 0 ? 1 : 0),
        0,
      );
      const score = gain / (item.net + overhead),
        distance = mod(target - item.start);
      if (
        score > bestScore + 1e-10 ||
        (Math.abs(score - bestScore) < 1e-10 &&
          (gain > bestGain || (gain === bestGain && distance < bestDistance)))
      ) {
        best = item;
        bestScore = score;
        bestGain = gain;
        bestDistance = distance;
      }
    }
    if (!best || !bestGain) return null;
    chosen.push(best);
    for (const slot of best.slots) remaining[slot]--;
  }
  return chosen;
}
function assignDuties(
  input: StaffingInput,
  duties: Candidate[],
  people: number,
  nodeLimit: number,
): { shifts: StaffingShift[] | null; nodes: number } {
  const rest = input.minRestHours * 2,
    weekly = input.weeklyHoursPerPerson * 2;
  const conflicts = duties.map((a) =>
    duties.map((b) => {
      if (Math.floor(a.start / DAY) === Math.floor(b.start / DAY)) return true;
      const distance = mod(b.start - a.start);
      return (
        distance < a.end - a.start + rest ||
        WEEK - distance < b.end - b.start + rest
      );
    }),
  );
  const order = duties
    .map((_, i) => i)
    .sort(
      (a, b) =>
        conflicts[b].filter(Boolean).length -
          conflicts[a].filter(Boolean).length ||
        duties[b].net - duties[a].net ||
        duties[a].start - duties[b].start,
    );
  const workers = Array.from({ length: people }, () => ({
    jobs: [] as number[],
    hours: 0,
  }));
  let nodes = 0;
  function hasWeeklyRest(jobs: number[]): boolean {
    const sorted = jobs.map((i) => duties[i]).sort((a, b) => a.start - b.start);
    return sorted.some(
      (job, i) =>
        sorted[(i + 1) % sorted.length].start +
          (i === sorted.length - 1 ? WEEK : 0) -
          job.end >=
        DAY,
    );
  }
  function visit(depth: number): boolean {
    if (depth === order.length) return true;
    if (++nodes > nodeLimit) return false;
    const id = order[depth],
      job = duties[id];
    const choices = workers
      .map((worker, person) => ({ worker, person }))
      .filter(
        ({ worker }) =>
          worker.hours + job.net <= weekly &&
          worker.jobs.length < input.maxDaysPerWeek &&
          worker.jobs.every((other) => !conflicts[id][other]) &&
          hasWeeklyRest([...worker.jobs, id]),
      )
      .sort(
        (a, b) =>
          b.worker.hours - a.worker.hours ||
          b.worker.jobs.length - a.worker.jobs.length ||
          a.person - b.person,
      );
    let emptyTried = false;
    for (const { worker } of choices) {
      if (!worker.jobs.length) {
        if (emptyTried) continue;
        emptyTried = true;
      }
      worker.jobs.push(id);
      worker.hours += job.net;
      if (visit(depth + 1)) return true;
      worker.jobs.pop();
      worker.hours -= job.net;
      if (nodes > nodeLimit) break;
    }
    return false;
  }
  if (!visit(0)) return { shifts: null, nodes };
  return {
    nodes,
    shifts: workers
      .flatMap((worker, person) =>
        worker.jobs.map((index) => {
          const duty = duties[index];
          return {
            person,
            startMinute: duty.start * SLOT,
            endMinute: duty.end * SLOT,
            breakStartMinute: duty.pause === null ? null : duty.pause * SLOT,
            breakEndMinute:
              duty.pause === null
                ? null
                : duty.pause * SLOT + input.breakMinutes,
          };
        }),
      )
      .sort((a, b) => a.person - b.person || a.startMinute - b.startMinute),
  };
}
function gapSummary(need: number[], covered: number[]) {
  const gaps: StaffingResult["gaps"] = [];
  for (let day = 0; day < 7; day++)
    for (let slot = day * DAY; slot < (day + 1) * DAY; slot++) {
      const missingPosts = Math.max(0, need[slot] - covered[slot]);
      if (!missingPosts) continue;
      const last = gaps.at(-1);
      if (
        last &&
        last.weekday === day &&
        last.endMinute === slot * SLOT &&
        last.missingPosts === missingPosts
      )
        last.endMinute += SLOT;
      else
        gaps.push({
          weekday: day,
          startMinute: slot * SLOT,
          endMinute: (slot + 1) * SLOT,
          missingPosts,
        });
    }
  return gaps;
}
/** Bounded constructive search. Feasibility is verified; global optimality only if the hour/peak lower bound is met. */
export function planStaffing(input: StaffingInput): StaffingResult {
  validateStaffingInput(input);
  const need = demand(input),
    weeklyPostHours = need.reduce((a, b) => a + b, 0) / 2;
  const lowerBound = Math.max(
    Math.max(...need),
    ceil(
      weeklyPostHours /
        Math.min(
          input.weeklyHoursPerPerson,
          input.maxDailyHours * input.maxDaysPerWeek,
        ),
    ),
  );
  const warnings = [
    "Estudo de uma semana que se repete, com pessoas de mesma capacidade. Não considera contratos individuais, habilidades, indisponibilidades, feriados ou preferências.",
    "Grade de 30 minutos. O limite diário é de horas líquidas por jornada, com no máximo uma jornada iniciada por dia. Jornadas noturnas podem ocupar dois dias civis.",
    "Cada jornada contém o intervalo informado, sem contar a pausa como cobertura. O plano exige também 24 horas contínuas livres por semana, inclusive na transição domingo–segunda.",
    "A reserva amplia o quadro sugerido, mas não é uma escala de substituição nem garantia de cobertura durante férias ou faltas. Os limites informados precisam corresponder às regras da equipe.",
  ];
  let best: StaffingShift[] | null = null,
    attempts = 0,
    candidateCount = 0;
  if (lowerBound <= MAX_PEOPLE) {
    const candidates = candidatesFor(input, need);
    candidateCount = candidates.length;
    const bySlot = Array.from({ length: WEEK }, () => [] as number[]);
    candidates.forEach((item, index) =>
      item.slots.forEach((slot) => {
        if (need[slot]) bySlot[slot].push(index);
      }),
    );
    const alternatives: Candidate[][] = [];
    // Continuous posts benefit from evenly spaced duties across the week instead
    // of accumulating a separate short relief duty for each pause.
    if (need.every((value) => value === need[0])) {
      const net = Math.min(
        input.maxDailyHours * 2,
        input.weeklyHoursPerPerson * 2,
      );
      const pause = input.breakMinutes / SLOT;
      // Paired CLT art. 71 compliant pattern: alternating breaks within <= 6h
      // continuous work cover each other without pushing breaks to the very end.
      if (pause > 0 && net >= 2 * pause) {
        const b1 = Math.min(12, net - pause);
        const b2 = Math.min(12, net - b1);
        if (
          b1 >= 1 &&
          b1 <= net - 1 &&
          b2 >= pause &&
          b2 <= net - 1 &&
          b1 + b2 <= net &&
          net - b1 <= 12 &&
          net - b2 <= 12
        ) {
          const pairStep = b1 + net + pause;
          const duties: Candidate[] = [];
          for (let start = 0; start < WEEK; start += pairStep) {
            const first = candidates.find(
              (item) =>
                item.start === start &&
                item.net === net &&
                item.pause === start + b1,
            );
            if (first)
              for (let post = 0; post < need[0]; post++) duties.push(first);
            if (start + b1 < WEEK) {
              const secondStart = mod(start + b1);
              const second = candidates.find(
                (item) =>
                  item.start === secondStart &&
                  item.net === net &&
                  item.pause === secondStart + b2,
              );
              if (second)
                for (let post = 0; post < need[0]; post++) duties.push(second);
            }
          }
          const covered = Array<number>(WEEK).fill(0);
          for (const duty of duties)
            for (const slot of duty.slots) covered[slot]++;
          if (
            duties.length &&
            covered.every((value, slot) => value >= need[slot])
          )
            alternatives.push(duties);
        }
      }
      const preferredPause = pause
        ? Math.min(net - 1, Math.max(Math.floor(net / 2), Math.min(12, net - 2)))
        : null;
      for (const offset of pause
        ? [...new Set([preferredPause!, Math.floor(net / 2), net - 1])]
        : [null])
        for (
          let step = net + pause;
          step >= Math.max(1, Math.floor(net / 2));
          step--
        ) {
          const duties: Candidate[] = [];
          for (let start = 0; start < WEEK; start += step) {
            const candidate = candidates.find(
              (item) =>
                item.start === start &&
                item.net === net &&
                item.pause === (offset === null ? null : start + offset),
            );
            if (candidate)
              for (let post = 0; post < need[0]; post++) duties.push(candidate);
          }
          const covered = Array<number>(WEEK).fill(0);
          for (const duty of duties)
            for (const slot of duty.slots) covered[slot]++;
          if (
            duties.length &&
            covered.every((value, slot) => value >= need[slot])
          )
            alternatives.push(duties);
        }
    }
    for (const overhead of [1000, 40, 10, 4, 1]) {
      const duties = coverDemand(
        need,
        candidates,
        bySlot,
        overhead,
        MAX_PEOPLE * input.maxDaysPerWeek,
      );
      if (duties) alternatives.push(duties);
    }
    const badBreaksOf = (rows: readonly Candidate[]) =>
      rows.filter((duty) => {
        if (duty.pause === null) return false;
        const before = duty.pause - duty.start;
        const after = duty.net - before;
        return before > 12 || after > 12 || before < 2 || after < 2;
      }).length;
    const shiftBadBreaks = (rows: readonly StaffingShift[]) =>
      rows.filter((row) => {
        if (row.breakStartMinute === null || row.breakEndMinute === null)
          return false;
        const before = row.breakStartMinute - row.startMinute;
        const after = row.endMinute - row.breakEndMinute;
        return before > 360 || after > 360 || before < 60 || after < 60;
      }).length;
    alternatives.sort((a, b) => {
      const size = (rows: Candidate[]) =>
        Math.max(
          ceil(rows.length / input.maxDaysPerWeek),
          ceil(
            rows.reduce((sum, duty) => sum + duty.net, 0) /
              (input.weeklyHoursPerPerson * 2),
          ),
        );
      return (
        size(a) - size(b) ||
        badBreaksOf(a) - badBreaksOf(b) ||
        a.reduce((sum, duty) => sum + duty.net, 0) -
          b.reduce((sum, duty) => sum + duty.net, 0)
      );
    });
    for (const duties of alternatives) {
      const netSlots = duties.reduce((sum, duty) => sum + duty.net, 0);
      const candBad = badBreaksOf(duties);
      const start = Math.max(
        lowerBound,
        ceil(netSlots / (input.weeklyHoursPerPerson * 2)),
        ceil(duties.length / input.maxDaysPerWeek),
      );
      const previous = best
        ? new Set(best.map((row) => row.person)).size
        : MAX_PEOPLE + 1;
      const previousBad = best ? shiftBadBreaks(best) : Infinity;
      const previousMinutes =
        best?.reduce(
          (sum, row) =>
            sum + row.endMinute - row.startMinute - input.breakMinutes,
          0,
        ) ?? Infinity;
      for (
        let people = start;
        people <= previous && people <= MAX_PEOPLE;
        people++
      ) {
        if (
          people === previous &&
          (candBad > previousBad ||
            (candBad === previousBad && netSlots * SLOT >= previousMinutes))
        )
          break;
        attempts++;
        const assignment = assignDuties(input, duties, people, 50000);
        if (
          assignment.shifts &&
          verifyStaffingPlan(input, assignment.shifts).valid
        ) {
          best = assignment.shifts;
          break;
        }
      }
      if (
        best &&
        new Set(best.map((row) => row.person)).size === lowerBound &&
        shiftBadBreaks(best) === 0
      )
        break;
    }
  }

  const shifts = best ?? [],
    covered = coverage(shifts);
  const scheduledPeople = best
    ? new Set(best.map((row) => row.person)).size
    : null;
  const recommendedPeople =
    scheduledPeople === null
      ? null
      : ceil(scheduledPeople / (1 - input.reserveFraction));
  const verification = verifyStaffingPlan(input, shifts);
  if (!best)
    warnings.unshift(
      lowerBound > MAX_PEOPLE
        ? `O mínimo matemático já é ${lowerBound} pessoas, acima do limite de 30 desta busca.`
        : "A busca limitada não encontrou um plano verificado com até 30 pessoas. Isso não prova que a operação seja impossível; revise jornadas e períodos.",
    );
  else if (scheduledPeople !== lowerBound)
    warnings.unshift(
      `A busca encontrou ${scheduledPeople} pessoas em um plano verificado. O limite inferior é ${lowerBound}; pode existir uma distribuição melhor.`,
    );
  if (recommendedPeople !== null && recommendedPeople > MAX_PEOPLE)
    warnings.push(
      "O quadro com reserva ultrapassa 30 pessoas, acima do escopo atual do aplicativo.",
    );
  return {
    status: best && verification.valid ? "verified" : "limited",
    lowerBound,
    scheduledPeople,
    recommendedPeople,
    reservePeople:
      recommendedPeople === null || scheduledPeople === null
        ? null
        : recommendedPeople - scheduledPeople,
    weeklyPostHours,
    shifts,
    days: Array.from({ length: 7 }, (_, weekday) => {
      const slice = need.slice(weekday * DAY, (weekday + 1) * DAY);
      const active = new Set(
        shifts
          .filter((shift) =>
            shiftSlots(shift).some(
              (slot) => Math.floor(slot / DAY) === weekday,
            ),
          )
          .map((shift) => shift.person),
      );
      return {
        weekday,
        openHours: slice.filter(Boolean).length / 2,
        postHours: slice.reduce((a, b) => a + b, 0) / 2,
        peakPosts: Math.max(...slice),
        peopleWorking: active.size,
      };
    }),
    gaps: gapSummary(need, covered),
    warnings,
    search: {
      candidates: candidateCount,
      attempts,
      optimal: scheduledPeople !== null && scheduledPeople === lowerBound,
    },
    verification,
  };
}
