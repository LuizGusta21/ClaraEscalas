import type { Model, WeeklyPattern } from "../domain/types";
import { defaultPattern, isWeeklyModel } from "../domain/rotation";
import { shortDays } from "./format";

export default function PatternFields({
  mode,
  value,
  onChange,
}: {
  mode: Model;
  value?: WeeklyPattern;
  onChange: (value: WeeklyPattern) => void;
}) {
  if (!isWeeklyModel(mode)) return null;
  const pattern = value ?? defaultPattern(mode);
  const target =
    mode === "5X2" ? 5 : mode === "4X3" ? 4 : mode === "6X1" ? 6 : undefined;
  return (
    <section className="pattern-fields" aria-label="Dias da jornada">
      <div>
        <h3>Dias de trabalho</h3>
        <p>
          {target
            ? `Selecione ${target} dias. Os demais serão folgas.`
            : "Selecione de 1 a 6 dias. Os demais serão folgas."}
        </p>
      </div>
      <div
        className="pattern-days"
        role="group"
        aria-label="Selecionar dias de trabalho"
      >
        {shortDays.map((day, index) => (
          <button
            type="button"
            key={day}
            aria-pressed={pattern.workDays.includes(index)}
            className={pattern.workDays.includes(index) ? "selected" : ""}
            onClick={() =>
              onChange({
                ...pattern,
                workDays: pattern.workDays.includes(index)
                  ? pattern.workDays.filter((d) => d !== index)
                  : [...pattern.workDays, index].sort(),
              })
            }
          >
            {day}
          </button>
        ))}
      </div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={pattern.staggered}
          onChange={(e) =>
            onChange({ ...pattern, staggered: e.target.checked })
          }
        />{" "}
        Distribuir folgas entre as pessoas
      </label>
      <p className="footnote">
        {pattern.staggered
          ? "Cada posição começa em um dia diferente, seguindo a sequência escolhida. Confira a distribuição na prévia: equipes pequenas podem deixar dias sem cobertura."
          : "Toda a equipe segue os dias selecionados. As folgas se repetem a cada semana."}{" "}
        Trocas pontuais podem ser feitas depois, com prévia do impacto.
      </p>
    </section>
  );
}
