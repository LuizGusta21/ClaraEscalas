import { useMemo, useState } from "react";
import { Coffee, Shuffle } from "lucide-react";
import type { AppData, ScheduleDay } from "../../domain/types";
import { addDays, todayCivil } from "../../domain/dates";
import { getWeek } from "../../domain/engine";
import { dayMap, mapClock, suggestLunches } from "../../domain/dayMap";
import {
  applyLunchDraft,
  breakCoverage,
  breakPeople,
  changedLunches,
  defaultLunch,
  LUNCH_OPTIONS,
  lunchLawNote,
  lunchMisfits,
  lunchOverHours,
  lunchStarts,
  type Lunch,
  type LunchDraft,
} from "../../domain/breaks";
import { shiftDuration, shiftLabel, timeMinutes } from "../../domain/hours";
import { Field, Notice } from "../../components/ui";
import {
  dayNames,
  firstName,
  fmt,
  hours,
  shortDays,
} from "../../components/format";
import { upcomingMondays } from "../../components/mondays";
import DayTimeline from "../DayTimeline";

const list = (names: string[]) =>
  names.length <= 1
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
const lengthText = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : hours(minutes);
/** The start among `options` closest to `current`, counted from the entry. */
function closestStart(entry: string, options: string[], current: string) {
  if (!options.length || options.includes(current)) return current;
  const offset = (clock: string) =>
    (timeMinutes(clock) - timeMinutes(entry) + 1440) % 1440;
  return [...options].sort(
    (a, b) =>
      Math.abs(offset(a) - offset(current)) -
      Math.abs(offset(b) - offset(current)),
  )[0];
}

/**
 * Lunch and rest of each person, for the whole team at once (CLARA 2.13).
 * One row per person, the day as bars, one tap to stagger and one save; the
 * lunches become each person's routine from the chosen Monday on, keeping the
 * overtime agreed with them. Weeks already published never change.
 */
export default function BreaksPlanner({
  data,
  onSave,
}: {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  // From next week: a change of hours never rewrites days already worked.
  const mondays = upcomingMondays(8);
  const [from, setFrom] = useState(mondays[0]);
  const week = useMemo(() => getWeek(data, from), [data, from]);
  const team = useMemo(() => breakPeople(data, from, week), [data, from, week]);
  const saved: LunchDraft = useMemo(
    () => Object.fromEntries(team.map((row) => [row.employeeId, row.saved])),
    [team],
  );
  // A save, a restore or another Monday brings back what is saved.
  const savedKey = JSON.stringify([from, saved]);
  const [seen, setSeen] = useState(savedKey);
  const [draft, setDraft] = useState<LunchDraft>(saved);
  const [staggered, setStaggered] = useState(false);
  if (seen !== savedKey) {
    setSeen(savedKey);
    setDraft(saved);
    setStaggered(false);
  }
  const openDays = week.days.filter((day) => !day.closed && day.working.length);
  const today = todayCivil();
  const [chosenDay, setChosenDay] = useState<number | null>(null);
  const shownDay =
    openDays.find((day) => day.weekday === chosenDay) ??
    openDays.find((day) => day.date === today) ??
    openDays[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const preview = useMemo(() => {
    try {
      const next = applyLunchDraft(data, draft, from);
      const previewWeek = next === data ? week : getWeek(next, from);
      let previous: ScheduleDay | undefined;
      try {
        previous = getWeek(next, addDays(from, -7)).days[6];
      } catch {
        previous = undefined;
      }
      return {
        next,
        week: previewWeek,
        previous,
        coverage: breakCoverage(previewWeek, previous),
        overHours:
          next === data
            ? []
            : lunchOverHours(week, previewWeek, next.settings, next.events),
      };
    } catch (cause) {
      return { error: (cause as Error).message };
    }
  }, [data, draft, from, week]);
  // One day of 15-minute steps: cheap, and the compiler memoizes it.
  const map =
    "week" in preview && preview.week && shownDay
      ? dayMap(
          preview.week,
          shownDay.date,
          shownDay.weekday === 0 && preview.previous
            ? { previous: preview.previous }
            : {},
        )
      : null;
  const changed = changedLunches(data, draft, from);

  function setLunch(employeeId: string, lunch: Lunch | null) {
    setDraft({ ...draft, [employeeId]: lunch });
    setStaggered(false);
    setError("");
  }
  function stagger() {
    if (!("week" in preview) || !preview.week) return;
    const plan = suggestLunches(preview.week, {
      ...(preview.previous ? { previous: preview.previous } : {}),
    });
    const next = { ...draft };
    // People with a short break (under 30 min) keep it without a fixed time.
    for (const row of plan.suggestions)
      next[row.employeeId] = { start: row.start, minutes: row.minutes };
    setDraft(next);
    setStaggered(true);
    setError("");
  }
  async function save() {
    if (!("next" in preview) || !preview.next || preview.next === data) return;
    setBusy(true);
    setError("");
    try {
      await onSave(
        preview.next,
        `Almoços salvos a partir de ${fmt(from)}. Semanas publicadas não mudam.`,
      );
      setStaggered(false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const coverage = "coverage" in preview ? preview.coverage : null;
  const overHours =
    "overHours" in preview && preview.overHours ? preview.overHours : [];
  const withTime = team.filter((row) => draft[row.employeeId]).length;
  const verdict = (() => {
    if (!coverage) return null;
    if (coverage.short.length) {
      const first = [...coverage.short].sort(
        (a, b) => a.present - a.needed - (b.present - b.needed),
      )[0];
      return {
        tone: "short",
        text: `Em ${coverage.short.length} ${coverage.short.length === 1 ? "momento" : "momentos"} da semana o almoço deixa menos gente que o mínimo. O pior: ${dayNames[first.weekday].toLowerCase()}, das ${mapClock(first.start)} às ${mapClock(first.end)}, com ${first.present} de ${first.needed} (${list(first.atLunch)} no almoço).`,
      };
    }
    if (coverage.unavoidable.length) {
      const days = list(
        [...new Set(coverage.unavoidable.map((moment) => moment.weekday))].map(
          (weekday) =>
            `${weekday >= 5 ? "no" : "na"} ${dayNames[weekday].split("-")[0].toLowerCase()}`,
        ),
      );
      return {
        tone: "unknown",
        text: `${days.charAt(0).toUpperCase()}${days.slice(1)}, toda a equipe do dia é o mínimo: quem sai para almoçar sempre deixa 1 a menos. ${coverage.together ? `Há ${coverage.together} ${coverage.together === 1 ? "momento" : "momentos"} com 2 ou mais almoçando juntos: escalone para sair um de cada vez.` : "Ninguém almoça junto, o melhor possível com esse mínimo."}`,
      };
    }
    if (coverage.worst)
      return {
        tone: "ok",
        text: `Durante os almoços ficam pelo menos ${people(coverage.worst.present)} trabalhando; o momento mais apertado pede ${coverage.worst.needed}.`,
      };
    if (!withTime)
      return {
        tone: "unknown",
        text: "Ninguém tem horário de almoço definido. Escolha abaixo ou toque em Escalonar automaticamente.",
      };
    return null;
  })();

  return (
    <section className="panel breaks-planner" aria-labelledby="breaks-title">
      <h2 id="breaks-title">
        <Coffee size={20} /> Almoço e descanso
      </h2>
      <p>
        O horário de almoço de cada pessoa, toda semana. A Clara mostra quem
        fica trabalhando e escalona os almoços para não faltar gente.
      </p>
      {!team.length ? (
        <Notice>Ninguém trabalha na semana escolhida.</Notice>
      ) : (
        <>
          {verdict && (
            <p className={`daymap-verdict ${verdict.tone}`} role="status">
              {verdict.text}
            </p>
          )}
          {coverage && coverage.unplaced.length > 0 && withTime > 0 && (
            <p className="breaks-unplaced">
              {list(coverage.unplaced)}{" "}
              {coverage.unplaced.length === 1
                ? "ainda não tem"
                : "ainda não têm"}{" "}
              horário de almoço: a conta considera{" "}
              {coverage.unplaced.length === 1
                ? "essa pessoa presente"
                : "essas pessoas presentes"}{" "}
              o dia todo.
            </p>
          )}
          <div className="breaks-day">
            <div
              className="day-chips"
              role="group"
              aria-label="Dia mostrado no gráfico"
            >
              {openDays.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  className={`button secondary small ${shownDay?.date === day.date ? "selected" : ""}`}
                  aria-pressed={shownDay?.date === day.date}
                  onClick={() => setChosenDay(day.weekday)}
                >
                  {shortDays[day.weekday]}
                </button>
              ))}
            </div>
            {map && <DayTimeline map={map} />}
          </div>
          <ul className="breaks-rows" aria-label="Almoço de cada pessoa">
            {team.map((row) => {
              const lunch = draft[row.employeeId] ?? null;
              const usualBreak = row.base.breakMinutes;
              const lengths = LUNCH_OPTIONS.filter(
                (minutes) => lunchStarts(row.base, minutes).length > 0,
              );
              const starts = lunch ? lunchStarts(row.base, lunch.minutes) : [];
              const law = lunch ? lunchLawNote(row.base, lunch.minutes) : null;
              const misfits = lunch
                ? lunchMisfits(data, week, row.employeeId, lunch)
                : [];
              const daily =
                shiftDuration(row.base) - (lunch?.minutes ?? usualBreak);
              const usual = shiftDuration(row.base) - usualBreak;
              const first = firstName(row.name);
              return (
                <li key={row.employeeId}>
                  <div className="breaks-who">
                    <strong>{row.name}</strong>
                    <small>
                      {shiftLabel(row.base)}
                      {lunch && lunch.minutes !== usualBreak
                        ? ` · ${hours(daily)} de trabalho por dia (era ${hours(usual)})`
                        : ""}
                    </small>
                  </div>
                  <div className="breaks-edit">
                    <Field label={`Almoço de ${first}`}>
                      <select
                        value={lunch?.start ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (!value) setLunch(row.employeeId, null);
                          else
                            setLunch(row.employeeId, {
                              start: value,
                              minutes:
                                lunch?.minutes ??
                                defaultLunch(row.base)?.minutes ??
                                60,
                            });
                        }}
                      >
                        <option value="">
                          Sem horário fixo
                          {usualBreak ? ` (${lengthText(usualBreak)})` : ""}
                        </option>
                        {(lunch
                          ? starts.includes(lunch.start)
                            ? starts
                            : [lunch.start, ...starts]
                          : lunchStarts(
                              row.base,
                              defaultLunch(row.base)?.minutes ?? 60,
                            )
                        ).map((start) => (
                          <option key={start} value={start}>
                            {start}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {lunch && (
                      <div
                        className="hours-presets"
                        role="group"
                        aria-label={`Duração do almoço de ${first}`}
                      >
                        {lengths.map((minutes) => (
                          <button
                            key={minutes}
                            type="button"
                            className={`button secondary small ${lunch.minutes === minutes ? "selected" : ""}`}
                            aria-pressed={lunch.minutes === minutes}
                            onClick={() =>
                              setLunch(row.employeeId, {
                                start: closestStart(
                                  row.base.start,
                                  lunchStarts(row.base, minutes),
                                  lunch.start,
                                ),
                                minutes,
                              })
                            }
                          >
                            {lengthText(minutes)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {law && <p className="breaks-note">{law}</p>}
                  {misfits.length > 0 && (
                    <p className="breaks-note neutral">
                      {misfits.length === row.weekdays.length
                        ? "Este almoço não cabe nos horários desta pessoa: vale o intervalo do dia."
                        : `${list(misfits.map((day) => dayNames[day].split("-")[0].toLowerCase()))}: o horário é curto para este almoço; vale o intervalo do dia.`}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {"error" in preview && preview.error && (
            <Notice tone="red">{preview.error}</Notice>
          )}
          {error && <Notice tone="red">{error}</Notice>}
          {overHours.length > 0 && (
            <Notice>
              Encurtar o almoço faz{" "}
              {list(
                overHours.map(
                  (person) =>
                    `${person.name} (${hours(person.regularMinutes)})`,
                ),
              )}{" "}
              {overHours.length === 1 ? "passar" : "passarem"} do limite semanal
              de {overHours[0].weeklyHours} h. Mantenha um intervalo maior ou
              recalcule a escala em Montar escala.
            </Notice>
          )}
          <div className="breaks-actions">
            <button
              type="button"
              className="button secondary"
              onClick={stagger}
              disabled={busy}
            >
              <Shuffle size={16} /> Escalonar automaticamente
            </button>
            <Field label="Valer a partir de">
              <select
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              >
                {mondays.map((date, index) => (
                  <option key={date} value={date}>
                    {index === 0 ? "Próxima semana" : "Semana"} de{" "}
                    {fmt(date, {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })}
                  </option>
                ))}
              </select>
            </Field>
            {changed.length > 0 && (
              <button
                type="button"
                className="button subtle"
                onClick={() => {
                  setDraft(saved);
                  setStaggered(false);
                }}
                disabled={busy}
              >
                Desfazer
              </button>
            )}
            <button
              type="button"
              className="button primary"
              onClick={save}
              disabled={busy || !changed.length || "error" in preview}
            >
              {changed.length
                ? `Salvar ${changed.length === 1 ? "1 almoço" : `${changed.length} almoços`}`
                : "Salvar almoços"}
            </button>
          </div>
          {staggered && changed.length > 0 && (
            <p className="footnote" role="status">
              Almoços escalonados na tela. Confira e toque em salvar.
            </p>
          )}
          <p className="footnote">
            Vale toda semana, a partir da segunda escolhida. Semanas já
            publicadas não mudam. Hora extra combinada continua como está.
          </p>
        </>
      )}
    </section>
  );
}
