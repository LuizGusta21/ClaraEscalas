import { addDays, SHORT_DAYS } from "../../domain/dates";
import type { OpenHours } from "../../domain/types";
import { fmt } from "../../components/format";
import { clock } from "../schedule/scheduleText";

/**
 * A wall-calendar page that fills in with the answers: the open days and their
 * hours, the people of each day and the team. It repeats what the form says,
 * so it is hidden from assistive technology.
 */
export default function SetupSheet({
  open,
  people,
  off,
  names,
  startDate,
  facts,
}: {
  open: readonly (OpenHours | null)[];
  /** People at work on each day, once they are known. */
  people?: readonly number[];
  /** People resting on each day of the first week, in the last step. */
  off?: readonly number[];
  /** The team, in order; "" for who has no name yet. */
  names: readonly string[];
  startDate: string;
  /** Answers already given, in a few words each. */
  facts: readonly string[];
}) {
  const days = open.filter(Boolean).length;
  return (
    <div className="setup-sheet" aria-hidden="true">
      <div className="setup-sheet-rings">
        <i />
        <i />
      </div>
      <div className="setup-sheet-head">
        <strong>Semana de {fmt(startDate)}</strong>
        <span>
          {days} {days === 1 ? "dia aberto" : "dias abertos"}
        </span>
      </div>
      <div className="setup-sheet-days">
        {SHORT_DAYS.map((label, day) => {
          const hours = open[day];
          return (
            <div
              key={label}
              className={`setup-sheet-day ${hours ? "" : "closed"} ${day === 6 ? "is-sunday" : ""}`}
            >
              <span>{label}</span>
              <b>{fmt(addDays(startDate, day), { day: "2-digit" })}</b>
              <small>
                {!hours ? (
                  "fecha"
                ) : hours.start === hours.end ? (
                  "24 h"
                ) : (
                  <span className="setup-sheet-time">
                    <span>{clock(hours.start)}</span>
                    <span>{clock(hours.end)}</span>
                  </span>
                )}
              </small>
              {hours && people && people[day] > 0 && (
                <span className="setup-sheet-people">
                  {people[day] <= 6 ? (
                    Array.from({ length: people[day] }, (_, index) => (
                      <i key={index} />
                    ))
                  ) : (
                    <em>{people[day]}</em>
                  )}
                </span>
              )}
              {hours && off && off[day] > 0 && (
                <em>
                  {off[day]} folga{off[day] > 1 ? "m" : ""}
                </em>
              )}
            </div>
          );
        })}
      </div>
      {names.length > 0 && (
        <div className="setup-sheet-team">
          {names.map((name, index) => (
            <span
              key={`${name}-${index}`}
              className={`avatar small color-${index % 5}`}
            >
              {name ? name.slice(0, 1).toUpperCase() : index + 1}
            </span>
          ))}
        </div>
      )}
      {facts.length > 0 && (
        <ul className="setup-sheet-facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
