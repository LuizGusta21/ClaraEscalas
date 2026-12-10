import { Check, LayoutGrid, Plus, Users } from "lucide-react";
import { Dialog } from "../../components/ui";
import { MAX_TEAMS, type TeamSummary } from "../../data/db";
import "./teams.css";

/** Who is on which turn: switch teams, or add one for another shift. */
export default function TeamSwitcher({
  teams,
  onClose,
  onOpen,
  onAdd,
  onOverview,
}: {
  teams: TeamSummary[];
  onClose: () => void;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onOverview: () => void;
}) {
  const full = teams.length >= MAX_TEAMS;
  return (
    <Dialog
      title="Suas equipes"
      subtitle="Cada equipe tem a sua própria escala, folgas e relatório. Use uma por turno, por exemplo “Turno da manhã” e “Turno da tarde”."
      onClose={onClose}
    >
      <ul className="team-list">
        {teams.map((team) => (
          <li key={team.id}>
            <button
              type="button"
              className={team.active ? "current" : ""}
              aria-current={team.active ? "true" : undefined}
              onClick={() => (team.active ? onClose() : onOpen(team.id))}
            >
              <span className="team-icon" aria-hidden="true">
                <Users size={20} />
              </span>
              <span className="team-text">
                <strong>{team.name}</strong>
                <small>
                  {team.people === 1 ? "1 pessoa" : `${team.people} pessoas`}
                </small>
              </span>
              {team.active ? (
                <em className="team-here">
                  <Check size={14} /> Você está aqui
                </em>
              ) : (
                <span className="team-open">Abrir</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <div className="team-actions">
        {teams.length > 1 && (
          <button
            type="button"
            className="button secondary"
            onClick={onOverview}
          >
            <LayoutGrid size={17} /> Ver todas as equipes juntas
          </button>
        )}
        <button
          type="button"
          className="button primary"
          onClick={onAdd}
          disabled={full}
        >
          <Plus size={17} /> Adicionar outra equipe ou turno
        </button>
      </div>
      <p className="team-note">
        {full
          ? `Limite de ${MAX_TEAMS} equipes neste navegador.`
          : "Mexer na escala de uma equipe nunca muda a das outras. Cada pessoa fica em uma equipe só."}
      </p>
    </Dialog>
  );
}
