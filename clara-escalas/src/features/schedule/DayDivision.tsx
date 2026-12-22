import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { needOfAnswer } from "../../domain/demandAnswer";
import { clockOf, liquidMinutes, timeMinutes } from "../../domain/hours";
import {
  divideDay,
  LONGEST_NET_DAY,
  openMinutes,
  shiftOver,
  singleTurnProblem,
  splitOf,
  staggeredEdge,
  suggestedSplit,
  turnLabels,
  usualHours,
} from "../../domain/teamBrief";
import type { OpenHours, ScheduleTurn, TeamBrief } from "../../domain/types";
import {
  briefOf,
  moveTurnChange,
  openDaysIn,
  turnHoursOf,
  type AnswersChange,
  type ScheduleAnswers,
} from "./answers";
import { Choices, TimeField, type Choice } from "./controls";
import {
  capital,
  clock,
  dayRange,
  hoursText,
  peopleText,
  rangeText,
  spanText,
} from "./scheduleText";
import "./schedule.css";

/** Half of the team alone at each end of the day, at most this long. */
const LONGEST_EDGE = 180;

const sameHours = (a: OpenHours | null, b: OpenHours | null) =>
  a?.start === b?.start && a?.end === b?.end;

const breakSummary = (minutes: number) =>
  minutes <= 0
    ? "sem intervalo"
    : minutes < 60
      ? `${minutes} min de pausa`
      : `${hoursText(minutes)} de almoço`;

function turnPeopleRange(turn: ScheduleTurn): string | null {
  const counts = turn.need.filter(
    (count, day) => count > 0 && turn.shifts[day] !== null,
  );
  if (!counts.length) return null;
  const min = Math.min(...counts);
  const max = Math.max(...counts);
  return `${spanText(min, max, peopleText)} por dia`;
}

/**
 * How the team covers the opening hours of the day, shown once the manager
 * has already told us who works today and how many people each day needs.
 */
export default function DayDivision({
  answers,
  onChange,
  weeklyMinutes,
}: {
  answers: ScheduleAnswers;
  onChange: AnswersChange;
  /** Weekly limit of the team, for the staggered hours. */
  weeklyMinutes: number;
}) {
  const { open, breakMinutes } = answers;
  const usual = usualHours({ open });
  const days = openDaysIn(open);
  const minutes = usual ? openMinutes(usual) : 0;
  const split = splitOf(answers);
  const alone = days
    .map((day) => singleTurnProblem(open[day]!, breakMinutes))
    .find(Boolean);
  // Only expand automatically when one single shift cannot legally cover the day.
  const mustDivide = Boolean(alone);
  const [dividing, setDividing] = useState(split !== 1);
  if (!usual || !days.length) return null;

  const answered = answers.demand.normal !== null;
  const need = answered
    ? needOfAnswer(answers.demand, open)
    : open.map((hours) => (hours ? 2 : 0));
  const maxAtOnce = Math.max(0, ...days.map((day) => need[day]));
  const brief: TeamBrief = {
    ...briefOf(answers),
    atOnce: need,
  };
  const division = divideDay(brief, weeklyMinutes);
  const edge = staggeredEdge(
    { open, breakMinutes, workDays: answers.workDays },
    weeklyMinutes,
  );
  const turnsText = (count: 2 | 3) =>
    turnHoursOf({ ...answers, split: count })
      .map((turn) => rangeText(turn))
      .join(" · ");
  const wholeDay = shiftOver(timeMinutes(usual.start), minutes, breakMinutes);
  const longestOpen = Math.max(...days.map((day) => openMinutes(open[day]!)));
  const canStagger =
    edge >= 15 &&
    edge <= LONGEST_EDGE &&
    2 * (longestOpen - edge) >= longestOpen &&
    (!answered || maxAtOnce >= 2);
  const staggeredNet = canStagger
    ? liquidMinutes(
        shiftOver(timeMinutes(usual.start), minutes - edge, breakMinutes),
      )
    : 0;
  const twoTurnSample = turnHoursOf({ ...answers, split: 2 })[0];
  const twoTurnNet = twoTurnSample
    ? liquidMinutes(
        shiftOver(
          timeMinutes(twoTurnSample.start),
          openMinutes(twoTurnSample),
          breakMinutes,
        ),
      )
    : 0;
  const twoTurnOver =
    twoTurnNet > LONGEST_NET_DAY ||
    days.some((day) =>
      divideDay({ ...brief, split: 2, turnHours: undefined }, weeklyMinutes)
        .turns.some((turn) => {
          const shift = turn.shifts[day];
          return shift !== null && liquidMinutes(shift) > LONGEST_NET_DAY;
        }),
    );
  const suggested: ScheduleAnswers["split"] =
    mustDivide && canStagger ? "staggered" : suggestedSplit(minutes);
  const tag = (value: ScheduleAnswers["split"]) =>
    mustDivide && value === suggested ? (
      <em className="sb-tag">Sugestão</em>
    ) : null;
  const ways: Choice<string>[] = [
    {
      value: "1",
      label: "Mesmo horário para todos",
      hint: alone
        ? "Uma pessoa sozinha passaria de 10 h por dia"
        : `${rangeText(usual)}, ${hoursText(liquidMinutes(wholeDay))} de trabalho (sem turnos)`,
      disabled: Boolean(alone),
    },
    ...(canStagger
      ? [
          {
            value: "staggered",
            label: <>Entradas escalonadas {tag("staggered")}</>,
            name: "Entradas escalonadas",
            hint: `Uns entram às ${clock(usual.start)}, outros saem às ${clock(usual.end)} · ${hoursText(staggeredNet)} por pessoa (mesma equipe)`,
          },
        ]
      : []),
    ...(minutes >= 360
      ? [
          {
            value: "2",
            label: <>2 turnos {tag(2)}</>,
            name: "2 turnos",
            hint: twoTurnOver
              ? "Em 2 turnos, cada jornada passaria de 10 h líquidas — divida em 3 turnos"
              : `${turnsText(2)} · 2 equipes no dia (${hoursText(twoTurnNet)} por turno)`,
            disabled: twoTurnOver && split !== 2,
          },
        ]
      : []),
    ...(minutes >= 720
      ? [
          {
            value: "3",
            label: <>3 turnos {tag(3)}</>,
            name: "3 turnos",
            hint: `${turnsText(3)} · 3 equipes no dia`,
          },
        ]
      : []),
  ];
  const chooseSplit = (value: string) =>
    onChange({
      split: value === "staggered" ? "staggered" : (Number(value) as 1 | 2 | 3),
      turnHours: undefined,
      turnDelta: undefined,
      variant: 0,
    });
  const turnHours = turnHoursOf(answers);
  const labels = turnLabels(turnHours);
  const overlapMinutes = Math.max(0, minutes - 2 * edge);
  const openPanel = mustDivide || dividing;

  return (
    <section className="sb-block sb-division">
      {mustDivide ? (
        <>
          <h2>Como a equipe cobre esse horário?</h2>
          <p className="sb-hint">
            São {hoursText(minutes)} abertas por dia — mais do que uma pessoa
            pode fazer sozinha.
          </p>
        </>
      ) : (
        <button
          type="button"
          className="sb-disclosure"
          aria-expanded={openPanel}
          onClick={() => setDividing(!openPanel)}
        >
          <span>
            <strong>
              {split === 1
                ? "Trabalhar em horários diferentes ou turnos (opcional)"
                : "Divisão do dia"}
            </strong>
            <small>
              {split === 1
                ? `Hoje todo mundo segue o horário da loja (${rangeText(usual)}). Só abra se quiser escalonar entradas ou criar turnos.`
                : split === "staggered"
                  ? `Entradas escalonadas · toque para ${openPanel ? "recolher" : "ajustar"}`
                  : `${split} turnos · toque para ${openPanel ? "recolher" : "ajustar"}`}
            </small>
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      )}
      {openPanel && (
        <Choices
          label="Divisão do dia"
          hideLabel
          look="cards"
          value={String(split)}
          options={ways}
          onChange={chooseSplit}
        />
      )}
      {split === "staggered" && edge >= 15 && division.turns.length > 1 && (
        <>
          <div className="sb-turns">
            {division.turns.map((turn, index) => {
              const sample =
                turn.shifts.find(
                  (shift, day) => shift && sameHours(open[day], usual),
                ) ?? turn.shifts.find(Boolean);
              if (!sample) return null;
              const headcount = answered ? turnPeopleRange(turn) : null;
              return (
                <div className="sb-turn" key={turn.label}>
                  <i
                    className={`turn-dot turn-${index}`}
                    aria-hidden="true"
                  />
                  <strong>{turn.label}</strong>
                  <span>
                    {rangeText(sample)} · {hoursText(liquidMinutes(sample))} de
                    trabalho ({breakSummary(sample.breakMinutes)})
                  </span>
                  {headcount && (
                    <em className="sb-turn-count">{headcount}</em>
                  )}
                </div>
              );
            })}
          </div>
          <p className="sb-hint">
            {overlapMinutes > 0
              ? `De ${clock(clockOf(timeMinutes(usual.start) + edge))} às ${clock(clockOf(timeMinutes(usual.end) - edge))} (${hoursText(overlapMinutes)} no meio do dia), as duas turmas trabalham juntas. Só nas pontas (${clock(usual.start)}–${clock(clockOf(timeMinutes(usual.start) + edge))} e ${clock(clockOf(timeMinutes(usual.end) - edge))}–${clock(usual.end)}) fica metade da equipe.`
              : `Metade abre às ${clock(usual.start)} e metade fecha às ${clock(usual.end)}.`}
          </p>
        </>
      )}
      {turnHours.length > 1 && (
        <>
          <div className="sb-turns">
            {turnHours.map((turn, index) => {
              const turnData = division.turns[index];
              const sample = turnData?.shifts.find(
                (shift, day) => shift && sameHours(open[day], usual),
              );
              const headcount =
                answered && turnData ? turnPeopleRange(turnData) : null;
              return (
                <div className="sb-turn" key={labels[index]}>
                  <i
                    className={`turn-dot turn-${index}`}
                    aria-hidden="true"
                  />
                  <strong>{labels[index]}</strong>
                  <span>
                    {rangeText(turn)}
                    {sample
                      ? ` · ${hoursText(liquidMinutes(sample))} de trabalho`
                      : ""}
                    {headcount ? ` · ${headcount}` : ""}
                  </span>
                  {index < turnHours.length - 1 && (
                    <label>
                      <small>troca às</small>
                      <TimeField
                        label={`Troca de ${labels[index]} para ${labels[index + 1]}`}
                        value={turn.end}
                        onChange={(at) =>
                          onChange({
                            split: turnHours.length as 2 | 3,
                            turnHours: moveTurnChange(answers, index, at),
                            variant: 0,
                          })
                        }
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {timeMinutes(usual.end) < timeMinutes(usual.start) &&
            Math.abs(openMinutes(turnHours[0]) - openMinutes(turnHours[1])) >=
              60 && (
              <p className="sb-hint">
                A troca ficou antes da meia-noite para que o turno comece no
                mesmo dia; se preferir outro horário, ajuste em “troca às”.
              </p>
            )}
        </>
      )}
      {split === "staggered" &&
        answered &&
        days.some(
          (day) =>
            need[day] === 1 &&
            Boolean(singleTurnProblem(open[day]!, breakMinutes)),
        ) && (
          <p className="sb-problem" role="status">
            Há um dia longo com apenas 1 pessoa: em entradas escalonadas, o
            fechamento ficaria sem cobertura. Para cobrir o dia inteiro com 1
            pessoa por vez, escolha 2 turnos.
          </p>
        )}
      {division.commonDays.length > 0 && (
        <p className="sb-hint">
          {capital(dayRange(division.commonDays))}: quem está na escala trabalha
          o dia todo.
        </p>
      )}
    </section>
  );
}
