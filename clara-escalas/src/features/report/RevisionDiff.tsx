import { shiftEnd } from "../../domain/hours";
import { sameShift } from "../../domain/engine";
import { hasTurns, turnGroups, turnOfPerson } from "../../domain/dayTurns";
import type { Week } from "../../domain/types";
import { fmt, regimeLabel, restingOnly } from "../../components/format";

function describeChanges(
  before: Week,
  after: Week,
): { label: string; before: string; after: string }[] {
  const changes: { label: string; before: string; after: string }[] = [];
  const compare = (label: string, a: string, b: string) => {
    if (a !== b) changes.push({ label, before: a || "—", after: b || "—" });
  };
  compare("Unidade", before.companyName, after.companyName);
  compare("Modelo", regimeLabel(before), regimeLabel(after));
  compare("Mensagem pública", before.publicNote, after.publicNote);
  compare(
    "Nomes no relatório",
    before.nameStyle === "full" ? "Completos" : "Primeiros nomes",
    after.nameStyle === "full" ? "Completos" : "Primeiros nomes",
  );
  for (const employee of after.employees) {
    const old = before.employees.find((e) => e.id === employee.id);
    if (old)
      compare(
        `Nome · pessoa ${employee.position + 1}`,
        old.name,
        employee.name,
      );
  }
  const names = (week: Week, ids: string[]) =>
    ids
      .map((id) => week.employees.find((e) => e.id === id)?.name ?? id)
      .join(", ");
  for (const day of after.days) {
    const old = before.days.find((d) => d.date === day.date);
    if (!old) continue;
    const label = `${day.label}, ${fmt(day.date)}`;
    compare(
      `${label} · em serviço`,
      names(before, old.working),
      names(after, day.working),
    );
    compare(
      `${label} · folga`,
      names(before, restingOnly(old)),
      names(after, restingOnly(day)),
    );
    compare(
      `${label} · indisponível`,
      names(before, old.unavailable),
      names(after, day.unavailable),
    );
    compare(
      `${label} · funcionamento`,
      old.closed ? "Fechada" : "Aberta",
      day.closed ? "Fechada" : "Aberta",
    );
    const hoursOf = (entry: Week["days"][number]) =>
      turnGroups(entry)
        .map(
          (turn) =>
            `${turn.label ? `${turn.label} ` : ""}${turn.shift.start}–${shiftEnd(turn.shift)} (${turn.shift.breakMinutes}min intervalo)`,
        )
        .join(", ");
    compare(`${label} · horário`, hoursOf(old), hoursOf(day));
    // Same people at work, but somebody changed turns.
    const turnsOf = (week: Week, entry: Week["days"][number]) =>
      hasTurns(entry)
        ? turnGroups(entry)
            .map((turn) => `${turn.label}: ${names(week, turn.people) || "—"}`)
            .join(" · ")
        : "";
    if (hasTurns(old) || hasTurns(day))
      compare(`${label} · turnos`, turnsOf(before, old), turnsOf(after, day));
    compare(
      `${label} · cobertura mínima`,
      String(old.minimum),
      String(day.minimum),
    );
    // Working the hours of one's turn is not an individual schedule.
    const personal = (week: Week, entry: Week["days"][number]) =>
      Object.entries(entry.personShifts ?? {})
        .filter(([id, shift]) => {
          const turn = turnOfPerson(entry, id);
          return !turn || !sameShift(shift, turn.shift);
        })
        .map(
          ([id, shift]) =>
            `${week.employees.find((e) => e.id === id)?.name ?? id} ${shift.start}–${shiftEnd(shift)}${shift.breakStart ? ` almoço ${shift.breakStart}` : ""} (${shift.breakMinutes}min intervalo)`,
        )
        .join(", ");
    compare(
      `${label} · horário individual`,
      personal(before, old),
      personal(after, day),
    );
    compare(
      `${label} · chamada extra`,
      names(before, old.extra ?? []),
      names(after, day.extra ?? []),
    );
    compare(
      `${label} · data especial`,
      old.holiday?.title ?? "",
      day.holiday?.title ?? "",
    );
  }
  return changes;
}
export default function RevisionDiff({
  before,
  after,
  version,
}: {
  before: Week;
  after: Week;
  version: number;
}) {
  const changes = describeChanges(before, after);
  return (
    <section className="revision-diff panel" aria-label="Mudanças da revisão">
      <h3>O que mudou desde a v{version}</h3>
      <p>Confira o que a equipe verá de diferente.</p>
      {changes.length ? (
        changes.map((c, i) => (
          <div className="revision-diff-row" key={i}>
            <strong>{c.label}</strong>
            <span>
              <b>Antes</b> {c.before}
            </span>
            <span>
              <b>Depois</b> {c.after}
            </span>
          </div>
        ))
      ) : (
        <p>A comunicação da escala permanece igual.</p>
      )}
    </section>
  );
}
