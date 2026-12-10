import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Clock, TriangleAlert } from "lucide-react";
import { loadAllTeams } from "../../data/db";
import {
  companyGaps,
  teamOverview,
  type TeamOverview,
} from "../../domain/overview";
import { DAY_NAMES, addDays, formatDate, weekdayOf } from "../../domain/dates";
import { formatHours } from "../../domain/hours";
import "./teams.css";

interface Row extends TeamOverview {
  active: boolean;
}
const peopleText = (n: number) => (n === 1 ? "1 pessoa" : `${n} pessoas`);

/** All teams side by side. Read only: nothing here changes any schedule. */
export default function CompanyOverview({
  monday,
  onOpen,
}: {
  monday: string;
  onOpen: (id: string) => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    loadAllTeams()
      .then((teams) => {
        if (!alive) return;
        setRows(
          teams.map((team) => ({
            ...teamOverview(team.id, team.data, monday),
            active: team.active,
          })),
        );
      })
      .catch(
        () =>
          alive &&
          setError("Não consegui ler as equipes. Recarregue a página."),
      );
    return () => {
      alive = false;
    };
  }, [monday]);
  if (error) return <p className="notice">{error}</p>;
  if (!rows) return <p className="team-loading">Carregando as equipes…</p>;
  const gaps = companyGaps(rows, monday);
  const problems = rows.filter((row) => row.gaps.length).length;
  return (
    <div className="overview">
      <p
        className={`overview-summary ${problems || gaps.length ? "warn" : "ok"}`}
        role="status"
      >
        {problems || gaps.length ? (
          <TriangleAlert size={20} />
        ) : (
          <CheckCircle2 size={20} />
        )}
        <span>
          {problems || gaps.length
            ? `${problems ? `${problems} de ${rows.length} equipes precisam de atenção` : "Todas as equipes têm gente suficiente"}${gaps.length ? `; há horários do dia sem nenhuma equipe` : ""}.`
            : `Tudo certo: as ${rows.length} equipes têm gente suficiente nas próximas 4 semanas.`}
        </span>
      </p>
      <ul className="overview-teams">
        {rows.map((row) => {
          const first = row.gaps[0];
          return (
            <li key={row.id} className={row.gaps.length ? "warn" : "ok"}>
              <header>
                <h2>{row.name}</h2>
                <span>{peopleText(row.people)}</span>
              </header>
              <p className="overview-state">
                {row.gaps.length ? (
                  <TriangleAlert size={17} />
                ) : (
                  <CheckCircle2 size={17} />
                )}
                {row.gaps.length
                  ? `Falta gente em ${row.gaps.length} ${row.gaps.length === 1 ? "dia" : "dias"} (a partir de ${formatDate(first.date, true)}).`
                  : `Todos os ${row.openDays} dias abertos têm gente suficiente.`}
              </p>
              <dl>
                <div>
                  <dt>Hora extra prevista</dt>
                  <dd>
                    {row.overtimeMinutes
                      ? formatHours(row.overtimeMinutes)
                      : "nenhuma"}
                  </dd>
                </div>
                <div>
                  <dt>Esta semana</dt>
                  <dd>
                    {row.weekPublished ? "Já enviada" : "Ainda não enviada"}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                className="button secondary"
                onClick={() => onOpen(row.id)}
              >
                {row.active ? "Ver a escala desta equipe" : "Abrir esta equipe"}
                <ArrowRight size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      <section
        className="overview-day"
        aria-label="Quem cobre cada dia da semana"
      >
        <h2>
          <Clock size={18} /> Horário de cada equipe na semana
        </h2>
        <p className="overview-hint">
          Mostra quando cada equipe trabalha. Se houver um intervalo em que
          nenhuma equipe está, aparece em destaque.
        </p>
        <ul>
          {Array.from({ length: 7 }, (_, offset) => {
            const date = addDays(monday, offset);
            const day = DAY_NAMES[weekdayOf(date)];
            const hole = gaps.filter((gap) => gap.date === date);
            return (
              <li key={date}>
                <strong>{day}</strong>
                <span className="overview-spans">
                  {rows.map((row) => (
                    <span key={row.id}>
                      {row.name}:{" "}
                      {row.shifts[date]
                        ? `${row.shifts[date]!.start} às ${row.shifts[date]!.end}`
                        : "fechado"}
                    </span>
                  ))}
                </span>
                {hole.map((gap) => (
                  <em key={gap.from} className="overview-hole">
                    Ninguém das {gap.from} às {gap.to}
                  </em>
                ))}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
