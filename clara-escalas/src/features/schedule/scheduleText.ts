/**
 * The words the schedule screens share, so the signup, the settings and the
 * suggestions say the same thing the same way (CLARA 2.15).
 */
import { openMinutes } from "../../domain/teamBrief";
import type { TeamPlan } from "../../domain/teamPlan";
import type { SuggestionStyle } from "../../domain/planShape";
import type {
  OpenHours,
  PersonRule,
  RestRhythm,
  ScheduleTurn,
  SurplusChoice,
} from "../../domain/types";

export const WEEKDAY_WORDS = [
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
  "domingo",
] as const;
const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

export const capital = (text: string) =>
  text ? text[0].toLocaleUpperCase("pt-BR") + text.slice(1) : text;
export const listOf = (words: readonly string[]): string =>
  words.length <= 1
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
export const peopleText = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
export const daysText = (count: number) =>
  `${decimal(count)} ${count === 1 ? "dia" : "dias"}`;
export const decimal = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** "segunda a sábado", "quarta e sexta", "todos os dias". */
export function dayRange(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 7) return "todos os dias";
  const inARow =
    sorted.length > 2 && sorted.at(-1)! - sorted[0] === sorted.length - 1;
  return inARow
    ? `${WEEKDAY_WORDS[sorted[0]]} a ${WEEKDAY_WORDS[sorted.at(-1)!]}`
    : listOf(sorted.map((day) => WEEKDAY_WORDS[day]));
}
/** "de segunda a sábado", "na sexta e no sábado", "todos os dias". */
export function onDays(days: readonly number[]): string {
  const range = dayRange(days);
  if (days.length === 7) return range;
  if (range.includes(" a ")) return `de ${range}`;
  return listOf(
    [...days]
      .sort((a, b) => a - b)
      .map((day) => `${day > 4 ? "no" : "na"} ${WEEKDAY_WORDS[day]}`),
  );
}

/** "08:00" → "8h", "13:15" → "13h15". */
export const clock = (value: string) => {
  const [hour, minute] = value.split(":");
  return `${Number(hour)}h${minute && minute !== "00" ? minute : ""}`;
};
export const rangeText = (hours: OpenHours) =>
  hours.start === hours.end
    ? "24 horas"
    : `${clock(hours.start)} às ${clock(hours.end)}`;
/** 1950 → "32h30", 1920 → "32 h". */
export function hoursText(minutes: number): string {
  const total = Math.round(minutes);
  const rest = total % 60;
  return rest
    ? `${Math.floor(total / 60)}h${String(rest).padStart(2, "0")}`
    : `${total / 60} h`;
}

/** "Seg a sex 8h às 18h · sáb 8h às 12h", the opening hours in one line. */
export function openingText(open: readonly (OpenHours | null)[]): string {
  const groups: { hours: OpenHours; days: number[] }[] = [];
  for (const day of WEEK) {
    const hours = open[day];
    if (!hours) continue;
    const last = groups.find(
      (group) =>
        group.hours.start === hours.start && group.hours.end === hours.end,
    );
    if (last) last.days.push(day);
    else groups.push({ hours, days: [day] });
  }
  return groups
    .map(
      (group, index) =>
        `${index ? dayRange(group.days) : capital(dayRange(group.days))}, ${rangeText(group.hours)}`,
    )
    .join(" · ");
}
export const openHoursPerWeek = (open: readonly (OpenHours | null)[]) =>
  open.reduce((sum, hours) => sum + (hours ? openMinutes(hours) : 0), 0);

/** What sets a person apart, in a few words; "" when it is the team's rule. */
export function personRuleText(
  rule: PersonRule | undefined,
  weeklyHours: number | undefined,
  turns: readonly Pick<ScheduleTurn, "label">[],
  lunch?: { start: string; minutes: number },
): string {
  const parts: string[] = [];
  if (rule?.relief)
    parts.push(
      rule.workDays ? `Folguista, até ${daysText(rule.workDays)}` : "Folguista",
    );
  else if (rule?.workDays) parts.push(`${daysText(rule.workDays)} por semana`);
  if (weeklyHours !== undefined) parts.push(`até ${decimal(weeklyHours)} h`);
  if (lunch)
    parts.push(
      `almoço ${lunch.minutes < 60 ? `${lunch.minutes} min` : hoursText(lunch.minutes)} (${clock(lunch.start)})`,
    );
  if (rule?.turn !== undefined && turns[rule.turn] && turns.length > 1)
    parts.push(`sempre ${turns[rule.turn].label.toLocaleLowerCase("pt-BR")}`);
  if (rule?.restDays?.length)
    parts.push(`folga ${listOf(rule.restDays.map((d) => WEEKDAY_WORDS[d]))}`);
  return parts.join(" · ");
}

/** "1 pessoa na sexta e no sábado, 2 no domingo", from how many a day misses. */
export function peopleByDay(missing: readonly number[]): string {
  const counts = [...new Set(missing.filter((people) => people > 0))].sort(
    (a, b) => a - b,
  );
  return listOf(
    counts.map(
      (count, index) =>
        `${index ? count : peopleText(count)} ${onDays(WEEK.filter((day) => missing[day] === count))}`,
    ),
  );
}
/** What is missing in a plan, day by day, in one sentence. */
export function gapSentence({ report }: Pick<TeamPlan, "report">): string {
  const { missing, blocks, weeks } = report;
  const always = missing.every((week) =>
    week.every((people, day) => people === missing[0][day]),
  );
  const fewest = missing[0].find((people) => people > 0) ?? 0;
  if (always)
    return `${fewest === 1 ? "Falta" : "Faltam"} ${peopleByDay(missing[0])}, toda semana.`;
  const short = missing.filter((week) => week.some((people) => people > 0));
  const days = WEEK.filter((day) => short.some((week) => week[day] > 0));
  const often =
    short.length === blocks
      ? "Toda semana"
      : `Em ${(short.length * weeks) / blocks} de cada ${weeks} semanas`;
  return `${often} falta gente ${onDays(days)}.`;
}

/** Lowest and highest of a list as one phrase: "3 a 4 dias", "5 dias". */
export function spanText(
  low: number,
  high: number,
  unit: (value: number) => string,
): string {
  return low === high ? unit(low) : `${decimal(low)} a ${unit(high)}`;
}

/** What people really work, for the verdict of a plan. */
export function workloadText(plan: TeamPlan): string {
  const regular = plan.report.people.filter(
    (_, index) => !plan.input.people[index].relief,
  );
  const people = regular.length ? regular : plan.report.people;
  const days = people.flatMap((person) => [person.minDays, person.maxDays]);
  const average =
    people.reduce((sum, person) => sum + person.averageMinutes, 0) /
    people.length;
  return `${spanText(Math.min(...days), Math.max(...days), daysText)} por semana cada, ${hoursText(Math.round(average / 30) * 30)} em média`;
}

/* The names of the choices, the same in the editor and in the summaries. */
export const STYLE_TEXT: Record<
  SuggestionStyle,
  { label: string; hint: string }
> = {
  balanced: { label: "Equilibrada", hint: "tudo dividido por igual" },
  together: { label: "Folgas juntas", hint: "dois dias seguidos" },
  weekends: { label: "Fins de semana", hint: "mais sábados e domingos" },
};
export const RHYTHM_TEXT: Record<RestRhythm, { label: string; hint: string }> =
  {
    rotating: {
      label: "Giram entre as pessoas",
      hint: "Todo mundo passa pelos mesmos dias. Mais justo.",
    },
    fixed: {
      label: "Sempre nos mesmos dias",
      hint: "Cada pessoa sabe a sua folga de cor.",
    },
    hybrid: {
      label: "Fixas, com fim de semana em rodízio",
      hint: "Folga da semana igual; o fim de semana reveza.",
    },
  };

export const SURPLUS_TEXT: Record<
  SurplusChoice,
  { label: string; hint: string }
> = {
  exact: {
    label: "Só a gente necessária",
    hint: "Cada dia com o número que você pediu, e a equipe folga mais.",
  },
  "half-days": {
    label: "Horário reduzido",
    hint: "Todos vêm, alguns por meio período. Mesma gente a cada hora.",
  },
  reinforce: {
    label: "Reforço nos dias cheios",
    hint: "Todos trabalham os dias da regra; os dias cheios ganham mais gente.",
  },
};
