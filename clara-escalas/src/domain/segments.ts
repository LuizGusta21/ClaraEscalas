import type { DemandProfile, ProfileLevel } from "./demandProfile";
import type { OpenHours } from "./types";

/**
 * Starting patterns by type of business (CLARA 2.5).
 *
 * Each pattern says, in the same three levels as the movement questionnaire
 * (−1 calmer, 0 usual, 1 busier), which weekdays, parts of the month and
 * months tend to differ in that kind of business. They are common, qualitative
 * patterns offered as a first answer that the manager confirms or changes. They
 * are not market statistics and carry no people counts: how many people each
 * kind of day asks for always comes from the manager.
 */
export interface Segment {
  id: string;
  label: string;
  /** Short example list shown under the label. */
  examples: string;
  /** Monday … Sunday. */
  weekdays: ProfileLevel[];
  /** Days 1–10, 11–20, 21 to the end. */
  monthParts: ProfileLevel[];
  /** January … December. */
  months: ProfileLevel[];
  holidayEves: boolean;
  /** Common opening hours, Monday … Sunday (null: closed): a starting point. */
  hours: (OpenHours | null)[];
  /** What is usual on the holidays, for the signup to start from (2.15). */
  onHolidays: "open" | "closed";
  /** One practical tip for the schedule. */
  tip: string;
}

const flatYear: ProfileLevel[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const year = (busy: number[] = [], calm: number[] = []): ProfileLevel[] =>
  flatYear.map((_, month) =>
    busy.includes(month) ? 1 : calm.includes(month) ? -1 : 0,
  );

type Hours = [start: string, end: string] | null;
/** Hours of the working days, of Saturday and of Sunday. */
const hoursOf = (weekdays: Hours, saturday: Hours, sunday: Hours) =>
  [weekdays, weekdays, weekdays, weekdays, weekdays, saturday, sunday].map(
    (hours) => (hours ? { start: hours[0], end: hours[1] } : null),
  );

export const SEGMENTS: readonly Segment[] = [
  {
    id: "loterica",
    label: "Lotérica ou correspondente",
    examples: "lotérica, correspondente bancário, pagamentos",
    weekdays: [1, 0, 0, 0, 1, 0, -1],
    monthParts: [1, 0, 1],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["08:00", "18:00"], ["08:00", "12:00"], null),
    onHolidays: "closed",
    tip: "Começo e fim do mês concentram pagamentos e vencimentos: evite folgas nesses dias.",
  },
  {
    id: "padaria",
    label: "Padaria ou confeitaria",
    examples: "padaria, confeitaria, café",
    weekdays: [0, 0, 0, 0, 0, 1, 1],
    monthParts: [1, 0, 0],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["06:00", "20:00"], ["06:00", "20:00"], ["06:00", "13:00"]),
    onHolidays: "open",
    tip: "Fim de semana e vésperas de feriado pedem mais gente cedo: folgas ficam melhor no meio da semana.",
  },
  {
    id: "mercado",
    label: "Mercado ou mercearia",
    examples: "supermercado, mercearia, hortifrúti, açougue",
    weekdays: [-1, -1, 0, 0, 1, 1, 0],
    monthParts: [1, 0, 0],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["07:00", "20:00"], ["07:00", "20:00"], ["07:00", "13:00"]),
    onHolidays: "open",
    tip: "Salário no começo do mês e sexta e sábado enchem o caixa: segunda e terça costumam aguentar menos gente.",
  },
  {
    id: "restaurante",
    label: "Restaurante ou lanchonete",
    examples: "restaurante, lanchonete, pizzaria, delivery",
    weekdays: [-1, -1, 0, 0, 1, 1, 1],
    monthParts: [1, 0, 0],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["11:00", "22:00"], ["11:00", "22:00"], ["11:00", "22:00"]),
    onHolidays: "open",
    tip: "Sexta a domingo concentram o movimento: segunda e terça são os dias naturais de folga.",
  },
  {
    id: "bar",
    label: "Bar ou casa noturna",
    examples: "bar, choperia, casa de shows",
    weekdays: [-1, -1, -1, 0, 1, 1, 0],
    monthParts: [1, 0, -1],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["17:00", "00:00"], ["17:00", "00:00"], ["17:00", "00:00"]),
    onHolidays: "open",
    tip: "Quinta a sábado pedem reforço; o começo da semana costuma ser calmo.",
  },
  {
    id: "farmacia",
    label: "Farmácia ou drogaria",
    examples: "farmácia, drogaria, manipulação",
    weekdays: [1, 0, 0, 0, 0, -1, -1],
    monthParts: [1, 0, 0],
    months: year([5, 6]),
    holidayEves: false,
    hours: hoursOf(["08:00", "20:00"], ["08:00", "20:00"], ["08:00", "13:00"]),
    onHolidays: "open",
    tip: "Segunda e o começo do mês costumam ter mais gente; no inverno a procura sobe.",
  },
  {
    id: "varejo",
    label: "Loja ou varejo",
    examples: "roupas, calçados, presentes, eletrônicos",
    weekdays: [-1, -1, 0, 0, 0, 1, 0],
    monthParts: [1, 0, 0],
    months: year([4, 10, 11], [0, 1]),
    holidayEves: true,
    hours: hoursOf(["09:00", "18:00"], ["09:00", "13:00"], null),
    onHolidays: "closed",
    tip: "Sábado, Dia das Mães, Black Friday e dezembro pedem mais gente; janeiro e fevereiro são bons para férias.",
  },
  {
    id: "beleza",
    label: "Salão, barbearia ou estética",
    examples: "salão, barbearia, manicure, estética",
    weekdays: [-1, -1, 0, 0, 1, 1, 0],
    monthParts: [1, 0, 0],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["09:00", "19:00"], ["09:00", "18:00"], null),
    onHolidays: "closed",
    tip: "Sexta e sábado lotam a agenda: segunda e terça são os dias mais tranquilos para folgas.",
  },
  {
    id: "posto",
    label: "Posto de combustível",
    examples: "posto, loja de conveniência, lava-jato",
    weekdays: [0, 0, 0, 0, 1, 0, 0],
    monthParts: [1, 0, 0],
    months: year([0, 6, 11]),
    holidayEves: true,
    hours: hoursOf(["06:00", "22:00"], ["06:00", "22:00"], ["06:00", "22:00"]),
    onHolidays: "open",
    tip: "Véspera de feriado e férias escolares aumentam o movimento: planeje as férias da equipe fora desses meses.",
  },
  {
    id: "academia",
    label: "Academia ou estúdio",
    examples: "academia, pilates, crossfit, natação",
    weekdays: [1, 1, 0, 0, -1, -1, -1],
    monthParts: [0, 0, 0],
    months: year([0, 1, 2], [5, 6, 11]),
    holidayEves: false,
    hours: hoursOf(["06:00", "22:00"], ["08:00", "14:00"], null),
    onHolidays: "closed",
    tip: "Começo da semana e começo do ano enchem a academia; sexta e fim de semana pedem menos gente.",
  },
  {
    id: "saude",
    label: "Clínica, consultório ou laboratório",
    examples: "clínica, consultório, laboratório, pet",
    weekdays: [1, 0, 0, 0, -1, -1, -1],
    monthParts: [0, 0, 0],
    months: year([], [0, 11]),
    holidayEves: false,
    hours: hoursOf(["08:00", "18:00"], ["08:00", "12:00"], null),
    onHolidays: "closed",
    tip: "Segunda costuma acumular a procura do fim de semana; dezembro e janeiro são mais calmos.",
  },
  {
    id: "oficina",
    label: "Oficina ou serviços",
    examples: "oficina, autopeças, assistência técnica",
    weekdays: [1, 0, 0, 0, 0, -1, -1],
    monthParts: [0, 0, 0],
    months: year([11]),
    holidayEves: true,
    hours: hoursOf(["08:00", "18:00"], ["08:00", "12:00"], null),
    onHolidays: "closed",
    tip: "Segunda e as semanas antes de feriados e viagens pedem mais gente.",
  },
  {
    id: "industria",
    label: "Indústria, produção ou logística",
    examples: "fábrica, produção, depósito, transportadora",
    weekdays: [0, 0, 0, 0, 0, 0, 0],
    monthParts: [0, 0, 0],
    months: flatYear,
    holidayEves: false,
    hours: hoursOf(["07:00", "17:00"], null, null),
    onHolidays: "closed",
    tip: "A produção costuma seguir os pedidos: marque nas próximas perguntas os meses de mais encomendas.",
  },
  {
    id: "rural",
    label: "Fazenda ou propriedade rural",
    examples: "fazenda, sítio, granja, agroindústria",
    weekdays: [0, 0, 0, 0, 0, 0, 0],
    monthParts: [0, 0, 0],
    months: flatYear,
    holidayEves: false,
    hours: hoursOf(["06:00", "16:00"], ["06:00", "16:00"], ["06:00", "16:00"]),
    onHolidays: "open",
    tip: "Marque nas próximas perguntas os meses de plantio e colheita: é neles que a equipe mais faz falta.",
  },
  {
    id: "outro",
    label: "Outro tipo de negócio",
    examples: "comece com tudo normal e ajuste",
    weekdays: [0, 0, 0, 0, 0, 0, 0],
    monthParts: [0, 0, 0],
    months: flatYear,
    holidayEves: false,
    hours: hoursOf(["08:00", "18:00"], ["08:00", "12:00"], null),
    onHolidays: "closed",
    tip: "Marque os dias e as épocas que você sabe que mudam; o resto conta como normal.",
  },
];

export const segmentOf = (id: string | undefined): Segment | undefined =>
  id ? SEGMENTS.find((segment) => segment.id === id) : undefined;

export function validateSegment(id: string | undefined): void {
  if (id !== undefined && !segmentOf(id))
    throw new Error("Escolha um tipo de negócio da lista.");
}

/**
 * Applies a segment's levels to a profile draft, keeping the people counts and
 * the note. Closed weekdays stay usual.
 */
export function applySegment(
  profile: DemandProfile,
  segment: Segment,
  openDays: readonly number[],
): DemandProfile {
  return {
    ...profile,
    weekdays: segment.weekdays.map((level, day) =>
      openDays.includes(day) ? level : 0,
    ),
    monthParts: [...segment.monthParts],
    months: [...segment.months],
    holidayEves: segment.holidayEves,
  };
}

/**
 * Weekday demand level used to place rests: the movement profile when there
 * is one, else the segment pattern; undefined when neither says anything.
 */
export function weekdayPriority(
  profile: Pick<DemandProfile, "weekdays"> | undefined,
  segmentId: string | undefined,
): number[] | undefined {
  const levels = profile?.weekdays ?? segmentOf(segmentId)?.weekdays;
  return levels && levels.some((level) => level !== 0)
    ? [...levels]
    : undefined;
}
