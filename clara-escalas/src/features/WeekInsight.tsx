import { ArrowRight, Lightbulb, UserPlus, X } from "lucide-react";
import { KindMeter } from "../components/DayKind";
import type { WeekInsightChoice } from "./weekInsightChoice";

export default function WeekInsight({
  choice,
  onProfile,
  onSuggestions,
  onCall,
  onHide,
}: {
  choice: WeekInsightChoice;
  onProfile: () => void;
  onSuggestions: () => void;
  onCall: (date: string) => void;
  onHide: () => void;
}) {
  const act = () =>
    choice.action.kind === "profile"
      ? onProfile()
      : choice.action.kind === "call"
        ? onCall(choice.action.date)
        : onSuggestions();
  return (
    <aside className="week-insight" aria-label="Sugestão para esta semana">
      <span className="week-insight-icon" aria-hidden="true">
        {choice.action.kind === "call" ? (
          <KindMeter kind="peak" />
        ) : (
          <Lightbulb size={18} />
        )}
      </span>
      <div className="week-insight-text">
        <strong>{choice.title}</strong>
        <p>{choice.detail}</p>
      </div>
      <div className="week-insight-actions">
        <button type="button" className="button primary small" onClick={act}>
          {choice.action.kind === "call" && <UserPlus size={15} />}
          {choice.action.label}
        </button>
        {choice.action.kind !== "suggestions" && (
          <button type="button" className="text-button" onClick={onSuggestions}>
            Todas as sugestões <ArrowRight size={14} />
          </button>
        )}
      </div>
      <button
        type="button"
        className="icon-button week-insight-close"
        aria-label="Ocultar esta sugestão"
        onClick={onHide}
      >
        <X size={16} />
      </button>
    </aside>
  );
}
