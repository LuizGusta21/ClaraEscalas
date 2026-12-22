import { CalendarRange, ChevronDown } from "lucide-react";
import {
  MONTH_NAMES,
  MONTH_PARTS,
  MONTH_SHORT,
} from "../../domain/demandProfile";
import type { ProfileLevel } from "../../domain/demandProfile";
import type { SeasonAnswer } from "./setupDraft";

const WORDS = { [-1]: "calmo", 0: "normal", 1: "cheio" } as const;
const NEXT: Record<ProfileLevel, ProfileLevel> = { [-1]: 0, 0: 1, 1: -1 };
const swap = (levels: ProfileLevel[], index: number) =>
  levels.map((level, other) => (other === index ? NEXT[level] : level));

/**
 * The month and the year, in the same taps as the week. Optional: they do not
 * change the schedule of the week, they tell when to expect more people.
 */
export default function SeasonEditor({
  season,
  usual,
  onChange,
}: {
  season: SeasonAnswer | null;
  /** The usual answer of the type of business, shown when it is opened. */
  usual: SeasonAnswer;
  onChange: (season: SeasonAnswer | null) => void;
}) {
  return (
    <div className="setup-season">
      <button
        type="button"
        className="sb-disclosure"
        aria-expanded={season !== null}
        onClick={() => onChange(season ? null : usual)}
      >
        <span>
          <strong>
            <CalendarRange size={16} aria-hidden="true" /> E ao longo do mês e
            do ano?
          </strong>
          <small>
            Opcional. A Clara avisa antes das épocas cheias e mostra os melhores
            meses para férias.
          </small>
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {season && (
        <div className="setup-season-body">
          <p className="sb-hint">
            Toque para mudar: normal, cheio ou calmo. O que você deixar assim é
            o que fica valendo.
          </p>
          <div className="setup-season-row parts" role="group" aria-label="Mês">
            {MONTH_PARTS.map((part, index) => (
              <button
                type="button"
                key={part.label}
                className={`level-${season.monthParts[index] + 1}`}
                aria-label={`${part.label}, ${part.range}: ${WORDS[season.monthParts[index]]}. Tocar muda.`}
                onClick={() =>
                  onChange({
                    ...season,
                    monthParts: swap(season.monthParts, index),
                  })
                }
              >
                <b>{part.label}</b>
                <small>{WORDS[season.monthParts[index]]}</small>
              </button>
            ))}
          </div>
          <div className="setup-season-row" role="group" aria-label="Ano">
            {MONTH_SHORT.map((month, index) => (
              <button
                type="button"
                key={month}
                className={`level-${season.months[index] + 1}`}
                aria-label={`${MONTH_NAMES[index]}: ${WORDS[season.months[index]]}. Tocar muda.`}
                onClick={() =>
                  onChange({ ...season, months: swap(season.months, index) })
                }
              >
                <b>{month}</b>
                <small>{WORDS[season.months[index]]}</small>
              </button>
            ))}
          </div>
          <label className="sb-check">
            <input
              type="checkbox"
              checked={season.holidayEves}
              onChange={(event) =>
                onChange({ ...season, holidayEves: event.target.checked })
              }
            />
            <span>
              <strong>A véspera de feriado costuma encher</strong>
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
