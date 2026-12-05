import { useState } from "react";
import { Clock3, Moon, SlidersHorizontal } from "lucide-react";
import { endsNextDay, liquidMinutes } from "../domain/hours";
import type { Shift } from "../domain/types";
import { hours } from "./format";
import { DAY_NAMES, SHORT_DAYS } from "../domain/dates";
import { canUseQuickMode, sameMinimum, type DaySchedule } from "./schedule";
import NumberInput from "./NumberInput";

export type { DaySchedule } from "./schedule";

function netLabel(shift: Shift): string {
  try {
    return `${hours(liquidMinutes(shift))} líquidas`;
  } catch {
    return "Confira o horário";
  }
}

interface RowProps {
  label: string;
  days: number[];
  value: DaySchedule;
  onChange: (value: DaySchedule) => void;
  showMinimums: boolean;
  maxPeople: number;
  lockedClosed?: boolean;
  lockedReason?: string;
  openLocked?: boolean;
  /** Switches to per-day mode (used when the group's minimums differ). */
  onPerDay?: () => void;
}
function ScheduleRow({
  label,
  days,
  value,
  onChange,
  showMinimums,
  maxPeople,
  lockedClosed,
  lockedReason,
  openLocked,
  onPerDay,
}: RowProps) {
  const first = days[0];
  const open = !lockedClosed && value.openDays.includes(first);
  const shift = value.dayShifts[first];
  const update = (patch: Partial<Shift>) =>
    onChange({
      ...value,
      dayShifts: value.dayShifts.map((current, day) =>
        days.includes(day) ? { ...shift, ...patch } : current,
      ),
    });
  const toggle = (checked: boolean) => {
    const openDays = checked
      ? [...new Set([...value.openDays, ...days])].sort((a, b) => a - b)
      : value.openDays.filter((day) => !days.includes(day));
    const coverage = value.coverage?.map((minimum, day) =>
      days.includes(day) ? (checked ? Math.max(1, minimum) : 0) : minimum,
    );
    onChange({ ...value, openDays, ...(coverage ? { coverage } : {}) });
  };
  return (
    <div
      className={`schedule-row ${open ? "" : "closed"}`}
      role="group"
      aria-label={`Horário · ${label}`}
    >
      <div className="schedule-row-head">
        <label className="schedule-open">
          <input
            type="checkbox"
            checked={open}
            disabled={lockedClosed || openLocked}
            onChange={(event) => toggle(event.target.checked)}
          />
          <span>
            <strong>{label}</strong>
            <small>
              {lockedClosed ? lockedReason : open ? netLabel(shift) : "Fechado"}
            </small>
          </span>
        </label>
      </div>
      {open && (
        <div className="schedule-row-fields">
          <label className="field compact">
            <span>Entrada · {label}</span>
            <input
              type="time"
              required
              value={shift.start}
              onChange={(event) => update({ start: event.target.value })}
            />
          </label>
          <label className="field compact">
            <span>Saída · {label}</span>
            <input
              type="time"
              required
              value={shift.end}
              onChange={(event) => update({ end: event.target.value })}
            />
          </label>
          <label className="field compact">
            <span>Intervalo (min) · {label}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={240}
              value={Number.isNaN(shift.breakMinutes) ? "" : shift.breakMinutes}
              onChange={(event) =>
                update({
                  breakMinutes:
                    event.target.value === ""
                      ? NaN
                      : Number(event.target.value),
                })
              }
            />
          </label>
          {showMinimums &&
            value.coverage &&
            !sameMinimum(value.coverage, days) && (
              <div className="field compact minimum-summary">
                <span>Pessoas no mínimo · {label}</span>
                <p>
                  {days
                    .map((day) => `${SHORT_DAYS[day]} ${value.coverage![day]}`)
                    .join(" · ")}
                </p>
                {onPerDay && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={onPerDay}
                  >
                    Ajustar mínimo por dia
                  </button>
                )}
              </div>
            )}
          {showMinimums &&
            value.coverage &&
            sameMinimum(value.coverage, days) && (
              <label className="field compact">
                <span>Pessoas no mínimo · {label}</span>
                <NumberInput
                  min={1}
                  max={Math.max(1, maxPeople)}
                  value={value.coverage[first]}
                  onChange={(minimum) =>
                    onChange({
                      ...value,
                      coverage: value.coverage!.map((current, day) =>
                        days.includes(day) ? minimum : current,
                      ),
                    })
                  }
                />
              </label>
            )}
          {shift.start && shift.end && endsNextDay(shift) && (
            <p className="shift-overnight">
              <Moon size={13} /> Saída no dia seguinte · o turno pertence à data
              de entrada.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Opening days and hours. Quick mode keeps the first decision small
 * (Monday–Friday, Saturday, Sunday); per-day mode is one click away.
 */
export default function DayScheduleEditor({
  value,
  onChange,
  showMinimums = false,
  maxPeople = 30,
  sundayLocked = false,
  openLocked = false,
}: {
  value: DaySchedule;
  onChange: (value: DaySchedule) => void;
  showMinimums?: boolean;
  maxPeople?: number;
  /** Rotations 01/02 keep Sunday closed. */
  sundayLocked?: boolean;
  /** Rotations 01/02 open Monday to Saturday; only hours can change. */
  openLocked?: boolean;
}) {
  const [perDay, setPerDay] = useState(() => !canUseQuickMode(value));
  const openHours = value.openDays
    .filter((day) => !(sundayLocked && day === 6))
    .reduce((sum, day) => {
      try {
        return (
          sum +
          liquidMinutes(value.dayShifts[day]) +
          value.dayShifts[day].breakMinutes
        );
      } catch {
        return sum;
      }
    }, 0);
  const openCount = value.openDays.filter(
    (day) => !(sundayLocked && day === 6),
  ).length;
  return (
    <section
      className="schedule-editor"
      aria-label="Dias e horários de funcionamento"
    >
      <div className="schedule-editor-head">
        <div>
          <h3>
            <Clock3 size={17} /> Quando a empresa funciona?
          </h3>
          <p>
            {openCount} {openCount === 1 ? "dia aberto" : "dias abertos"} por
            semana · {hours(openHours)} de portas abertas
          </p>
        </div>
        <button
          type="button"
          className="button secondary small"
          aria-pressed={perDay}
          disabled={perDay && !canUseQuickMode(value)}
          title={
            perDay && !canUseQuickMode(value)
              ? "Os dias úteis têm horários diferentes"
              : undefined
          }
          onClick={() => setPerDay(!perDay)}
        >
          <SlidersHorizontal size={15} />
          {perDay
            ? "Voltar ao modo rápido"
            : "Personalizar horário por dia da semana"}
        </button>
      </div>
      {perDay ? (
        DAY_NAMES.map((name, day) => (
          <ScheduleRow
            key={name}
            label={name}
            days={[day]}
            value={value}
            onChange={onChange}
            showMinimums={showMinimums}
            maxPeople={maxPeople}
            lockedClosed={sundayLocked && day === 6}
            lockedReason="Fechado nos rodízios 01 e 02"
            openLocked={openLocked}
          />
        ))
      ) : (
        <>
          <ScheduleRow
            label="Segunda a sexta"
            openLocked={openLocked}
            days={[0, 1, 2, 3, 4]}
            value={value}
            onChange={onChange}
            showMinimums={showMinimums}
            maxPeople={maxPeople}
            onPerDay={() => setPerDay(true)}
          />
          <ScheduleRow
            label="Sábado"
            openLocked={openLocked}
            days={[5]}
            value={value}
            onChange={onChange}
            showMinimums={showMinimums}
            maxPeople={maxPeople}
          />
          <ScheduleRow
            label="Domingo"
            days={[6]}
            value={value}
            onChange={onChange}
            showMinimums={showMinimums}
            maxPeople={maxPeople}
            lockedClosed={sundayLocked}
            lockedReason="Fechado nos rodízios 01 e 02"
          />
        </>
      )}
      <p className="footnote">
        Saída antes da entrada significa dia seguinte. Cada pessoa trabalha nos
        dias abertos conforme o regime e as folgas que você escolher.
      </p>
    </section>
  );
}
