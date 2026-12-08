import { useMemo, useState } from "react";
import {
  weekHoursSummary,
  type HoursSummary,
  type PersonHours,
  type ShortReason,
} from "../../domain/hoursPanel";
import type { AppData, Week } from "../../domain/types";
import { hours } from "../../components/format";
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

export function HoursTotals({
  summary,
  period,
  onTeam,
}: {
  summary: HoursSummary;
  period: HoursPeriod;
  onTeam: () => void;
}) {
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
            Definir em Equipe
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
}: {
  data: AppData;
  week: Week;
  period: HoursPeriod;
  onPeriod: (period: HoursPeriod) => void;
  onWeek: (monday: string) => void;
  onTeam: () => void;
}) {
  const [selected, setTeam] = useState("");
  const teams = [
    ...new Set(
      data.employees.flatMap((e) => (e.active && e.team ? [e.team] : [])),
    ),
  ].sort();
  // A renamed or removed team must not leave the panel filtering to nobody.
  const team = teams.includes(selected) ? selected : "";
  const only = useMemo(
    () =>
      team
        ? new Set(
            data.employees.filter((e) => e.team === team).map((e) => e.id),
          )
        : undefined,
    [data.employees, team],
  );
  const summary = useMemo(() => weekHoursSummary(week, only), [week, only]);
  return (
    <section className="hours-panel" aria-label="Horas da equipe">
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
      {teams.length > 0 && (
        <label className="hours-team">
          Equipe
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">Todas</option>
            {teams.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
      {period === "week" ? (
        <HoursTotals summary={summary} period="week" onTeam={onTeam} />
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
