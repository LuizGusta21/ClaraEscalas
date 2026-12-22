import { useState } from "react";
import { DAY_NAMES } from "../../domain/dates";
import { timeMinutes } from "../../domain/hours";
import {
  openMinutes,
  singleTurnProblem,
  staggeredEdge,
  usualHours,
} from "../../domain/teamBrief";
import type { OpenHours } from "../../domain/types";
import {
  hoursForNewDay,
  openDaysIn,
  type AnswersChange,
  type ScheduleAnswers,
} from "./answers";
import { Choices, DayToggles, TimeField } from "./controls";
import { capital, dayRange, hoursText, openHoursPerWeek } from "./scheduleText";
import "./schedule.css";

const PRESETS: { value: string; label: string; days: number[] }[] = [
  { value: "0,1,2,3,4", label: "Segunda a sexta", days: [0, 1, 2, 3, 4] },
  { value: "0,1,2,3,4,5", label: "Segunda a sábado", days: [0, 1, 2, 3, 4, 5] },
  {
    value: "0,1,2,3,4,5,6",
    label: "Todos os dias",
    days: [0, 1, 2, 3, 4, 5, 6],
  },
];
const LUNCHES = [30, 60, 90, 120];
/** Half of the team alone at each end of the day, at most this long. */
const LONGEST_EDGE = 180;

const sameHours = (a: OpenHours | null, b: OpenHours | null) =>
  a?.start === b?.start && a?.end === b?.end;
/** Days with one line on the screen: the working days together, or each one. */
function rowsOf(
  open: ScheduleAnswers["open"],
  perDay: boolean,
): { days: number[]; label: string }[] {
  const days = openDaysIn(open);
  const week = days.filter((day) => day < 5);
  const joined = !perDay && week.length > 1;
  return [
    ...(joined
      ? [{ days: week, label: capital(dayRange(week)) }]
      : week.map((day) => ({ days: [day], label: DAY_NAMES[day] }))),
    ...days
      .filter((day) => day > 4)
      .map((day) => ({ days: [day], label: DAY_NAMES[day] })),
  ];
}
const weekdaysDiffer = (open: ScheduleAnswers["open"]) => {
  const week = openDaysIn(open).filter((day) => day < 5);
  return week.some((day) => !sameHours(open[day], open[week[0]]));
};

/**
 * When the business works: only the open days, opening/closing hours, and
 * lunch duration. How the team splits across the day is decided afterwards,
 * once the real team and daily demand are known (DayDivision).
 */
export default function OpeningHours({
  answers,
  onChange,
  weeklyMinutes,
}: {
  answers: ScheduleAnswers;
  onChange: AnswersChange;
  /** Weekly limit of the team, to keep staggered split aligned when hours change. */
  weeklyMinutes: number;
}) {
  const { open, breakMinutes } = answers;
  const [perDay, setPerDay] = useState(() => weekdaysDiffer(open));
  const usual = usualHours({ open });
  const days = openDaysIn(open);
  const differ = weekdaysDiffer(open);
  const rows = rowsOf(open, perDay || differ);

  // Keep `split` valid whenever days, hours, or lunch duration change so Step 2
  // never traps the manager with an invalid single-shift rule.
  const splitPatch = (
    nextOpen: ScheduleAnswers["open"],
    nextBreak: number,
  ): Partial<ScheduleAnswers> => {
    const nextDays = openDaysIn(nextOpen);
    const nextAlone = nextDays.some((day) =>
      Boolean(singleTurnProblem(nextOpen[day]!, nextBreak)),
    );
    const nextEdge = usualHours({ open: nextOpen })
      ? staggeredEdge(
          { open: nextOpen, breakMinutes: nextBreak, workDays: answers.workDays },
          weeklyMinutes,
        )
      : 0;
    const nextCanStagger = nextEdge >= 15 && nextEdge <= LONGEST_EDGE;
    const nextSplit =
      answers.split === "staggered" && !nextCanStagger
        ? nextAlone
          ? undefined
          : (1 as const)
        : answers.split === 1 && nextAlone
          ? undefined
          : answers.split === undefined && !nextAlone
            ? (1 as const)
            : answers.split;
    return nextSplit !== answers.split
      ? { split: nextSplit, turnHours: undefined, turnDelta: undefined }
      : {};
  };

  // The same start and end mean the day never closes: then it runs midnight
  // to midnight, so each turn stays on the day it is written in.
  const setHours = (targets: readonly number[], hours: OpenHours) => {
    const nextOpen = open.map((current, day) =>
      !targets.includes(day)
        ? current
        : hours.start === hours.end
          ? { start: "00:00", end: "00:00" }
          : { ...hours },
    );
    onChange({
      open: nextOpen,
      ...splitPatch(nextOpen, breakMinutes),
    });
  };
  const setDays = (wanted: readonly number[]) => {
    const nextOpen = open.map((hours, day) =>
      wanted.includes(day) ? (hours ?? hoursForNewDay(open)) : null,
    );
    onChange({
      open: nextOpen,
      ...splitPatch(nextOpen, breakMinutes),
    });
  };
  const lunches = LUNCHES.includes(breakMinutes)
    ? LUNCHES
    : [...LUNCHES, breakMinutes].sort((a, b) => a - b);

  return (
    <div className="sb-block sb-opening">
      <section>
        <h2>Em quais dias?</h2>
        <Choices
          label="Dias de funcionamento"
          hideLabel
          value={days.join(",")}
          options={PRESETS}
          onChange={(value) =>
            setDays(PRESETS.find((preset) => preset.value === value)!.days)
          }
        />
        <DayToggles
          label="Abre"
          names={DAY_NAMES}
          value={days}
          onToggle={(day) =>
            setDays(
              days.includes(day)
                ? days.filter((other) => other !== day)
                : [...days, day],
            )
          }
        />
        {!days.length && (
          <p className="sb-problem" role="alert">
            Escolha pelo menos um dia de funcionamento.
          </p>
        )}
      </section>

      {usual && (
        <>
          <section>
            <div className="sb-title-row">
              <h2>Em que horário?</h2>
              <span className="sb-total">
                {hoursText(openHoursPerWeek(open))} abertas por semana
              </span>
            </div>
            <div className="sb-hours">
              {rows.map(({ days: group, label }) => {
                const hours = open[group[0]]!;
                const allDay = hours.start === hours.end;
                return (
                  <div
                    className="sb-hours-row"
                    key={label}
                    role="group"
                    aria-label={label}
                  >
                    <div className="sb-hours-name">
                      <strong className={group[0] === 6 ? "is-sunday" : ""}>
                        {label}
                      </strong>
                      <small>
                        {allDay
                          ? "Não fecha"
                          : `${hoursText(openMinutes(hours))} abertas${timeMinutes(hours.end) < timeMinutes(hours.start) ? ", fecha no dia seguinte" : ""}`}
                      </small>
                    </div>
                    <div className="sb-hours-fields">
                      {!allDay && (
                        <>
                          <TimeField
                            label={`Abre · ${label}`}
                            value={hours.start}
                            onChange={(start) =>
                              setHours(group, { ...hours, start })
                            }
                          />
                          <span aria-hidden="true">até</span>
                          <TimeField
                            label={`Fecha · ${label}`}
                            value={hours.end}
                            onChange={(end) =>
                              setHours(group, { ...hours, end })
                            }
                          />
                        </>
                      )}
                      <button
                        type="button"
                        className="sb-all-day"
                        aria-pressed={allDay}
                        aria-label={`24 horas · ${label}`}
                        onClick={() =>
                          setHours(
                            group,
                            allDay
                              ? { start: "08:00", end: "18:00" }
                              : { start: "00:00", end: "00:00" },
                          )
                        }
                      >
                        24 h
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {days.filter((day) => day < 5).length > 1 && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  if (perDay || differ) {
                    const week = days.filter((day) => day < 5);
                    setHours(week, open[week[0]]!);
                    setPerDay(false);
                  } else setPerDay(true);
                }}
              >
                {perDay || differ
                  ? "Usar o mesmo horário de segunda a sexta"
                  : "Algum dia da semana tem outro horário"}
              </button>
            )}
          </section>

          <section>
            <h2>Quanto tempo de almoço?</h2>
            <p className="sb-hint">
              Para quem trabalha mais de 6 horas no dia.
            </p>
            <Choices
              label="Tempo de almoço"
              hideLabel
              value={breakMinutes}
              options={lunches.map((value) => ({
                value,
                label: value < 60 ? `${value} min` : hoursText(value),
                name: `Almoço de ${value} minutos`,
              }))}
              onChange={(value) =>
                onChange({ breakMinutes: value, ...splitPatch(open, value) })
              }
            />
            {breakMinutes < 60 && (
              <p className="sb-hint">
                Menos de 1 hora de almoço precisa de acordo ou convenção
                coletiva (CLT, art. 611-A).
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
