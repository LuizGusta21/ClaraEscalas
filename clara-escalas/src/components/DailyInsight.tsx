import { Lightbulb, X } from "lucide-react";
import type { Week } from "../domain/types";
import { todayCivil } from "../domain/dates";

const tips = [
  {
    title: "Uma pergunta que vale café",
    text: "Pergunte à equipe: qual mudança deixaria a próxima semana mais tranquila? Escutar antes de ajustar pode evitar uma troca de última hora.",
    target: "planejamento",
  },
  {
    title: "Folga combinada, cabeça mais leve",
    text: "Uma preferência pode ser importante sem precisar de justificativa pessoal. Combine os dias e confira a cobertura antes de prometer.",
    target: "planejamento",
  },
  {
    title: "O futuro gosta de aviso prévio",
    text: "Compartilhe a escala com antecedência e combine como a equipe deve avisar quando surgir um imprevisto.",
    target: "relatorio",
  },
  {
    title: "Seu negócio tem um ritmo",
    text: "Anote o movimento de cada dia. Algumas semanas de observação ajudam mais do que tentar adivinhar qual será o dia mais cheio.",
    target: "planejamento",
  },
  {
    title: "Pequena pausa, grande diferença",
    text: "Confira quem cobre os almoços. Gente suficiente no dia não garante gente em cada horário: em Equipe, Almoço e descanso, a Clara escalona para você.",
    target: "equipe",
  },
  {
    title: "O combinado também pode melhorar",
    text: "Reveja as preferências de tempos em tempos. A rotina das pessoas muda, e uma conversa curta pode ajudar a escala inteira.",
    target: "planejamento",
  },
];

export default function DailyInsight({
  week,
  onNavigate,
  onHide,
  disabled,
}: {
  week: Week;
  onNavigate: (page: string) => void;
  onHide: () => void;
  disabled: boolean;
}) {
  const dayNumber = Math.floor(
    Date.parse(`${todayCivil()}T12:00:00Z`) / 86_400_000,
  );
  const tip = week.issues.some((issue) => issue.code === "coverage")
    ? {
        title: "Antes de apertar o passo",
        text: "Há dias abaixo do mínimo de pessoas. Revise o movimento e a cobertura antes de pedir que alguém abra mão da folga.",
        target: "planejamento",
      }
    : week.issues.some((issue) =>
          ["contract_hours", "rest_interval", "consecutive_days"].includes(
            issue.code,
          ),
        )
      ? {
          title: "Tempo de respirar também conta",
          text: "A semana tem um alerta de jornada ou descanso. Confira os horários e os limites combinados antes de compartilhar.",
          target: "equipe",
        }
      : tips[dayNumber % tips.length];
  return (
    <aside className="daily-insight" aria-label="Dica de gestão do dia">
      <Lightbulb size={21} aria-hidden="true" />
      <div>
        <small>Um minuto para cuidar da equipe</small>
        <strong>{tip.title}</strong>
        <p>{tip.text}</p>
        <button type="button" onClick={() => onNavigate(tip.target)}>
          Ver na prática →
        </button>
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label="Desativar dicas de gestão"
        disabled={disabled}
        onClick={onHide}
      >
        <X size={17} />
      </button>
    </aside>
  );
}
