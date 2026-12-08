import { useState } from "react";
import type { AppData, Shift } from "../../domain/types";
import {
  setStandingShift,
  setTeams,
  standingShiftOn,
} from "../../domain/standingShifts";
import { addDays, mondayOf, todayCivil } from "../../domain/dates";
import { shiftLabel } from "../../domain/hours";
import { Field, Notice } from "../../components/ui";
import { fmt } from "../../components/format";

/** Team names and each person's own usual hours, saved on their own. */
export default function PersonSchedules({
  data,
  onSave,
}: {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const people = data.employees.filter((employee) => employee.active);
  const saved = Object.fromEntries(people.map((p) => [p.id, p.team ?? ""]));
  const [teams, setTeamNames] = useState<Record<string, string>>(saved);
  // A restore or team change replaces what was typed, without closing the panel.
  const [seen, setSeen] = useState(() => JSON.stringify(saved));
  if (seen !== JSON.stringify(saved)) {
    setSeen(JSON.stringify(saved));
    setTeamNames(saved);
  }
  const [target, setTarget] = useState("");
  const [shift, setShift] = useState<Shift>({
    start: "08:00",
    end: "14:00",
    breakMinutes: 15,
  });
  const [from, setFrom] = useState(() => addDays(mondayOf(todayCivil()), 7));
  const [error, setError] = useState("");
  const names = [...new Set(people.map((p) => p.team).filter(Boolean))].sort();
  const chosen = target.startsWith("team:")
    ? people.filter((p) => p.team === target.slice(5)).map((p) => p.id)
    : target
      ? [target]
      : [];

  async function save(change: () => AppData, message: string) {
    try {
      setError("");
      await onSave(change(), message);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  const apply = (value: Shift | null) =>
    save(
      () => setStandingShift(data, chosen, value, from),
      `${value ? "Jornada salva" : "Horário da unidade de volta"} a partir de ${fmt(from)}. Semanas publicadas não mudam.`,
    );

  return (
    <section className="panel person-schedules" aria-label="Equipes e jornadas">
      <h2>Equipes e jornadas</h2>
      <details>
        <summary>Mostrar opções de equipe e horário próprio</summary>
        <p>
          Dê um nome de equipe para filtrar o painel de horas e, se alguém tiver
          horário diferente do da unidade, registre aqui. Os dias de folga
          continuam seguindo o regime da unidade.
        </p>
        <ul>
          {people.map((person) => {
            const own = standingShiftOn(
              data.settings.standingShifts,
              person.id,
              from,
            );
            return (
              <li key={person.id}>
                <span>
                  <strong>{person.name}</strong>
                  <small>{own ? shiftLabel(own) : "Horário da unidade"}</small>
                </span>
                <input
                  aria-label={`Equipe de ${person.name}`}
                  placeholder="Equipe"
                  maxLength={40}
                  value={teams[person.id] ?? ""}
                  onChange={(event) =>
                    setTeamNames({ ...teams, [person.id]: event.target.value })
                  }
                />
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="button secondary"
          onClick={() => save(() => setTeams(data, teams), "Equipes salvas.")}
        >
          Salvar equipes
        </button>
        <h3>Jornada própria</h3>
        <Field label="Para quem">
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Escolha</option>
            {names.map((name) => (
              <option key={name} value={`team:${name}`}>
                Equipe {name}
              </option>
            ))}
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="person-schedules-times">
          <Field label="Entrada">
            <input
              type="time"
              value={shift.start}
              onChange={(e) => setShift({ ...shift, start: e.target.value })}
            />
          </Field>
          <Field label="Saída">
            <input
              type="time"
              value={shift.end}
              onChange={(e) => setShift({ ...shift, end: e.target.value })}
            />
          </Field>
          <Field label="Intervalo (min)">
            <input
              type="number"
              min={0}
              max={480}
              value={shift.breakMinutes}
              onChange={(e) =>
                setShift({ ...shift, breakMinutes: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="A partir de (segunda)">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
        </div>
        {error && <Notice tone="red">{error}</Notice>}
        <div className="person-schedules-actions">
          <button
            type="button"
            className="button primary"
            disabled={!chosen.length}
            onClick={() => apply(shift)}
          >
            Salvar jornada
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={!chosen.length}
            onClick={() => apply(null)}
          >
            Voltar ao horário da unidade
          </button>
        </div>
      </details>
    </section>
  );
}
