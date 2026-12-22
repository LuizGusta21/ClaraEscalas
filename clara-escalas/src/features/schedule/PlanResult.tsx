import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { styleOfVariant, SUGGESTION_STYLES } from "../../domain/planShape";
import { SUNDAY_RULES, sundayRuleLabel } from "../../domain/sundayRules";
import type {
  PlanOption,
  SurplusOption,
  TeamPlan,
} from "../../domain/teamPlan";
import type { RestRhythm } from "../../domain/types";
import {
  nameOf,
  withOption,
  type AnswersChange,
  type Identify,
  type ScheduleAnswers,
} from "./answers";
import { Choices } from "./controls";
import { bestOption, loadOf, optionText, solves } from "./optionText";
import PlanBoard from "./PlanBoard";
import {
  decimal,
  gapSentence,
  hoursText,
  listOf,
  RHYTHM_TEXT,
  STYLE_TEXT,
  SURPLUS_TEXT,
} from "./scheduleText";
import "./schedule.css";

/** Ways out of a shortage; the first one that solves it all leads. */
export function ShortageOptions({
  options,
  plan,
  onUse,
  action = "Usar",
  note,
}: {
  options: readonly PlanOption[];
  plan: TeamPlan;
  onUse: (option: PlanOption) => void;
  /** Words of the button. */
  action?: string;
  /** Something else to say about each one, such as its cost. */
  note?: (option: PlanOption) => string;
}) {
  const best = bestOption(options);
  const ordered = best
    ? [best, ...options.filter((option) => option !== best)]
    : [];
  return (
    <ul className="sb-options">
      {ordered.map((option) => {
        const { icon, title, text } = optionText(option, plan);
        return (
          <li key={option.id} className={option === best ? "aura" : ""}>
            <span className="sb-option-icon" aria-hidden="true">
              {icon}
            </span>
            <div>
              {option === best && (
                <em className="sb-tag">
                  <Sparkles size={13} aria-hidden="true" /> Indicado pela Clara
                </em>
              )}
              <strong>{title}</strong>
              <p>{text}</p>
              <small className={solves(option) ? "ok" : ""}>
                {solves(option)
                  ? "Resolve todos os dias"
                  : "Ajuda, mas ainda falta gente em alguns dias"}
              </small>
              {note && <small className="sb-cost">{note(option)}</small>}
            </div>
            <button
              type="button"
              className={`button small ${option === best ? "primary" : "secondary"}`}
              aria-label={`${action}: ${title}`}
              onClick={() => onUse(option)}
            >
              {action}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The schedule these answers give: what it covers, who rests when, what to do
 * with a gap or with the days left over, and how the rests turn.
 */
export default function PlanResult({
  answers,
  onChange,
  plan,
  options,
  pending,
  identify,
  firstWeek = 0,
}: {
  answers: ScheduleAnswers;
  onChange: AnswersChange;
  plan: TeamPlan;
  options: { shortage: PlanOption[]; surplus: SurplusOption[] } | null;
  pending: boolean;
  identify: Identify;
  /** Week of the rotation to show first. */
  firstWeek?: number;
}) {
  const [week, setWeek] = useState(firstWeek);
  const [showRhythm, setShowRhythm] = useState(false);
  const { report } = plan;
  const names = answers.people.map(nameOf);
  const short = plan.status === "short";
  const load = loadOf(plan);
  const limit = Math.max(...plan.weeklyMinutes);
  const style = styleOfVariant(answers.variant);
  const sundayOpen = Boolean(answers.open[6]);
  const weekendDays = [5, 6].filter((day) => answers.open[day]);
  const covered = report.neededPerWeek - report.missingPerWeek;
  const late = plan.sundayLate.map((id) =>
    nameOf(
      answers.people.find((person) => person.id === id) ?? { name: "" },
      answers.people.findIndex((person) => person.id === id),
    ),
  );
  const board =
    names.length === plan.restPlan.slots.length ? (
      <PlanBoard
        plan={plan}
        names={names}
        lunches={answers.people.map((person) => person.lunch)}
        week={week}
        onWeek={setWeek}
        pending={pending}
      />
    ) : null;
  const rhythms: RestRhythm[] = [
    "rotating",
    "fixed",
    ...(weekendDays.length ? (["hybrid"] as const) : []),
  ];
  return (
    <div className="sb-block sb-result">
      <section
        className={`sb-verdict ${short ? "short" : "full"}`}
        aria-live="polite"
      >
        <span className="sb-verdict-icon" aria-hidden="true">
          {short ? <TriangleAlert size={24} /> : <CheckCircle2 size={24} />}
        </span>
        <div>
          <h2>
            {short
              ? "Ainda falta gente em alguns dias."
              : "Todos os dias têm a gente que você pediu."}
          </h2>
          <p>
            {short
              ? `${gapSentence(plan)} A falta ficou nos dias que aguentam melhor.`
              : report.weeks > 1
                ? `Conferido nas ${report.weeks} semanas do rodízio, que depois recomeça sozinho.`
                : "A mesma escala se repete toda semana."}
          </p>
        </div>
      </section>
      <dl className="sb-facts">
        <div>
          <dt>Dias de trabalho cobertos</dt>
          <dd>
            {decimal(covered)} <small>de {report.neededPerWeek}</small>
          </dd>
        </div>
        <div>
          <dt>Cada pessoa trabalha</dt>
          <dd>{load.days}</dd>
        </div>
        <div>
          <dt>Horas por semana</dt>
          <dd>
            {hoursText(load.minutes)} <small>de até {hoursText(limit)}</small>
          </dd>
        </div>
      </dl>

      {short && options && options.shortage.length > 0 && (
        <section>
          <h2>Como resolver</h2>
          <p className="sb-hint">
            A Clara montou a escala de cada opção antes de sugerir. Se preferir
            seguir com a equipe de hoje, é só continuar.
          </p>
          <ShortageOptions
            options={options.shortage}
            plan={plan}
            onUse={(option) => onChange(withOption(answers, option, identify))}
          />
        </section>
      )}

      <section>
        <div className="sb-title-row">
          <h2>Quem folga em cada dia</h2>
          <button
            type="button"
            className="button secondary small"
            disabled={pending}
            onClick={() => onChange({ variant: answers.variant + 3 })}
          >
            <RefreshCw size={16} /> Gerar outra
          </button>
        </div>
        <p className="sb-hint">
          É uma sugestão para começar. Escolha um jeito de dividir as folgas ou
          gere outra até gostar.
        </p>
        <Choices
          label="Jeito de dividir as folgas"
          hideLabel
          look="segments"
          value={style}
          options={SUGGESTION_STYLES.map((value) => ({
            value,
            ...STYLE_TEXT[value],
          }))}
          onChange={(value) =>
            onChange({ variant: SUGGESTION_STYLES.indexOf(value) })
          }
        />
        {board}
        {late.length > 0 && (
          <div className="sb-ask" role="status">
            <TriangleAlert size={20} aria-hidden="true" />
            <div>
              <strong>
                {listOf(late)} {late.length > 1 ? "ficam" : "fica"} sem domingo
                livre.
              </strong>
              {answers.rhythm === "rotating" &&
              answers.sundayWeeks > 0 &&
              answers.everyWeeks >= answers.sundayWeeks ? (
                <>
                  <p>
                    Trocando as folgas só a cada {answers.everyWeeks} semanas,
                    quem trabalha domingo repete {answers.everyWeeks} domingos
                    seguidos. A regra pede{" "}
                    {sundayRuleLabel(answers.sundayWeeks)}.
                  </p>
                  <span className="sb-ask-actions">
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={() =>
                        onChange({
                          everyWeeks: Math.max(1, answers.sundayWeeks - 1),
                          variant: 0,
                        })
                      }
                    >
                      {answers.sundayWeeks - 1 <= 1
                        ? "Trocar toda semana"
                        : `Trocar a cada ${answers.sundayWeeks - 1} semanas`}
                    </button>
                  </span>
                </>
              ) : answers.rhythm === "fixed" ? (
                <>
                  <p>
                    Com folgas que não mudam, são sempre as mesmas pessoas no
                    domingo. A regra pede{" "}
                    {sundayRuleLabel(answers.sundayWeeks)}.
                  </p>
                  <span className="sb-ask-actions">
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={() =>
                        onChange({
                          rhythm: "rotating",
                          everyWeeks: 1,
                          variant: 0,
                        })
                      }
                    >
                      Girar as folgas
                    </button>
                  </span>
                </>
              ) : (
                <p>
                  A regra pede {sundayRuleLabel(answers.sundayWeeks)}. Ajuste a
                  frequência das folgas ou adicione uma pessoa para revezar os
                  domingos.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {options && options.surplus.length > 1 && !short && (
        <section>
          <h2>O que fazer com os dias que sobram?</h2>
          <p className="sb-hint">
            Sua equipe pode dar mais dias do que a sua demanda pede.
          </p>
          <Choices
            label="Dias que sobram"
            hideLabel
            look="cards"
            value={answers.surplus}
            options={options.surplus.map(({ id, plan: option }) => {
              const { days, minutes } = loadOf(option);
              return {
                value: id,
                label: SURPLUS_TEXT[id].label,
                hint: (
                  <>
                    {SURPLUS_TEXT[id].hint}{" "}
                    <b>
                      {days} por semana, {hoursText(minutes)}
                    </b>
                  </>
                ),
              };
            })}
            onChange={(surplus) => onChange({ surplus, variant: 0 })}
          />
        </section>
      )}

      <section>
        <button
          type="button"
          className="sb-disclosure"
          aria-expanded={showRhythm}
          onClick={() => setShowRhythm(!showRhythm)}
        >
          <span>
            <strong>Como as folgas mudam de uma semana para a outra</strong>
            <small>
              {RHYTHM_TEXT[answers.rhythm].label}
              {answers.rhythm === "rotating" && answers.everyWeeks > 1
                ? `, a cada ${answers.everyWeeks} semanas`
                : ""}
              {sundayOpen && answers.sundayWeeks > 0
                ? ` · ${sundayRuleLabel(answers.sundayWeeks)}`
                : ""}
            </small>
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {showRhythm && (
          <>
            <Choices
              label="As folgas"
              look="cards"
              value={answers.rhythm}
              options={rhythms.map((value) => ({
                value,
                ...RHYTHM_TEXT[value],
              }))}
              onChange={(rhythm) =>
                onChange({
                  rhythm,
                  everyWeeks: rhythm === "hybrid" ? 2 : 1,
                  weekendDays:
                    rhythm === "hybrid" ? [weekendDays.at(-1)!] : undefined,
                  variant: 0,
                })
              }
            />
            {answers.rhythm === "rotating" && (
              <Choices
                label="Quando mudam?"
                value={answers.everyWeeks}
                options={[
                  { value: 1, label: "Toda semana" },
                  {
                    value: 2,
                    label: "A cada 2 semanas",
                    disabled:
                      sundayOpen &&
                      answers.sundayWeeks > 0 &&
                      2 >= answers.sundayWeeks &&
                      answers.everyWeeks !== 2,
                  },
                  {
                    value: 4,
                    label: "A cada 4 semanas",
                    disabled:
                      sundayOpen &&
                      answers.sundayWeeks > 0 &&
                      4 >= answers.sundayWeeks &&
                      answers.everyWeeks !== 4,
                  },
                ]}
                onChange={(everyWeeks) => onChange({ everyWeeks, variant: 0 })}
              />
            )}
            {answers.rhythm === "hybrid" && (
              <>
                {weekendDays.length > 1 && (
                  <Choices
                    label="O que reveza?"
                    value={(answers.weekendDays ?? [6]).join(",")}
                    options={[
                      { value: "6", label: "Domingo" },
                      { value: "5", label: "Sábado" },
                      { value: "5,6", label: "Sábado e domingo" },
                    ]}
                    onChange={(value) =>
                      onChange({
                        weekendDays: value.split(",").map(Number),
                        variant: 0,
                      })
                    }
                  />
                )}
                <Choices
                  label="Cada pessoa folga no fim de semana"
                  value={answers.everyWeeks}
                  options={[2, 3, 4].map((value) => ({
                    value,
                    label: `1 vez a cada ${value} semanas`,
                  }))}
                  onChange={(everyWeeks) =>
                    onChange({ everyWeeks, variant: 0 })
                  }
                />
              </>
            )}
            {sundayOpen && (
              <Choices
                label="Domingo livre"
                look="cards"
                value={answers.sundayWeeks}
                options={SUNDAY_RULES.map((rule) => ({
                  value: rule.weeks,
                  label: rule.label,
                  hint: rule.hint,
                }))}
                onChange={(sundayWeeks) =>
                  onChange({ sundayWeeks, variant: 0 })
                }
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}
