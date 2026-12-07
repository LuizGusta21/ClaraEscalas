import { useId, useMemo } from "react";
import { CalendarSync, Pin, Repeat2, Scale, Sun } from "lucide-react";
import { addDays } from "../domain/dates";
import {
  buildRestPlan,
  daysOfMask,
  keptLoadReport,
  planLongestRun,
  planRestMask,
  restOnOpenDays,
} from "../domain/restPlan";
import {
  planSundayRun,
  SUNDAY_RULES,
  sundayEveryLabel,
  sundayRuleLabel,
  sundayRunAllowed,
} from "../domain/sundays";
import type { RestPlan, RestRhythm } from "../domain/types";
import { fmt, shortDays } from "./format";
import { keepLoadReason } from "./keepLoadText";
import {
  choiceLabel,
  evaluateRestChoice,
  sameRestChoice,
  type RestChoice,
} from "./restChoice";

export type { RestChoice } from "./restChoice";

const rotatingOptions = [
  [1, "Toda semana"],
  [2, "A cada 15 dias"],
  [4, "A cada 4 semanas"],
] as const;
const hybridOptions = [
  [2, "A cada 2 semanas (domingo sim, domingo não)"],
  [3, "A cada 3 semanas"],
  [4, "A cada 4 semanas"],
] as const;

/**
 * Sunday rule and what the chosen rest rhythm gives each person, in weeks
 * ("1 domingo livre a cada 3 semanas"). When the rhythm breaks the rule, the
 * suggestion is one tap away; nothing changes without that tap.
 */
/** Warns when some positions cannot swap and keep the extra rest. */
function keptLoadSummary(
  openDays: number[],
  workDays: number,
  teamSize: number,
  choice: RestChoice,
): string | null {
  try {
    const rows = keptLoadReport(
      buildRestPlan(
        {
          openDays,
          workDays,
          rhythm: "hybrid",
          everyWeeks: choice.everyWeeks,
          weekendDays: choice.weekendDays,
        },
        teamSize,
      ),
    ).filter((row) => !row.swapped);
    if (!rows.length) return null;
    return `${rows.length} de ${teamSize} continuam com um dia a menos nessa semana: ${keepLoadReason(rows[0].reason)}.`;
  } catch {
    return null;
  }
}

function SundayRest({
  openDays,
  workDays,
  teamSize,
  value,
  minimums,
  rule,
  onRule,
  suggested,
  onChange,
}: {
  openDays: number[];
  workDays: number;
  teamSize: number;
  value: RestChoice;
  minimums?: number[];
  rule: number;
  onRule?: (weeks: number) => void;
  suggested?: RestChoice | null;
  onChange: (value: RestChoice) => void;
}) {
  const outcome = useMemo(
    () => evaluateRestChoice(openDays, workDays, teamSize, value, minimums),
    [openDays, workDays, teamSize, value, minimums],
  );
  if (!outcome) return null;
  const allowed = sundayRunAllowed(outcome.sundayRun, rule);
  const offer =
    !allowed && suggested && !sameRestChoice(suggested, value)
      ? suggested
      : null;
  const ruleInfo = SUNDAY_RULES.find((option) => option.weeks === rule);
  return (
    <div
      className={`sunday-rest ${allowed ? "ok" : "attention"}`}
      role="group"
      aria-label="Domingos"
    >
      <div className="sunday-rest-head">
        <Sun size={18} aria-hidden="true" />
        <div>
          <strong>Domingos</strong>
          <p>
            Com este jeito de folgar, cada pessoa tem{" "}
            <b>{sundayEveryLabel(outcome.sundayRun)}</b>
            {rule > 0
              ? allowed
                ? ". Dentro da regra."
                : ". Fora da regra."
              : "."}
          </p>
        </div>
      </div>
      {onRule ? (
        <label className="field compact">
          <span>Regra de domingo livre</span>
          <select
            value={rule}
            onChange={(event) => onRule(Number(event.target.value))}
          >
            {SUNDAY_RULES.map((option) => (
              <option key={option.weeks} value={option.weeks}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="sunday-rest-rule">Regra: {sundayRuleLabel(rule)}</p>
      )}
      {ruleInfo && (
        <p className="footnote">
          {ruleInfo.hint}
          {rule > 0 && " Confira também a convenção coletiva da sua categoria."}
        </p>
      )}
      {offer && (
        <button
          type="button"
          className="button secondary small"
          onClick={() => onChange(offer)}
        >
          Usar a sugestão: {choiceLabel(offer)}
        </button>
      )}
    </div>
  );
}

/**
 * One decision: how rest days behave over time. Options are distinguishable
 * and the safe default (rest that rotates for everyone) comes first.
 */
export default function RestPlanEditor({
  openDays,
  workDays,
  teamSize,
  value,
  onChange,
  minimums,
  sundayRule = 3,
  onSundayRule,
  suggested,
}: {
  openDays: number[];
  workDays: number;
  teamSize: number;
  value: RestChoice;
  onChange: (value: RestChoice) => void;
  minimums?: number[];
  /** Weeks within which each person needs a Sunday off (0: not followed). */
  sundayRule?: number;
  /** Shown as a choice when given; otherwise the rule is only described. */
  onSundayRule?: (weeks: number) => void;
  /** Rest choice suggested for the Sundays; marked and offered, never forced. */
  suggested?: RestChoice | null;
}) {
  const group = useId();
  const rest = restOnOpenDays({ openDays, workDays });
  const weekendOpen = openDays.includes(6) || openDays.includes(5);
  const hybridPossible =
    rest >= 1 &&
    weekendOpen &&
    openDays.filter((day) => day < 5).length >= rest;
  if (rest < 0)
    return (
      <p className="notice red" role="alert">
        Cada pessoa trabalharia {workDays} dias, mas a empresa abre{" "}
        {openDays.length}. Abra mais dias ou escolha menos dias de trabalho.
      </p>
    );
  if (rest === 0)
    return (
      <div className="rest-editor rest-editor--simple">
        <h3>
          <CalendarSync size={17} /> Como as folgas funcionam?
        </h3>
        <p>
          Cada pessoa trabalha em todos os {openDays.length} dias abertos. As
          folgas são os dias em que a empresa fecha.
        </p>
      </div>
    );
  const option = (
    rhythm: RestRhythm,
    title: string,
    text: string,
    Icon: typeof Pin,
    disabled = false,
  ) => (
    <label
      className={`rest-option ${value.rhythm === rhythm ? "selected" : ""} ${disabled ? "disabled" : ""}`}
    >
      <input
        type="radio"
        name={group}
        checked={value.rhythm === rhythm}
        disabled={disabled}
        onChange={() =>
          onChange({
            ...value,
            rhythm,
            everyWeeks: rhythm === "fixed" ? 1 : rhythm === "rotating" ? 1 : 3,
            weekendDays: value.weekendDays.length ? value.weekendDays : [6],
          })
        }
      />
      <span className="rest-option-icon">
        <Icon size={19} />
      </span>
      <span>
        <strong>
          {title}
          {suggested?.rhythm === rhythm && (
            <em className="suggested-tag">sugerido para os domingos</em>
          )}
        </strong>
        <small>{text}</small>
      </span>
    </label>
  );
  return (
    <section className="rest-editor" aria-label="Ritmo das folgas">
      <h3>
        <CalendarSync size={17} /> Como as folgas funcionam?
      </h3>
      <p className="rest-editor-lead">
        Cada pessoa folga {rest} {rest === 1 ? "dia" : "dias"} por semana nos
        dias abertos
        {openDays.length < 7 ? ", além dos dias em que a empresa fecha" : ""}.
      </p>
      <div
        className="rest-options"
        role="radiogroup"
        aria-label="Como as folgas funcionam"
      >
        {option(
          "rotating",
          "Folgas que giram",
          "Os dias de folga passam de pessoa para pessoa. Todos dividem sábados e domingos.",
          Repeat2,
        )}
        {option(
          "fixed",
          "Folgas fixas",
          "Cada pessoa folga sempre nos mesmos dias. Bom para acordos como “folga toda quinta”.",
          Pin,
        )}
        {option(
          "hybrid",
          "Folga fixa + domingo revezado",
          value.keepLoad
            ? "Um dia útil fixo e, a cada 2, 3 ou 4 semanas, o domingo livre no lugar de uma folga."
            : "Um dia útil fixo e, a cada 2, 3 ou 4 semanas, o domingo livre também.",
          Scale,
          !hybridPossible,
        )}
      </div>
      {value.rhythm === "rotating" && (
        <div
          className="rest-period"
          role="group"
          aria-label="De quanto em quanto tempo a folga muda"
        >
          <span>A folga muda:</span>
          <div className="segmented">
            {rotatingOptions.map(([weeks, label]) => (
              <button
                type="button"
                key={weeks}
                aria-pressed={value.everyWeeks === weeks}
                className={value.everyWeeks === weeks ? "active" : ""}
                onClick={() => onChange({ ...value, everyWeeks: weeks })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {value.rhythm === "hybrid" && (
        <div
          className="rest-period hybrid"
          role="group"
          aria-label="Revezamento do fim de semana"
        >
          <label className="field compact">
            <span>Folga revezada no</span>
            <select
              value={value.weekendDays.join(",")}
              onChange={(event) =>
                onChange({
                  ...value,
                  weekendDays: event.target.value.split(",").map(Number),
                })
              }
            >
              {openDays.includes(6) && <option value="6">Domingo</option>}
              {openDays.includes(5) && openDays.includes(6) && (
                <option value="5,6">Sábado e domingo</option>
              )}
              {openDays.includes(5) && !openDays.includes(6) && (
                <option value="5">Sábado</option>
              )}
            </select>
          </label>
          <label className="field compact">
            <span>Com que frequência</span>
            <select
              value={value.everyWeeks}
              onChange={(event) =>
                onChange({ ...value, everyWeeks: Number(event.target.value) })
              }
            >
              {hybridOptions.map(([weeks, label]) => (
                <option key={weeks} value={weeks}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="keep-load-toggle">
            <input
              type="checkbox"
              checked={value.keepLoad}
              onChange={(event) =>
                onChange({ ...value, keepLoad: event.target.checked })
              }
            />
            <span>
              <strong>Manter carga cheia</strong>
              <small>
                Na semana do fim de semana livre, a pessoa troca uma folga em
                vez de ganhar mais uma.
              </small>
            </span>
          </label>
          <p className="footnote">
            {value.keepLoad
              ? (keptLoadSummary(openDays, workDays, teamSize, value) ??
                "Este ritmo permite completar os dias de trabalho sem passar de 6 dias seguidos.")
              : "Na semana do domingo livre, a pessoa mantém a folga do dia útil e ganha o domingo: ninguém emenda mais de 6 dias de trabalho."}
          </p>
        </div>
      )}
      {openDays.includes(6) && (
        <SundayRest
          openDays={openDays}
          workDays={workDays}
          teamSize={teamSize}
          value={value}
          minimums={minimums}
          rule={sundayRule}
          onRule={onSundayRule}
          suggested={suggested}
          onChange={onChange}
        />
      )}
      <RestComparison
        openDays={openDays}
        workDays={workDays}
        teamSize={teamSize}
        selected={value}
        minimums={minimums}
        hybridPossible={hybridPossible}
        sundayRule={sundayRule}
      />
    </section>
  );
}

interface Spread {
  label: string;
  key: string;
  saturdays: [number, number];
  sundays: [number, number];
  sundayRun: number;
  changes: string;
  longestRun: number;
}
const WEEKS = 8;
function spread(plan: RestPlan, day: number): [number, number] {
  const counts = plan.slots.map(
    (_, position) =>
      Array.from({ length: WEEKS }, (_, week) =>
        planRestMask(plan, position, week),
      ).filter((mask) => (mask & (1 << day)) !== 0).length,
  );
  return [Math.min(...counts), Math.max(...counts)];
}

/** Fixed × rotating × hybrid, side by side, in the same team and opening days. */
export function RestComparison({
  openDays,
  workDays,
  teamSize,
  selected,
  minimums,
  hybridPossible,
  sundayRule = 3,
}: {
  openDays: number[];
  workDays: number;
  teamSize: number;
  selected: RestChoice;
  minimums?: number[];
  hybridPossible: boolean;
  sundayRule?: number;
}) {
  const rows = useMemo(() => {
    const hybridWeeks =
      selected.rhythm === "hybrid"
        ? selected.everyWeeks
        : Math.min(4, Math.max(2, sundayRule || 3));
    const drafts: [string, string, RestChoice][] = [
      [
        "fixed-1",
        "Folgas fixas",
        { rhythm: "fixed", everyWeeks: 1, weekendDays: [6], keepLoad: selected.keepLoad },
      ],
      [
        "rotating-1",
        "Giram toda semana",
        { rhythm: "rotating", everyWeeks: 1, weekendDays: [6], keepLoad: selected.keepLoad },
      ],
      [
        "rotating-2",
        "Giram a cada 15 dias",
        { rhythm: "rotating", everyWeeks: 2, weekendDays: [6], keepLoad: selected.keepLoad },
      ],
    ];
    if (hybridPossible)
      drafts.push([
        `hybrid-${hybridWeeks}`,
        `Fixa + revezamento a cada ${hybridWeeks} semanas`,
        {
          rhythm: "hybrid",
          keepLoad: selected.keepLoad,
          everyWeeks: hybridWeeks,
          weekendDays:
            selected.rhythm === "hybrid"
              ? selected.weekendDays
              : [openDays.includes(6) ? 6 : 5],
        },
      ]);
    const result: Spread[] = [];
    for (const [key, label, choice] of drafts) {
      try {
        const plan = buildRestPlan(
          { openDays, workDays, ...choice },
          teamSize,
          minimums,
        );
        result.push({
          key,
          label,
          saturdays: spread(plan, 5),
          sundays: spread(plan, 6),
          sundayRun: planSundayRun(plan),
          longestRun: planLongestRun(plan),
          changes:
            choice.rhythm === "fixed"
              ? "Nunca muda"
              : choice.rhythm === "rotating"
                ? choice.everyWeeks === 1
                  ? "Toda semana"
                  : "A cada 15 dias"
                : "Só na vez do fim de semana",
        });
      } catch {
        /* Options that cannot be built for this team are omitted. */
      }
    }
    return result;
  }, [
    openDays,
    workDays,
    teamSize,
    minimums,
    hybridPossible,
    selected,
    sundayRule,
  ]);
  const selectedKey = `${selected.rhythm}-${selected.everyWeeks}`;
  const range = ([min, max]: [number, number]) =>
    min === max ? `${min}` : `${min} a ${max}`;
  if (!openDays.includes(5) && !openDays.includes(6)) return null;
  return (
    <div className="rest-compare">
      <h4>
        Compare em {WEEKS} semanas, com {teamSize} pessoas
      </h4>
      <div
        className="rest-compare-scroll"
        role="region"
        tabIndex={0}
        aria-label="Comparação entre folga fixa e folga que gira"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Jeito de folgar</th>
              {openDays.includes(5) && (
                <th scope="col">Sábados livres por pessoa</th>
              )}
              {openDays.includes(6) && (
                <th scope="col">Domingos livres por pessoa</th>
              )}
              <th scope="col">A folga muda</th>
              <th scope="col">Maior sequência de trabalho</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                className={row.key === selectedKey ? "selected" : ""}
              >
                <th scope="row">
                  {row.label}
                  {row.key === selectedKey && <small> · escolhido</small>}
                </th>
                {openDays.includes(5) && <td>{range(row.saturdays)}</td>}
                {openDays.includes(6) && (
                  <td>
                    {range(row.sundays)}
                    <small
                      className={
                        sundayRunAllowed(row.sundayRun, sundayRule)
                          ? "sunday-every"
                          : "sunday-every run-alert"
                      }
                    >
                      {sundayEveryLabel(row.sundayRun)}
                      {!sundayRunAllowed(row.sundayRun, sundayRule) &&
                        " · fora da regra"}
                    </small>
                  </td>
                )}
                <td>{row.changes}</td>
                <td className={row.longestRun > 6 ? "run-alert" : ""}>
                  {row.longestRun} dias{row.longestRun > 6 ? " · atenção" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="footnote">
        “0 a 8” significa que alguém nunca folga no fim de semana enquanto outra
        pessoa folga em todos. Faixas estreitas dividem melhor o descanso. Acima
        de 6 dias seguidos, alguém emenda semanas sem folga na virada.
      </p>
    </div>
  );
}

/** People × weeks grid of rest days, highlighting weekends. */
export function RestPreview({
  names,
  weeks,
  startMonday,
  restFor,
  caption,
  closedDays = [],
}: {
  names: string[];
  weeks: number;
  startMonday: string;
  /** Rest bitmask-encoded RestDay (128 + mask) or legacy single day. */
  restFor: (position: number, week: number) => number;
  caption: string;
  /** Days the business is closed: rest for everyone, not repeated in each cell. */
  closedDays?: number[];
}) {
  const days = (rest: number) =>
    (rest >= 128 ? daysOfMask(rest - 128) : [rest]).filter(
      (day) => !closedDays.includes(day),
    );
  const showSaturday = !closedDays.includes(5);
  const showSunday = !closedDays.includes(6);
  return (
    <div
      className="rest-preview-scroll"
      role="region"
      tabIndex={0}
      aria-label={`${caption}; deslize para ver todas as semanas`}
    >
      <table className="rest-preview">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Pessoa</th>
            {Array.from({ length: weeks }, (_, week) => (
              <th scope="col" key={week}>
                Sem. {week + 1}
                <small>{fmt(addDays(startMonday, week * 7))}</small>
              </th>
            ))}
            {showSaturday && <th scope="col">Sáb. livres</th>}
            {showSunday && <th scope="col">Dom. livres</th>}
          </tr>
        </thead>
        <tbody>
          {names.map((name, position) => {
            const rests = Array.from({ length: weeks }, (_, week) =>
              days(restFor(position, week)),
            );
            return (
              <tr key={position}>
                <th scope="row">{name}</th>
                {rests.map((list, week) => (
                  <td key={week}>
                    {list.map((day) => (
                      <span
                        key={day}
                        className={`rest-chip ${day === 5 ? "sat" : ""} ${day === 6 ? "sun" : ""}`}
                      >
                        {shortDays[day]}
                      </span>
                    ))}
                  </td>
                ))}
                {showSaturday && (
                  <td>{rests.filter((list) => list.includes(5)).length}</td>
                )}
                {showSunday && (
                  <td>{rests.filter((list) => list.includes(6)).length}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
