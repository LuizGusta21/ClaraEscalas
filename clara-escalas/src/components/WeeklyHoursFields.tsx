import { Field } from "./ui";

interface Props {
  value?: number;
  onChange: (value: number | undefined) => void;
  people: { name: string; limit?: number }[];
  onPersonChange: (index: number, value: number | undefined) => void;
}
export default function WeeklyHoursFields({
  value,
  onChange,
  people,
  onPersonChange,
}: Props) {
  return (
    <div className="weekly-hours-fields">
      <Field
        label="Máximo de horas por semana"
        hint="Padrão para a equipe, descontando os intervalos. Deixe em branco se ainda não definiu."
      >
        <input
          type="number"
          inputMode="decimal"
          min="0.5"
          max="168"
          step="0.5"
          placeholder="Ex.: 40"
          value={value ?? ""}
          onChange={(event) =>
            onChange(
              event.target.value === ""
                ? undefined
                : Number(event.target.value),
            )
          }
        />
      </Field>
      <div className="hours-presets" aria-label="Preencher limite semanal">
        {[30, 36, 40, 44].map((hours) => (
          <button
            key={hours}
            type="button"
            className={`button secondary small ${value === hours ? "selected" : ""}`}
            aria-pressed={value === hours}
            onClick={() => onChange(hours)}
          >
            {hours} h
          </button>
        ))}
      </div>
      <details className="individual-hours">
        <summary>
          Alguém tem um limite diferente?
          {people.some((p) => p.limit !== undefined) ? " · Personalizado" : ""}
        </summary>
        <p>
          Preencha somente as exceções. Um campo vazio usa o padrão da equipe.
        </p>
        {people.map((person, index) => (
          <Field
            key={index}
            label={`Limite semanal · ${person.name.trim() || `pessoa ${index + 1}`}`}
          >
            <input
              type="number"
              inputMode="decimal"
              min="0.5"
              max="168"
              step="0.5"
              placeholder={value ? `Padrão: ${value} h` : "Sem limite definido"}
              value={person.limit ?? ""}
              onChange={(event) =>
                onPersonChange(
                  index,
                  event.target.value === ""
                    ? undefined
                    : Number(event.target.value),
                )
              }
            />
          </Field>
        ))}
      </details>
      <p className="footnote">
        A Clara avisa quando a previsão ultrapassa o limite. As horas e folgas
        não são reduzidas automaticamente.
      </p>
    </div>
  );
}
