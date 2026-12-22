import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  Clock3,
  Handshake,
  Lightbulb,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { DAY_NAMES } from "../../domain/dates";
import {
  clockOf,
  liquidMinutes,
  shiftDuration,
  timeMinutes,
} from "../../domain/hours";
import { LUNCH_EDGE_MINUTES, lunchFits } from "../../domain/personRoutines";
import {
  openMinutes,
  shiftOver,
  splitOf,
  staggeredEdge,
  turnLabels,
  usualHours,
} from "../../domain/teamBrief";
import type { IdealTeam } from "../../domain/teamPlan";
import type { Shift } from "../../domain/types";
import { MAX_TEAM, MIN_TEAM } from "../../domain/rotation";
import {
  candidateShiftsFor,
  freeName,
  maxWorkDays,
  nameOf,
  openDaysIn,
  teamWeeklyHours,
  turnHoursOf,
  type AnsweredPerson,
  type AnswersChange,
  type Identify,
  type ScheduleAnswers,
} from "./answers";
import { Choices, DayToggles, Stepper, TimeField } from "./controls";
import {
  clock,
  daysText,
  decimal,
  hoursText,
  peopleText,
  personRuleText,
  rangeText,
} from "./scheduleText";
import "./schedule.css";

const TEAM_DAYS = [3, 4, 5, 6];
const PERSON_DAYS = [1, 2, 3, 4, 5, 6];
const HOURS = [40, 36, 30, 25, 20];
const PERSON_LUNCHES = [30, 60, 90, 120];
const SAME = 0;
const OTHER = -1;

/** Reasonable lunch start inside the longest candidate shift that fits it. */
function defaultLunchStart(
  candidates: readonly Shift[],
  minutes: number,
): string {
  const fitting = candidates
    .filter((shift) => shiftDuration(shift) >= minutes + 2 * LUNCH_EDGE_MINUTES)
    .sort((a, b) => shiftDuration(b) - shiftDuration(a));
  const best = fitting[0] ?? candidates[0];
  if (!best) return "12:00";
  const start = timeMinutes(best.start);
  const length = shiftDuration(best);
  const minStart = start + LUNCH_EDGE_MINUTES;
  const maxStart = Math.max(
    minStart,
    start + length - minutes - LUNCH_EDGE_MINUTES,
  );
  const mid = Math.round((start + (length - minutes) / 2) / 30) * 30;
  const preferred = 12 * 60;
  const target =
    preferred >= minStart && preferred <= maxStart ? preferred : mid;
  return clockOf(Math.max(minStart, Math.min(maxStart, target)));
}

/** Weekly hours: the usual ones in chips, any other with the buttons. */
function HoursChoice({
  label,
  value,
  legal,
  team,
  onChange,
}: {
  label: string;
  /** undefined: the limit of the law (team) or the team's (person). */
  value: number | undefined;
  legal: number;
  /** Present for one person: the hours of the team. */
  team?: number;
  onChange: (value: number | undefined) => void;
}) {
  const listed = [legal, ...HOURS.filter((hours) => hours < legal)];
  const usual = value === undefined || listed.includes(value);
  const [other, setOther] = useState(!usual);
  const none = team === undefined ? legal : SAME;
  return (
    <>
      <Choices
        label={label}
        value={other ? OTHER : (value ?? none)}
        options={[
          ...(team === undefined
            ? []
            : [
                {
                  value: SAME,
                  label: "Igual à equipe",
                  hint: `até ${decimal(team)} h`,
                },
              ]),
          ...listed.map((hours) => ({
            value: hours,
            label: `${hours} h`,
            ...(hours === legal ? { hint: "limite da lei" } : {}),
          })),
          { value: OTHER, label: "Outra" },
        ]}
        onChange={(next) => {
          setOther(next === OTHER);
          if (next === OTHER) onChange(value ?? team ?? legal);
          else onChange(next === none ? undefined : next);
        }}
      />
      {other && (
        <Stepper
          label="Horas por semana"
          value={value ?? team ?? legal}
          min={4}
          max={legal}
          unit={["hora", "horas"]}
          onChange={onChange}
        />
      )}
    </>
  );
}

/** Six days a week is only for whoever has a collective agreement. */
function SixDaysNotice({
  onAgreement,
  onFive,
}: {
  onAgreement: () => void;
  onFive: () => void;
}) {
  return (
    <div className="sb-ask" role="alert">
      <Handshake size={20} aria-hidden="true" />
      <div>
        <strong>6 dias por semana só com acordo coletivo.</strong>
        <p>
          Desde 16/12/2026 a regra geral são 5 dias de trabalho (EC 141/2026). A
          convenção ou o acordo da sua categoria permite 6?
        </p>
        <span className="sb-ask-actions">
          <button
            type="button"
            className="button secondary small"
            onClick={onAgreement}
          >
            Sim, permite 6 dias
          </button>
          <button
            type="button"
            className="button secondary small"
            onClick={onFive}
          >
            Não, usar 5 dias
          </button>
        </span>
      </div>
    </div>
  );
}

function RuleRow({
  id,
  icon,
  title,
  summary,
  own = false,
  expanded,
  onToggle,
  label,
  extra,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: ReactNode;
  summary: string;
  own?: boolean;
  expanded: boolean;
  onToggle: () => void;
  label: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={`sb-rule ${expanded ? "expanded" : ""} ${own ? "own" : ""}`}>
      <div className="sb-rule-head">
        {icon}
        <div className="sb-rule-who">
          {title}
          <small>{summary}</small>
        </div>
        <button
          type="button"
          className="sb-rule-toggle"
          aria-expanded={expanded}
          aria-controls={`rule-${id}`}
          aria-label={label}
          onClick={onToggle}
        >
          <span aria-hidden="true">{expanded ? "Fechar" : "Ajustar"}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {extra}
      </div>
      {expanded && (
        <div className="sb-rule-body" id={`rule-${id}`}>
          {children}
        </div>
      )}
    </li>
  );
}

/**
 * Who works and with which rule. One list: the rule of everyone first and then
 * each person, with the same controls, for whoever needs something different.
 */
export default function TeamRules({
  answers,
  onChange,
  startDate,
  ideal,
  identify,
  known,
  onPersonHours,
}: {
  answers: ScheduleAnswers;
  onChange: AnswersChange;
  startDate: string;
  ideal: IdealTeam | null;
  identify: Identify;
  /** Whoever is already in the saved team. */
  known?: ReadonlySet<string>;
  /** Opens the arrival, lunch and overtime of one person. */
  onPersonHours?: (employeeId: string) => void;
}) {
  const { people, open } = answers;
  const [expanded, setExpanded] = useState<string>("");
  const legal = teamWeeklyHours({}, startDate);
  const teamHours = teamWeeklyHours(answers, startDate);
  const most = maxWorkDays(answers, startDate);
  const openDays = openDaysIn(open);
  const turns = turnHoursOf(answers);
  const labels = turnLabels(turns);
  const split = splitOf(answers);
  const turnNames =
    split === "staggered"
      ? [{ label: "Abertura" }, { label: "Fechamento" }]
      : labels.map((label) => ({ label }));
  const setPeople = (next: Parameters<Identify>[0]) =>
    onChange({ people: identify(next), variant: 0 });
  const setPerson = (index: number, patch: Partial<AnsweredPerson>) =>
    setPeople(
      people.map((person, position) =>
        position === index ? { ...person, ...patch } : person,
      ),
    );
  const setCount = (count: number) =>
    setPeople(
      count > people.length
        ? [
            ...people,
            ...Array.from({ length: count - people.length }, () => ({
              name: "",
            })),
          ]
        : people.slice(0, count),
    );
  const toggle = (id: string) => setExpanded(expanded === id ? "" : id);
  const count = people.length;

  const usual = usualHours({ open });
  const byHours =
    ideal !== null &&
    ideal.daysPerPerson < Math.min(answers.workDays, openDays.length);
  const edge = staggeredEdge(answers, teamHours * 60);
  const canStagger = split === 1 && byHours && edge >= 15 && edge <= 180;
  const dayMinutes = usual
    ? liquidMinutes(
        shiftOver(
          timeMinutes(usual.start),
          openMinutes(usual),
          answers.breakMinutes,
        ),
      )
    : 0;
  const teamSix = answers.workDays > most;

  return (
    <div className="sb-block sb-team">
      <section>
        <Stepper
          size="large"
          label="Pessoas na equipe hoje"
          hint={
            ideal
              ? count < ideal.people
                ? `O ideal para a sua demanda são ${ideal.people}. Com ${count}, a Clara faz o melhor possível e mostra o que falta.`
                : count === ideal.people
                  ? "É o quadro ideal para a sua demanda."
                  : `O ideal são ${ideal.people}. Com ${count}, sobra gente para folgar mais ou reforçar os dias cheios.`
              : "Conte quem já trabalha na empresa hoje (pode incluir folguista abaixo). No próximo passo a Clara compara com o seu movimento."
          }
          value={count}
          min={MIN_TEAM}
          max={MAX_TEAM}
          onChange={setCount}
        />
      </section>
      <section>
        <h2>Regra de trabalho</h2>
        <p className="sb-hint">
          A regra de todos vem primeiro. Para mudar só uma pessoa, toque em
          Ajustar na linha dela: as outras não mudam.
        </p>
        <ul className="sb-rules">
          <RuleRow
            id="team"
            icon={
              <span className="sb-rule-icon" aria-hidden="true">
                <Users size={19} />
              </span>
            }
            title={<strong>Toda a equipe</strong>}
            summary={`${daysText(answers.workDays)} por semana · até ${decimal(teamHours)} h`}
            expanded={expanded === "team"}
            onToggle={() => toggle("team")}
            label="Ajustar a regra de toda a equipe"
          >
            <Choices
              label="No máximo, quantos dias por semana cada pessoa trabalha?"
              value={answers.workDays}
              options={(TEAM_DAYS.includes(answers.workDays)
                ? TEAM_DAYS
                : [answers.workDays, ...TEAM_DAYS]
              ).map((days) => ({
                value: days,
                label: `${days}×${7 - days}`,
                name: `${daysText(days)} de trabalho por semana`,
                hint: daysText(days),
              }))}
              onChange={(workDays) => onChange({ workDays, variant: 0 })}
            />
            {teamSix && (
              <SixDaysNotice
                onAgreement={() => onChange({ sixDays: true })}
                onFive={() => onChange({ workDays: 5, variant: 0 })}
              />
            )}
            <HoursChoice
              label="E quantas horas por semana, no máximo?"
              value={answers.weeklyHours}
              legal={legal}
              onChange={(weeklyHours) => onChange({ weeklyHours, variant: 0 })}
            />
            {byHours && (
              <div className="sb-tip">
                <Lightbulb size={18} aria-hidden="true" />
                <p>
                  Com {hoursText(dayMinutes)} de trabalho por dia,{" "}
                  {decimal(teamHours)} h por semana dão{" "}
                  {daysText(ideal.daysPerPerson)} por pessoa, e não{" "}
                  {answers.workDays}.
                  {canStagger && (
                    <>
                      {" "}
                      Quer {answers.workDays} dias para todos? Com entradas
                      alternadas, metade abre e metade fecha, e cada um trabalha{" "}
                      {hoursText(dayMinutes - edge)} por dia.{" "}
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          onChange({ split: "staggered", variant: 0 })
                        }
                      >
                        Usar entradas alternadas
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}
          </RuleRow>
          {people.map((person, index) => {
            const rule = person.rule ?? {};
            const name = nameOf(person, index);
            const own = personRuleText(
              person.rule,
              person.weeklyHours,
              turnNames,
              person.lunch,
            );
            const setRule = (patch: Partial<typeof rule>) => {
              const next = { ...rule, ...patch };
              setPerson(index, { rule: next });
            };
            const days = rule.workDays ?? answers.workDays;
            return (
              <RuleRow
                key={person.id}
                id={person.id}
                icon={
                  <span
                    className={`avatar color-${index % 5}`}
                    aria-hidden="true"
                  >
                    {person.name.trim()
                      ? person.name.trim()[0].toUpperCase()
                      : index + 1}
                  </span>
                }
                title={
                  <input
                    id={`setup-name${index}`}
                    aria-label={`Nome da pessoa ${index + 1}`}
                    placeholder={`Pessoa ${index + 1}`}
                    maxLength={100}
                    autoComplete="off"
                    value={person.name}
                    onChange={(event) =>
                      setPerson(index, { name: event.target.value })
                    }
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      document
                        .getElementById(`setup-name${index + 1}`)
                        ?.focus();
                    }}
                  />
                }
                summary={own || "Igual à equipe"}
                own={own !== ""}
                expanded={expanded === person.id}
                onToggle={() => toggle(person.id)}
                label={`Ajustar a regra de ${name}`}
                extra={
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Tirar ${name} da equipe`}
                    disabled={count <= MIN_TEAM}
                    onClick={() =>
                      setPeople(people.filter((_, other) => other !== index))
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                }
              >
                <Choices
                  label={
                    rule.relief
                      ? `Até quantos dias por semana ${name} pode cobrir?`
                      : `Quantos dias por semana ${name} trabalha?`
                  }
                  value={rule.workDays ?? SAME}
                  options={[
                    {
                      value: SAME,
                      label: "Igual à equipe",
                      hint: daysText(answers.workDays),
                    },
                    ...PERSON_DAYS.map((value) => ({
                      value,
                      label: `${value}×${7 - value}`,
                      name: `${daysText(value)} de trabalho por semana`,
                      hint: daysText(value),
                    })),
                  ]}
                  onChange={(value) =>
                    setRule({ workDays: value || undefined })
                  }
                />
                {days > most && !teamSix && (
                  <SixDaysNotice
                    onAgreement={() => onChange({ sixDays: true })}
                    onFive={() => setRule({ workDays: 5 })}
                  />
                )}
                <HoursChoice
                  label="Quantas horas por semana, no máximo?"
                  value={person.weeklyHours}
                  legal={legal}
                  team={teamHours}
                  onChange={(weeklyHours) => setPerson(index, { weeklyHours })}
                />
                <Choices
                  label={`Tempo de almoço de ${name}`}
                  value={person.lunch?.minutes ?? SAME}
                  options={[
                    {
                      value: SAME,
                      label: "Igual à equipe",
                      hint:
                        answers.breakMinutes < 60
                          ? `${answers.breakMinutes} min`
                          : hoursText(answers.breakMinutes),
                    },
                    ...PERSON_LUNCHES.map((value) => ({
                      value,
                      label: value < 60 ? `${value} min` : hoursText(value),
                      name: `Almoço de ${value} minutos`,
                    })),
                  ]}
                  onChange={(minutes) => {
                    const candidates = candidateShiftsFor(
                      person,
                      answers,
                      teamHours * 60,
                    );
                    const keepStart =
                      person.lunch &&
                      candidates.some((shift) =>
                        lunchFits(shift, {
                          start: person.lunch!.start,
                          minutes,
                        }),
                      );
                    setPerson(index, {
                      lunch:
                        minutes === SAME
                          ? undefined
                          : {
                              start: keepStart
                                ? person.lunch!.start
                                : defaultLunchStart(candidates, minutes),
                              minutes,
                            },
                    });
                  }}
                />
                {person.lunch &&
                  (() => {
                    const candidates = candidateShiftsFor(
                      person,
                      answers,
                      teamHours * 60,
                    );
                    const fitting = candidates.filter(
                      (shift) =>
                        shiftDuration(shift) >=
                        person.lunch!.minutes + 2 * LUNCH_EDGE_MINUTES,
                    );
                    const fits =
                      !candidates.length ||
                      fitting.some((shift) => lunchFits(shift, person.lunch!));
                    const best = [...(fitting.length ? fitting : candidates)].sort(
                      (a, b) => shiftDuration(b) - shiftDuration(a),
                    )[0];
                    const canFit = fitting.length > 0;
                    const shiftLen = best ? shiftDuration(best) : 0;
                    const shiftStart = best ? timeMinutes(best.start) : 0;
                    const minAt = best
                      ? clockOf(shiftStart + LUNCH_EDGE_MINUTES)
                      : "09:00";
                    const maxAt = best
                      ? clockOf(
                          shiftStart +
                            shiftLen -
                            person.lunch.minutes -
                            LUNCH_EDGE_MINUTES,
                        )
                      : "16:00";
                    const suggestedAt = defaultLunchStart(
                      candidates,
                      person.lunch.minutes,
                    );
                    return (
                      <>
                        <div className="sb-lunch-time">
                          <span>Horário de saída para o almoço</span>
                          <TimeField
                            label={`Horário de almoço de ${name}`}
                            value={person.lunch.start}
                            onChange={(start) =>
                              setPerson(index, {
                                lunch: { ...person.lunch!, start },
                              })
                            }
                          />
                        </div>
                        {!fits && best && (
                          <p className="sb-problem" role="alert">
                            {canFit ? (
                              <>
                                No turno ({rangeText(best)}), o almoço precisa
                                começar entre {clock(minAt)} e {clock(maxAt)} (1
                                h após a entrada e 1 h antes da saída).{" "}
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() =>
                                    setPerson(index, {
                                      lunch: {
                                        ...person.lunch!,
                                        start: suggestedAt,
                                      },
                                    })
                                  }
                                >
                                  Ajustar para {clock(suggestedAt)}
                                </button>
                              </>
                            ) : (
                              `No turno atual (${rangeText(best)}), não cabe um almoço de ${person.lunch.minutes < 60 ? `${person.lunch.minutes} min` : hoursText(person.lunch.minutes)} — vale o intervalo do turno.`
                            )}
                          </p>
                        )}
                      </>
                    );
                  })()}
                <fieldset className="sb-choices">
                  <legend>Folga sempre em algum dia?</legend>
                  <DayToggles
                    label={`Folga de ${name}`}
                    names={DAY_NAMES}
                    only={openDays}
                    value={rule.restDays ?? []}
                    onToggle={(day) => {
                      const current = rule.restDays ?? [];
                      const next = current.includes(day)
                        ? current.filter((other) => other !== day)
                        : [...current, day];
                      if (next.length < openDays.length)
                        setRule({ restDays: next.length ? next : undefined });
                    }}
                  />
                </fieldset>
                {turnNames.length > 1 && (ideal !== null || answers.split !== undefined) && (
                  <Choices
                    label={`Em qual turno ${name} trabalha?`}
                    value={rule.turn ?? OTHER}
                    options={[
                      { value: OTHER, label: "Qualquer um" },
                      ...turnNames.map(({ label }, turn) => ({
                        value: turn,
                        label: `Sempre ${label.toLocaleLowerCase("pt-BR")}`,
                      })),
                    ]}
                    onChange={(turn) =>
                      setRule({ turn: turn === OTHER ? undefined : turn })
                    }
                  />
                )}
                <label className="sb-check">
                  <input
                    type="checkbox"
                    checked={Boolean(rule.relief)}
                    onChange={(event) =>
                      setRule({
                        relief: event.target.checked || undefined,
                        ...(event.target.checked && !rule.workDays
                          ? { workDays: 2 }
                          : {}),
                      })
                    }
                  />
                  <span>
                    <strong>É folguista</strong>
                    <small>
                      Só entra na escala para cobrir as folgas dos outros.
                    </small>
                  </span>
                </label>
                {onPersonHours && known?.has(person.id) && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onPersonHours(person.id)}
                  >
                    <Clock3 size={16} aria-hidden="true" /> Entrada, almoço e
                    hora extra só de {name}
                  </button>
                )}
                {own && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      setPerson(index, {
                        rule: undefined,
                        weeklyHours: undefined,
                        lunch: undefined,
                      })
                    }
                  >
                    Voltar a ser igual à equipe
                  </button>
                )}
              </RuleRow>
            );
          })}
        </ul>
        <div className="sb-team-actions">
          <button
            type="button"
            className="button secondary small"
            disabled={count >= MAX_TEAM}
            onClick={() => setCount(count + 1)}
          >
            <UserPlus size={16} /> Incluir pessoa
          </button>
          <button
            type="button"
            className="button secondary small"
            disabled={count >= MAX_TEAM}
            onClick={() => {
              const next = identify([
                ...people,
                {
                  name: freeName(people, "Folguista"),
                  rule: {
                    relief: true,
                    workDays: ideal?.withRelief?.reliefDays ?? 2,
                  },
                },
              ]);
              onChange({ people: next, variant: 0 });
              const created = next.at(-1);
              if (created) setExpanded(created.id);
            }}
          >
            <UserPlus size={16} /> Incluir folguista
          </button>
          <span className="sb-hint">{peopleText(count)} na equipe</span>
        </div>
      </section>
    </div>
  );
}
