import type { ReactNode } from "react";
import {
  CalendarClock,
  Clock3,
  LifeBuoy,
  SplitSquareVertical,
  TrendingDown,
  UserPlus,
} from "lucide-react";
import { splitOf } from "../../domain/teamBrief";
import type { PlanOption, TeamPlan } from "../../domain/teamPlan";
import {
  daysText,
  peopleByDay,
  peopleText,
  rangeText,
  spanText,
} from "./scheduleText";

/** The words and icons of each way out of a shortage, for every screen. */

/** Lowest and highest work days, and the usual hours, of the regular people. */
export function loadOf(plan: TeamPlan) {
  const regular = plan.report.people.filter(
    (_, index) => !plan.input.people[index].relief,
  );
  const people = regular.length ? regular : plan.report.people;
  return {
    days: spanText(
      Math.min(...people.map((person) => person.minDays)),
      Math.max(...people.map((person) => person.maxDays)),
      daysText,
    ),
    minutes:
      Math.round(
        people.reduce((sum, person) => sum + person.averageMinutes, 0) /
          people.length /
          30,
      ) * 30,
  };
}

export function optionText(
  option: PlanOption,
  plan: TeamPlan,
): { icon: ReactNode; title: string; text: string } {
  const load = loadOf(option.plan);
  switch (option.id) {
    case "staggered":
      return {
        icon: <CalendarClock size={20} />,
        title: "Alternar as entradas",
        text:
          splitOf(plan.brief) === 2
            ? `Metade abre e metade fecha com jornada cheia no meio do dia. A mesma equipe cobre o horário sem dobrar em dois turnos (${load.days} por pessoa).`
            : `Metade abre e metade fecha. O dia de cada um fica mais curto, e todos conseguem trabalhar ${load.days}.`,
      };
    case "two-turns":
      return {
        icon: <SplitSquareVertical size={20} />,
        title: "Dividir o dia em 2 turnos",
        text: `As mesmas pessoas em cada horário, cada uma por meio dia: ${option.plan.turns
          .map((turn) => {
            const shift = turn.shifts.find((entry) => entry !== null)!;
            return rangeText(shift);
          })
          .join(" e ")}.`,
      };
    case "one-more-day":
      return {
        icon: <Clock3 size={20} />,
        title: `Trabalhar até ${daysText(option.brief.workDays)} por semana`,
        text: `Hoje são até ${plan.brief.workDays}. A equipe continua a mesma.`,
      };
    case "relief":
      return option.added.length === 0
        ? {
            icon: <LifeBuoy size={20} />,
            title: "Dar mais dias ao folguista",
            text: `O folguista que você já tem passa a cobrir até ${daysText(option.reliefDays ?? 2)} por semana, sem precisar contratar.`,
          }
        : {
            icon: <LifeBuoy size={20} />,
            title: "Contratar 1 folguista",
            text: `Trabalha até ${daysText(option.reliefDays ?? 1)} por semana, só para cobrir as folgas dos outros.`,
          };
    case "hire":
      return {
        icon: <UserPlus size={20} />,
        title: `Contratar mais ${peopleText(option.added.length)}`,
        text: `Com a mesma regra da equipe, que passa a ter ${option.plan.input.people.length}.`,
      };
    case "fewer":
      return {
        icon: <TrendingDown size={20} />,
        title: "Pedir menos gente em alguns dias",
        text: `${peopleByDay(option.lowered ?? [])}, a menos do que hoje.`,
      };
  }
}

/** The option leaves no day short. */
export const solves = (option: PlanOption) => option.missingPerWeek < 1e-9;
/** The first way that solves it all, or the one that helps the most. */
export const bestOption = (options: readonly PlanOption[]) =>
  options.find(solves) ?? options[0];
