import { useMemo, useState } from "react";
import type { AppData, PersonRoutine, RoutineOvertime, Shift } from "../../domain/types";
import { setStandingShift, standingShiftOn } from "../../domain/standingShifts";
import {
  LUNCH_EDGE_MINUTES,
  lunchFits,
  routineOn,
  setPersonRoutine,
} from "../../domain/personRoutines";
import { getLiveWeek, sameShift, shiftOfPerson } from "../../domain/engine";
import {
  modelForWeek,
  openDaysOf,
  shiftForWeekday,
  turnCodeFor,
  turnShiftOn,
} from "../../domain/rotation";
import { weeksBetween } from "../../domain/dates";
import {
  breakLabel,
  clockOf,
  liquidMinutes,
  shiftDuration,
  shiftLabel,
  timeMinutes,
  validateShift,
} from "../../domain/hours";
import { weekOvertime } from "../../domain/overtime";
import { legalWeekCheck } from "../../domain/laborLaw";
import { Dialog, Field, Notice } from "../../components/ui";
import { firstName, fmt, hours, shortDays } from "../../components/format";
import { upcomingMondays } from "../../components/mondays";

type Choice = "unit" | "custom" | `preset:${string}`;
interface Preset {
  key: string;
  label: string;
  shift: Shift;
}
const LUNCH_CHOICES = [30, 45, 60, 90, 120];
const OVERTIME_CHOICES = [30, 60, 90, 120];
const keyOf = (shift: Shift) => `${shift.start}|${shift.end}|${shift.breakMinutes}`;
const plus = (clock: string, minutes: number) => clockOf(timeMinutes(clock) + minutes);
/** Segments that usually work in shifts around the clock or long hours. */
const SHIFT_SEGMENTS = ["posto", "academia", "saude", "industria"];

/** Shifts offered as one tap: version turns, the unit's long day split in two, segment shifts, colleagues' hours. */
function presetsFor(
  data: AppData,
  from: string,
  employeeId: string,
  unit: Shift,
): Preset[] {
  const list: Preset[] = [];
  const add = (label: string, shift: Shift) => {
    if (sameShift(shift, unit) || list.some((item) => item.key === keyOf(shift))) return;
    list.push({ key: keyOf(shift), label, shift });
  };
  const version = modelForWeek(data, from);
  for (const turn of version.turns ?? []) {
    const shift = turn.shifts.find((item): item is Shift => Boolean(item));
    if (shift) add(turn.label, shift);
  }
  const gross = shiftDuration(unit);
  if (gross >= 11 * 60) {
    add("Abertura", { start: unit.start, end: plus(unit.start, 9 * 60), breakMinutes: 60 });
    add("Fechamento", { start: plus(unit.end, -9 * 60), end: unit.end, breakMinutes: 60 });
  }
  if (SHIFT_SEGMENTS.includes(data.settings.businessSegment ?? "")) {
    add("Manhã", { start: "06:00", end: "15:00", breakMinutes: 60 });
    add("Tarde", { start: "13:00", end: "22:00", breakMinutes: 60 });
    add("Noite", { start: "22:00", end: "07:00", breakMinutes: 60 });
  }
  for (const employee of data.employees) {
    if (!employee.active || employee.id === employeeId) continue;
    const own = standingShiftOn(data.settings.standingShifts, employee.id, from);
    if (own) add(`Como ${firstName(employee.name)}`, own);
  }
  return list;
}

/**
 * One person's usual hours (CLARA 2.12): which shift, their own lunch time and
 * the overtime agreed with them, every week from a Monday on. Preview of the
 * week before saving; weeks already published never change.
 */
export default function PersonRoutineDialog({
  data,
  employeeId,
  onClose,
  onSave,
}: {
  data: AppData;
  employeeId: string;
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const person = data.employees.find((employee) => employee.id === employeeId)!;
  const first = firstName(person.name);
  // From next week: a change of hours never rewrites days already worked.
  const mondays = upcomingMondays(8);
  const [from, setFrom] = useState(mondays[0]);
  const unitFor = (monday: string) => {
    const v = modelForWeek(data, monday);
    const days = openDaysOf(v);
    const position = v.startingPositions[employeeId];
    if (position !== undefined && v.turns?.length) {
      const code = turnCodeFor(v, position, weeksBetween(v.anchorMonday, monday));
      for (const day of days) {
        const shift = turnShiftOn(v, code, day);
        if (shift) return { shift, openDays: days };
      }
    }
    return { shift: shiftForWeekday(v, days[0] ?? 0), openDays: days };
  };
  const { shift: unit, openDays } = unitFor(from);
  const savedShift = standingShiftOn(data.settings.standingShifts, employeeId, from);
  const savedRoutine = routineOn(data.settings.personRoutines, employeeId, from);
  const presets = useMemo(
    () => presetsFor(data, from, employeeId, unit),
    [data, from, employeeId, unit],
  );
  const [choice, setChoice] = useState<Choice>(() => {
    if (!savedShift) return "unit";
    const preset = presets.find((item) => item.key === keyOf(savedShift));
    return preset ? `preset:${preset.key}` : "custom";
  });
  const [custom, setCustom] = useState<Shift>(
    () => savedShift ?? { start: "08:00", end: "17:00", breakMinutes: 60 },
  );
  const [lunchOn, setLunchOn] = useState(Boolean(savedRoutine?.lunch));
  const [lunch, setLunch] = useState(
    () => savedRoutine?.lunch ?? { start: "12:00", minutes: 60 },
  );
  const [overOn, setOverOn] = useState(Boolean(savedRoutine?.overtime));
  const [over, setOver] = useState<RoutineOvertime>(
    () =>
      savedRoutine?.overtime ?? {
        minutes: 60,
        weekdays: openDays.filter((day) => day < 5),
        at: "end",
      },
  );
  function selectFrom(nextFrom: string) {
    const { shift: nextUnit, openDays: nextOpenDays } = unitFor(nextFrom);
    const nextShift = standingShiftOn(
      data.settings.standingShifts,
      employeeId,
      nextFrom,
    );
    const nextRoutine = routineOn(
      data.settings.personRoutines,
      employeeId,
      nextFrom,
    );
    const nextPresets = presetsFor(data, nextFrom, employeeId, nextUnit);
    setFrom(nextFrom);
    setChoice(
      !nextShift
        ? "unit"
        : nextPresets.some((item) => item.key === keyOf(nextShift))
          ? `preset:${keyOf(nextShift)}`
          : "custom",
    );
    setCustom(
      nextShift ?? { start: "08:00", end: "17:00", breakMinutes: 60 },
    );
    setLunchOn(Boolean(nextRoutine?.lunch));
    setLunch(nextRoutine?.lunch ?? { start: "12:00", minutes: 60 });
    setOverOn(Boolean(nextRoutine?.overtime));
    setOver(
      nextRoutine?.overtime ?? {
        minutes: 60,
        weekdays: nextOpenDays.filter((day) => day < 5),
        at: "end",
      },
    );
    setError("");
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const chosenShift: Shift | null =
    choice === "unit"
      ? null
      : choice === "custom"
        ? custom
        : (presets.find((item) => `preset:${item.key}` === choice)?.shift ?? null);
  const base = chosenShift ?? unit;
  const routine: Omit<PersonRoutine, "employeeId" | "effectiveFrom"> = {
    ...(lunchOn ? { lunch } : {}),
    ...(overOn ? { overtime: over } : {}),
  };
  const shiftError = (() => {
    if (!chosenShift) return "";
    try {
      validateShift(chosenShift);
      return "";
    } catch (cause) {
      return (cause as Error).message;
    }
  })();
  const lunchError =
    lunchOn && !shiftError && !lunchFits(base, lunch)
      ? `O almoço precisa começar pelo menos 1 h depois da entrada e terminar 1 h antes da saída: entre ${plus(base.start, LUNCH_EDGE_MINUTES)} e ${plus(base.start, shiftDuration(base) - LUNCH_EDGE_MINUTES - lunch.minutes)} para ${lunch.minutes} min.`
      : "";
  const overError = overOn && !over.weekdays.length ? "Escolha em quais dias a hora extra acontece." : "";

  // The person's week with the choices, on a copy (recomputed only when a
  // choice really changes, not on every render).
  const choiceKey = JSON.stringify([chosenShift, routine]);
  const simulated = useMemo(() => {
    if (shiftError || lunchError || overError) return null;
    try {
      let next = data;
      if (!sameShift(chosenShift ?? undefined, savedShift) && (chosenShift || savedShift))
        next = setStandingShift(next, [employeeId], chosenShift, from);
      const changed =
        JSON.stringify(routine) !==
        JSON.stringify({
          ...(savedRoutine?.lunch ? { lunch: savedRoutine.lunch } : {}),
          ...(savedRoutine?.overtime ? { overtime: savedRoutine.overtime } : {}),
        });
      if (changed && (savedRoutine || routine.lunch || routine.overtime))
        next = setPersonRoutine(next, [employeeId], routine, from);
      const week = getLiveWeek(next, from);
      return { next, week };
    } catch (cause) {
      return { error: (cause as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, choiceKey, employeeId, from, shiftError, lunchError, overError]);
  const week = simulated && "week" in simulated ? simulated.week : null;
  const days = week ? week.days.filter((day) => day.working.includes(employeeId)) : [];
  const minutes = week?.minutes[employeeId] ?? 0;
  const overtime = week ? weekOvertime(week, data.settings, data.events)[employeeId] : undefined;
  const legal = week
    ? legalWeekCheck(week, data.settings, data.events).people.find((row) => row.employeeId === employeeId)
    : undefined;
  const limit = week ? legalWeekCheck(week, data.settings, data.events) : undefined;
  const unchanged = simulated && "next" in simulated ? simulated.next === data : false;

  async function save() {
    if (!simulated || !("next" in simulated) || !simulated.next) return;
    setBusy(true);
    setError("");
    try {
      await onSave(
        simulated.next,
        `Horário de ${first} salvo a partir de ${fmt(from)}. Semanas publicadas não mudam.`,
      );
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`Horário de ${person.name}`}
      subtitle="Vale toda semana, a partir da segunda que você escolher. Folgas seguem a escala."
      onClose={onClose}
      wide
    >
      <div className="routine-dialog">
        <Field label="A partir de">
          <select value={from} onChange={(event) => selectFrom(event.target.value)}>
            {mondays.map((date, index) => (
              <option key={date} value={date}>
                {index === 0 ? "Próxima semana" : "Semana"} de{" "}
                {fmt(date, { day: "2-digit", month: "2-digit", year: "numeric" })}
              </option>
            ))}
          </select>
        </Field>

        <fieldset className="routine-block">
          <legend>Turno</legend>
          <div className="choice-chips" role="radiogroup" aria-label={`Turno de ${first}`}>
            <label className={choice === "unit" ? "selected" : ""}>
              <input
                type="radio"
                name="routine-shift"
                checked={choice === "unit"}
                onChange={() => setChoice("unit")}
              />
              Horário da unidade <small>{shiftLabel(unit)}</small>
            </label>
            {presets.map((preset) => (
              <label
                key={preset.key}
                className={choice === `preset:${preset.key}` ? "selected" : ""}
              >
                <input
                  type="radio"
                  name="routine-shift"
                  checked={choice === `preset:${preset.key}`}
                  onChange={() => setChoice(`preset:${preset.key}`)}
                />
                {preset.label} <small>{shiftLabel(preset.shift)}</small>
              </label>
            ))}
            <label className={choice === "custom" ? "selected" : ""}>
              <input
                type="radio"
                name="routine-shift"
                checked={choice === "custom"}
                onChange={() => setChoice("custom")}
              />
              Outro horário
            </label>
          </div>
          {choice === "custom" && (
            <div className="routine-times">
              <Field label="Entrada">
                <input
                  type="time"
                  value={custom.start}
                  onChange={(event) => setCustom({ ...custom, start: event.target.value })}
                />
              </Field>
              <Field label="Saída" hint="Antes da entrada: termina no dia seguinte.">
                <input
                  type="time"
                  value={custom.end}
                  onChange={(event) => setCustom({ ...custom, end: event.target.value })}
                />
              </Field>
              <Field label="Intervalo (min)">
                <input
                  type="number"
                  min={0}
                  max={240}
                  step={5}
                  value={custom.breakMinutes}
                  onChange={(event) =>
                    setCustom({ ...custom, breakMinutes: Number(event.target.value) })
                  }
                />
              </Field>
            </div>
          )}
          {shiftError && <Notice tone="red">{shiftError}</Notice>}
        </fieldset>

        <fieldset className="routine-block">
          <legend>Almoço</legend>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={lunchOn}
              onChange={(event) => setLunchOn(event.target.checked)}
            />{" "}
            {first} almoça sempre no mesmo horário
          </label>
          {lunchOn && (
            <div className="routine-times">
              <Field label="Começa às">
                <input
                  type="time"
                  value={lunch.start}
                  onChange={(event) => setLunch({ ...lunch, start: event.target.value })}
                />
              </Field>
              <div className="field">
                <span>Duração</span>
                <div className="hours-presets" role="group" aria-label="Duração do almoço">
                  {LUNCH_CHOICES.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`button secondary small ${lunch.minutes === value ? "selected" : ""}`}
                      aria-pressed={lunch.minutes === value}
                      onClick={() => setLunch({ ...lunch, minutes: value })}
                    >
                      {value < 60 ? `${value} min` : hours(value)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {lunchError && <Notice tone="red">{lunchError}</Notice>}
          {lunchOn &&
            !lunchError &&
            lunch.minutes < 60 &&
            shiftDuration(base) - lunch.minutes > 6 * 60 && (
              <Notice>
                Jornada acima de 6 h: a CLT pede intervalo de 1 a 2 h (art. 71).
                Menos que 1 h, só com acordo ou convenção coletiva.
              </Notice>
            )}
        </fieldset>

        <fieldset className="routine-block">
          <legend>Hora extra combinada</legend>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={overOn}
              onChange={(event) => setOverOn(event.target.checked)}
            />{" "}
            {first} costuma ficar além do horário
          </label>
          {overOn && (
            <>
              <div className="field">
                <span>Quanto tempo por dia</span>
                <div className="hours-presets" role="group" aria-label="Tempo de hora extra por dia">
                  {OVERTIME_CHOICES.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`button secondary small ${over.minutes === value ? "selected" : ""}`}
                      aria-pressed={over.minutes === value}
                      onClick={() => setOver({ ...over, minutes: value })}
                    >
                      {value < 60 ? `${value} min` : hours(value)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span>Em quais dias</span>
                <div className="day-chips" role="group" aria-label="Dias com hora extra">
                  {shortDays.map((label, day) => {
                    const on = over.weekdays.includes(day);
                    return (
                      <button
                        key={label}
                        type="button"
                        className={`button secondary small ${on ? "selected" : ""}`}
                        aria-pressed={on}
                        onClick={() =>
                          setOver({
                            ...over,
                            weekdays: on
                              ? over.weekdays.filter((item) => item !== day)
                              : [...over.weekdays, day].sort((a, b) => a - b),
                          })
                        }
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="choice-chips" role="radiogroup" aria-label="Quando acontece a hora extra">
                {(
                  [
                    ["end", "Depois da saída"],
                    ["start", "Antes da entrada"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className={over.at === value ? "selected" : ""}>
                    <input
                      type="radio"
                      name="routine-overtime-at"
                      checked={over.at === value}
                      onChange={() => setOver({ ...over, at: value })}
                    />
                    {label}
                  </label>
                ))}
              </div>
              <p className="footnote">
                Paga com pelo menos 50% a mais (CLT, art. 59). Se acontece toda
                semana, entra em férias, 13º e FGTS (TST, Súmula 172).
              </p>
            </>
          )}
          {overError && <Notice tone="red">{overError}</Notice>}
        </fieldset>

        {simulated && "error" in simulated && simulated.error && (
          <Notice tone="red">{simulated.error}</Notice>
        )}
        {week && (
          <section className="routine-preview" aria-label="Como fica a semana">
            <h3>
              Semana de {fmt(from)}: {hours(minutes)}
              {overtime && overtime.overtimeMinutes > 0
                ? ` · ${hours(overtime.overtimeMinutes)} de hora extra`
                : ""}
            </h3>
            <ul>
              {days.map((day) => {
                const shift = shiftOfPerson(day, employeeId);
                const lunchText = breakLabel(shift);
                return (
                  <li key={day.date}>
                    <strong>{shortDays[day.weekday]}</strong>{" "}
                    {shiftLabel(shift)}
                    {lunchText
                      ? ` · ${lunchText}`
                      : shift.breakMinutes
                        ? ` · intervalo de ${shift.breakMinutes} min`
                        : ""}
                    {shift.overtimeMinutes
                      ? ` · ${hours(shift.overtimeMinutes)} extra`
                      : ""}
                    <small> ({hours(liquidMinutes(shift))})</small>
                  </li>
                );
              })}
            </ul>
            {legal && limit && legal.overMinutes > 0 && (
              <Notice>
                Assim, {first} passa de {limit.weeklyHours} h de jornada normal na
                semana ({hours(legal.regularMinutes)}). Pela EC 141/2026, o limite
                nesta semana é de {limit.weeklyHours} h.
              </Notice>
            )}
          </section>
        )}
        {error && <Notice tone="red">{error}</Notice>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="button primary"
            disabled={busy || !week || unchanged}
            onClick={save}
          >
            Salvar horário de {first}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
