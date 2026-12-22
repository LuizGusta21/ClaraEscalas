import { useMemo, useState } from "react";
import {
  weekHoursSummary,
  type HoursSummary,
  type PersonHours,
  type ShortReason,
} from "../../domain/hoursPanel";
import type { AppData, Week } from "../../domain/types";
import { hours } from "../../components/format";
import { Avatar, Badge } from "../../components/ui";
import { weekOvertime } from "../../domain/overtime";
import { standingShiftOn } from "../../domain/standingShifts";
import { hasTurns } from "../../domain/dayTurns";
import { shiftLabel } from "../../domain/hours";
import MonthTable from "./MonthTable";
import "./hours.css";

export type HoursPeriod = "week" | "month";

const REASONS: Record<ShortReason, string> = {
  "day-off": "folga avulsa",
  "extra-rest": "folga extra",
  absence: "ausência",
  holiday: "feriado",
  "short-shift": "jornada menor que a carga",
};
const listed = (people: PersonHours[]) =>
  people
    .map(
      (person) =>
        `${person.name} ${hours(person.minutes)} (${person.reasons.map((r) => REASONS[r]).join(", ")})`,
    )
    .join("; ");

/**
 * Hours of a schedule composed from the need of each day: how much the days
 * ask for and how it was shared. The limit is only a limit.
 */
function CeilingTotals({
  summary,
  period,
}: {
  summary: HoursSummary;
  period: HoursPeriod;
}) {
  const worked = summary.people
    .map((person) => person.minutes)
    .filter((minutes) => minutes > 0);
  const [least, most] = [Math.min(...worked), Math.max(...worked)];
  return (
    <div className="hours-totals">
      <p className="hours-big">
        <strong>{hours(summary.scheduledMinutes)}</strong> de trabalho{" "}
        {period === "week" ? "na semana" : "no mês"}
      </p>
      {worked.length > 0 && (
        <p>
          {least === most
            ? `${hours(least)} para cada pessoa`
            : `De ${hours(least)} a ${hours(most)} por pessoa`}
          , conforme a gente que cada dia pede.
        </p>
      )}
      {summary.excessMinutes > 0 && (
        <p>{hours(summary.excessMinutes)} acima do limite de quem passou.</p>
      )}
    </div>
  );
}

export function HoursTotals({
  summary,
  period,
  onTeam,
}: {
  summary: HoursSummary;
  period: HoursPeriod;
  onTeam: () => void;
}) {
  if (summary.ceiling) return <CeilingTotals summary={summary} period={period} />;
  const contracted = summary.contractedMinutes;
  const short = summary.people.filter((person) => person.unusedMinutes > 0);
  const share = contracted
    ? Math.min(100, (summary.comparableMinutes / contracted) * 100)
    : 0;
  return (
    <div className="hours-totals">
      <span>Horas escaladas {period === "week" ? "na semana" : "no mês"}</span>
      <p className="hours-big">
        <strong>
          {hours(
            contracted === null
              ? summary.scheduledMinutes
              : summary.comparableMinutes,
          )}
        </strong>
        {contracted !== null && <> de {hours(contracted)} contratadas</>}
      </p>
      {contracted !== null && (
        <div className="hours-bar" aria-hidden="true">
          <i style={{ width: `${share}%` }} />
        </div>
      )}
      {summary.unusedMinutes > 0 && (
        <p className="hours-unused">
          <strong>{hours(summary.unusedMinutes)} sem uso</strong>
          {period === "week" && <>: {listed(short)}</>}
        </p>
      )}
      {summary.excessMinutes > 0 && (
        <p>{hours(summary.excessMinutes)} acima da carga de quem passou.</p>
      )}
      {summary.withoutLimit > 0 && (
        <p>
          {summary.withoutLimit}{" "}
          {summary.withoutLimit === 1 ? "pessoa" : "pessoas"} sem carga semanal.{" "}
          <button type="button" className="text-button" onClick={onTeam}>
            Definir em Montar escala
          </button>
        </p>
      )}
    </div>
  );
}

export default function HoursPanel({
  data,
  week,
  period,
  onPeriod,
  onWeek,
  onTeam,
  onPerson,
}: {
  data: AppData;
  week: Week;
  period: HoursPeriod;
  onPeriod: (period: HoursPeriod) => void;
  onWeek: (monday: string) => void;
  onTeam: () => void;
  /** Opens one person's week (hours, limit, overtime, next days off). */
  onPerson?: (employeeId: string) => void;
}) {
  const [selected, setGroup] = useState("");
  const standingShifts = data.settings.standingShifts;
  // People grouped by their main turn in the week (2.15), or by their usual
  // standing shift on single-turn schedules, so multi-turn teams can filter cleanly.
  const groups = useMemo(() => {
    const dividedDays = week.days.filter((day) => !day.closed && hasTurns(day));
    if (dividedDays.length > 0) {
      const byTurn = new Map<string, string[]>();
      for (const employee of week.employees) {
        const counts = new Map<string, number>();
        for (const day of dividedDays) {
          const found = day.turns!.find((turn) =>
            turn.people.includes(employee.id),
          );
          if (found)
            counts.set(found.label, (counts.get(found.label) ?? 0) + 1);
        }
        const main = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        const label = main ?? "Sem turno";
        byTurn.set(label, [...(byTurn.get(label) ?? []), employee.id]);
      }
      if (byTurn.size > 1) return [...byTurn.entries()];
    }
    const byHours = new Map<string, string[]>();
    for (const employee of week.employees) {
      const own = standingShiftOn(
        standingShifts,
        employee.id,
        week.monday,
      );
      const label = own ? shiftLabel(own) : "Horário da unidade";
      byHours.set(label, [...(byHours.get(label) ?? []), employee.id]);
    }
    return byHours.size > 1
      ? [...byHours.entries()].sort(([a], [b]) => a.localeCompare(b))
      : [];
  }, [standingShifts, week.days, week.employees, week.monday]);
  // A change of hours must not leave the panel filtering to nobody.
  const group = groups.find(([label]) => label === selected);
  const only = useMemo(() => (group ? new Set(group[1]) : undefined), [group]);
  const summary = useMemo(() => weekHoursSummary(week, only), [week, only]);
  const overtime = useMemo(
    () => weekOvertime(week, data.settings, data.events),
    [week, data.settings, data.events],
  );
  // One scale for everyone: the longest week or the highest limit.
  const limits = Object.values(week.weeklyLimits ?? {});
  const limited = limits.length > 0;
  const longest = Math.max(
    60,
    ...Object.values(week.minutes),
    ...limits.map((limit) => limit * 60),
  );
  return (
    <section className="hours-panel" aria-label="Horas da equipe">
      <header className="hours-head">
        <h2 className="hours-title">Horas da equipe</h2>
        <div className="segmented" role="group" aria-label="Período">
          {(
            [
              ["week", "Semana"],
              ["month", "Mês"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={period === key}
              className={period === key ? "active" : ""}
              onClick={() => onPeriod(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {groups.length > 0 && (
          <label className="hours-team">
            Turno
            <select
              value={group ? group[0] : ""}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">Todos</option>
              {groups.map(([label, ids]) => (
                <option key={label} value={label}>
                  {label} ({ids.length})
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {period === "week" ? (
        <>
          <HoursTotals summary={summary} period="week" onTeam={onTeam} />
          {onPerson && (
            <div className="hours-people" aria-label="Horas de cada pessoa">
              {week.employees
                .filter((employee) => !only || only.has(employee.id))
                .map((employee) => {
                  const extra = overtime[employee.id]?.overtimeMinutes ?? 0;
                  const minutes = week.minutes[employee.id] ?? 0;
                  const limit = week.weeklyLimits?.[employee.id];
                  return (
                    <button
                      type="button"
                      key={employee.id}
                      className="hours-person"
                      onClick={() => onPerson(employee.id)}
                      aria-label={`${employee.name}: ${hours(minutes)} na semana${limit ? `, limite de ${limit}h` : ""}${extra ? `, ${hours(extra)} de hora extra` : ""}`}
                    >
                      <Avatar employee={employee} small />
                      <span className="hours-person-name">{employee.name}</span>
                      <span className="hours-person-bar" aria-hidden="true">
                        <i style={{ width: `${(minutes / longest) * 100}%` }} />
                        {limit !== undefined && limit * 60 <= longest && (
                          <em style={{ left: `${((limit * 60) / longest) * 100}%` }} />
                        )}
                      </span>
                      <strong>{hours(minutes)}</strong>
                      {extra > 0 && (
                        <Badge tone="amber">+{hours(extra)} extra</Badge>
                      )}
                    </button>
                  );
                })}
              {limited && (
                <p className="hours-key">
                  <em aria-hidden="true" /> Limite de horas por semana
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <MonthTable
          data={data}
          only={only}
          initialMonth={week.monday.slice(0, 7)}
          onTeam={onTeam}
          onWeek={(monday) => {
            onWeek(monday);
            onPeriod("week");
          }}
        />
      )}
    </section>
  );
}
