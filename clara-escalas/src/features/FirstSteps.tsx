import { Check, X } from "lucide-react";

export interface FirstStep {
  id: string;
  label: string;
  done: boolean;
  action: string;
  onAction: () => void;
}

/**
 * A short checklist after the first setup. The first item is already done,
 * so the way forward starts with progress; every item is optional and the
 * whole card can be hidden.
 */
export default function FirstSteps({
  steps,
  onHide,
}: {
  steps: FirstStep[];
  onHide: () => void;
}) {
  const done = steps.filter((step) => step.done).length;
  return (
    <section className="first-steps" aria-labelledby="first-steps-title">
      <div className="first-steps-head">
        <span
          className="first-steps-count"
          aria-label={`${done} de ${steps.length} passos feitos`}
        >
          {done}/{steps.length}
        </span>
        <div>
          <h2 id="first-steps-title">Primeiros passos</h2>
          <p>Opcionais. Cada um leva cerca de um minuto.</p>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Ocultar primeiros passos"
          onClick={onHide}
        >
          <X size={16} />
        </button>
      </div>
      <ol className="first-steps-list">
        {steps.map((step) => (
          <li key={step.id} className={step.done ? "done" : ""}>
            <span className="first-steps-check" aria-hidden="true">
              {step.done && <Check size={13} strokeWidth={3} />}
            </span>
            <span className="first-steps-label">
              {step.label}
              {step.done && <span className="visually-hidden"> (feito)</span>}
            </span>
            {!step.done && (
              <button
                type="button"
                className="button secondary small"
                onClick={step.onAction}
              >
                {step.action}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
