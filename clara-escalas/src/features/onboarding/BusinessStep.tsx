import {
  Beer,
  Croissant,
  Dumbbell,
  Factory,
  Fuel,
  Pill,
  Scissors,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Stethoscope,
  Store,
  Ticket,
  Tractor,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { SEGMENTS, segmentOf } from "../../domain/segments";
import { capital, dayRange, openingText } from "../schedule/scheduleText";

/** Short names and icons: a type of business is recognised, not read. */
const LOOKS: Record<string, { icon: LucideIcon; name: string }> = {
  loterica: { icon: Ticket, name: "Lotérica" },
  padaria: { icon: Croissant, name: "Padaria" },
  mercado: { icon: ShoppingCart, name: "Mercado" },
  restaurante: { icon: UtensilsCrossed, name: "Restaurante" },
  bar: { icon: Beer, name: "Bar" },
  farmacia: { icon: Pill, name: "Farmácia" },
  varejo: { icon: ShoppingBag, name: "Loja" },
  beleza: { icon: Scissors, name: "Salão" },
  posto: { icon: Fuel, name: "Posto" },
  academia: { icon: Dumbbell, name: "Academia" },
  saude: { icon: Stethoscope, name: "Clínica" },
  oficina: { icon: Wrench, name: "Oficina" },
  industria: { icon: Factory, name: "Indústria" },
  rural: { icon: Tractor, name: "Fazenda" },
  outro: { icon: Store, name: "Outro" },
};

const TEAM_IDEAS = ["Loja 2", "Cozinha", "Caixa", "Noite"];

/** Name and type of business; the type fills in the next steps. */
export default function BusinessStep({
  companyName,
  onName,
  nameError,
  segment,
  onSegment,
  baseTeamName,
}: {
  companyName: string;
  onName: (value: string) => void;
  nameError?: string;
  segment: string;
  onSegment: (id: string) => void;
  /** Set when adding another team: offers quick name ideas. */
  baseTeamName?: string;
}) {
  const chosen = segmentOf(segment);
  const busy = chosen
    ? chosen.weekdays.flatMap((level, day) =>
        level > 0 && chosen.hours[day] ? [day] : [],
      )
    : [];
  return (
    <div className="setup-step">
      <label className="field setup-company">
        <span>Nome da unidade</span>
        <input
          id="setup-companyName"
          autoComplete="organization"
          placeholder="Como a sua empresa se chama?"
          maxLength={150}
          value={companyName}
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? "setup-company-error" : undefined}
          onChange={(event) => onName(event.target.value)}
        />
        {nameError && (
          <small id="setup-company-error" className="setup-field-error">
            {nameError}
          </small>
        )}
      </label>
      {baseTeamName && (
        <div
          className="setup-name-ideas"
          role="group"
          aria-label="Ideias de nome para a nova equipe"
        >
          <span>Ideias rápidas:</span>
          {TEAM_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              className="button secondary small"
              onClick={() => onName(`${baseTeamName.split(" · ")[0]} · ${idea}`)}
            >
              {idea}
            </button>
          ))}
        </div>
      )}
      <fieldset className="setup-types">
        <legend>Qual é o seu tipo de negócio?</legend>
        <div className="setup-types-list">
          {SEGMENTS.map(({ id, label, examples }) => {
            const { icon: Icon, name } = LOOKS[id];
            return (
              <label
                key={id}
                className={id === segment ? "selected" : ""}
                title={examples}
              >
                <input
                  type="radio"
                  name="setup-segment"
                  aria-label={label}
                  checked={id === segment}
                  onChange={() => onSegment(id)}
                />
                <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
                <span>{name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {chosen && (
        <div className="setup-prefill" aria-live="polite">
          <Sparkles size={19} aria-hidden="true" />
          <div>
            <strong>Já adiantamos o comum desse ramo:</strong>
            <ul>
              <li>{openingText(chosen.hours)}</li>
              <li>
                {busy.length
                  ? `mais movimento: ${dayRange(busy)}`
                  : "movimento parecido todos os dias"}
              </li>
              <li>
                {chosen.onHolidays === "open"
                  ? "trabalha nos feriados"
                  : "fecha nos feriados"}
              </li>
            </ul>
            <small>
              {capital("você confere e muda tudo nos próximos passos.")}
            </small>
          </div>
        </div>
      )}
    </div>
  );
}
