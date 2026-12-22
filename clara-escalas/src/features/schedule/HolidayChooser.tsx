import { useState } from "react";
import { CalendarHeart, ChevronDown, Plus, Store, Trash2 } from "lucide-react";
import { addDays, isCivilDate, weekdayOf } from "../../domain/dates";
import type { Holiday, HolidayScope, OpenHours } from "../../domain/types";
import { fmt } from "../../components/format";
import { Choices } from "./controls";
import {
  decideAll,
  decideHoliday,
  decideOptional,
  isAdded,
  newHoliday,
  nextHolidays,
  operationOf,
  type HolidayAnswers,
} from "./holidayAnswers";
import { capital, WEEKDAY_WORDS } from "./scheduleText";
import "./schedule.css";

const SCOPES: { value: HolidayScope; label: string }[] = [
  { value: "national", label: "Só nacionais" },
  { value: "bahia", label: "Nacionais e da Bahia" },
  { value: "vitoria-da-conquista", label: "Também de Vitória da Conquista" },
];

/** Only the local ones are named: the list says when they are national. */
const LEVEL_WORDS: Partial<Record<Holiday["level"], string>> = {
  state: "da Bahia",
  municipal: "da cidade",
};

function HolidayRow({
  holiday,
  closedDay,
  operation,
  onDecide,
  onRemove,
}: {
  holiday: Holiday;
  /** The business never opens on this weekday. */
  closedDay: boolean;
  operation: "open" | "closed";
  onDecide: (operation: "open" | "closed") => void;
  onRemove?: () => void;
}) {
  const weekday = weekdayOf(holiday.date);
  const name = `${holiday.title}, ${fmt(holiday.date)}`;
  return (
    <li className={`sb-holiday ${closedDay ? "closed-day" : operation}`}>
      <span className="sb-holiday-date" aria-hidden="true">
        <small>{fmt(holiday.date, { month: "short" }).replace(".", "")}</small>
        <b>{fmt(holiday.date, { day: "2-digit" })}</b>
      </span>
      <span className="sb-holiday-name">
        <strong>{holiday.title}</strong>
        <small>
          {[
            capital(WEEKDAY_WORDS[weekday]),
            closedDay ? "já não abre" : LEVEL_WORDS[holiday.level],
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      {closedDay ? (
        <span className="sb-holiday-closed">Já não abre</span>
      ) : (
        <span className="sb-switch" role="group" aria-label={name}>
          <button
            type="button"
            aria-pressed={operation === "open"}
            aria-label={`${name}: abre`}
            onClick={() => onDecide("open")}
          >
            Abre
          </button>
          <button
            type="button"
            className="closes"
            aria-pressed={operation === "closed"}
            aria-label={`${name}: fecha`}
            onClick={() => onDecide("closed")}
          >
            Fecha
          </button>
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          className="icon-button"
          aria-label={`Tirar ${name}`}
          onClick={onRemove}
        >
          <Trash2 size={16} />
        </button>
      )}
    </li>
  );
}

/**
 * The holidays, before the first schedule: one answer for all of them and the
 * exceptions one by one. It holds for every year.
 */
export default function HolidayChooser({
  answers,
  onChange,
  open,
  from,
}: {
  answers: HolidayAnswers;
  onChange: (next: HolidayAnswers) => void;
  open: readonly (OpenHours | null)[];
  /** First day of the list. */
  from: string;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [showOptional, setShowOptional] = useState(false);
  const dates = nextHolidays(answers, from);
  const holidays = dates.filter((holiday) => holiday.level !== "optional");
  const optional = dates.filter((holiday) => holiday.level === "optional");
  const { policy } = answers;
  const openHolidays = holidays.filter((holiday) =>
    Boolean(open[weekdayOf(holiday.date)]),
  );
  const working = openHolidays.filter(
    (holiday) => operationOf(holiday, policy) === "open",
  ).length;
  const uniform =
    !policy.except?.length &&
    answers.added.every(
      (holiday) => operationOf(holiday, policy) === policy.mode,
    );
  const row = (holiday: Holiday) => (
    <HolidayRow
      key={holiday.id}
      holiday={holiday}
      closedDay={!open[weekdayOf(holiday.date)]}
      operation={operationOf(holiday, policy)}
      onDecide={(operation) =>
        onChange(decideHoliday(answers, holiday, operation))
      }
      {...(isAdded(holiday)
        ? {
            onRemove: () =>
              onChange({
                ...answers,
                added: answers.added.filter((entry) => entry.id !== holiday.id),
              }),
          }
        : {})}
    />
  );
  const maxDate = addDays(from, 364);
  const taken =
    dates.some((holiday) => holiday.date === date) ||
    answers.added.some((holiday) => holiday.date === date);
  const ready =
    title.trim() !== "" &&
    isCivilDate(date) &&
    date >= from &&
    date <= maxDate &&
    !taken;
  return (
    <div className="sb-block sb-holidays">
      <section>
        <Choices
          label="Nos feriados, a sua empresa…"
          look="cards"
          value={policy.mode}
          options={[
            {
              value: "closed",
              label: "Fecha",
              name: "Fecha nos feriados",
              hint: "A equipe folga. Você marca as exceções abaixo.",
              icon: <CalendarHeart size={22} />,
            },
            {
              value: "open",
              label: "Trabalha normalmente",
              name: "Trabalha nos feriados",
              hint: "A escala segue igual: fazenda, posto, padaria, hospital…",
              icon: <Store size={22} />,
            },
          ]}
          onChange={(mode) => onChange(decideAll(answers, mode))}
        />
      </section>
      <section>
        <div className="sb-title-row">
          <h2>Feriado por feriado</h2>
          <span className="sb-total" aria-live="polite">
            {uniform
              ? `${holidays.length} datas em 12 meses`
              : `abre em ${working}, fecha em ${openHolidays.length - working}`}
          </span>
        </div>
        <Choices
          label="Quais feriados mostrar"
          hideLabel
          value={answers.scope}
          options={SCOPES}
          onChange={(scope) => onChange({ ...answers, scope })}
        />
        <ul className="sb-holiday-list">{holidays.map(row)}</ul>
        {adding ? (
          <div className="sb-add-date" role="group" aria-label="Nova data">
            <label className="field compact">
              <span>Nome</span>
              <input
                value={title}
                maxLength={120}
                placeholder="Aniversário da cidade"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field compact">
              <span>Data</span>
              <input
                type="date"
                value={date}
                min={from}
                max={maxDate}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={!ready}
              onClick={() => {
                onChange({
                  ...answers,
                  added: [
                    ...answers.added,
                    newHoliday(title, date, policy.mode),
                  ],
                });
                setTitle("");
                setDate("");
                setAdding(false);
              }}
            >
              Incluir
            </button>
            {taken && (
              <small className="sb-problem">Essa data já está na lista.</small>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >
            <Plus size={16} /> Incluir feriado da minha cidade
          </button>
        )}
      </section>
      {optional.length > 0 && (
        <section>
          <button
            type="button"
            className="sb-disclosure"
            aria-expanded={showOptional}
            onClick={() => setShowOptional(!showOptional)}
          >
            <span>
              <strong>Pontos facultativos, como o Carnaval</strong>
              <small>
                Para empresas são dias normais.{" "}
                {policy.optional === "open"
                  ? "A sua trabalha neles."
                  : "A sua fecha neles."}
              </small>
            </span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
          {showOptional && (
            <>
              <Choices
                label="Nos pontos facultativos, a empresa"
                hideLabel
                value={policy.optional}
                options={[
                  { value: "open", label: "Trabalha" },
                  { value: "closed", label: "Fecha" },
                ]}
                onChange={(next) => onChange(decideOptional(answers, next))}
              />
              <ul className="sb-holiday-list">{optional.map(row)}</ul>
            </>
          )}
        </section>
      )}
      {working > 0 && (
        <p className="sb-hint">
          Quem trabalha no feriado tem folga em outro dia ou recebe em dobro
          (Lei 605/1949, art. 9º). No comércio, confira também a convenção
          coletiva.
        </p>
      )}
    </div>
  );
}
