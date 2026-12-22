/**
 * The schedule editor of the settings, apart from its screen (CLARA 2.15): the
 * saved schedule as answers, what changed since then and what saving does.
 */
import {
  addDays,
  DAY_NAMES,
  formatDate,
  mondayOf,
  requireMonday,
  todayCivil,
} from "../../domain/dates";
import {
  emptyAnswer,
  profileOfAnswer,
  scaleOfAnswer,
} from "../../domain/demandAnswer";
import { legalWeeklyHoursOn, setLaborAgreement } from "../../domain/laborLaw";
import { updateSettings } from "../../domain/mutations";
import {
  routineOn,
  routineSummary,
  validateRoutine,
} from "../../domain/personRoutines";
import { saveSchedule } from "../../domain/ruleChanges";
import { weeklyLimitFor } from "../../domain/rotation";
import {
  changeStart,
  lastVersion,
  membersOf,
  planContextFor,
  savedPlanOf,
  scheduleDraftOf,
  weekUntouched,
  type ScheduleMember,
} from "../../domain/scheduleDraft";
import { audit, cloneData } from "../../domain/shared";
import { styleOfVariant } from "../../domain/planShape";
import {
  DEFAULT_SUNDAY_REST_WEEKS,
  sundayRuleLabel,
} from "../../domain/sundayRules";
import { turnLabels } from "../../domain/teamBrief";
import { planTeam, type PlanContext } from "../../domain/teamPlan";
import type { AppData, AppSettings, TeamBrief } from "../../domain/types";
import {
  answersOf,
  briefOf,
  nameOf,
  openDaysIn,
  teamWeeklyHours,
  turnHoursOf,
  type ScheduleAnswers,
} from "./answers";
import {
  capital,
  daysText,
  decimal,
  hoursText,
  listOf,
  openingText,
  peopleByDay,
  peopleText,
  personRuleText,
  rangeText,
  RHYTHM_TEXT,
  STYLE_TEXT,
  SURPLUS_TEXT,
} from "./scheduleText";

/** The last rule saved, as the answers that give it. */
export function savedAnswers(data: AppData, monday: string): ScheduleAnswers {
  const version = lastVersion(data);
  const { settings } = data;
  const draft = scheduleDraftOf(version);
  const legal = legalWeeklyHoursOn(addDays(monday, 6));
  const contract = weeklyLimitFor(data, version);
  const levels = settings.demandProfile?.weekdays;
  const weekdayScale = settings.demandProfile?.weekdayScale;
  const answers = answersOf(draft, {
    people: membersOf(data, version.effectiveFrom).map((person) => {
      const lunch = routineOn(
        settings.personRoutines,
        person.id,
        monday,
      )?.lunch;
      return {
        ...(person.maxWeeklyHours !== undefined &&
        person.maxWeeklyHours > legal
          ? { ...person, maxWeeklyHours: legal }
          : person),
        ...(lunch ? { lunch: { ...lunch } } : {}),
      };
    }),
    // The limit of the law follows the law; only a lower contract is a choice.
    ...(contract !== undefined && contract < legal
      ? { weeklyHours: contract }
      : {}),
    sixDays: Boolean(settings.laborAgreement?.sixDays),
    sundayWeeks: settings.sundayRestWeeks ?? DEFAULT_SUNDAY_REST_WEEKS,
    ...(levels ? { levels } : {}),
    ...(weekdayScale ? { weekdayScale } : {}),
  });
  // Rules from before 2.15 could leave the need of every day at zero.
  return draft.brief.atOnce.some((people) => people > 0)
    ? answers
    : { ...answers, demand: emptyAnswer(levels) };
}

const membersFrom = (answers: ScheduleAnswers): ScheduleMember[] =>
  answers.people.map((person, index) => ({
    id: person.id,
    name: nameOf(person, index),
    ...(person.weeklyHours !== undefined
      ? { maxWeeklyHours: person.weeklyHours }
      : {}),
    ...(person.lunch ? { lunch: { ...person.lunch } } : {}),
  }));

/** Settings that live in the answers: contract, Sundays and movement. */
function settingsFrom(
  data: AppData,
  answers: ScheduleAnswers,
  monday: string,
): Partial<AppSettings> {
  const { settings } = data;
  const weeklyHours = teamWeeklyHours(answers, monday);
  const previous = settings.demandProfile;
  const demandProfile = profileOfAnswer(
    answers.demand,
    briefOf(answers),
    previous ?? {
      monthParts: [0, 0, 0],
      months: Array<0>(12).fill(0),
      holidayEves: false,
    },
    previous?.updatedAt ?? new Date().toISOString(),
    weeklyHours * 60,
  );
  const sameProfile =
    previous !== undefined &&
    JSON.stringify([
      previous.weekdays,
      previous.weekdayScale ?? null,
      previous.calmPeople,
      previous.normalPeople,
      previous.busyPeople,
    ]) ===
      JSON.stringify([
        demandProfile.weekdays,
        demandProfile.weekdayScale ?? null,
        demandProfile.calmPeople,
        demandProfile.normalPeople,
        demandProfile.busyPeople,
      ]);
  return {
    ...(settings.contractWeeklyHours !== weeklyHours
      ? { contractWeeklyHours: weeklyHours }
      : {}),
    ...(answers.open[6] &&
    (settings.sundayRestWeeks ?? DEFAULT_SUNDAY_REST_WEEKS) !==
      answers.sundayWeeks
      ? { sundayRestWeeks: answers.sundayWeeks }
      : {}),
    ...(sameProfile
      ? {}
      : {
          demandProfile: {
            ...demandProfile,
            updatedAt: new Date().toISOString(),
          },
        }),
  };
}

/** What the planner needs to show these answers from a Monday on. */
export function planQuestion(
  data: AppData,
  answers: ScheduleAnswers,
  monday: string,
): { brief: TeamBrief; context: PlanContext } {
  return {
    brief: briefOf(answers),
    context: planContextFor(
      {
        ...data,
        settings: { ...data.settings, ...settingsFrom(data, answers, monday) },
      },
      { ...answers, people: membersFrom(answers) },
      monday,
    ),
  };
}

/** Same rule and team structure, ignoring names and individual lunches. */
function withoutNamesOrLunch(answers: ScheduleAnswers) {
  return JSON.stringify({
    brief: briefOf(answers),
    hours: answers.weeklyHours ?? null,
    six: answers.sixDays,
    people: answers.people.map((person) => [person.id, person.weeklyHours]),
    rhythm: [answers.rhythm, answers.everyWeeks, answers.weekendDays ?? null],
    sundays: answers.open[6] ? answers.sundayWeeks : 0,
    levels: answers.demand.levels.map((level, day) =>
      answers.open[day] ? level : 0,
    ),
    scale: scaleOfAnswer(answers.demand).map((value, day) =>
      answers.open[day] ? value : 3,
    ),
  });
}
/** Same answers, whatever the names say. */
function withoutNames(answers: ScheduleAnswers) {
  return JSON.stringify({
    rule: withoutNamesOrLunch(answers),
    lunches: answers.people.map((person) => [
      person.id,
      person.lunch?.start ?? null,
      person.lunch?.minutes ?? null,
    ]),
  });
}
export const sameRule = (a: ScheduleAnswers, b: ScheduleAnswers) =>
  withoutNamesOrLunch(a) === withoutNamesOrLunch(b);
export const sameSchedule = (a: ScheduleAnswers, b: ScheduleAnswers) =>
  withoutNames(a) === withoutNames(b);
const sameNames = (a: ScheduleAnswers, b: ScheduleAnswers) =>
  a.people.length === b.people.length &&
  a.people.every(
    (person, index) =>
      person.id === b.people[index].id &&
      person.name.trim() === b.people[index].name.trim(),
  );
export const sameAnswers = (a: ScheduleAnswers, b: ScheduleAnswers) =>
  sameSchedule(a, b) && sameNames(a, b);

/**
 * True when ONLY names/lunches changed on the default effective Monday, every
 * person stays inside their weekly limit AND no person's day ceiling changed
 * (so a freed-up ceiling after resetting a short lunch still recomposes).
 */
export function lunchesFitSavedTable(
  data: AppData,
  before: ScheduleAnswers,
  answers: ScheduleAnswers,
  monday: string,
  today = todayCivil(),
): boolean {
  const version = lastVersion(data);
  if (!version.brief || !sameRule(before, answers)) return false;
  const start = changeStart(data, today);
  if (monday < start.earliest) return false;
  if (teamWeeklyHours(before, start.monday) !== teamWeeklyHours(answers, monday))
    return false;
  const kept = savedPlanOf(data, version, monday);
  if (!kept) return false;
  const previous = planTeam(kept.brief, kept.context, kept.saved);
  const checked = planTeam(
    kept.brief,
    {
      ...kept.context,
      startDate: monday,
      members: membersFrom(answers).map((person, index) => ({
        ...kept.context.members[index],
        ...(person.lunch ? { lunch: { ...person.lunch } } : { lunch: undefined }),
      })),
    },
    kept.saved,
  );
  return (
    checked.report.people.every(
      (person, index) => person.peakMinutes <= checked.weeklyMinutes[index],
    ) &&
    checked.ceilings.every((ceiling, index) =>
      previous.report.missingPerWeek <= 1e-6
        ? ceiling >= previous.ceilings[index]
        : ceiling === previous.ceilings[index],
    )
  );
}

/**
 * Saves the answers. A new name alone — or an individual lunch change on the
 * default start Monday that keeps every person's ceiling and weekly limit —
 * saves without creating a new schedule version or shuffling anyone's days off.
 */
export function applyAnswers(
  data: AppData,
  before: ScheduleAnswers,
  answers: ScheduleAnswers,
  monday: string,
  today = todayCivil(),
): AppData {
  const people = membersFrom(answers);
  const previousLunch = new Map(
    before.people.map((person) => [person.id, person.lunch]),
  );
  const buildRoutineUpdates = (base: AppData) =>
    answers.people.flatMap((person) => {
      const oldLunch = previousLunch.get(person.id);
      const sameLunch =
        oldLunch?.start === person.lunch?.start &&
        oldLunch?.minutes === person.lunch?.minutes;
      if (sameLunch) return [];
      const existing = routineOn(
        base.settings.personRoutines,
        person.id,
        monday,
      );
      const nextRoutine = {
        ...(person.lunch ? { lunch: { ...person.lunch } } : {}),
        ...(existing?.overtime
          ? { overtime: structuredClone(existing.overtime) }
          : {}),
      };
      validateRoutine(nextRoutine);
      return [{ employeeId: person.id, effectiveFrom: monday, ...nextRoutine }];
    });
  const defaultMonday = changeStart(data, today).monday;
  const sameHours =
    teamWeeklyHours(before, defaultMonday) === teamWeeklyHours(answers, monday);
  if (lastVersion(data).brief && sameSchedule(before, answers) && sameHours)
    return updateSettings(
      data,
      {},
      Object.fromEntries(people.map(({ id, name }) => [id, name])),
    );
  if (lunchesFitSavedTable(data, before, answers, monday, today)) {
    requireMonday(monday);
    const thisWeek = mondayOf(today);
    if (monday < thisWeek)
      throw new Error("Escolha esta semana ou uma segunda-feira futura.");
    if (monday === thisWeek && !weekUntouched(data, thisWeek))
      throw new Error(
        "Esta semana já foi enviada à equipe ou tem ajustes. Escolha a segunda-feira seguinte.",
      );
    const settings = settingsFrom(data, answers, monday);
    const base =
      sameNames(before, answers) && !Object.keys(settings).length
        ? cloneData(data)
        : updateSettings(
            data,
            settings,
            sameNames(before, answers)
              ? undefined
              : Object.fromEntries(people.map(({ id, name }) => [id, name])),
          );
    const updates = buildRoutineUpdates(base);
    if (!updates.length) return base;
    base.settings.personRoutines = [
      ...(base.settings.personRoutines ?? []),
      ...updates,
    ];
    const summary = updates
      .map((row) => {
        const who =
          people.find((p) => p.id === row.employeeId)?.name ?? row.employeeId;
        return `${who}: ${routineSummary(row) || "almoço igual à equipe"}`;
      })
      .join("; ");
    audit(
      base,
      "person_routine",
      `Rotina de almoço atualizada a partir de ${formatDate(monday)} (${summary}).`,
      undefined,
      { effectiveFrom: monday, updates },
    );
    return base;
  }
  let next = data;
  if (Boolean(data.settings.laborAgreement?.sixDays) !== answers.sixDays)
    next = setLaborAgreement(next, answers.sixDays);
  const settings = settingsFrom(data, answers, monday);
  const { contractWeeklyHours, ...otherSettings } = settings;
  if (Object.keys(otherSettings).length)
    next = updateSettings(next, otherSettings);
  const weeklyHours = teamWeeklyHours(answers, monday);
  const prevContract = weeklyLimitFor(data, lastVersion(data));
  const versionContract =
    contractWeeklyHours !== undefined || weeklyHours !== prevContract
      ? weeklyHours
      : undefined;
  let saved = saveSchedule(
    next,
    {
      brief: briefOf(answers),
      rhythm: answers.rhythm,
      everyWeeks: answers.everyWeeks,
      ...(answers.weekendDays ? { weekendDays: answers.weekendDays } : {}),
      ...(versionContract !== undefined
        ? { contractWeeklyHours: versionContract }
        : {}),
      people,
      effectiveFrom: monday,
    },
    today,
  );
  if (contractWeeklyHours !== undefined)
    saved = updateSettings(
      saved,
      { contractWeeklyHours },
      undefined,
      undefined,
      { preserveVersionLimits: true },
    );
  const routineUpdates = buildRoutineUpdates(saved);
  if (!routineUpdates.length) return saved;
  const withRoutines: AppData = {
    ...saved,
    settings: {
      ...saved.settings,
      personRoutines: [
        ...(saved.settings.personRoutines ?? []),
        ...routineUpdates,
      ],
    },
  };
  const summary = routineUpdates
    .map((row) => {
      const who =
        people.find((p) => p.id === row.employeeId)?.name ?? row.employeeId;
      return `${who}: ${routineSummary(row) || "almoço igual à equipe"}`;
    })
    .join("; ");
  audit(
    withRoutines,
    "person_routine",
    `Rotina de almoço atualizada com a nova escala a partir de ${formatDate(monday)} (${summary}).`,
    undefined,
    { effectiveFrom: monday, updates: routineUpdates },
  );
  return withRoutines;
}

/** One answer that changed, in the words of the screen. */
export interface AnswerChange {
  label: string;
  before: string;
  after: string;
}

export function divisionText(answers: ScheduleAnswers): string {
  const turns = turnHoursOf(answers);
  if (turns.length)
    return `${turns.length} turnos, ${turns.map((turn) => rangeText(turn)).join(" e ")}`;
  return answers.split === "staggered"
    ? "Entradas escalonadas"
    : "Mesmo horário para todos";
}
/** The usual number first and then the days that ask for another. */
export const needText = (answers: ScheduleAnswers): string => {
  const need = briefOf(answers).atOnce;
  const days = openDaysIn(answers.open);
  const daysOf = (people: number) => days.filter((day) => need[day] === people);
  const usual = Math.max(
    ...days
      .map((day) => need[day])
      .filter(
        (people, _, all) =>
          all.filter((value) => value === people).length ===
          Math.max(
            ...all.map((value) => all.filter((v) => v === value).length),
          ),
      ),
  );
  if (!days.length || !usual) return "Sem resposta ainda";
  const others = need.map((people, day) =>
    answers.open[day] && people !== usual ? people : 0,
  );
  const rest = others.some((people) => people > 0);
  if (rest && daysOf(usual).length < 4) return capital(peopleByDay(need));
  return `${peopleText(usual)} por dia${rest ? `, ${peopleByDay(others).replace(/ pessoas?/, "")}` : ""}`;
};
const deltaText = (answers: ScheduleAnswers): string => {
  const { turnDelta } = briefOf(answers);
  if (!turnDelta) return "Igual em todos os turnos";
  const labels = turnLabels(turnHoursOf(answers));
  return turnDelta
    .map(
      (delta, index) =>
        `${labels[index]} ${delta > 0 ? `+${delta}` : delta === 0 ? "igual" : delta}`,
    )
    .join(", ");
};
const turnNamesOf = (answers: ScheduleAnswers) =>
  answers.split === "staggered"
    ? [{ label: "Abertura" }, { label: "Fechamento" }]
    : turnLabels(turnHoursOf(answers)).map((label) => ({ label }));
const rhythmText = (answers: ScheduleAnswers): string =>
  [
    RHYTHM_TEXT[answers.rhythm].label,
    answers.rhythm === "fixed"
      ? ""
      : answers.rhythm === "hybrid"
        ? `${listOf((answers.weekendDays ?? [6]).map((day) => DAY_NAMES[day].toLocaleLowerCase("pt-BR")))} a cada ${answers.everyWeeks} semanas`
        : answers.everyWeeks > 1
          ? `a cada ${answers.everyWeeks} semanas`
          : "",
  ]
    .filter(Boolean)
    .join(", ");

/** What the manager changed, one line per answer, for the confirmation. */
export function changesBetween(
  before: ScheduleAnswers,
  after: ScheduleAnswers,
  monday: string,
): AnswerChange[] {
  const changes: AnswerChange[] = [];
  const compare = (
    label: string,
    read: (answers: ScheduleAnswers) => string,
  ) => {
    const [old, now] = [read(before), read(after)];
    if (old !== now) changes.push({ label, before: old, after: now });
  };
  compare("Horário", (answers) => openingText(answers.open));
  compare("Divisão do dia", divisionText);
  compare("Almoço", (answers) => hoursText(answers.breakMinutes));
  compare("Gente por dia", needText);
  compare("Gente por turno", deltaText);
  compare("Dias por semana", (answers) => `Até ${daysText(answers.workDays)}`);
  compare(
    "Horas por semana",
    (answers) => `Até ${decimal(teamWeeklyHours(answers, monday))} h`,
  );
  compare("Acordo para 6 dias", (answers) => (answers.sixDays ? "Sim" : "Não"));

  const old = new Map(
    before.people.map((person, index) => [person.id, { person, index }]),
  );
  const now = new Map(
    after.people.map((person, index) => [person.id, { person, index }]),
  );
  const joined = after.people.flatMap((person, index) =>
    old.has(person.id) ? [] : [nameOf(person, index)],
  );
  const left = before.people.flatMap((person, index) =>
    now.has(person.id) ? [] : [nameOf(person, index)],
  );
  if (joined.length || left.length)
    changes.push({
      label: "Equipe",
      before: peopleText(before.people.length),
      after: [
        peopleText(after.people.length),
        joined.length &&
          `${joined.length > 1 ? "entram" : "entra"} ${listOf(joined)}`,
        left.length && `${left.length > 1 ? "saem" : "sai"} ${listOf(left)}`,
      ]
        .filter(Boolean)
        .join(", "),
    });
  const same = "Igual à equipe";
  after.people.forEach((person, index) => {
    const known = old.get(person.id);
    const name = nameOf(person, index);
    const rule =
      personRuleText(
        person.rule,
        person.weeklyHours,
        turnNamesOf(after),
        person.lunch,
      ) || same;
    const previous = known
      ? personRuleText(
          known.person.rule,
          known.person.weeklyHours,
          turnNamesOf(before),
          known.person.lunch,
        ) || same
      : same;
    if (rule !== previous)
      changes.push({ label: name, before: previous, after: rule });
    if (known && nameOf(known.person, known.index) !== name)
      changes.push({
        label: "Nome",
        before: nameOf(known.person, known.index),
        after: name,
      });
  });
  compare("Dias que sobram", (answers) => SURPLUS_TEXT[answers.surplus].label);
  compare("Como as folgas mudam", rhythmText);
  if (after.open[6])
    compare("Domingo livre", (answers) =>
      answers.open[6] && answers.sundayWeeks
        ? capital(sundayRuleLabel(answers.sundayWeeks))
        : "Sem regra",
    );
  if (before.variant !== after.variant)
    changes.push({
      label: "Quem folga em cada dia",
      before: "Sugestão de antes",
      after: `Outra sugestão: ${STYLE_TEXT[styleOfVariant(after.variant)].label.toLocaleLowerCase("pt-BR")}`,
    });
  return changes;
}
