/**
 * Saving a schedule made from the need of each day (CLARA 2.15): the rule, the
 * people and what sets each one apart change together, from a Monday on. It is
 * apart from mutations.ts because the composer only loads with the screens
 * that change rules, never with the opening one.
 */
import { formatDate, mondayOf, requireMonday, todayCivil } from "./dates";
import { validateShift, validateWeeklyHours } from "./hours";
import { assertSwapsKept, changeModel } from "./mutations";
import { routineOn } from "./personRoutines";
import { restAvoidAt } from "./profileInsights";
import { closedOn, modelForWeek, rotationSequence } from "./rotation";
import {
  blockedPerDay,
  closedMaskOf,
  daysOfMask,
  distributeRest,
  maskOf,
  orderForRotation,
  validateRestPlan,
  withKeptLoad,
} from "./restPlan";
import { weekdayPriority } from "./segments";
import { audit, cloneData, newId, now } from "./shared";
import { cleanPersonRule } from "./teamBrief";
import { ruleOfPlan } from "./planShape";
import {
  lastVersion,
  planContextFor,
  scheduleDraftOf,
  weekUntouched,
  type ScheduleDraft,
  type ScheduleMember,
} from "./scheduleDraft";
import { planTeam } from "./teamPlan";
import type { AppData, PersonRule, TeamBrief } from "./types";

export interface ScheduleChange extends ScheduleDraft {
  /** The team, in the order of the places of the rotation. */
  people: ScheduleMember[];
  /** Monday the change starts. */
  effectiveFrom: string;
  /** Team weekly contract hours from this version on (null clears an inherited limit). */
  contractWeeklyHours?: number | null;
}

/** The answers without the rules of people who are not in the team. */
export function briefForTeam(
  brief: TeamBrief,
  ids: ReadonlySet<string>,
): TeamBrief {
  const { people, ...answers } = brief;
  const rules: Record<string, PersonRule> = {};
  for (const [id, rule] of Object.entries(people ?? {})) {
    const clean = ids.has(id) ? cleanPersonRule(rule, brief) : undefined;
    if (clean) rules[id] = clean;
  }
  return structuredClone({
    ...answers,
    ...(Object.keys(rules).length ? { people: rules } : {}),
  });
}

function checkedNames(people: readonly ScheduleMember[]): string[] {
  const names = people.map((person) =>
    person.name.normalize("NFC").trim().replace(/\s+/g, " "),
  );
  if (
    names.some((name) => !name || name.length > 100) ||
    new Set(
      names.map((name) =>
        name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR"),
      ),
    ).size !== names.length
  )
    throw new Error(
      "Preencha nomes diferentes, com até 100 caracteres por pessoa.",
    );
  if (
    new Set(people.map((person) => person.id)).size !== people.length ||
    people.some(
      (person) =>
        !person.id ||
        ["__proto__", "prototype", "constructor"].includes(person.id),
    )
  )
    throw new Error("Identificadores da equipe inválidos.");
  return names;
}
/**
 * Syncs employee records with the scheduled team. `active` reflects the team
 * currently in force (`thisWeek`), so scheduling a future hire or departure
 * never removes a current member early.
 */
function setTeam(
  data: AppData,
  people: readonly ScheduleMember[],
  names: readonly string[],
  thisWeek = mondayOf(todayCivil()),
): void {
  people.forEach((person, position) => {
    const existing = data.employees.find((entry) => entry.id === person.id);
    if (existing) existing.name = names[position];
    else
      data.employees.push({
        id: person.id,
        name: names[position],
        position,
        active: false,
        createdAt: now(),
      });
  });
  const activePositions = modelForWeek(data, thisWeek).startingPositions;
  data.employees = data.employees.map((employee) =>
    Object.hasOwn(activePositions, employee.id)
      ? {
          ...employee,
          active: true,
          position: activePositions[employee.id],
        }
      : { ...employee, active: false },
  );
}
const swapsFrom = (data: AppData, monday: string) =>
  data.events.some(
    (event) =>
      event.kind === "swap" &&
      !event.reversedBy &&
      event.steps.some((step) => step.monday >= monday),
  );
const SWAPS_AHEAD =
  "Há trocas ou compensações a partir desta data. Escolha uma data posterior ou desfaça esses ajustes antes de mudar a equipe.";

/** Saves the answers, the people and the schedule they give, all at once. */
export function saveSchedule(
  data: AppData,
  change: ScheduleChange,
  today = todayCivil(),
): AppData {
  const { effectiveFrom, people } = change;
  requireMonday(effectiveFrom);
  const thisWeek = mondayOf(today);
  if (effectiveFrom < thisWeek)
    throw new Error("Escolha esta semana ou uma segunda-feira futura.");
  if (effectiveFrom === thisWeek && !weekUntouched(data, thisWeek))
    throw new Error(
      "Esta semana já foi enviada à equipe ou tem ajustes. Escolha a segunda-feira seguinte.",
    );
  const last = lastVersion(data);
  if (effectiveFrom < last.effectiveFrom)
    throw new Error(
      `Já existe uma mudança agendada para ${formatDate(last.effectiveFrom)}. Escolha essa data, para trocá-la, ou uma segunda-feira depois dela.`,
    );
  const replaced = effectiveFrom === last.effectiveFrom ? last : undefined;
  if (
    replaced &&
    data.publications.some((entry) => entry.modelVersionId === replaced.id)
  )
    throw new Error(
      `A equipe já recebeu semanas com a regra de ${formatDate(effectiveFrom)}. Escolha a segunda-feira seguinte.`,
    );
  const names = checkedNames(people);
  for (const person of people) validateWeeklyHours(person.maxWeeklyHours);
  if (Object.hasOwn(change, "contractWeeklyHours"))
    validateWeeklyHours(change.contractWeeklyHours ?? undefined);
  const previous = modelForWeek(data, effectiveFrom);
  const sameTeam =
    people.length === Object.keys(previous.startingPositions).length &&
    people.every((person) =>
      Object.hasOwn(previous.startingPositions, person.id),
    );
  if (!sameTeam && swapsFrom(data, effectiveFrom)) throw new Error(SWAPS_AHEAD);

  const brief = briefForTeam(
    change.brief,
    new Set(people.map((person) => person.id)),
  );
  const plan = planTeam(brief, planContextFor(data, change, effectiveFrom));
  const rule = ruleOfPlan(plan, effectiveFrom);
  rotationSequence(rule.mode, people.length);
  const restPlan = validateRestPlan(rule.restPlan!, people.length);
  const dayShifts = rule.dayShifts!;
  dayShifts.forEach((shift) => validateShift(shift));
  rule.turns?.forEach((turn) =>
    turn.shifts.forEach((shift) => {
      if (shift) validateShift(shift);
    }),
  );

  const next = cloneData(data);
  if (replaced)
    next.modelVersions = next.modelVersions.filter(
      (version) => version.id !== replaced.id,
    );
  if (Object.hasOwn(change, "contractWeeklyHours"))
    for (const version of next.modelVersions)
      if (
        version.effectiveFrom < effectiveFrom &&
        !Object.hasOwn(version, "contractWeeklyHours")
      )
        version.contractWeeklyHours = data.settings.contractWeeklyHours ?? null;
  const hasLimits = people.some(
    (person) =>
      person.maxWeeklyHours !== undefined ||
      next.employees.find((entry) => entry.id === person.id)?.maxWeeklyHours !==
        undefined,
  );
  const weeklyLimits = hasLimits
    ? Object.fromEntries(
        people.map((person) => [person.id, person.maxWeeklyHours ?? null]),
      )
    : undefined;
  next.modelVersions.push({
    id: newId(),
    mode: rule.mode,
    effectiveFrom,
    anchorMonday: effectiveFrom,
    startingPositions: Object.fromEntries(
      people.map((person, position) => [person.id, position]),
    ),
    weekdayShift: { ...dayShifts[0] },
    saturdayShift: { ...dayShifts[5] },
    dayShifts,
    coverage: [...rule.coverage!],
    restPlan,
    brief,
    ...(rule.turns ? { turns: rule.turns } : {}),
    ...(weeklyLimits ? { weeklyLimits } : {}),
    ...(Object.hasOwn(change, "contractWeeklyHours")
      ? { contractWeeklyHours: change.contractWeeklyHours }
      : {}),
    createdAt: now(),
  });
  setTeam(next, people, names, thisWeek);
  // Only mutate global employee.maxWeeklyHours when this version is the active
  // one now (or the sole version); future versions carry their own weeklyLimits
  // so earlier unpublished weeks keep their original limits.
  if (next.modelVersions.length === 1 || effectiveFrom <= thisWeek) {
    for (const person of people) {
      const employee = next.employees.find((entry) => entry.id === person.id)!;
      if (person.maxWeeklyHours === undefined) delete employee.maxWeeklyHours;
      else employee.maxWeeklyHours = person.maxWeeklyHours;
    }
  }
  assertSwapsKept(data, next, effectiveFrom);
  audit(
    next,
    sameTeam ? "model_change" : "team_change",
    `${sameTeam ? "Escala" : `Equipe com ${people.length} pessoas e escala`} ${replaced ? "ajustada" : "agendada"} a partir de ${formatDate(effectiveFrom)}. Semanas enviadas preservadas.`,
    replaced ?? previous,
    next.modelVersions.at(-1),
  );
  return next;
}

/**
 * Someone joins or leaves. A schedule made from the need of each day is made
 * again for the new team; an earlier one keeps its rests and minimums.
 */
export function changeTeam(
  data: AppData,
  people: { id: string; name: string }[],
  effectiveFrom: string,
): AppData {
  const previous = modelForWeek(data, effectiveFrom);
  if (previous.brief) {
    const limits = new Map(
      data.employees.map((entry) => [
        entry.id,
        previous.weeklyLimits && Object.hasOwn(previous.weeklyLimits, entry.id)
          ? (previous.weeklyLimits[entry.id] ?? undefined)
          : entry.maxWeeklyHours,
      ]),
    );
    return saveSchedule(data, {
      ...scheduleDraftOf(previous),
      people: people.map(({ id, name }) => {
        const lunch = routineOn(
          data.settings.personRoutines,
          id,
          effectiveFrom,
        )?.lunch;
        return {
          id,
          name,
          ...(limits.get(id) !== undefined
            ? { maxWeeklyHours: limits.get(id) }
            : {}),
          ...(lunch ? { lunch: { ...lunch } } : {}),
        };
      }),
      effectiveFrom,
    });
  }
  rotationSequence(previous.mode, people.length);
  const names = checkedNames(people);
  if (
    effectiveFrom <=
    data.modelVersions
      .map((v) => v.effectiveFrom)
      .sort()
      .at(-1)!
  )
    throw new Error(
      "Escolha uma segunda-feira após a última mudança agendada.",
    );
  if (swapsFrom(data, effectiveFrom)) throw new Error(SWAPS_AHEAD);
  const next = changeModel(data, { mode: previous.mode, effectiveFrom });
  const version = next.modelVersions.at(-1)!;
  version.startingPositions = Object.fromEntries(
    people.map((p, index) => [p.id, index]),
  );
  if (version.restPlan) {
    // Agreed fixed rest days follow the people who stay; newcomers fill the gaps.
    // Rotating plans are collective, so they are redistributed for the new size.
    const plan = version.restPlan;
    const closed = closedMaskOf(plan.openDays);
    const minimums = previous.coverage.map((value) =>
      Math.min(value, people.length),
    );
    const agreed = people.map((person) =>
      plan.rhythm !== "rotating" &&
      Object.hasOwn(previous.startingPositions, person.id)
        ? daysOfMask(
            plan.slots[previous.startingPositions[person.id]] & ~closed,
          )
        : null,
    );
    // Newcomers rest first on days they cannot work and on calm days; in the
    // rotating rhythm whoever cannot work a day holds a place (CLARA 2.14,
    // the same rules as buildRestPlan).
    const avoid = restAvoidAt(next, effectiveFrom, version.startingPositions);
    const rotating = plan.rhythm === "rotating";
    const blocked = rotating
      ? blockedPerDay(avoid, people.length, plan.openDays)
      : [];
    const rows = distributeRest(
      plan.openDays.filter((day) => !plan.weekendDays?.includes(day)),
      plan.openDays.length - plan.workDays,
      people.length,
      rotating
        ? minimums.map((value, day) => value + (blocked[day] ?? 0))
        : minimums,
      agreed,
      weekdayPriority(
        next.settings.demandProfile,
        next.settings.businessSegment,
      ) ?? [],
      rotating ? [] : avoid,
    );
    const slots = rows.map((row) => closed | maskOf(row));
    const { turnSlots, ...kept } = plan;
    const redistributed = validateRestPlan(
      {
        ...kept,
        slots: plan.rhythm === "rotating" ? orderForRotation(slots) : slots,
      },
      people.length,
    );
    version.restPlan = turnSlots
      ? withKeptLoad(redistributed, avoid)
      : redistributed;
    version.coverage = minimums;
  } else {
    // Rotations 01/02 keep the manager's minimums too, a 0 included (capped at
    // the new team size): a hire or a departure never lets the team define
    // the need (CLARA 2.14: a 0 used to become the default).
    version.coverage = previous.coverage.map((value, day) =>
      closedOn(previous, day) ? 0 : Math.min(value, people.length),
    );
  }
  setTeam(next, people, names);
  audit(
    next,
    "team_change",
    `Equipe com ${people.length} pessoas a partir de ${formatDate(effectiveFrom)}. Histórico preservado.`,
    previous.startingPositions,
    version.startingPositions,
  );
  return next;
}
