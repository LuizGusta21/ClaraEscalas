import {
  ArrowRight,
  CalendarDays,
  FileImage,
  Lightbulb,
  LayoutGrid,
  PlayCircle,
  Users,
  UsersRound,
} from "lucide-react";
import { Dialog } from "../../components/ui";
import type { ExperienceLevel } from "../../components/ExperiencePicker";
import "./guide.css";

interface Option {
  id: string;
  icon: typeof CalendarDays;
  title: string;
  text: string;
  /** Shown to these levels only; everyone sees the first three. */
  levels?: ExperienceLevel[];
  run: "week" | "report" | "team" | "agenda" | "profile" | "teams" | "tour";
}

const OPTIONS: Option[] = [
  {
    id: "week",
    icon: CalendarDays,
    title: "Ver a minha semana",
    text: "Quem trabalha e quem folga em cada dia. É aqui que você ajusta uma folga, uma falta ou um horário.",
    run: "week",
  },
  {
    id: "team",
    icon: Users,
    title: "Conferir equipe e horários",
    text: "Nomes, horário de cada um, regras de folga e cópia de segurança dos dados.",
    run: "team",
  },
  {
    id: "report",
    icon: FileImage,
    title: "Mandar a escala para a equipe",
    text: "Gera imagem, PDF ou texto pronto para colar no WhatsApp.",
    run: "report",
  },
  {
    id: "agenda",
    icon: LayoutGrid,
    title: "Olhar as próximas semanas",
    text: "Um calendário do mês e quem folga em cada sábado e domingo.",
    levels: ["guided", "complete"],
    run: "agenda",
  },
  {
    id: "profile",
    icon: Lightbulb,
    title: "Contar como é o movimento",
    text: "5 perguntas rápidas. A Clara usa para sugerir onde pôr mais gente.",
    run: "profile",
  },
  {
    id: "teams",
    icon: UsersRound,
    title: "Tenho outro turno ou equipe",
    text: "Cada turno ganha a sua própria escala, e você vê todos juntos numa visão geral.",
    run: "teams",
  },
  {
    id: "tour",
    icon: PlayCircle,
    title: "Passeio de 1 minuto",
    text: "Seis telas curtas com figuras mostrando como a Clara funciona.",
    run: "tour",
  },
];

/**
 * Shown once, right after the first setup: big plain buttons for the places
 * a new manager goes first. Reachable again from "Como usar a Clara".
 */
export default function WelcomeMenu({
  level,
  onClose,
  onPage,
  onProfile,
  onTeams,
  onTour,
}: {
  level: ExperienceLevel;
  onClose: () => void;
  onPage: (page: string) => void;
  onProfile: () => void;
  onTeams: () => void;
  onTour: () => void;
}) {
  const go = (run: Option["run"]) => {
    onClose();
    if (run === "profile") onProfile();
    else if (run === "teams") onTeams();
    else if (run === "tour") onTour();
    else
      onPage(
        {
          week: "semana",
          report: "relatorio",
          team: "equipe",
          agenda: "ciclo",
        }[run],
      );
  };
  return (
    <Dialog
      title="Sua escala está pronta"
      subtitle="Para onde você quer ir agora? Toque numa opção. O passeio de 1 minuto volta sempre em “Como usar a Clara”."
      onClose={onClose}
      wide
    >
      <div className="welcome">
        <ul className="welcome-list">
          {OPTIONS.filter(
            (option) => !option.levels || option.levels.includes(level),
          ).map((option, index) => (
            <li key={option.id}>
              <button
                type="button"
                className={index === 0 ? "recommended" : ""}
                onClick={() => go(option.run)}
              >
                <span className="welcome-icon" aria-hidden="true">
                  <option.icon size={24} />
                </span>
                <span className="welcome-text">
                  <strong>
                    {option.title}
                    {index === 0 && <em>Comece por aqui</em>}
                  </strong>
                  <small>{option.text}</small>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <p className="welcome-tip">
          No celular, o botão <b>☰</b> no alto abre o menu com todas as telas.
        </p>
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Agora não
          </button>
        </div>
      </div>
    </Dialog>
  );
}
