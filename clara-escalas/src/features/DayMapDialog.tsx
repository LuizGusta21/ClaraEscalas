import { useMemo, useState } from "react";
import { Shuffle } from "lucide-react";
import type { AppData, ScheduleDay } from "../domain/types";
import { addDays } from "../domain/dates";
import { getWeek } from "../domain/engine";
import { dayMap, mapClock, suggestLunches, type LunchPlan } from "../domain/dayMap";
import DayTimeline from "./DayTimeline";
import { routineOn, setPersonRoutine } from "../domain/personRoutines";
import { dayWindow, hasTurns, turnGroups } from "../domain/dayTurns";
import { Dialog, Field, Notice } from "../components/ui";
import { dayNames, fmt } from "../components/format";
import { upcomingMondays } from "../components/mondays";

const list = (names: string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;

/**
 * One day hour by hour (CLARA 2.12): who works, who is at lunch, planned
 * overtime and night shifts from the day before, against the people needed.
 * Read-only, except "Escalonar almoços", which previews fixed lunch times for
 * the whole week and saves them as each person's routine after confirming.
 */
export default function DayMapDialog({
  data,
  monday,
  date,
  onClose,
  onSave,
}: {
  data: AppData;
  monday: string;
  date: string;
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const week = useMemo(() => getWeek(data, monday), [data, monday]);
  const index = week.days.findIndex((day) => day.date === date);
  const day = week.days[index];
  const previous = useMemo((): ScheduleDay | undefined => {
    if (index > 0) return undefined;
    try {
      return getWeek(data, addDays(monday, -7)).days[6];
    } catch {
      return undefined;
    }
  }, [data, monday, index]);
  const staffing = data.settings.planning?.staffing;
  const [usePeriods, setUsePeriods] = useState(false);
  const options = useMemo(
    () => ({
      ...(previous ? { previous } : {}),
      ...(usePeriods && staffing ? { staffing } : {}),
    }),
    [previous, usePeriods, staffing],
  );
  const map = useMemo(() => dayMap(week, date, options), [week, date, options]);
  // From next week: a change of hours never rewrites days already worked.
  const mondays = upcomingMondays(8);
  const [from, setFrom] = useState(
    mondays.includes(monday) ? monday : mondays[0],
  );
  const [plan, setPlan] = useState<LunchPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canStagger = week.days.some(
    (item) =>
      !item.closed &&
      item.working.some(
        (id) => (item.personShifts?.[id] ?? item.shift).breakMinutes >= 30,
      ),
  );
  const title = `${dayNames[day.weekday]}, ${fmt(day.date)} hora a hora`;
  const need =
    map.needSource === "periods"
      ? "Necessidade: os períodos de Planejar equipe (pessoas ao mesmo tempo)."
      : hasTurns(day)
        ? `Precisa de ${list(turnGroups(day).map((turn) => `${turn.minimum} em “${turn.label}” (${turn.shift.start} às ${turn.shift.end})`))}.`
        : `Precisa de ${day.minimum} ${day.minimum === 1 ? "pessoa" : "pessoas"} ao mesmo tempo, das ${day.shift.start} às ${day.shift.end} (mínimo do dia).`;

  async function applyPlan() {
    if (!plan) return;
    setBusy(true);
    setError("");
    try {
      let next = data;
      for (const row of plan.suggestions) {
        const current = routineOn(next.settings.personRoutines, row.employeeId, from);
        next = setPersonRoutine(
          next,
          [row.employeeId],
          {
            lunch: { start: row.start, minutes: row.minutes },
            ...(current?.overtime ? { overtime: current.overtime } : {}),
          },
          from,
        );
      }
      await onSave(
        next,
        `Almoços escalonados a partir de ${fmt(from)}. Semanas publicadas não mudam.`,
      );
      setPlan(null);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} subtitle={map.closed ? "Unidade fechada" : need} onClose={onClose} wide>
      <div className="daymap">
        {staffing && !map.closed && (
          <label className="checkbox">
            <input
              type="checkbox"
              checked={usePeriods}
              onChange={(event) => setUsePeriods(event.target.checked)}
            />{" "}
            Comparar com os períodos de Planejar equipe
          </label>
        )}
        {!map.closed && (
          <p className={`daymap-verdict ${map.gaps.length ? "short" : map.unplacedBreaks.length ? "unknown" : "ok"}`}>
            {map.gaps.length
              ? `Falta gente em ${map.gaps.length} ${map.gaps.length === 1 ? "momento" : "momentos"} do dia.`
              : map.unplacedBreaks.length
                ? "Nenhum buraco à vista, mas há intervalos sem horário definido."
                : "O dia fica coberto em todos os horários."}
          </p>
        )}
        <DayTimeline map={map} />
        {map.gaps.length > 0 && (
          <section aria-label="Onde falta gente">
            <h3>Onde falta gente</h3>
            <ul className="daymap-list">
              {map.gaps.map((gap) => (
                <li key={gap.start}>
                  <strong>
                    {mapClock(gap.start)}–{mapClock(gap.end)}
                  </strong>
                  : {gap.present} de {gap.needed}
                  {gap.atLunch.length > 0 && ` (${list(gap.atLunch)} no almoço)`}
                </li>
              ))}
            </ul>
          </section>
        )}
        {map.lunchOverlaps.length > 0 && (
          <section aria-label="Almoços ao mesmo tempo">
            <h3>Almoços ao mesmo tempo</h3>
            <ul className="daymap-list">
              {map.lunchOverlaps.map((overlap) => (
                <li key={overlap.start}>
                  <strong>
                    {mapClock(overlap.start)}–{mapClock(overlap.end)}
                  </strong>
                  : {list(overlap.names)}
                </li>
              ))}
            </ul>
          </section>
        )}
        {map.unplacedBreaks.length > 0 && (
          <Notice tone="neutral">
            {list(map.unplacedBreaks)} {map.unplacedBreaks.length === 1 ? "tem" : "têm"}{" "}
            intervalo sem horário: o mapa conta como presença. Com o almoço de
            cada um definido, o mapa mostra o dia real.
          </Notice>
        )}
        {map.rows.length === 0 && !map.closed && (
          <Notice>Ninguém trabalha neste dia.</Notice>
        )}
        {canStagger && !plan && (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setError("");
              setPlan(suggestLunches(week, usePeriods && staffing ? { staffing } : {}));
            }}
          >
            <Shuffle size={16} /> Sugerir almoços escalonados
          </button>
        )}
        {plan && (
          <section className="daymap-plan" aria-label="Almoços escalonados">
            <h3>Almoços escalonados</h3>
            <p>
              Um horário fixo de almoço por pessoa, para a semana toda, deixando o
              máximo de gente trabalhando.
            </p>
            {plan.suggestions.length === 0 ? (
              <Notice>Não há almoço para escalonar nesta semana.</Notice>
            ) : (
              <>
                <ul className="daymap-list">
                  {plan.suggestions.map((row) => (
                    <li key={row.employeeId}>
                      <strong>{row.name}</strong>: almoço às {row.start} ({row.minutes} min)
                      {row.before && row.before !== row.start && (
                        <small> · antes às {row.before}</small>
                      )}
                    </li>
                  ))}
                </ul>
                {plan.before && plan.after && (
                  <p>
                    Pior momento da semana: {plan.after.present} de {plan.after.needed}{" "}
                    (hoje: {plan.before.present} de {plan.before.needed}).
                    {plan.overlapsBefore > plan.overlapsAfter &&
                      ` Almoços juntos: de ${plan.overlapsBefore} para ${plan.overlapsAfter}.`}
                  </p>
                )}
                <Field label="Valer a partir de">
                  <select value={from} onChange={(event) => setFrom(event.target.value)}>
                    {mondays.map((date, position) => (
                      <option key={date} value={date}>
                        {position === 0 ? "Próxima semana" : "Semana"} de{" "}
                        {fmt(date, { day: "2-digit", month: "2-digit", year: "numeric" })}
                      </option>
                    ))}
                  </select>
                </Field>
                <p className="footnote">
                  Fica salvo no almoço de cada pessoa (Equipe › Almoço e
                  descanso). Semanas já publicadas não mudam.
                </p>
                <div className="dialog-actions">
                  <button type="button" className="button secondary" onClick={() => setPlan(null)}>
                    Agora não
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={applyPlan}
                  >
                    Aplicar almoços
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        {error && <Notice tone="red">{error}</Notice>}
        {!map.closed && (
          <p className="footnote">
            Horário do dia: {dayWindow(day)}. Cada faixa vale 15 minutos.
          </p>
        )}
      </div>
    </Dialog>
  );
}
