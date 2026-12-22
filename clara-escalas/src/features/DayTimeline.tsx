import { mapClock, STEP, type DayMap } from "../domain/dayMap";

const KIND_LABEL = {
  work: "trabalhando",
  lunch: "almoço",
  overtime: "hora extra combinada",
} as const;

/**
 * One day as horizontal bars, one per person, plus the presence row against
 * the need (CLARA 2.12; shared with the lunch planner in 2.13). Read-only.
 */
export default function DayTimeline({ map }: { map: DayMap }) {
  if (!map.rows.length) return null;
  const total = Math.max(STEP, map.axis.end - map.axis.start);
  const pct = (minute: number) => ((minute - map.axis.start) / total) * 100;
  const tickEvery = total <= 12 * 60 ? 60 : 120;
  const ticks: number[] = [];
  for (
    let minute = Math.ceil(map.axis.start / tickEvery) * tickEvery;
    minute <= map.axis.end;
    minute += tickEvery
  )
    ticks.push(minute);
  return (
    <figure className="daymap-chart">
      <div className="daymap-legend" aria-hidden="true">
        <span className="daymap-key work" /> Trabalhando
        <span className="daymap-key lunch" /> Almoço
        <span className="daymap-key overtime" /> Hora extra combinada
      </div>
      <div className="daymap-grid">
        <div className="daymap-axis" aria-hidden="true">
          {ticks.map((minute) => (
            <span key={minute} style={{ left: `${pct(minute)}%` }}>
              {mapClock(minute).replace(":00", "h")}
            </span>
          ))}
        </div>
        <ul className="daymap-rows" aria-label="Pessoas e horários">
          {map.rows.map((row) => (
            <li
              key={`${row.employeeId}-${row.fromPreviousDay ? "ontem" : "hoje"}`}
            >
              <span className="daymap-name">
                {row.name}
                {row.fromPreviousDay && <small>desde ontem</small>}
              </span>
              <span
                className="daymap-track"
                aria-label={`${row.name}: ${row.spans
                  .map(
                    (span) =>
                      `${mapClock(span.start)} a ${mapClock(span.end)} ${KIND_LABEL[span.kind]}`,
                  )
                  .join(
                    "; ",
                  )}${row.breakUnplaced ? "; intervalo sem horário" : ""}`}
                role="img"
              >
                {row.spans.map((span) => (
                  <span
                    key={`${span.kind}-${span.start}`}
                    className={`daymap-span ${span.kind}`}
                    style={{
                      left: `${pct(span.start)}%`,
                      width: `${pct(span.end) - pct(span.start)}%`,
                    }}
                    title={`${mapClock(span.start)}–${mapClock(span.end)} · ${KIND_LABEL[span.kind]}`}
                  />
                ))}
              </span>
            </li>
          ))}
          <li className="daymap-presence">
            <span className="daymap-name">Presentes</span>
            <span className="daymap-track" aria-hidden="true">
              {map.steps.map((step) => (
                <span
                  key={step.start}
                  className={`daymap-step ${step.needed === 0 ? "idle" : step.present >= step.needed ? "ok" : "short"}`}
                  style={{
                    left: `${pct(step.start)}%`,
                    width: `${pct(step.start + STEP) - pct(step.start)}%`,
                  }}
                  title={`${mapClock(step.start)}: ${step.present}${step.needed ? ` de ${step.needed}` : ""}`}
                />
              ))}
            </span>
          </li>
        </ul>
      </div>
    </figure>
  );
}
