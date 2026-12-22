import { ChevronLeft, ChevronRight, Coffee } from "lucide-react";
import { addDays, DAY_NAMES, SHORT_DAYS } from "../../domain/dates";
import { liquidMinutes, shiftDuration } from "../../domain/hours";
import { lunchFits } from "../../domain/personRoutines";
import { turnOnWeekday } from "../../domain/rotation";
import type { TeamPlan } from "../../domain/teamPlan";
import { fmt } from "../../components/format";
import { daysText, hoursText, peopleText } from "./scheduleText";
import "./schedule.css";

const WEEK: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/** The people of one day: scheduled by turn, missing and beyond the need. */
function DayPeople({
  plan,
  block,
  day,
  scale,
}: {
  plan: TeamPlan;
  block: number;
  day: number;
  scale: number;
}) {
  const working = plan.report.byTurn[block].map((turn) => turn[day]);
  const need = plan.input.need.map((turn) => turn[day]);
  const total = working.reduce((sum, value) => sum + value, 0);
  const wanted = need.reduce((sum, value) => sum + value, 0);
  const missing = plan.report.missing[block][day];
  const extra = plan.report.extra[block][day];
  const turns =
    plan.turns.length > 1
      ? plan.turns
          .flatMap((turn, index) =>
            turn.shifts[day] ? [`${turn.label} ${working[index]}`] : [],
          )
          .join(", ")
      : "";
  return (
    <span
      className={`sb-day-people ${missing ? "short" : ""}`}
      title={`${DAY_NAMES[day]}: ${total} de ${wanted}${turns ? ` (${turns})` : ""}`}
    >
      <b aria-hidden="true">
        {total}
        {total !== wanted && <small>/{wanted}</small>}
      </b>
      <span
        className="sb-people"
        style={{ ["--scale" as string]: scale }}
        aria-hidden="true"
      >
        {working.map((people, turn) => (
          <span key={turn}>
            {Array.from(
              { length: Math.max(people, need[turn]) },
              (_, index) => (
                <i
                  key={index}
                  className={
                    index >= people
                      ? "missing"
                      : `turn-${turn} ${index >= need[turn] ? "extra" : ""}`
                  }
                />
              ),
            )}
          </span>
        ))}
      </span>
      <span className="visually-hidden">
        {peopleText(total)}
        {missing ? `, falta ${missing}` : ""}
        {extra ? `, ${extra} a mais que o pedido` : ""}
        {turns ? `: ${turns}` : ""}
      </span>
    </span>
  );
}

/**
 * One week of the schedule on a single board: above, the people of each day
 * against what was asked for; below, who rests on which day and the hours of
 * each person. Both share the columns, so a gap is seen next to its cause.
 */
export default function PlanBoard({
  plan,
  names,
  lunches,
  week,
  onWeek,
  pending = false,
}: {
  plan: TeamPlan;
  /** Names on screen, in the order of the places. */
  names: readonly string[];
  /** Optional individual lunch per person, so weekly hours match WeekView. */
  lunches?: readonly ({ start: string; minutes: number } | undefined)[];
  week: number;
  onWeek: (week: number) => void;
  pending?: boolean;
}) {
  const { report, restPlan, turns } = plan;
  const table = restPlan.table!;
  const current = Math.min(week, report.weeks - 1);
  const block =
    Math.floor(current / (report.weeks / report.blocks)) % report.blocks;
  const monday = addDays(plan.context.startDate, current * 7);
  const scale = Math.max(3, ...report.working.flat(), ...plan.coverage);
  const divided = turns.length > 1;
  const hasMissing = report.missing[block].some((people) => people > 0);
  const hasExtra = report.extra[block].some((people) => people > 0);
  return (
    <div className={`sb-board ${pending ? "pending" : ""}`} aria-busy={pending}>
      <div className="sb-board-head">
        <div>
          <strong>
            {report.weeks === 1
              ? "Toda semana"
              : `Semana ${current + 1} de ${report.weeks}`}
          </strong>
          <small>
            {fmt(monday)} a {fmt(addDays(monday, 6))}
          </small>
        </div>
        {report.weeks > 1 && (
          <span className="sb-board-nav">
            <button
              type="button"
              className="icon-button"
              aria-label="Semana anterior"
              disabled={current === 0}
              onClick={() => onWeek(current - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Próxima semana"
              disabled={current >= report.weeks - 1}
              onClick={() => onWeek(current + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </span>
        )}
      </div>
      <table>
        <caption className="visually-hidden">
          Quem trabalha e quem folga em cada dia da semana {current + 1}
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Pessoa</span>
            </th>
            {WEEK.map((day) => (
              <th
                key={day}
                scope="col"
                className={`${day === 6 ? "is-sunday" : ""} ${plan.brief.open[day] ? "" : "closed"}`}
              >
                <abbr title={DAY_NAMES[day]}>{SHORT_DAYS[day]}</abbr>
              </th>
            ))}
            <th scope="col" className="sb-board-load">
              Horas
            </th>
          </tr>
          <tr className="sb-board-need">
            <th scope="row">Gente no dia</th>
            {WEEK.map((day) => (
              <td key={day} className={plan.brief.open[day] ? "" : "closed"}>
                {plan.brief.open[day] ? (
                  <DayPeople
                    plan={plan}
                    block={block}
                    day={day}
                    scale={scale}
                  />
                ) : (
                  <span className="visually-hidden">fechado</span>
                )}
              </td>
            ))}
            <td className="sb-board-load" />
          </tr>
        </thead>
        <tbody>
          {names.map((name, position) => {
            const mask = table[block][position];
            const code = restPlan.turnTable?.[block][position];
            const turnOn = (day: number) =>
              code === undefined ? 0 : turnOnWeekday(code, day);
            const worked = WEEK.filter((day) => !(mask & (1 << day)));
            const ownLunch = lunches?.[position];
            const minutes = worked.reduce((sum, day) => {
              const shift = turns[turnOn(day)]?.shifts[day];
              if (!shift) return sum;
              return (
                sum +
                (ownLunch && lunchFits(shift, ownLunch)
                  ? shiftDuration(shift) - ownLunch.minutes
                  : liquidMinutes(shift))
              );
            }, 0);
            return (
              <tr key={position}>
                <th scope="row">
                  <span title={name}>{name}</span>
                </th>
                {WEEK.map((day) => {
                  if (!plan.brief.open[day])
                    return (
                      <td key={day} className="closed">
                        <span className="visually-hidden">fechado</span>
                      </td>
                    );
                  const turn = turnOn(day);
                  return (
                    <td key={day}>
                      {mask & (1 << day) ? (
                        <span className="sb-rest" title={`${name} folga`}>
                          <Coffee size={14} aria-hidden="true" />
                          <span>Folga</span>
                        </span>
                      ) : (
                        <span
                          className={`sb-work turn-${turn}`}
                          title={
                            divided
                              ? `${name}: ${turns[turn].label}`
                              : undefined
                          }
                        >
                          <i aria-hidden="true" />
                          <span className={divided ? "" : "visually-hidden"}>
                            {divided ? turns[turn].label : "trabalha"}
                          </span>
                        </span>
                      )}
                    </td>
                  );
                })}
                <td className="sb-board-load">
                  <strong>{hoursText(minutes)}</strong>
                  <small>{daysText(worked.length)}</small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="sb-legend">
        {divided ? (
          turns.map((turn, index) => (
            <li key={turn.label}>
              <i className={`turn-${index}`} /> {turn.label}
            </li>
          ))
        ) : (
          <li>
            <i className="turn-0" /> Trabalha
          </li>
        )}
        <li>
          <Coffee size={14} aria-hidden="true" /> Folga
        </li>
        {hasMissing && (
          <li>
            <i className="missing" /> Falta alguém
          </li>
        )}
        {hasExtra && (
          <li>
            <i className="turn-0 extra" /> Reforço
          </li>
        )}
      </ul>
    </div>
  );
}
