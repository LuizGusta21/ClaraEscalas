import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CalendarX2,
  ChartGantt,
  Check,
  Clock3,
  Coffee,
  Hourglass,
  LockKeyhole,
  PhoneCall,
  Undo2,
  UserRoundX,
} from "lucide-react";
import type { AbsenceInput, AppData, Shift, SwapInput } from "../domain/types";
import {
  getWeek,
  latestPublication,
  sameShift,
  shiftOfPerson,
} from "../domain/engine";
import {
  dayWindow,
  hasTurns,
  isCoverageIssue,
  missingPeople,
  turnGroups,
  turnOfPerson,
} from "../domain/dayTurns";
import { startRevision } from "../domain/mutations";
import {
  applyDayOff,
  applyExtraDuties,
  applyShiftChange,
  previewDayOff,
  previewExtraDuties,
  previewShiftChange,
  type DayChangePreview,
} from "../domain/adjustments";
import { suggestOvertimeCover, type CoverSuggestion } from "../domain/capacity";
import {
  costSettings,
  formatMoney,
  overtimeCost,
  weekOvertime,
} from "../domain/overtime";
import {
  breakOffset,
  liquidMinutes,
  shiftDuration,
  shiftLabel,
} from "../domain/hours";
import { modelForWeek, nextRestChange, restDays } from "../domain/rotation";
import { rhythmLabel } from "../domain/restPlan";
import { addDays, weeksBetween } from "../domain/dates";
import { Avatar, Dialog, Field, Notice } from "../components/ui";
import {
  firstName,
  fmt,
  hours,
  restingOnly,
  shortDays,
} from "../components/format";

type Step = "menu" | "shift" | "extra" | "dayoff" | "hours" | "preview";

export interface QuickEditTarget {
  monday: string;
  date: string;
  employeeId?: string;
}

/** Before → after table shared by one-off hours and extra-duty previews. */
export function ChangeSummary({
  preview,
  data,
}: {
  preview: DayChangePreview;
  data: AppData;
}) {
  const costs = costSettings(data.settings);
  const dayIndexes = [
    ...new Set(
      (
        preview.extraInputs?.map((input) => input.date) ??
        (preview.dayOffInput
          ? [
              preview.dayOffInput.date,
              ...(preview.dayOffInput.compensateDate
                ? [preview.dayOffInput.compensateDate]
                : []),
            ]
          : [preview.shiftInput!.date])
      ).map((date) => preview.after.days.findIndex((day) => day.date === date)),
    ),
  ];
  const before = weekOvertime(preview.before, data.settings, data.events);
  const after = weekOvertime(
    preview.after,
    data.settings,
    preview.afterEvents ?? data.events,
  );
  return (
    <div className="before-after" aria-label="Antes e depois">
      <div className="before-after-days">
        {dayIndexes.map((index) => {
          const old = preview.before.days[index];
          const next = preview.after.days[index];
          return (
            <p key={index}>
              <strong>
                {next.label}, {fmt(next.date)}
              </strong>
              <span>
                {old.working.length} → <b>{next.working.length}</b> em serviço ·
                mínimo {next.minimum}
              </span>
            </p>
          );
        })}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">Pessoa</th>
            <th scope="col">Antes</th>
            <th scope="col">Depois</th>
            <th scope="col">Horas na semana</th>
            <th scope="col">Hora extra</th>
          </tr>
        </thead>
        <tbody>
          {preview.people.map((person) => {
            const delta =
              (after[person.employeeId]?.overtimeMinutes ?? 0) -
              (before[person.employeeId]?.overtimeMinutes ?? 0);
            const extraCost =
              delta > 0
                ? overtimeCost(
                    after[person.employeeId].normalOvertimeMinutes -
                      (before[person.employeeId]?.normalOvertimeMinutes ?? 0),
                    after[person.employeeId].premiumOvertimeMinutes -
                      (before[person.employeeId]?.premiumOvertimeMinutes ?? 0),
                    costs,
                    person.employeeId,
                  )
                : null;
            return (
              <tr key={person.employeeId}>
                <th scope="row">{person.name}</th>
                <td>{person.before}</td>
                <td>
                  <b>{person.after}</b>
                </td>
                <td>
                  {hours(person.beforeMinutes)} →{" "}
                  <b>{hours(person.afterMinutes)}</b>
                </td>
                <td>
                  {hours(person.beforeOvertime)} →{" "}
                  <b>{hours(person.afterOvertime)}</b>
                  {extraCost !== null && (
                    <small> ≈ {formatMoney(extraCost)} a mais</small>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Drops inherited routine fields (lunch position, agreed overtime) that no longer fit the edited hours. */
function sanitizeShiftForEdit(shift: Shift): Shift {
  try {
    const net = liquidMinutes(shift);
    const duration = shiftDuration(shift);
    const next: Shift = { ...shift };
    if (next.breakStart !== undefined) {
      const offset = breakOffset(next);
      if (
        next.breakMinutes <= 0 ||
        offset === undefined ||
        offset <= 0 ||
        offset + next.breakMinutes >= duration
      )
        delete next.breakStart;
    }
    if (next.overtimeMinutes !== undefined && next.overtimeMinutes >= net) {
      delete next.overtimeMinutes;
      delete next.overtimeAt;
    }
    return next;
  } catch {
    return shift;
  }
}

/**
 * Direct edit from the week or the agenda: one target (a day or a person on a
 * day), a few everyday actions, and always a before → after preview.
 */
export default function QuickEditDialog({
  data,
  target,
  onClose,
  onSave,
  onSwap,
  onAbsence,
  onSelectPerson,
  onUndo,
  onRoutine,
  onDayMap,
}: {
  data: AppData;
  target: QuickEditTarget;
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
  onSwap: (input: SwapInput) => void;
  onAbsence: (
    input: Pick<AbsenceInput, "employeeId" | "start" | "end">,
  ) => void;
  onSelectPerson?: (employeeId: string) => void;
  /** Undo one adjustment of this person or day (preview and confirmation). */
  onUndo?: (eventId: string) => void;
  /** Opens the person's usual hours: shift, lunch and agreed overtime (2.12). */
  onRoutine?: (employeeId: string) => void;
  /** Opens the day hour by hour (2.12). */
  onDayMap?: () => void;
}) {
  const week = useMemo(
    () => getWeek(data, target.monday),
    [data, target.monday],
  );
  const day = week.days.find((entry) => entry.date === target.date)!;
  const person = target.employeeId
    ? week.employees.find((employee) => employee.id === target.employeeId)
    : undefined;
  const published =
    Boolean(latestPublication(data, target.monday)) &&
    !data.revisions.includes(target.monday);
  const [step, setStep] = useState<Step>("menu");
  const currentShift: Shift = person
    ? shiftOfPerson(day, person.id)
    : day.shift;
  const [shift, setShift] = useState<Shift>({ ...currentShift });
  const [called, setCalled] = useState<string[]>(
    person && restingOnly(day).includes(person.id) ? [person.id] : [],
  );
  const [callTurn, setCallTurn] = useState<number | undefined>(undefined);
  const [preview, setPreview] = useState<DayChangePreview | null>(null);
  const [coverId, setCoverId] = useState("");
  const [compensateDate, setCompensateDate] = useState("");
  const [acknowledge, setAcknowledge] = useState(false);
  const [override, setOverride] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const status = !person
    ? null
    : day.closed
      ? "Unidade fechada"
      : day.unavailable.includes(person.id)
        ? "Ausente neste dia"
        : day.working.includes(person.id)
          ? `Trabalha ${shiftLabel(shiftOfPerson(day, person.id))}${day.extra?.includes(person.id) ? " · chamada extra" : ""}`
          : day.dayOff?.includes(person.id)
            ? "Folga avulsa neste dia"
            : "Folga neste dia";
  const missing = missingPeople(day);
  const deficit = missing > 0;
  const divided = hasTurns(day);
  const ownTurn = person ? turnOfPerson(day, person.id) : undefined;
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function showShiftPreview() {
    try {
      setPreview(
        previewShiftChange(data, {
          date: target.date,
          ...(person ? { employeeId: person.id } : {}),
          shift: sanitizeShiftForEdit(shift),
        }),
      );
      setStep("preview");
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function showExtraPreview(ids: string[], calls?: CoverSuggestion[]) {
    try {
      setPreview(
        previewExtraDuties(
          data,
          calls ??
            ids.map((employeeId) => ({
              date: target.date,
              employeeId,
              ...(callTurn !== undefined ? { turn: callTurn } : {}),
            })),
        ),
      );
      setAcknowledge(false);
      setOverride("");
      setStep("preview");
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function showDayOffPreview() {
    try {
      setPreview(
        previewDayOff(data, {
          date: target.date,
          employeeId: person!.id,
          ...(coverId ? { coverId } : {}),
          ...(compensateDate ? { compensateDate } : {}),
        }),
      );
      setAcknowledge(false);
      setOverride("");
      setStep("preview");
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function coverWholeWeek() {
    const plan = suggestOvertimeCover(data, target.monday);
    if (plan.blocked) return setError(plan.blocked);
    if (!plan.suggestions.length)
      return setError(
        "Ninguém de folga pode cobrir sem ficar sete dias seguidos ou com descanso menor que 11h. Considere trocar folgas, autorizar a operação reduzida ou contratar.",
      );
    try {
      setPreview(previewExtraDuties(data, plan.suggestions));
      setAcknowledge(false);
      setOverride("");
      setStep("preview");
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function coverWithOvertime() {
    const plan = suggestOvertimeCover(data, target.monday);
    if (plan.blocked) return setError(plan.blocked);
    const calls = plan.suggestions.filter(
      (suggestion) => suggestion.date === target.date,
    );
    const ids = calls.map((suggestion) => suggestion.employeeId);
    if (!ids.length)
      return setError(
        "Ninguém de folga pode cobrir sem ficar sete dias seguidos ou com descanso menor que 11h. Considere trocar folgas, autorizar a operação reduzida ou contratar.",
      );
    setCalled(ids);
    showExtraPreview(ids, calls);
  }
  // A call or a day off changes who works, so remaining gaps of the week need a
  // fresh decision.
  const needsOverride =
    preview !== null &&
    preview.kind !== "shift" &&
    preview.after.issues.some(
      (issue) => isCoverageIssue(issue) && !issue.authorized,
    );
  const title = person
    ? `${person.name} · ${day.label.toLowerCase()}, ${fmt(day.date)}`
    : `${day.label}, ${fmt(day.date)}`;
  const personWeek = person
    ? weekOvertime(week, data.settings, data.events)[person.id]
    : undefined;
  // Adjustments on this person and date that can be undone on their own.
  const undoable = data.events.flatMap((event) => {
    if (event.kind === "reversal" || event.reversedBy) return [];
    if (
      event.kind === "absence" &&
      person &&
      event.employeeId === person.id &&
      event.start <= target.date &&
      target.date <= event.end
    ) {
      const what =
        event.category === "Férias"
          ? "as férias"
          : event.category === "Afastamento"
            ? "o afastamento"
            : event.category === "Falta"
              ? "a falta"
              : "a ausência";
      return [
        {
          id: event.id,
          title: `Desfazer ${what}`,
          detail:
            event.start === event.end
              ? `${firstName(person.name)} volta à escala em ${fmt(event.start)}.`
              : `${firstName(person.name)} volta à escala de ${fmt(event.start)} a ${fmt(event.end)}.`,
        },
      ];
    }
    if (
      event.kind === "dayoff" &&
      person &&
      ((event.date === target.date &&
        (event.employeeId === person.id || event.coverId === person.id)) ||
        (event.compensateDate === target.date &&
          event.employeeId === person.id))
    )
      return [
        {
          id: event.id,
          title: "Cancelar a folga avulsa",
          detail: `Folga de ${fmt(event.date)}${event.coverId ? ", a cobertura" : ""}${event.compensateDate ? " e a compensação" : ""} são desfeitas juntas.`,
        },
      ];
    if (
      event.kind === "extra" &&
      person &&
      event.employeeId === person.id &&
      event.date === target.date
    )
      return [
        {
          id: event.id,
          title: "Cancelar a chamada extra",
          detail: `${firstName(person.name)} volta a folgar em ${fmt(event.date)}.`,
        },
      ];
    if (
      event.kind === "shift" &&
      event.date === target.date &&
      (person ? event.employeeId === person.id : !event.employeeId)
    )
      return [
        {
          id: event.id,
          title: "Voltar ao horário normal",
          detail: `Desfaz o horário especial de ${fmt(event.date)}.`,
        },
      ];
    return [];
  });
  const version = modelForWeek(data, target.monday);
  const next = person
    ? nextRestChange(
        version,
        version.startingPositions[person.id],
        weeksBetween(version.anchorMonday, target.monday),
      )
    : null;
  return (
    <Dialog
      title={title}
      subtitle={
        person
          ? (status ?? undefined)
          : day.closed
            ? "Unidade fechada"
            : `${dayWindow(day)} · ${day.working.length} em serviço · mínimo ${day.minimum}`
      }
      onClose={onClose}
      wide={step === "preview" || step === "hours"}
    >
      {published && (
        <div className="quick-protected">
          <LockKeyhole size={18} />
          <p>
            Esta semana já foi enviada à equipe. Para mudar, abra uma revisão: a
            versão enviada continua guardada.
          </p>
          <button
            type="button"
            className="button primary small"
            disabled={busy}
            onClick={() =>
              run(() =>
                onSave(
                  startRevision(data, target.monday),
                  "Revisão aberta. A versão enviada continua guardada.",
                ),
              )
            }
          >
            Abrir revisão e continuar
          </button>
        </div>
      )}
      {step === "menu" && (
        <>
          {person && personWeek && (
            <p className="quick-person-line">
              <Avatar employee={person} small /> {hours(personWeek.minutes)} na
              semana
              {personWeek.weeklyLimitMinutes !== undefined &&
                ` · limite ${hours(personWeek.weeklyLimitMinutes)}`}
              {personWeek.overtimeMinutes > 0 &&
                ` · ${hours(personWeek.overtimeMinutes)} de hora extra`}
            </p>
          )}
          <div
            className="quick-actions"
            aria-label="O que você quer fazer?"
            role="group"
          >
            {person && !day.closed && !day.unavailable.includes(person.id) && (
              <button
                type="button"
                disabled={published}
                onClick={() =>
                  onSwap({
                    monday: target.monday,
                    employeeA: person.id,
                    employeeB: "",
                  })
                }
              >
                <ArrowLeftRight size={20} />
                <span>
                  <strong>Trocar folga</strong>
                  <small>Com outra pessoa desta semana, com prévia.</small>
                </span>
              </button>
            )}
            {person && day.working.includes(person.id) && (
              <>
                <button
                  type="button"
                  disabled={published}
                  onClick={() =>
                    onAbsence({
                      employeeId: person.id,
                      start: target.date,
                      end: target.date,
                    })
                  }
                >
                  <UserRoundX size={20} />
                  <span>
                    <strong>Marcar falta ou férias</strong>
                    <small>Mostra quem cobre e o que fica descoberto.</small>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={published}
                  onClick={() => setStep("shift")}
                >
                  <Clock3 size={20} />
                  <span>
                    <strong>
                      Mudar horário só de {firstName(person.name)} neste dia
                    </strong>
                    <small>Entrada, saída e intervalo de hoje.</small>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={published}
                  onClick={() => setStep("dayoff")}
                >
                  <Coffee size={20} />
                  <span>
                    <strong>Dar folga neste dia</strong>
                    <small>Com quem cobre e quando compensar, se quiser.</small>
                  </span>
                </button>
              </>
            )}
            {person &&
              restingOnly(day).includes(person.id) &&
              !day.dayOff?.includes(person.id) &&
              !day.closed && (
              <button
                type="button"
                disabled={published}
                onClick={() => showExtraPreview([person.id])}
              >
                <PhoneCall size={20} />
                <span>
                  <strong>Chamar para trabalhar neste dia</strong>
                  <small>
                    Conta como hora extra planejada. Veja o impacto antes.
                  </small>
                </span>
              </button>
            )}
            {person && (
              <button type="button" onClick={() => setStep("hours")}>
                <Hourglass size={20} />
                <span>
                  <strong>Ver horas da semana</strong>
                  <small>Horas, limite, hora extra e próximas folgas.</small>
                </span>
              </button>
            )}
            {person && onRoutine && (
              <button type="button" onClick={() => onRoutine(person.id)}>
                <CalendarClock size={20} />
                <span>
                  <strong>Horário fixo de {firstName(person.name)}</strong>
                  <small>
                    Turno, almoço e hora extra combinada, toda semana.
                  </small>
                </span>
              </button>
            )}
            {!person && !day.closed && (
              <>
                <button
                  type="button"
                  disabled={published}
                  onClick={() => setStep("shift")}
                >
                  <Clock3 size={20} />
                  <span>
                    <strong>Mudar horário deste dia</strong>
                    <small>
                      {divided
                        ? `Um horário só para todos em ${fmt(day.date)}, no lugar dos turnos.`
                        : `Vale para quem trabalha em ${fmt(day.date)}.`}
                    </small>
                  </span>
                </button>
                {deficit && (
                  <button
                    type="button"
                    disabled={published || busy}
                    onClick={coverWithOvertime}
                  >
                    <PhoneCall size={20} />
                    <span>
                      <strong>Cobrir com hora extra</strong>
                      <small>
                        {missing === 1 ? "Falta 1" : `Faltam ${missing}`}. A
                        Clara sugere quem está de folga e pode vir.
                      </small>
                    </span>
                  </button>
                )}
                {week.days.filter((entry) => missingPeople(entry) > 0).length >
                  1 && (
                  <button
                    type="button"
                    disabled={published || busy}
                    onClick={coverWholeWeek}
                  >
                    <PhoneCall size={20} />
                    <span>
                      <strong>Cobrir todos os dias com falta</strong>
                      <small>
                        Uma sugestão para a semana inteira, com antes e depois.
                      </small>
                    </span>
                  </button>
                )}
                {restingOnly(day).some((id) => !day.dayOff?.includes(id)) && (
                  <button
                    type="button"
                    disabled={published}
                    onClick={() => setStep("extra")}
                  >
                    <CalendarX2 size={20} />
                    <span>
                      <strong>Chamar alguém de folga</strong>
                      <small>Escolha quem vem trabalhar neste dia.</small>
                    </span>
                  </button>
                )}
                {onDayMap && (
                  <button type="button" onClick={onDayMap}>
                    <ChartGantt size={20} />
                    <span>
                      <strong>Ver o dia hora a hora</strong>
                      <small>
                        Quem trabalha, quem está no almoço e onde falta gente.
                      </small>
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
          {onUndo && undoable.length > 0 && (
            <div
              className="quick-actions quick-undo"
              role="group"
              aria-label="Desfazer um ajuste"
            >
              {undoable.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  disabled={published}
                  onClick={() => onUndo(item.id)}
                >
                  <Undo2 size={20} />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.detail} Com prévia antes de confirmar.</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          {!person && (
            <div className="quick-people">
              {turnGroups(day).map((turn, index) => (
                <div key={turn.label}>
                  <span
                    className={`micro-label ${divided ? `quick-turn turn-${index}` : ""}`}
                  >
                    {divided ? (
                      <>
                        <i aria-hidden="true" />
                        {turn.label} · {shiftLabel(turn.shift)}
                      </>
                    ) : (
                      "QUEM TRABALHA"
                    )}
                  </span>
                  {turn.people.length ? (
                    turn.people.map((id) => {
                      const employee = week.employees.find((e) => e.id === id)!;
                      const own = day.personShifts?.[id];
                      return (
                        <button
                          type="button"
                          key={id}
                          className="person person-button"
                          onClick={() => onSelectPerson?.(id)}
                        >
                          <Avatar employee={employee} small />
                          {employee.name}
                          {own && !sameShift(own, turn.shift) && (
                            <small> {shiftLabel(own)}</small>
                          )}
                        </button>
                      );
                    })
                  ) : (
                    <span className="no-rest">Ninguém</span>
                  )}
                </div>
              ))}
              <div>
                <span className="micro-label">QUEM FOLGA</span>
                {restingOnly(day).length ? (
                  restingOnly(day).map((id) => {
                    const employee = week.employees.find((e) => e.id === id)!;
                    return (
                      <button
                        type="button"
                        key={id}
                        className="person rest-person person-button"
                        onClick={() => onSelectPerson?.(id)}
                      >
                        <Avatar employee={employee} small />
                        {employee.name}
                      </button>
                    );
                  })
                ) : (
                  <span className="no-rest">Ninguém</span>
                )}
              </div>
              {day.unavailable.length > 0 && (
                <div>
                  <span className="micro-label">AUSENTES</span>
                  {day.unavailable.map((id) => {
                    const employee = week.employees.find((e) => e.id === id)!;
                    return (
                      <button
                        type="button"
                        key={id}
                        className="person rest-person person-button"
                        onClick={() => onSelectPerson?.(id)}
                      >
                        <Avatar employee={employee} small />
                        {employee.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
      {step === "shift" && (
        <>
          {!person && divided ? (
            <p>
              Neste dia a equipe se divide em{" "}
              {turnGroups(day)
                .map((turn) => `${turn.label} (${shiftLabel(turn.shift)})`)
                .join(" e ")}
              . O horário abaixo vale para todos, no lugar dos turnos, e só em{" "}
              {fmt(day.date)}. Para mudar sempre, use Montar escala.
            </p>
          ) : (
            <p>
              Horário atual: <strong>{shiftLabel(currentShift)}</strong>,
              intervalo de {currentShift.breakMinutes} min. A mudança vale só
              para {fmt(day.date)}; para mudar sempre, use{" "}
              {person ? "Horário fixo desta pessoa" : "Montar escala"}.
            </p>
          )}
          <div className="form-grid three">
            <Field label="Nova entrada">
              <input
                type="time"
                value={shift.start}
                onChange={(event) =>
                  setShift({ ...shift, start: event.target.value })
                }
              />
            </Field>
            <Field label="Nova saída">
              <input
                type="time"
                value={shift.end}
                onChange={(event) =>
                  setShift({ ...shift, end: event.target.value })
                }
              />
            </Field>
            <Field label="Intervalo (min)">
              <input
                type="number"
                min={0}
                max={240}
                value={
                  Number.isNaN(shift.breakMinutes) ? "" : shift.breakMinutes
                }
                onChange={(event) =>
                  setShift({
                    ...shift,
                    breakMinutes:
                      event.target.value === ""
                        ? NaN
                        : Number(event.target.value),
                  })
                }
              />
            </Field>
          </div>
          {(() => {
            try {
              return (
                <p className="footnote">
                  {hours(liquidMinutes(shift))} líquidas
                  {shift.end < shift.start ? " · saída no dia seguinte" : ""}.
                </p>
              );
            } catch {
              return null;
            }
          })()}
        </>
      )}
      {step === "extra" && (
        <>
          {divided &&
            (() => {
              const versionTurns = modelForWeek(data, target.monday).turns;
              const activeTurns =
                versionTurns
                  ?.map((turn, index) => ({
                    index,
                    label: turn.label,
                    shift: turn.shifts[day.weekday],
                  }))
                  .filter(
                    (
                      entry,
                    ): entry is { index: number; label: string; shift: Shift } =>
                      entry.shift !== null,
                  ) ?? [];
              return activeTurns.length > 1 ? (
                <Field label="Turno da chamada">
                  <select
                    value={callTurn === undefined ? "" : String(callTurn)}
                    onChange={(event) =>
                      setCallTurn(
                        event.target.value === ""
                          ? undefined
                          : Number(event.target.value),
                      )
                    }
                  >
                    <option value="">Automático (turno com menos gente)</option>
                    {activeTurns.map((entry) => (
                      <option key={entry.index} value={entry.index}>
                        {entry.label} ({shiftLabel(entry.shift)})
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null;
            })()}
          <fieldset className="quick-pick">
            <legend>Quem vem trabalhar em {fmt(day.date)}?</legend>
            {restingOnly(day)
              .filter((id) => !day.dayOff?.includes(id))
              .map((id) => {
                const employee = week.employees.find((e) => e.id === id)!;
                return (
                  <label key={id} className="checkbox">
                    <input
                      type="checkbox"
                      checked={called.includes(id)}
                      onChange={(event) =>
                        setCalled(
                          event.target.checked
                            ? [...called, id]
                            : called.filter((value) => value !== id),
                        )
                      }
                    />{" "}
                    {employee.name}
                  </label>
                );
              })}
          </fieldset>
        </>
      )}
      {step === "dayoff" && person && (
        <div className="quick-dayoff">
          <Field
            label="Quem cobre"
            hint={
              ownTurn?.label
                ? `Na parte “${ownTurn.label}” ficariam ${ownTurn.people.length - (coverId ? 0 : 1)}; ela pede ${ownTurn.minimum}.`
                : `Neste dia ficariam ${day.working.length - (coverId ? 0 : 1)}; o mínimo é ${day.minimum}.`
            }
          >
            <select
              value={coverId}
              onChange={(event) => setCoverId(event.target.value)}
            >
              <option value="">Ninguém</option>
              {restingOnly(day)
                .filter((id) => !day.dayOff?.includes(id))
                .map((id) => (
                  <option key={id} value={id}>
                    {week.employees.find((e) => e.id === id)!.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            label="Compensar em"
            hint="Um dia de folga da própria pessoa nesta semana. Sem compensar, as horas da semana diminuem."
          >
            <select
              value={compensateDate}
              onChange={(event) => setCompensateDate(event.target.value)}
            >
              <option value="">Não compensar</option>
              {week.days
                .filter(
                  (entry) =>
                    !entry.closed &&
                    restingOnly(entry).includes(person.id) &&
                    !entry.dayOff?.includes(person.id),
                )
                .map((entry) => (
                  <option key={entry.date} value={entry.date}>
                    {entry.label}, {fmt(entry.date)}
                  </option>
                ))}
            </select>
          </Field>
        </div>
      )}
      {step === "hours" && person && personWeek && (
        <div className="quick-hours">
          <div className="quick-hours-facts">
            <div>
              <span>Na semana</span>
              <strong>{hours(personWeek.minutes)}</strong>
            </div>
            <div>
              <span>Limite</span>
              <strong>
                {personWeek.weeklyLimitMinutes !== undefined
                  ? hours(personWeek.weeklyLimitMinutes)
                  : "Não definido"}
              </strong>
            </div>
            <div className={personWeek.overtimeMinutes ? "warn" : ""}>
              <span>Hora extra prevista</span>
              <strong>{hours(personWeek.overtimeMinutes)}</strong>
            </div>
          </div>
          <ul className="quick-hours-days">
            {week.days.map((entry, index) => {
              const minutes = personWeek.days[index].minutes;
              return (
                <li key={entry.date}>
                  <span>
                    {shortDays[entry.weekday]} {fmt(entry.date)}
                  </span>
                  <span>
                    {entry.closed
                      ? "Fechado"
                      : entry.unavailable.includes(person.id)
                        ? "Ausente"
                        : minutes
                          ? `${shiftLabel(shiftOfPerson(entry, person.id))} · ${hours(minutes)}`
                          : "Folga"}
                  </span>
                  {personWeek.days[index].overtimeMinutes > 0 && (
                    <em>
                      +{hours(personWeek.days[index].overtimeMinutes)} extra
                    </em>
                  )}
                </li>
              );
            })}
          </ul>
          {week.restRhythm && (
            <p className="footnote">Ritmo: {rhythmLabel(week.restRhythm)}.</p>
          )}
          {next && (
            <p className="footnote">
              Próxima mudança de folga em {next.inWeeks}{" "}
              {next.inWeeks === 1 ? "semana" : "semanas"} (
              {fmt(addDays(target.monday, next.inWeeks * 7))}):{" "}
              {restDays(next.rest)
                .map((d) => shortDays[d])
                .join(" · ")}
              .
            </p>
          )}
        </div>
      )}
      {step === "preview" && preview && (
        <>
          <ChangeSummary preview={preview} data={data} />
          {preview.issues
            .filter(
              (issue) =>
                issue.severity === "error" ||
                preview.newWarnings.includes(issue),
            )
            .map((issue, index) => (
              <Notice
                key={`${issue.code}-${index}`}
                tone={issue.severity === "error" ? "red" : "amber"}
              >
                {issue.message}
              </Notice>
            ))}
          {preview.kind !== "shift" && preview.newWarnings.length > 0 && (
            <label className="checkbox important">
              <input
                type="checkbox"
                checked={acknowledge}
                onChange={(event) => setAcknowledge(event.target.checked)}
              />{" "}
              Entendo os alertas de descanso e horas{" "}
              {preview.kind === "dayoff" ? "desta folga" : "desta chamada"}.
            </label>
          )}
          {needsOverride && (
            <Field
              label="Justificativa para manter cobertura menor"
              hint={`Ainda falta gente em: ${preview.after.days
                .filter((entry) => !entry.closed && missingPeople(entry) > 0)
                .map(
                  (entry) =>
                    `${entry.label.split("-")[0].toLowerCase()} (${entry.working.length} de ${entry.minimum})`,
                )
                .join(", ")}. O déficit continua visível.`}
            >
              <textarea
                value={override}
                onChange={(event) => setOverride(event.target.value)}
              />
            </Field>
          )}
        </>
      )}
      {error && <Notice tone="red">{error}</Notice>}
      <div className="dialog-actions">
        <button
          type="button"
          className="button secondary"
          onClick={() =>
            step === "menu"
              ? onClose()
              : (setStep("menu"), setPreview(null), setError(""))
          }
        >
          {step === "menu" ? (
            "Fechar"
          ) : (
            <>
              <ArrowLeft size={16} /> Voltar
            </>
          )}
        </button>
        {step === "shift" && (
          <button
            type="button"
            className="button primary"
            disabled={published}
            onClick={showShiftPreview}
          >
            Ver como fica <ArrowRight size={16} />
          </button>
        )}
        {step === "extra" && (
          <button
            type="button"
            className="button primary"
            disabled={published || !called.length}
            onClick={() => showExtraPreview(called)}
          >
            Ver como fica <ArrowRight size={16} />
          </button>
        )}
        {step === "dayoff" && (
          <button
            type="button"
            className="button primary"
            disabled={published}
            onClick={showDayOffPreview}
          >
            Ver como fica <ArrowRight size={16} />
          </button>
        )}
        {step === "preview" && preview && (
          <button
            type="button"
            className="button primary"
            disabled={
              busy ||
              preview.blocked ||
              (preview.kind !== "shift" &&
                preview.newWarnings.length > 0 &&
                !acknowledge) ||
              Boolean(needsOverride && override.trim().length < 5)
            }
            onClick={() =>
              run(async () => {
                const saved =
                  preview.kind === "shift"
                    ? applyShiftChange(data, preview)
                    : (preview.kind === "dayoff"
                        ? applyDayOff
                        : applyExtraDuties)(data, preview, {
                        acknowledgeWarnings: acknowledge,
                        overrideReason: override,
                      });
                await onSave(
                  saved,
                  preview.kind === "shift"
                    ? "Horário ajustado com histórico. Gere a imagem para avisar a equipe."
                    : preview.kind === "dayoff"
                      ? "Folga registrada com histórico. Gere a imagem para avisar a equipe."
                      : "Chamada registrada. As horas extras aparecem na análise.",
                );
                onClose();
              })
            }
          >
            <Check size={16} /> Confirmar
          </button>
        )}
      </div>
    </Dialog>
  );
}
