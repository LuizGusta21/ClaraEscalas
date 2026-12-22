import { lazy, Suspense } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import type { AppData, ScheduleDay, Week } from "../domain/types";
import type { weekOvertime } from "../domain/overtime";
import { DAY_NAMES, SHORT_DAYS } from "../domain/dates";
import { isCoverageIssue, missingPeople, turnGroups } from "../domain/dayTurns";
import { firstName, hours } from "../components/format";
import type { OpenSchedule } from "./schedule/answers";

// The ways out come with the plan engine: only when somebody is missing.
const WeekWayOut = lazy(() => import("./schedule/WeekWayOut"));

const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
const list = (words: string[]) =>
  words.length <= 1
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
const capital = (text: string) =>
  text[0].toLocaleUpperCase("pt-BR") + text.slice(1);
const missingOn = missingPeople;

/** Who works each turn of the day against what the turn needs. */
const turnsOf = (day: ScheduleDay) =>
  turnGroups(day).map((turn) => ({
    label: turn.label,
    working: turn.people.length,
    need: turn.minimum,
  }));

/** "quarta (3 de 5 pessoas)", or the turn when only one of them lacks people. */
function gapOf(day: ScheduleDay): string {
  const name =
    DAY_NAMES[day.weekday].split("-")[0].toLocaleLowerCase("pt-BR");
  if (day.working.length < day.minimum)
    return `${name} (${day.working.length} de ${people(day.minimum)})`;
  const turn = turnsOf(day).find((entry) => entry.working < entry.need)!;
  return `${name}, ${turn.label.toLocaleLowerCase("pt-BR")} (${turn.working} de ${people(turn.need)})`;
}

/** The people of one day, one block each: at work, missing or beyond the need. */
function DayBars({ day, scale }: { day: ScheduleDay; scale: number }) {
  return (
    <span
      className="wk-bars"
      style={{ ["--scale" as string]: scale }}
      aria-hidden="true"
    >
      {turnsOf(day).map((turn, index) => (
        <span key={index} className={`turn-${index}`}>
          {Array.from(
            { length: Math.max(turn.working, turn.need) },
            (_, person) => (
              <i
                key={person}
                className={
                  person >= turn.working
                    ? "missing"
                    : person >= turn.need
                      ? "extra"
                      : ""
                }
              />
            ),
          )}
        </span>
      ))}
    </span>
  );
}

/**
 * How the week stands, in one place (CLARA 2.15): the verdict in words, the
 * people of each day as a chart that opens the day, and the best way out when
 * somebody is missing. It replaces the verdict line, the diagnosis card and
 * one red notice per day, which said the same thing three times.
 */
export default function WeekStatus({
  data,
  week,
  overtime,
  sent,
  askToSend,
  today,
  onDay,
  onSchedule,
}: {
  data: AppData;
  week: Week;
  overtime: ReturnType<typeof weekOvertime>;
  /** The team already has this week (published, not under revision). */
  sent: boolean;
  /** Say when the week was not sent yet (not for a projection). */
  askToSend: boolean;
  today: string;
  onDay: (date: string) => void;
  onSchedule: OpenSchedule;
}) {
  const open = week.days.filter((day) => !day.closed);
  if (!open.length) return null;
  const short = open.filter((day) => missingOn(day) > 0);
  const scale = Math.max(
    3,
    ...open.map((day) =>
      turnsOf(day).reduce(
        (sum, turn) => sum + Math.max(turn.working, turn.need),
        0,
      ),
    ),
  );
  const first = (id: string) =>
    firstName(week.employees.find((e) => e.id === id)?.name ?? id);
  const extra = Object.values(overtime)
    .filter((person) => person.overtimeMinutes > 0)
    .sort((a, b) => b.overtimeMinutes - a.overtimeMinutes);
  const total = extra.reduce((sum, person) => sum + person.overtimeMinutes, 0);
  const notes: string[] = [];
  if (total)
    notes.push(
      `Hora extra prevista: ${hours(total)} (${extra
        .slice(0, 3)
        .map(
          (person) =>
            `${first(person.employeeId)} +${hours(person.overtimeMinutes)}`,
        )
        .join(", ")}${extra.length > 3 ? "…" : ""})`,
    );
  // The gap stays on screen; the manager's decision to run like that too.
  if (
    short.length &&
    week.issues.some((issue) => isCoverageIssue(issue) && issue.authorized)
  )
    notes.push("Você autorizou trabalhar com menos gente nesta semana");
  if (askToSend && !sent) notes.push("Ainda não enviada à equipe");
  const divided = open.find((day) => (day.turns?.length ?? 0) > 1)?.turns;
  const beyond = open.some((day) =>
    turnsOf(day).some((turn) => turn.working > turn.need),
  );
  return (
    <section
      className={`wk-status ${short.length ? "short" : "full"}`}
      aria-labelledby="week-status-title"
    >
      <div className="wk-head" role="status">
        <span className="wk-icon" aria-hidden="true">
          {short.length ? <CircleAlert size={24} /> : <CircleCheck size={24} />}
        </span>
        <div>
          <h2 id="week-status-title">
            {short.length
              ? `Falta gente em ${short.length} de ${open.length} dias`
              : `Semana completa: ${open.length} de ${open.length} dias cobertos`}
          </h2>
          <p className="wk-detail">
            {!short.length
              ? "Todos os dias têm a gente que você pediu. Toque em um dia para ver quem trabalha."
              : `${
                  short.length > 3
                    ? "Os blocos riscados mostram onde falta."
                    : capital(`${list(short.map(gapOf))}.`)
                } Toque no dia para chamar alguém.`}
          </p>
          {notes.length > 0 && <p className="wk-notes">{notes.join(" · ")}</p>}
        </div>
      </div>
      <ul className="wk-chart" aria-label="Pessoas em cada dia da semana">
        {week.days.map((day) => {
          const missing = missingOn(day);
          const name = DAY_NAMES[day.weekday];
          return (
            <li
              key={day.date}
              className={`${day.weekday === 6 ? "is-sunday" : ""} ${day.date === today ? "is-today" : ""}`}
            >
              {day.closed ? (
                <span className="wk-day closed" title={`${name}: fechado`}>
                  <span className="wk-closed">
                    {day.holiday?.title ?? "Fechado"}
                  </span>
                  <strong>{SHORT_DAYS[day.weekday]}</strong>
                  <small>{Number(day.date.slice(8))}</small>
                </span>
              ) : (
                <button
                  type="button"
                  className={`wk-day ${missing ? "short" : ""}`}
                  aria-label={`${name}, dia ${Number(day.date.slice(8))}: ${day.working.length} de ${people(day.minimum)}${missing ? `, falta ${missing}` : ""}. Abrir o dia`}
                  onClick={() => onDay(day.date)}
                >
                  <b>
                    {day.working.length}
                    {day.working.length !== day.minimum && (
                      <small>/{day.minimum}</small>
                    )}
                  </b>
                  <DayBars day={day} scale={scale} />
                  <strong>{SHORT_DAYS[day.weekday]}</strong>
                  <small>{Number(day.date.slice(8))}</small>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {(divided || short.length > 0 || beyond) && (
        <ul className="wk-legend">
          {(divided ?? [{ label: "Trabalha" }]).map((turn, index) => (
            <li key={turn.label}>
              <i className={`turn-${index}`} /> {turn.label}
            </li>
          ))}
          {short.length > 0 && (
            <li>
              <i className="missing" /> Falta alguém
            </li>
          )}
          {beyond && (
            <li>
              <i className="turn-0 extra" /> A mais que o pedido
            </li>
          )}
        </ul>
      )}
      {short.length > 0 && (
        <Suspense
          fallback={
            <p className="wk-wait" role="status">
              Procurando a melhor saída…
            </p>
          }
        >
          <WeekWayOut data={data} week={week} onSchedule={onSchedule} />
        </Suspense>
      )}
    </section>
  );
}
