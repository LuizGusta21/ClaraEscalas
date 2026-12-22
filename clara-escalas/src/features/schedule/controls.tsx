import { useId, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { clockOf, timeMinutes } from "../../domain/hours";
import "./schedule.css";

/** A number changed with two big buttons; nothing to type. */
export function Stepper({
  label,
  hint,
  value,
  min = 1,
  max = 30,
  unit = ["pessoa", "pessoas"],
  onChange,
  size = "normal",
}: {
  label: string;
  hint?: ReactNode;
  value: number;
  min?: number;
  max?: number;
  /** Singular and plural, for the button names and the readout. */
  unit?: [string, string];
  onChange: (value: number) => void;
  size?: "normal" | "large" | "small";
}) {
  const id = useId();
  return (
    <div
      className={`sb-stepper ${size}`}
      role="group"
      aria-labelledby={`${id}-label`}
    >
      <span className="sb-stepper-label">
        <strong id={`${id}-label`}>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <span className="sb-stepper-controls">
        <button
          type="button"
          aria-label={`${label}: menos`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          <Minus size={18} strokeWidth={2.4} />
        </button>
        <output aria-live="polite">
          <span aria-hidden="true">{value}</span>
          <span className="visually-hidden">
            {label}: {value} {unit[value === 1 ? 0 : 1]}
          </span>
        </output>
        <button
          type="button"
          aria-label={`${label}: mais`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          <Plus size={18} strokeWidth={2.4} />
        </button>
      </span>
    </div>
  );
}

export interface Choice<T> {
  value: T;
  label: ReactNode;
  /** Read by assistive technology when the label is too short. */
  name?: string;
  hint?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}
/**
 * One answer among a few, in chips, cards or parts of the same width. They are
 * native radio buttons, so the arrow keys and the screen readers already know
 * them.
 */
export function Choices<T extends string | number>({
  label,
  hideLabel = false,
  value,
  options,
  onChange,
  look = "chips",
}: {
  label: ReactNode;
  hideLabel?: boolean;
  value: T | undefined;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  look?: "chips" | "cards" | "segments";
}) {
  const name = useId();
  return (
    <fieldset className={`sb-choices ${look}`}>
      <legend className={hideLabel ? "visually-hidden" : ""}>{label}</legend>
      <div className="sb-choices-list">
        {options.map((option) => (
          <label
            key={option.value}
            className={`sb-choice ${option.value === value ? "selected" : ""} ${option.disabled ? "disabled" : ""}`}
          >
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              disabled={option.disabled}
              aria-label={option.name}
              onChange={() => onChange(option.value)}
            />
            {option.icon && (
              <span className="sb-choice-icon" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span className="sb-choice-text">
              <strong>{option.label}</strong>
              {option.hint && <small>{option.hint}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A time that also moves in half hours with a tap. */
export function TimeField({
  label,
  value,
  step = 30,
  onChange,
}: {
  label: string;
  value: string;
  step?: number;
  onChange: (value: string) => void;
}) {
  const move = (minutes: number) =>
    onChange(clockOf(timeMinutes(value) + minutes));
  return (
    <span className="sb-time">
      <button
        type="button"
        aria-label={`${label}: ${step} minutos mais cedo`}
        onClick={() => move(-step)}
      >
        <Minus size={16} strokeWidth={2.4} />
      </button>
      <input
        type="time"
        aria-label={label}
        value={value}
        onChange={(event) => event.target.value && onChange(event.target.value)}
      />
      <button
        type="button"
        aria-label={`${label}: ${step} minutos mais tarde`}
        onClick={() => move(step)}
      >
        <Plus size={16} strokeWidth={2.4} />
      </button>
    </span>
  );
}

/** Seven round day buttons; several may be on. */
export function DayToggles({
  label,
  value,
  only,
  onToggle,
  names,
}: {
  label: string;
  value: readonly number[];
  /** Days that may be chosen; absent: all. */
  only?: readonly number[];
  onToggle: (day: number) => void;
  names: readonly string[];
}) {
  return (
    <div className="sb-days" role="group" aria-label={label}>
      {names.map((name, day) =>
        only && !only.includes(day) ? null : (
          <button
            key={name}
            type="button"
            className={day === 6 ? "is-sunday" : ""}
            aria-pressed={value.includes(day)}
            aria-label={`${label}: ${name}`}
            onClick={() => onToggle(day)}
          >
            {name.slice(0, 3)}
          </button>
        ),
      )}
    </div>
  );
}
