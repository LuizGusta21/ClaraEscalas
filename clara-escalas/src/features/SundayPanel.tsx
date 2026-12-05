import { useMemo } from "react";
import { Sun } from "lucide-react";
import type { AppData, Week } from "../domain/types";
import {
  sundayOverview,
  sundayRuleLabel,
  type SundayPerson,
} from "../domain/sundays";
import { Avatar } from "../components/ui";
import { fmt } from "../components/format";

const ordinal = (value: number) => `${value}º`;

function statusOf(
  person: SundayPerson,
  sunday: string,
  unavailable: boolean,
): { text: string; tone: "ok" | "work" | "attention" } {
  if (!person.works)
    return {
      text: unavailable ? "ausente neste domingo" : "folga neste domingo",
      tone: "ok",
    };
  if (person.breach === sunday)
    return {
      text: `${ordinal(person.streak)} domingo seguido · fora da regra`,
      tone: "attention",
    };
  const next = person.nextFree
    ? `próximo domingo livre: ${fmt(person.nextFree)}`
    : "sem domingo livre nas próximas 12 semanas";
  const streak =
    person.streak > 1 ? `${ordinal(person.streak)} domingo seguido · ` : "";
  return {
    text: `${streak}${next}`,
    tone: person.breach ? "attention" : "work",
  };
}

/**
 * The Sunday of the week for businesses that open on Sunday: who works, for
 * how many Sundays in a row, and when each person rests on a Sunday again.
 * Breaking the chosen rule shows a plain alert, never hidden by the level.
 */
export default function SundayPanel({
  data,
  week,
  onEdit,
}: {
  data: AppData;
  week: Week;
  onEdit: (date: string, employeeId?: string) => void;
}) {
  const overview = useMemo(
    () => sundayOverview(data, week.monday),
    [data, week.monday],
  );
  const day = week.days[6];
  if (!overview.open) return null;
  const sunday = overview.date;
  const working = overview.people.filter((person) => person.works);
  // Someone absent on Sunday is counted once, as absent, not as resting.
  const absent = overview.people.filter(
    (person) => !person.works && day.unavailable.includes(person.employee.id),
  ).length;
  const resting = overview.people.length - working.length - absent;
  const now = working.filter((person) => person.breach === sunday);
  const soon = overview.people.filter(
    (person) => person.breach && person.breach !== sunday,
  );
  const ordered = [...overview.people].sort(
    (a, b) =>
      Number(b.breach === sunday) - Number(a.breach === sunday) ||
      Number(b.works) - Number(a.works) ||
      b.streak - a.streak,
  );
  return (
    <section className="sunday-panel" aria-labelledby="sunday-panel-title">
      <header>
        <span className="sunday-panel-icon" aria-hidden="true">
          <Sun size={18} />
        </span>
        <div>
          <h3 id="sunday-panel-title">
            Domingo, {fmt(sunday, { day: "numeric", month: "long" })}
          </h3>
          <p>
            {working.length} {working.length === 1 ? "trabalha" : "trabalham"} ·{" "}
            {resting} {resting === 1 ? "folga" : "folgam"}
            {absent > 0 &&
              ` · ${absent} ${absent === 1 ? "ausente" : "ausentes"}`}
            {overview.rule > 0
              ? ` · regra: ${sundayRuleLabel(overview.rule)}`
              : " · regra de domingo livre não acompanhada"}
          </p>
        </div>
      </header>
      {now.length > 0 && (
        <p className="sunday-panel-alert" role="status">
          {now.map((person) => person.employee.name).join(", ")}{" "}
          {now.length === 1 ? "chega" : "chegam"} ao{" "}
          {ordinal(Math.max(...now.map((person) => person.streak)))} domingo
          seguido. A regra pede {sundayRuleLabel(overview.rule).toLowerCase()}:
          toque no nome para trocar a folga.
        </p>
      )}
      {now.length === 0 && soon.length > 0 && (
        <p className="sunday-panel-soon">
          Nos próximos domingos:{" "}
          {soon
            .slice(0, 3)
            .map(
              (person) =>
                `${person.employee.name} chega a ${person.breachRun} seguidos em ${fmt(person.breach!)}`,
            )
            .join(" · ")}
          {soon.length > 3 ? ` · +${soon.length - 3}` : ""}.
        </p>
      )}
      <ul className="sunday-panel-list">
        {ordered.map((person) => {
          const status = statusOf(
            person,
            sunday,
            day.unavailable.includes(person.employee.id),
          );
          return (
            <li key={person.employee.id}>
              <button
                type="button"
                className={`sunday-person ${status.tone}`}
                onClick={() => onEdit(sunday, person.employee.id)}
                aria-label={`${person.employee.name}: ${status.text}. Ver ações`}
              >
                <Avatar employee={person.employee} small />
                <span>
                  <strong>{person.employee.name}</strong>
                  <small>{status.text}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
