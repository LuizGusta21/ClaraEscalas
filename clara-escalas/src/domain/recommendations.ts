/**
 * What to do now (CLARA 2.13): one ordered list built from the checks the
 * system already runs — coverage, working hours, rest, Sundays, lunches,
 * sending the schedule, holidays and overtime — over the current week and
 * the next three. Nothing here calculates anew: each item reads the engine,
 * the labor-law check, the day map and the overtime rules, and turns the
 * result into one sentence with the people, dates and numbers involved,
 * plus the place where it is fixed.
 *
 * Pure and deterministic: the only clock is `today`. Risks (coverage, rest,
 * working hours) are always free; items that put a price on the schedule
 * carry the premium tier, shown as a label while TEST_PHASE_ALL_UNLOCKED.
 */
import { addDays, DAY_NAMES, formatDate, mondayOf, weekdayOf } from "./dates";
import { breakCoverage } from "./breaks";
import { isCoverageIssue, missingPeople } from "./dayTurns";
import {
  engineIndex,
  getWeek,
  publicationStatus,
  type EngineIndex,
} from "./engine";
import { clockOf, formatHours } from "./hours";
import { legalWeekCheck } from "./laborLaw";
import { formatMoney, teamOvertime } from "./overtime";
import { modelForWeek, weeklyLimitFor } from "./rotation";
import { sundayOverview } from "./sundays";
import type { AppData, Week } from "./types";

/** Weeks read, the current one included. */
export const RECOMMENDATION_WEEKS = 4;

export type RecommendationKind =
  | "coverage"
  | "law"
  | "rest"
  | "sunday"
  | "lunch"
  | "publish"
  | "holiday"
  | "hours"
  | "overtime";
export type RecommendationTone = "risk" | "todo" | "setup" | "saving";
export type RecommendationTier = "free" | "premium";
export type RecommendationTarget =
  | { kind: "day"; monday: string; date: string }
  | { kind: "week"; monday: string }
  | { kind: "report"; monday: string }
  | { kind: "holidays"; monday: string }
  | { kind: "breaks" }
  | { kind: "team" }
  | { kind: "costs" }
  | { kind: "schedule"; focus?: "hours" | "need" | "team" | "result" };
export interface Recommendation {
  id: string;
  kind: RecommendationKind;
  tone: RecommendationTone;
  tier: RecommendationTier;
  title: string;
  detail: string;
  action: { label: string; target: RecommendationTarget };
  /** First date concerned: sooner comes first among items of equal weight. */
  date: string;
}

/** Fixed order of weight: what leaves the unit or a person exposed first. */
const RANK: Record<RecommendationKind, number> = {
  coverage: 0,
  law: 1,
  rest: 2,
  sunday: 3,
  lunch: 4,
  publish: 5,
  holiday: 6,
  hours: 7,
  overtime: 8,
};

function list(words: string[], max = 4): string {
  if (words.length > max)
    return `${words.slice(0, max).join(", ")} e mais ${words.length - max}`;
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
}
const unique = (words: string[]) => [...new Set(words)];
const dayWord = (weekday: number) =>
  DAY_NAMES[weekday].split("-")[0].toLowerCase();
/** "no sábado, 26/12", "na terça, 22/12". */
const onDay = (date: string, weekday = weekdayOf(date)) =>
  `${weekday >= 5 ? "no" : "na"} ${dayWord(weekday)}, ${formatDate(date, true)}`;
const short = (date: string) => formatDate(date, true);
const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
/** Hours as people say them: "menos de 1 h", "≈ 8 h". */
function roughHours(minutes: number): string {
  if (minutes < 30) return "menos de 1 h";
  return `≈ ${Math.round(minutes / 60)} h`;
}
const nameOf = (week: Week, id?: string) =>
  week.employees.find((employee) => employee.id === id)?.name ?? "Alguém";

function coverageItem(weeks: Week[], today: string): Recommendation | null {
  const gaps = weeks.flatMap((week) =>
    week.days
      .filter(
        (day) =>
          !day.closed &&
          day.date >= today &&
          day.issues.some(
            (issue) => isCoverageIssue(issue) && !issue.authorized,
          ),
      )
      .map((day) => ({ week, day })),
  );
  if (!gaps.length) return null;
  const [{ week, day }] = gaps;
  const missing = missingPeople(day);
  const title =
    gaps.length === 1
      ? `${missing === 1 ? "Falta 1 pessoa" : `Faltam ${missing} pessoas`} ${onDay(day.date, day.weekday)}`
      : `Falta gente em ${gaps.length} dias das próximas ${RECOMMENDATION_WEEKS} semanas`;
  const detail =
    gaps.length === 1
      ? `${day.working.length < day.minimum ? `${people(day.working.length)} para um mínimo de ${day.minimum}` : "O total do dia está certo, mas falta gente em um turno"}. Chame alguém de folga, troque uma folga ou reveja quanta gente o dia pede.`
      : `${list(
          gaps.map((gap) => {
            if (gap.day.working.length < gap.day.minimum)
              return `${dayWord(gap.day.weekday)} ${short(gap.day.date)} (${gap.day.working.length} de ${gap.day.minimum})`;
            const shortTurn = gap.day.turns?.find(
              (turn) => turn.people.length < turn.minimum,
            );
            return shortTurn
              ? `${dayWord(gap.day.weekday)} ${short(gap.day.date)} (${shortTurn.label}: ${shortTurn.people.length} de ${shortTurn.minimum})`
              : `${dayWord(gap.day.weekday)} ${short(gap.day.date)} (falta em turno)`;
          }),
        )}. Comece pelo mais próximo.`;
  const shortWeeks = new Set(gaps.map((gap) => gap.week.monday)).size;
  const recurringComposed =
    weeks.every((item) => item.restRhythm?.composed) && shortWeeks >= 3;
  return {
    id: `coverage:${day.date}`,
    kind: "coverage",
    tone: "risk",
    tier: "free",
    title,
    detail,
    action: recurringComposed
      ? {
          label: "Ver a melhor saída",
          target: { kind: "schedule", focus: "result" },
        }
      : {
          label: `Resolver ${dayWord(day.weekday)}, ${short(day.date)}`,
          target: { kind: "day", monday: week.monday, date: day.date },
        },
    date: day.date,
  };
}

function lawItem(
  data: AppData,
  weeks: Week[],
  today: string,
): Recommendation | null {
  const found = weeks
    .filter((week) => addDays(week.monday, 6) >= today)
    .map((week) => ({ week, check: legalWeekCheck(week, data.settings, data.events) }))
    .filter(
      ({ check }) =>
        check.overHours.length ||
        check.extraDays.length ||
        check.longDays.length,
    );
  if (!found.length) return null;
  const [{ week, check }] = found;
  const parts: string[] = [];
  if (check.overHours.length)
    parts.push(
      `${list(
        check.overHours.map(
          (person) => `${person.name} (${formatHours(person.regularMinutes)})`,
        ),
        3,
      )} ${check.overHours.length === 1 ? "passa" : "passam"} de ${check.weeklyHours} h de jornada normal`,
    );
  if (check.extraDays.length)
    parts.push(
      `${list(check.extraDays.map((person) => person.name))} ${check.extraDays.length === 1 ? "trabalha" : "trabalham"} mais de ${check.maxWorkDays} dias`,
    );
  if (check.longDays.length)
    parts.push(
      `${list(check.longDays.map((person) => person.name))} ${check.longDays.length === 1 ? "tem" : "têm"} dia acima de 10 h`,
    );
  const others = found.length - 1;
  return {
    id: `law:${week.monday}`,
    kind: "law",
    tone: "risk",
    tier: "free",
    title: `Na semana de ${short(week.monday)}, ${parts.join("; ")}`,
    detail: `${check.ec141 ? `Pela EC 141/2026, até ${check.weeklyHours} h em ${check.maxWorkDays} dias por pessoa; o que passar é hora extra paga.` : `Limite de ${check.weeklyHours} h por semana; o que passar é hora extra paga.`}${others ? ` Acontece também em mais ${others} ${others === 1 ? "semana" : "semanas"}.` : ""}`,
    action: {
      label: "Ajustar a semana",
      target: { kind: "week", monday: week.monday },
    },
    date: week.monday,
  };
}

function restItem(weeks: Week[], today: string): Recommendation | null {
  const found = weeks.flatMap((week) =>
    week.issues
      .filter(
        (issue) =>
          (issue.code === "consecutive_days" ||
            issue.code === "rest_interval") &&
          issue.date !== undefined &&
          issue.date >= today,
      )
      .map((issue) => ({
        week,
        date: issue.date!,
        name: nameOf(week, issue.employeeId),
        days: issue.code === "consecutive_days",
      })),
  );
  if (!found.length) return null;
  found.sort((a, b) => a.date.localeCompare(b.date));
  const [first] = found;
  const say = (item: (typeof found)[number]) =>
    item.days
      ? `${item.name} chega a 7 dias seguidos de trabalho ${onDay(item.date)}`
      : `${item.name} tem menos de 11 h de descanso antes de trabalhar ${onDay(item.date)}`;
  const names = unique(found.map((item) => item.name));
  return {
    id: `rest:${first.date}:${first.name}`,
    kind: "rest",
    tone: "risk",
    tier: "free",
    title:
      found.length === 1
        ? say(first)
        : `Descanso a revisar para ${list(names)}`,
    detail: `${found.length > 1 ? `${say(first)}, e mais ${found.length - 1} ${found.length === 2 ? "caso" : "casos"}. ` : ""}A lei pede 11 h entre uma jornada e outra e uma folga a cada 7 dias.`,
    action: {
      label: "Ver a semana",
      target: { kind: "week", monday: first.week.monday },
    },
    date: first.date,
  };
}

function sundayItem(
  data: AppData,
  monday: string,
  index: EngineIndex,
): Recommendation | null {
  let overview;
  try {
    overview = sundayOverview(data, monday, {
      index,
      horizon: RECOMMENDATION_WEEKS - 1,
    });
  } catch {
    return null;
  }
  if (!overview.rule) return null;
  const found = overview.people
    .filter((person) => person.breach)
    .sort((a, b) => a.breach!.localeCompare(b.breach!));
  if (!found.length) return null;
  const [first] = found;
  return {
    id: `sunday:${first.breach}:${first.employee.id}`,
    kind: "sunday",
    tone: "risk",
    tier: "free",
    title:
      found.length === 1
        ? `${first.employee.name} chega a ${first.breachRun} domingos seguidos em ${short(first.breach!)}`
        : `${list(found.map((person) => person.employee.name))} chegam ao limite de domingos seguidos`,
    detail: `A regra escolhida pede 1 domingo livre a cada ${overview.rule} semanas.${found.length > 1 ? ` O primeiro: ${first.employee.name}, em ${short(first.breach!)}.` : ""} Troque a folga de um domingo antes disso.`,
    action: {
      label: "Ver a semana",
      target: { kind: "week", monday: mondayOf(first.breach!) },
    },
    date: first.breach!,
  };
}

function lunchItem(
  data: AppData,
  weeks: Week[],
  today: string,
  index: EngineIndex,
): Recommendation | null {
  for (let i = 0; i < weeks.length; i++) {
    const week = weeks[i];
    let previous = i > 0 ? weeks[i - 1].days[6] : undefined;
    if (i === 0) {
      try {
        previous = getWeek(data, addDays(week.monday, -7), index).days[6];
      } catch {
        previous = undefined;
      }
    }
    const moments = breakCoverage(week, previous).short.filter(
      (moment) => moment.date >= today,
    );
    if (!moments.length) continue;
    const [first] = moments;
    const many = first.atLunch.length > 1;
    return {
      id: `lunch:${first.date}:${first.start}`,
      kind: "lunch",
      tone: "risk",
      tier: "free",
      title: `${onDay(first.date, first.weekday).replace(/^./, (letter) => letter.toUpperCase())}, das ${clockOf(first.start)} às ${clockOf(first.end)}, ${first.present === 0 ? "não fica ninguém" : first.present === 1 ? "fica 1 pessoa" : `ficam ${first.present} pessoas`} para um mínimo de ${first.needed}`,
      detail: `${list(first.atLunch)} ${many ? "almoçam" : "almoça"} nessa hora${moments.length > 1 ? `; a semana tem ${moments.length} momentos assim` : ""}. Espalhar os almoços pode resolver sem mudar folgas: a Clara sugere os horários.`,
      action: { label: "Escalonar almoços", target: { kind: "breaks" } },
      date: first.date,
    };
  }
  return null;
}

function publishItem(
  data: AppData,
  monday: string,
  today: string,
): Recommendation | null {
  const weekday = weekdayOf(today);
  const status = (start: string) => {
    try {
      return publicationStatus(data, start);
    } catch {
      return null;
    }
  };
  // This week until Friday; the next one from Thursday, when it is settled.
  const weeks = [
    { start: monday, label: "desta semana", due: weekday <= 4 },
    {
      start: addDays(monday, 7),
      label: "da próxima semana",
      due: weekday >= 3,
    },
  ].map((item) => ({ ...item, status: status(item.start) }));
  const changed = weeks.find((item) => item.status?.changed);
  if (changed)
    return {
      id: `publish:${changed.start}`,
      kind: "publish",
      tone: "todo",
      tier: "free",
      title: `A escala ${changed.label} mudou depois do envio`,
      detail: `Envie a versão ${changed.status!.version} (${short(changed.start)} a ${short(addDays(changed.start, 6))}) para a equipe saber das mudanças.`,
      action: {
        label: "Enviar a revisão",
        target: { kind: "report", monday: changed.start },
      },
      date: changed.start,
    };
  const unsent = weeks.filter(
    (item) => item.due && item.status && !item.status.published,
  );
  if (!unsent.length) return null;
  const [first] = unsent;
  const both = unsent.length === 2;
  return {
    id: `publish:${first.start}`,
    kind: "publish",
    tone: "todo",
    tier: "free",
    title: both
      ? "As escalas desta semana e da próxima ainda não foram enviadas"
      : `A escala ${first.label} ainda não foi enviada à equipe`,
    detail: `Gere a imagem ou o PDF de ${short(first.start)} a ${short(addDays(unsent.at(-1)!.start, 6))} e mande no grupo: a equipe fica sabendo das folgas e dos horários.`,
    action: {
      label: "Enviar à equipe",
      target: { kind: "report", monday: first.start },
    },
    date: first.start,
  };
}

function holidayItem(weeks: Week[], today: string): Recommendation | null {
  const found = weeks.flatMap((week) =>
    week.days
      .filter(
        (day) =>
          day.holiday &&
          day.date >= today &&
          day.issues.some((issue) => issue.code === "holiday_pending"),
      )
      .map((day) => ({ week, day })),
  );
  if (!found.length) return null;
  const [{ week, day }] = found;
  const named = found.map(
    ({ day: item }) => `${item.holiday!.title} (${short(item.date)})`,
  );
  return {
    id: `holiday:${day.date}`,
    kind: "holiday",
    tone: "todo",
    tier: "free",
    title:
      found.length === 1
        ? `Confirme o feriado: ${named[0]}`
        : `Confirme ${found.length} feriados das próximas semanas`,
    detail:
      found.length === 1
        ? "Diga se a unidade abre nesse dia. A escala segue o que você escolher."
        : `${list(named, 3)}. Diga se a unidade abre em cada um; a escala segue o que você escolher.`,
    action: {
      label: "Confirmar feriado",
      target: { kind: "holidays", monday: week.monday },
    },
    date: day.date,
  };
}

function hoursItem(data: AppData, week: Week): Recommendation | null {
  // Current data for this week's rule: a week sent earlier keeps its old limits.
  const version = modelForWeek(data, week.monday);
  const limitOf = (id: string) => weeklyLimitFor(data, version, id);
  const missing = week.employees.filter(
    (employee) => limitOf(employee.id) === undefined,
  );
  if (!missing.length) return null;
  const all = missing.length === week.employees.length;
  return {
    id: "hours",
    kind: "hours",
    tone: "setup",
    tier: "free",
    title: all
      ? "Informe a carga semanal da equipe"
      : `Informe a carga semanal de ${list(missing.map((employee) => employee.name))}`,
    detail:
      "Com as horas do contrato (44 h, 40 h…), a Clara avisa quem faz hora extra e quem tem horas sobrando.",
    action: {
      label: "Informar em Montar escala",
      target: { kind: "schedule", focus: "team" },
    },
    date: week.monday,
  };
}

function overtimeItem(
  data: AppData,
  weeks: Week[],
  today: string,
): Recommendation | null {
  const end = addDays(weeks.at(-1)!.monday, 6);
  const result = teamOvertime(data, weeks, { start: today, end });
  if (result.overtimeMinutes <= 0) return null;
  const rows = result.rows
    .filter((row) => row.overtimeMinutes > 0)
    .sort((a, b) => b.overtimeMinutes - a.overtimeMinutes);
  const byWeek = weeks
    .map((week) => ({
      week,
      minutes: teamOvertime(data, [week], { start: today, end })
        .overtimeMinutes,
    }))
    .sort((a, b) => b.minutes - a.minutes);
  const who = list(
    rows.map(
      (row) =>
        `${row.name} ${roughHours(row.overtimeMinutes).replace("≈ ", "")}`,
    ),
    3,
  );
  const priced = result.cost !== null && result.cost > 0;
  return {
    id: "overtime",
    kind: "overtime",
    tone: "saving",
    tier: "premium",
    title: priced
      ? `≈ ${formatMoney(Math.round(result.cost!))} de hora extra nas próximas ${RECOMMENDATION_WEEKS} semanas`
      : `${roughHours(result.overtimeMinutes)} de hora extra nas próximas ${RECOMMENDATION_WEEKS} semanas`,
    detail: `${who}.${result.missingSalaries ? ` Falta o salário de ${people(result.missingSalaries)} para o valor completo.` : ""} A semana com mais hora extra começa em ${short(byWeek[0].week.monday)}: veja de onde ela vem antes de aceitar o custo.`,
    action:
      result.missingSalaries && !priced
        ? { label: "Informar salários", target: { kind: "costs" } }
        : {
            label: "Ver de onde vem",
            target: { kind: "week", monday: byWeek[0].week.monday },
          },
    date: byWeek[0].week.monday,
  };
}

/**
 * Everything worth doing in the next weeks, most important first. Free items
 * (risks and to-dos) come before premium ones (money and opportunities).
 */
export function recommendationsFor(
  data: AppData,
  today: string,
  options: { index?: EngineIndex } = {},
): Recommendation[] {
  if (!data.modelVersions.length) return [];
  const index = options.index ?? engineIndex(data);
  const monday = mondayOf(today);
  const weeks: Week[] = [];
  for (let offset = 0; offset < RECOMMENDATION_WEEKS; offset++) {
    try {
      weeks.push(getWeek(data, addDays(monday, offset * 7), index));
    } catch {
      // A week the rules cannot build is reported on the week screen.
    }
  }
  if (!weeks.length) return [];
  const items = [
    coverageItem(weeks, today),
    lawItem(data, weeks, today),
    restItem(weeks, today),
    sundayItem(data, monday, index),
    lunchItem(data, weeks, today, index),
    publishItem(data, monday, today),
    holidayItem(weeks, today),
    hoursItem(data, weeks[0]),
    overtimeItem(data, weeks, today),
  ].filter((item): item is Recommendation => item !== null);
  return items.sort(
    (a, b) =>
      Number(a.tier === "premium") - Number(b.tier === "premium") ||
      RANK[a.kind] - RANK[b.kind] ||
      a.date.localeCompare(b.date),
  );
}
