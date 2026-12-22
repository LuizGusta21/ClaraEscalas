import {
  ArrowRight,
  Building2,
  Check,
  Clock3,
  LayoutGrid,
  Plus,
  Store,
  UserPlus,
  Users,
} from "lucide-react";
import { Dialog } from "../../components/ui";
import { MAX_TEAMS, type TeamSummary } from "../../data/db";
import type { EditorPart } from "../schedule/answers";
import "./teams.css";

/** Switch teams, or clarify whether another team or an edit here is better. */
export default function TeamSwitcher({
  teams,
  onClose,
  onOpen,
  onAdd,
  onOverview,
  onSchedule,
}: {
  teams: TeamSummary[];
  onClose: () => void;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onOverview: () => void;
  onSchedule?: (part: EditorPart) => void;
}) {
  const full = teams.length >= MAX_TEAMS;
  return (
    <Dialog
      title="Suas equipes"
      subtitle="Cada equipe tem escala, folgas, mínimo de pessoas e relatório próprios. Mexer em uma nunca muda as outras."
      onClose={onClose}
      wide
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
      <section className="team-choices" aria-label="O que você precisa?">
        <h3>O que você precisa?</h3>
        <div className="team-choice-grid">
          <button
            type="button"
            className="team-choice"
            disabled={full}
            onClick={onAdd}
          >
            <span className="team-choice-icon" aria-hidden="true">
              <Store size={19} />
            </span>
            <span>
              <strong>Outra loja ou unidade</strong>
              <small>
                Cria uma escala independente, já trazendo os horários e feriados
                desta equipe como ponto de partida.
              </small>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="team-choice"
            disabled={full}
            onClick={onAdd}
          >
            <span className="team-choice-icon" aria-hidden="true">
              <Building2 size={19} />
            </span>
            <span>
              <strong>Setor com escala própria</strong>
              <small>
                Ex.: Cozinha, Caixa ou Noite — com dias, folgas e mínimo
                próprios. A visão geral junta tudo.
              </small>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          {onSchedule && (
            <>
              <button
                type="button"
                className="team-choice same"
                onClick={() => onSchedule("team")}
              >
                <span className="team-choice-icon" aria-hidden="true">
                  <UserPlus size={19} />
                </span>
                <span>
                  <strong>Só entrou ou saiu gente aqui</strong>
                  <small>
                    Continue nesta equipe: adicione ou remova pessoas direto em
                    Montar escala.
                  </small>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="team-choice same"
                onClick={() => onSchedule("hours")}
              >
                <span className="team-choice-icon" aria-hidden="true">
                  <Clock3 size={19} />
                </span>
                <span>
                  <strong>Turnos diferentes no mesmo dia</strong>
                  <small>
                    Manhã, tarde ou noite na mesma equipe: divida os turnos em
                    Montar escala.
                  </small>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </section>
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
          <Plus size={17} /> Criar outra equipe
        </button>
      </div>
      <p className="team-note">
        {full
          ? `Limite de ${MAX_TEAMS} equipes neste navegador.`
          : "Cada pessoa fica em uma equipe só. Ideias de nomes: Loja 2, Cozinha, Caixa, Noite."}
      </p>
    </Dialog>
  );
}
