import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  FileImage,
  HardDrive,
  LayoutGrid,
  Lightbulb,
  MousePointerClick,
  WifiOff,
} from "lucide-react";
import { Dialog } from "../../components/ui";
import "./guide.css";

type Action =
  | { kind: "page"; page: string; label: string }
  | { kind: "profile"; label: string };

interface Step {
  id: string;
  icon: typeof CalendarDays;
  title: string;
  lines: string[];
  action?: Action;
  art: () => React.ReactNode;
}

const DAYS = ["S", "T", "Q", "Q", "S", "S", "D"];

function WeekArt() {
  return (
    <div className="gd-art gd-week">
      {DAYS.map((day, index) => (
        <span
          key={index}
          className={index === 6 ? "is-sunday" : index === 2 ? "today" : ""}
        >
          <b>{day}</b>
          <i />
          <i />
          <i className={index % 3 === 1 ? "rest" : ""} />
        </span>
      ))}
    </div>
  );
}
function TapArt() {
  return (
    <div className="gd-art gd-tap">
      <span className="gd-chip">
        <i>A</i> Ana
      </span>
      <MousePointerClick size={22} className="gd-pointer" />
      <span className="gd-menu">
        <span>Trocar folga</span>
        <span>Faltou alguém</span>
        <span>Mudar horário</span>
        <span>Chamar de folga</span>
      </span>
    </div>
  );
}
function SendArt() {
  return (
    <div className="gd-art gd-send">
      <span className="gd-sheet">
        <b />
        <i />
        <i />
        <i />
        <i className="short" />
      </span>
      <span className="gd-arrow">
        <ArrowRight size={18} />
      </span>
      <span className="gd-bubble">Escala da semana · v1</span>
    </div>
  );
}
function MovementArt() {
  const heights = [3, 1, 2, 2, 3, 3, 1];
  return (
    <div className="gd-art gd-movement">
      {heights.map((height, index) => (
        <span key={index} className={`h${height}`}>
          <i />
          <b>{DAYS[index]}</b>
        </span>
      ))}
    </div>
  );
}
function AgendaArt() {
  return (
    <div className="gd-art gd-agenda">
      {Array.from({ length: 28 }, (_, index) => (
        <i
          key={index}
          className={
            index % 7 === 6 ? "is-sunday" : index % 7 === 5 ? "saturday" : ""
          }
        />
      ))}
    </div>
  );
}
function DataArt() {
  return (
    <div className="gd-art gd-data">
      <span>
        <HardDrive size={26} />
        <small>Neste navegador</small>
      </span>
      <span>
        <WifiOff size={26} />
        <small>Funciona sem internet</small>
      </span>
    </div>
  );
}

const STEPS: Step[] = [
  {
    id: "week",
    icon: CalendarDays,
    title: "A semana num olhar",
    lines: [
      "Cada dia mostra quem trabalha e quem folga.",
      "No alto: dias cobertos, quem está hoje, hora extra prevista e se a equipe já recebeu a escala.",
    ],
    action: { kind: "page", page: "semana", label: "Ver a semana" },
    art: WeekArt,
  },
  {
    id: "tap",
    icon: MousePointerClick,
    title: "Toque para ajustar",
    lines: [
      "Toque no nome ou no dia para trocar folga, marcar falta ou férias, mudar o horário ou chamar alguém de folga.",
      "Antes de confirmar, você vê o antes e o depois. Tudo fica no histórico e pode ser desfeito.",
    ],
    art: TapArt,
  },
  {
    id: "send",
    icon: FileImage,
    title: "Envie para a equipe",
    lines: [
      "Em Relatório da equipe: imagem, PDF ou texto pronto para o WhatsApp.",
      "Publicar guarda a versão enviada. Se mudar algo depois, sai a versão atualizada.",
    ],
    action: { kind: "page", page: "relatorio", label: "Abrir o relatório" },
    art: SendArt,
  },
  {
    id: "movement",
    icon: Lightbulb,
    title: "Conte como é o seu movimento",
    lines: [
      "Cinco perguntas sobre dias, épocas do mês e do ano.",
      "A Clara mostra onde pôr mais gente, quais semanas pedem reforço e se vale mais hora extra ou contratar.",
    ],
    action: { kind: "profile", label: "Responder agora" },
    art: MovementArt,
  },
  {
    id: "plan",
    icon: LayoutGrid,
    title: "Olhe as próximas semanas",
    lines: [
      "Agenda e ciclo mostra quem folga em cada sábado e domingo, pessoa por pessoa.",
      "Em Montar escala ficam os horários, quanta gente cada dia pede e as folgas; em Equipe e preferências ficam os custos e o backup.",
    ],
    action: { kind: "page", page: "ciclo", label: "Abrir a agenda" },
    art: AgendaArt,
  },
  {
    id: "data",
    icon: HardDrive,
    title: "Seus dados, no seu controle",
    lines: [
      "Tudo fica salvo só neste navegador, sem conta e sem nuvem, e funciona sem internet.",
      "Faça um backup de vez em quando em Equipe e preferências → Dados e backup.",
    ],
    action: { kind: "page", page: "equipe", label: "Ver dados e backup" },
    art: DataArt,
  },
];

const QUESTIONS = [
  [
    "Abro aos domingos. Como fica?",
    "Marque o domingo em Montar escala. A Clara acompanha de quanto em quanto tempo cada pessoa tem um domingo livre e sugere o jeito de folgar.",
  ],
  [
    "Alguém faltou. E agora?",
    "Toque em Faltou alguém na semana. A Clara mostra quem pode cobrir e quanto de hora extra isso dá, antes de você confirmar.",
  ],
  [
    "Mudei uma regra. As semanas passadas mudam?",
    "Não. Toda regra vale a partir da segunda-feira que você escolher; semanas anteriores e publicadas ficam como estavam.",
  ],
  [
    "Meus dados vão para a internet?",
    "Não. Ficam neste navegador. Para usar em outro aparelho, exporte o backup e importe lá.",
  ],
  [
    "Salários aparecem para a equipe?",
    "Nunca. Salários, custos e o seu movimento ficam só na gestão; o relatório da equipe não mostra nada disso.",
  ],
];

/**
 * Optional tour: one idea per screen, each with a small picture of the real
 * screen and a way to go there. Ends with common questions.
 */
export default function QuickGuide({
  onClose,
  onNavigate,
  onProfile,
}: {
  onClose: () => void;
  onNavigate: (page: string) => void;
  onProfile: () => void;
}) {
  const [index, setIndex] = useState(0);
  const total = STEPS.length + 1;
  const faq = index === STEPS.length;
  const step = STEPS[index];
  const act = (action: Action) => {
    onClose();
    if (action.kind === "profile") onProfile();
    else onNavigate(action.page);
  };
  return (
    <Dialog
      title="Guia rápido"
      subtitle="Seis passos de um minuto. Volte aqui quando quiser em Como usar a Clara."
      onClose={onClose}
      wide
    >
      <div className="guide">
        <div className="gd-dots" role="group" aria-label="Passos do guia">
          {Array.from({ length: total }, (_, item) => (
            <button
              type="button"
              key={item}
              className={
                item === index ? "current" : item < index ? "done" : ""
              }
              aria-label={
                item === STEPS.length
                  ? "Ir para as dúvidas comuns"
                  : `Ir para o passo ${item + 1} de ${STEPS.length}: ${STEPS[item].title}`
              }
              aria-current={item === index ? "step" : undefined}
              onClick={() => setIndex(item)}
            />
          ))}
        </div>
        {faq ? (
          <div className="gd-faq" key="faq">
            <h3>Dúvidas comuns</h3>
            {QUESTIONS.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        ) : (
          <div className="gd-step" key={step.id}>
            <div className="gd-visual">{step.art()}</div>
            <div className="gd-text">
              <span className="gd-count">
                Passo {index + 1} de {STEPS.length}
              </span>
              <h3>
                <step.icon size={20} aria-hidden="true" /> {step.title}
              </h3>
              {step.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {step.action && (
                <button
                  type="button"
                  className="text-button gd-go"
                  onClick={() => act(step.action!)}
                >
                  {step.action.label} <ArrowRight size={15} />
                </button>
              )}
            </div>
          </div>
        )}
        <div className="dialog-actions gd-actions">
          {index > 0 && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setIndex(index - 1)}
            >
              <ArrowLeft size={16} /> Voltar
            </button>
          )}
          {faq ? (
            <button type="button" className="button primary" onClick={onClose}>
              Concluir <Check size={16} />
            </button>
          ) : (
            <button
              type="button"
              className="button primary"
              onClick={() => setIndex(index + 1)}
            >
              {index === STEPS.length - 1 ? "Dúvidas comuns" : "Próximo"}{" "}
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
