import { useId } from "react";
import "./experience.css";

export type ExperienceLevel = "essential" | "guided" | "complete";
const experienceLabels: Record<ExperienceLevel, string> = {
  essential: "Essencial",
  guided: "Guiado",
  complete: "Completo",
};
const descriptions: Record<ExperienceLevel, string> = {
  essential:
    "Semana, equipe e relatório. Um começo tranquilo, com menos opções no menu.",
  guided:
    "Inclui agenda, ajustes e modelos para você ganhar autonomia aos poucos.",
  complete: "Todas as ferramentas à vista, incluindo a análise gerencial.",
};

export default function ExperiencePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ExperienceLevel;
  onChange: (value: ExperienceLevel) => void;
  disabled?: boolean;
}) {
  const group = useId();
  return (
    <fieldset className="experience-picker" disabled={disabled}>
      <legend>Como você prefere começar?</legend>
      <p>
        Escolha a quantidade de ferramentas no menu. Você pode mudar quando
        quiser.
      </p>
      <div className="experience-options">
        {(Object.keys(experienceLabels) as ExperienceLevel[]).map(
          (level, index) => (
            <label
              className={`experience-option ${value === level ? "selected" : ""}`}
              key={level}
            >
              <input
                type="radio"
                aria-label={experienceLabels[level]}
                aria-describedby={`${group}-${level}-description`}
                name={group}
                value={level}
                checked={value === level}
                onChange={() => onChange(level)}
              />
              <span className="experience-option-content">
                <strong>
                  <span className="experience-step">{index + 1}</span>
                  {experienceLabels[level]}
                </strong>
                <span id={`${group}-${level}-description`}>
                  {descriptions[level]}
                </span>
              </span>
            </label>
          ),
        )}
      </div>
      <small>
        Alertas, descanso e proteção dos dados continuam disponíveis em todos os
        modos.
      </small>
    </fieldset>
  );
}
