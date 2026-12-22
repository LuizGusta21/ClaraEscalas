import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { DAY_NAMES, SHORT_DAYS } from "../../domain/dates";
import {
  answerDayByDay,
  KIND_INTENSITY,
  kindsInUse,
  needOfAnswer,
  peopleForKind,
  scaleOfAnswer,
  setAllScales,
  setDayScale,
  withPeople,
  type DayKindOfNeed,
  type DemandAnswer,
  type DemandIntensity,
} from "../../domain/demandAnswer";
import {
  MOST_PEOPLE,
  singleTurnProblem,
  splitOf,
  turnLabels,
} from "../../domain/teamBrief";
import {
  openDaysIn,
  turnHoursOf,
  type AnswersChange,
  type ScheduleAnswers,
} from "./answers";
import { Choices, Stepper } from "./controls";
import { onDays, peopleText, rangeText } from "./scheduleText";
import "./schedule.css";

const INTENSITIES: readonly DemandIntensity[] = [5, 4, 3, 2, 1];
const SCALE_WORDS: Record<DemandIntensity, string> = {
  1: "muito calmo",
  2: "calmo",
  3: "normal",
  4: "cheio",
  5: "muito cheio",
};
const PILL_WORD: Record<DemandIntensity, string> = {
  1: "muito calmo",
  2: "calmo",
  3: "normal",
  4: "cheio",
  5: "pico",
};
const KIND_WORDS: Record<DayKindOfNeed, string> = {
  veryCalm: "Nível 1 · Muito calmo",
  calm: "Nível 2 · Calmo",
  normal: "Nível 3 · Normal",
  busy: "Nível 4 · Cheio",
  peak: "Nível 5 · Muito cheio",
};
const MAIN_LABELS: Record<DayKindOfNeed, string> = {
  veryCalm: "Num dia muito calmo (nível 1)",
  calm: "Num dia calmo (nível 2)",
  normal: "Num dia normal (nível 3)",
  busy: "Num dia cheio (nível 4)",
  peak: "Num dia muito cheio (nível 5)",
};
/** Answers one tap away; above them, the buttons count. */
const FEW = [1, 2, 3, 4, 5, 6, 7, 8];

/** One column of people a day (used in exact day-by-day mode). */
function PeopleColumn({ count, scale }: { count: number; scale: number }) {
  return (
    <span className="sb-people" style={{ ["--scale" as string]: scale }}>
      {Array.from({ length: count }, (_, index) => (
        <i key={index} />
      ))}
    </span>
  );
}

/**
 * "Como é o seu movimento?": each day sits on a familiar 1–5 demand scale
 * (click or drag across the bars), and each active level maps to how many
 * people need to work at the same time. Everything else is calculated from it.
 */
export default function DemandEditor({
  answers,
  onChange,
}: {
  answers: ScheduleAnswers;
  onChange: AnswersChange;
}) {
  const { demand, open } = answers;
  const days = openDaysIn(open);
  const scales = scaleOfAnswer(demand);
  const need = needOfAnswer(demand, open);
  const answered = demand.normal !== null;
  const byDay = Boolean(demand.byDay);
  const kinds = kindsInUse(demand, open);
  const main: DayKindOfNeed = kinds.includes("normal") ? "normal" : kinds[0];
  const set = (next: DemandAnswer) => {
    const nextNeed = needOfAnswer(next, open);
    const maxAtOnce = Math.max(0, ...days.map((day) => nextNeed[day]));
    const dropStaggered =
      answers.split === "staggered" &&
      next.normal !== null &&
      maxAtOnce < 2;
    const alone = days.some((day) =>
      Boolean(singleTurnProblem(open[day]!, answers.breakMinutes)),
    );
    onChange({
      demand: next,
      variant: 0,
      ...(dropStaggered
        ? {
            split: alone ? undefined : (1 as const),
            turnHours: undefined,
            turnDelta: undefined,
          }
        : {}),
    });
  };
  const dayScaleMax = Math.max(5, ...days.map((day) => need[day] || 1));
  const setDay = (day: number, value: number) =>
    set({
      ...demand,
      byDay: need.map((people, index) => (index === day ? value : people)),
    });
  const valueOf = (kind: DayKindOfNeed) =>
    kind === "normal" ? demand.normal : peopleForKind(demand, kind);
  const mainValue = answered ? valueOf(main) : null;
  const split = splitOf(answers);
  const turns = turnHoursOf(answers);
  const labels = turnLabels(turns);
  const delta = answers.turnDelta ?? turns.map(() => 0);
  const [differs, setDiffers] = useState(delta.some((value) => value !== 0));
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<{
    day: number;
    level: DemandIntensity;
  } | null>(null);
  const reference = mainValue ?? 1;
  const hasWeekend = days.includes(5) || days.includes(6);

  useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, [dragging]);

  const pickScale = (day: number, level: DemandIntensity) => {
    if (scales[day] !== level) set(setDayScale(demand, day, level));
  };

  return (
    <div className="sb-block sb-demand">
      <section id="setup-need" tabIndex={-1}>
        <h2>Quantas pessoas precisam estar trabalhando ao mesmo tempo?</h2>
        <p className="sb-hint">
          Só quem precisa estar lá na mesma hora, não a equipe inteira.
        </p>
        {!byDay && (
          <>
            <Choices
              label={MAIN_LABELS[main]}
              value={
                mainValue === null
                  ? undefined
                  : FEW.includes(mainValue)
                    ? mainValue
                    : 0
              }
              options={[
                ...FEW.map((value) => ({
                  value,
                  label: value,
                  name: `${peopleText(value)} ao mesmo tempo`,
                })),
                { value: 0, label: "Mais", name: "Mais de 8 pessoas" },
              ]}
              onChange={(value) =>
                set(withPeople(demand, main, value || FEW.length + 1))
              }
            />
            {mainValue !== null && mainValue > FEW.length && (
              <Stepper
                label={KIND_WORDS[main]}
                value={mainValue}
                max={MOST_PEOPLE}
                onChange={(value) => set(withPeople(demand, main, value))}
              />
            )}
          </>
        )}
      </section>

      <section>
        <h2>Como varia o movimento na semana?</h2>
        <p className="sb-hint">
          {byDay
            ? "Ajuste com + e − quantas pessoas precisam estar juntas em cada dia."
            : "Escolha de 1 (muito calmo) a 5 (muito cheio): clique na altura da barra ou arraste pelos dias."}
        </p>
        {!byDay && (
          <div
            className="sb-week-presets"
            role="group"
            aria-label="Atalhos de movimento da semana"
          >
            <button
              type="button"
              className="button secondary small"
              onClick={() => set(setAllScales(demand, [3, 3, 3, 3, 3, 3, 3]))}
            >
              Semana igual (3)
            </button>
            {hasWeekend && (
              <button
                type="button"
                className="button secondary small"
                onClick={() =>
                  set(setAllScales(demand, [2, 2, 3, 3, 4, 5, 4]))
                }
              >
                Fim de semana cheio
              </button>
            )}
            <button
              type="button"
              className="button secondary small"
              onClick={() => set(setAllScales(demand, [4, 4, 3, 3, 3, 2, 2]))}
            >
              Começo da semana cheio
            </button>
          </div>
        )}
        <div
          className={`sb-week ${byDay ? "by-day" : "scale-5"}${dragging ? " dragging" : ""}`}
          data-days={days.length}
          onMouseLeave={() => setHover(null)}
        >
          {!byDay && (
            <div className="sb-week-axis" aria-hidden="true">
              <span className="sb-week-axis-top" />
              <div className="sb-week-axis-ticks">
                {INTENSITIES.map((tick) => (
                  <span key={tick}>{tick}</span>
                ))}
              </div>
              <span className="sb-week-axis-bottom" />
            </div>
          )}
          {days.map((day) => {
            const intensity = scales[day];
            const preview = hover?.day === day ? hover.level : null;
            const shownIntensity = preview ?? intensity;
            const people = need[day];
            if (byDay)
              return (
                <div className="sb-week-day" key={day}>
                  <button
                    type="button"
                    className="sb-week-step"
                    aria-label={`${DAY_NAMES[day]}: uma pessoa a mais`}
                    disabled={people >= MOST_PEOPLE}
                    onClick={() => setDay(day, people + 1)}
                  >
                    +
                  </button>
                  <div
                    className="sb-week-bar"
                    aria-label={`${DAY_NAMES[day]}: ${peopleText(people)}`}
                  >
                    <span className="sb-week-count" aria-hidden="true">
                      {people}
                    </span>
                    <PeopleColumn count={people} scale={dayScaleMax} />
                    <b className={day === 6 ? "is-sunday" : ""}>
                      {SHORT_DAYS[day]}
                    </b>
                  </div>
                  <button
                    type="button"
                    className="sb-week-step"
                    aria-label={`${DAY_NAMES[day]}: uma pessoa a menos`}
                    disabled={people <= 1}
                    onClick={() => setDay(day, people - 1)}
                  >
                    −
                  </button>
                </div>
              );
            return (
              <div
                className={`sb-week-day intensity-${shownIntensity}`}
                key={day}
                role="group"
                aria-label={`${DAY_NAMES[day]}: nível ${intensity} de 5 (${SCALE_WORDS[intensity]})${answered ? `, ${peopleText(people)}` : ""}`}
              >
                <div className="sb-week-head" aria-hidden="true">
                  <strong className="sb-week-count">
                    {answered ? people : `${shownIntensity}/5`}
                  </strong>
                  {answered && (
                    <span className="sb-week-unit">
                      {people === 1 ? "pess." : "pess."}
                    </span>
                  )}
                </div>
                <div className="sb-scale-col">
                  {INTENSITIES.map((slot) => {
                    const filled = slot <= intensity;
                    const hovered = preview !== null && slot <= preview;
                    const slotPeople = answered
                      ? peopleForKind(
                          demand,
                          slot === 1
                            ? "veryCalm"
                            : slot === 2
                              ? "calm"
                              : slot === 3
                                ? "normal"
                                : slot === 4
                                  ? "busy"
                                  : "peak",
                        )
                      : null;
                    const tip = `${DAY_NAMES[day]} · nível ${slot} de 5 (${SCALE_WORDS[slot]})${slotPeople !== null ? ` · ${peopleText(slotPeople)}` : ""}`;
                    return (
                      <button
                        key={slot}
                        type="button"
                        className={`sb-slot${filled ? " filled" : ""}${hovered ? " preview" : ""}${slot === intensity ? " top" : ""}`}
                        aria-label={tip}
                        aria-pressed={slot === intensity}
                        title={tip}
                        onPointerDown={(event) => {
                          event.preventDefault();
                          setDragging(true);
                          setHover({ day, level: slot });
                          pickScale(day, slot);
                        }}
                        onPointerEnter={() => {
                          setHover({ day, level: slot });
                          if (dragging) pickScale(day, slot);
                        }}
                        onClick={() => pickScale(day, slot)}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowUp") {
                            event.preventDefault();
                            pickScale(
                              day,
                              Math.min(5, intensity + 1) as DemandIntensity,
                            );
                          } else if (event.key === "ArrowDown") {
                            event.preventDefault();
                            pickScale(
                              day,
                              Math.max(1, intensity - 1) as DemandIntensity,
                            );
                          } else if (/^[1-5]$/.test(event.key)) {
                            event.preventDefault();
                            pickScale(day, Number(event.key) as DemandIntensity);
                          }
                        }}
                      />
                    );
                  })}
                </div>
                <b className={day === 6 ? "is-sunday" : ""}>
                  {SHORT_DAYS[day]}
                </b>
                <small className="sb-scale-pill">
                  {shownIntensity}
                  <span> · {PILL_WORD[shownIntensity]}</span>
                </small>
              </div>
            );
          })}
        </div>
        {!byDay && (
          <div className="sb-scale-legend" aria-hidden="true">
            <span>
              <strong>1</strong> Muito calmo
            </span>
            <span>
              <strong>2</strong> Calmo
            </span>
            <span>
              <strong>3</strong> Normal
            </span>
            <span>
              <strong>4</strong> Cheio
            </span>
            <span>
              <strong>5</strong> Muito cheio
            </span>
          </div>
        )}
        {!byDay &&
          answered &&
          kinds
            .filter((kind) => kind !== main)
            .map((kind) => (
              <Stepper
                key={kind}
                label={KIND_WORDS[kind]}
                hint={onDays(
                  days.filter((day) => scales[day] === KIND_INTENSITY[kind]),
                )}
                value={valueOf(kind)!}
                max={MOST_PEOPLE}
                onChange={(value) => set(withPeople(demand, kind, value))}
              />
            ))}
        {answered && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              if (byDay) {
                const { byDay: _byDay, ...rest } = demand;
                void _byDay;
                set(rest);
              } else set(answerDayByDay(demand, open));
            }}
          >
            {byDay
              ? "Voltar para a escala de 1 a 5"
              : "Cada dia precisa de um número diferente"}
          </button>
        )}
      </section>

      {answered && typeof split === "number" && split > 1 && (
        <section>
          <button
            type="button"
            className="sb-disclosure"
            aria-expanded={differs}
            onClick={() => {
              if (differs) onChange({ turnDelta: undefined, variant: 0 });
              setDiffers(!differs);
            }}
          >
            <span>
              <strong>Um turno precisa de mais gente que o outro</strong>
              <small>
                {differs
                  ? "Diga quantas pessoas cada turno pede."
                  : `Hoje cada um dos ${split} turnos pede as mesmas pessoas.`}
              </small>
            </span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
          {differs &&
            turns.map((turn, index) => (
              <Stepper
                key={labels[index]}
                label={labels[index]}
                hint={rangeText(turn)}
                value={reference + delta[index]}
                max={MOST_PEOPLE}
                onChange={(value) =>
                  onChange({
                    variant: 0,
                    turnDelta: turns.map((_, turnIndex) =>
                      turnIndex === index
                        ? value - reference
                        : (delta[turnIndex] ?? 0),
                    ),
                  })
                }
              />
            ))}
        </section>
      )}
    </div>
  );
}
