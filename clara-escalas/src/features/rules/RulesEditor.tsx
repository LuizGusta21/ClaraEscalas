import KeepLoadPreview from "./KeepLoadPreview";
import type { RestAvoid } from "../../domain/restPlan";
import { liquidMinutes } from "../../domain/hours";
import { useMemo, useState } from "react";
import { Handshake } from "lucide-react";
import type { Employee, Model } from "../../domain/types";
import DayScheduleEditor from "../../components/DayScheduleEditor";
import RestPlanEditor, { RestPreview } from "../../components/RestPlanEditor";
import {
  isWeeklyModel,
  MODEL_LABELS,
  restAssignmentFor,
} from "../../domain/rotation";
import {
  planLongestRun,
  planRestMask,
  restOnOpenDays,
} from "../../domain/restPlan";
import { shortDays } from "../../components/format";
import { recommendRestChoice } from "../../components/restChoice";
import {
  keptCoverage,
  planForDraft,
  REGIME_OPTIONS,
  workDaysOfDraft,
  type RulesDraft,
} from "./rulesDraft";

export type { RulesDraft } from "./rulesDraft";

/**
 * Regime, opening hours, minimums and rest rhythm, edited together because
 * they depend on each other. Every change shows a few weeks of preview.
 */
export default function RulesEditor({
  draft,
  onChange,
  employees,
  positions,
  startMonday,
  anchorOffset = 0,
  allowModeChange = true,
  sundayRule = 3,
  onSundayRule,
  avoid,
}: {
  draft: RulesDraft;
  onChange: (draft: RulesDraft) => void;
  employees: Employee[];
  positions: Record<string, number>;
  startMonday: string;
  /** Weeks between the rotation anchor and the first previewed Monday. */
  anchorOffset?: number;
  allowModeChange?: boolean;
  /** Weeks within which each person needs a Sunday off (0: not followed). */
  sundayRule?: number;
  onSundayRule?: (weeks: number) => void;
  /** Unavailable and preferred days off by position, on the start Monday. */
  avoid?: (RestAvoid | undefined)[];
}) {
  const [regimeNote, setRegimeNote] = useState("");
  const weekly = isWeeklyModel(draft.mode);
  const workDays = workDaysOfDraft(draft);
  const rest = restOnOpenDays({ openDays: draft.schedule.openDays, workDays });
  const ordered = [...employees].sort(
    (a, b) => (positions[a.id] ?? 0) - (positions[b.id] ?? 0),
  );
  const preview = useMemo(() => {
    try {
      if (!weekly) {
        const version = {
          mode: draft.mode,
          startingPositions: positions,
        };
        return {
          restFor: (position: number, week: number) =>
            restAssignmentFor(version, position, week),
          error: "",
        };
      }
      const plan = planForDraft(draft, positions, avoid)!;
      return {
        restFor: (position: number, week: number) =>
          128 + planRestMask(plan, position, week),
        error: "",
        longestRun: planLongestRun(plan),
        kept: plan.turnSlots ? plan : null,
        shiftMinutes: draft.schedule.dayShifts.map((shift, day) =>
          draft.schedule.openDays.includes(day) ? liquidMinutes(shift) : 0,
        ),
      };
    } catch (cause) {
      return { restFor: null, error: (cause as Error).message };
    }
  }, [draft, positions, weekly, avoid]);
  const suggestion = useMemo(
    () =>
      weekly
        ? recommendRestChoice({
            openDays: draft.schedule.openDays,
            workDays,
            teamSize: employees.length,
            minimums: draft.schedule.coverage,
            sundayRule,
          })
        : null,
    [
      weekly,
      draft.schedule.openDays,
      draft.schedule.coverage,
      workDays,
      employees.length,
      sundayRule,
    ],
  );
  const setMode = (mode: Model) => {
    setRegimeNote("");
    const openDays = isWeeklyModel(mode)
      ? draft.schedule.openDays
      : [0, 1, 2, 3, 4, 5];
    // The manager's minimums stay: a regime that cannot meet them shows the
    // gap in the preview, the week and the coverage advice.
    onChange({
      ...draft,
      mode,
      schedule: {
        ...draft.schedule,
        openDays,
        coverage: keptCoverage(
          draft.schedule.coverage,
          draft.schedule.openDays,
          openDays,
          employees.length,
        ),
      },
    });
  };
  return (
    <div className="rules-editor">
      {allowModeChange && (
        <fieldset className="regime-picker">
          <legend>Quantos dias cada pessoa trabalha por semana?</legend>
          <div className="regime-options">
            {REGIME_OPTIONS.map((option) => (
              <label
                key={option.mode}
                className={`regime-option ${draft.mode === option.mode ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="regime"
                  aria-label={`${option.title} · ${MODEL_LABELS[option.mode]}`}
                  checked={draft.mode === option.mode}
                  onChange={() => setMode(option.mode)}
                />
                <strong>{option.title}</strong>
                <small>{option.text}</small>
              </label>
            ))}
          </div>
          {draft.mode === "CUSTOM" && (
            <label className="field compact">
              <span>Dias de trabalho por pessoa</span>
              <select
                value={draft.customWorkDays}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    customWorkDays: Number(event.target.value),
                  })
                }
              >
                {[1, 2, 3, 4, 5, 6].map((days) => (
                  <option key={days} value={days}>
                    {days} {days === 1 ? "dia" : "dias"} por semana
                  </option>
                ))}
              </select>
            </label>
          )}
        </fieldset>
      )}
      <DayScheduleEditor
        value={draft.schedule}
        onChange={(schedule) => {
          // Rotations 01/02 work Monday to Saturday only. Opening Sunday (or
          // changing the days) moves to a weekly regime with five work days.
          if (!weekly && schedule.openDays.join(",") !== "0,1,2,3,4,5") {
            const mode: Model =
              schedule.openDays.length >= 5 ? "5X2" : "CUSTOM";
            const next: RulesDraft = {
              ...draft,
              mode,
              customWorkDays:
                mode === "CUSTOM"
                  ? Math.max(1, schedule.openDays.length - 1)
                  : draft.customWorkDays,
              schedule: {
                ...schedule,
                coverage: keptCoverage(
                  draft.schedule.coverage,
                  draft.schedule.openDays,
                  schedule.openDays,
                  employees.length,
                ),
              },
            };
            setRegimeNote(
              schedule.openDays.includes(6)
                ? "Com o domingo aberto, o rodízio de segunda a sábado não se aplica. Passamos para 5×2, que mantém 5 dias de trabalho por pessoa. Nada muda antes da data de início escolhida."
                : "O rodízio de segunda a sábado vale só com os seis dias abertos. Escolhemos um regime semanal para os dias marcados.",
            );
            onChange(next);
            return;
          }
          // A day that opens starts from the usual minimum of the other days.
          onChange({
            ...draft,
            schedule: {
              ...schedule,
              coverage: keptCoverage(
                draft.schedule.coverage,
                draft.schedule.openDays,
                schedule.openDays,
                employees.length,
              ).map((value, day) =>
                draft.schedule.openDays.includes(day) &&
                schedule.openDays.includes(day)
                  ? (schedule.coverage?.[day] ?? value)
                  : value,
              ),
            },
          });
        }}
        showMinimums
        maxPeople={employees.length}
      />
      {regimeNote && weekly && (
        <p className="notice neutral regime-note" role="status">
          {regimeNote}
        </p>
      )}
      {weekly ? (
        <RestPlanEditor
          openDays={draft.schedule.openDays}
          workDays={workDays}
          teamSize={employees.length}
          value={draft.rest}
          minimums={draft.schedule.coverage}
          onChange={(value) => onChange({ ...draft, rest: value })}
          sundayRule={sundayRule}
          onSundayRule={onSundayRule}
          suggested={suggestion?.choice}
        />
      ) : (
        <p className="notice neutral">
          Nos rodízios 01 e 02, cada pessoa folga um dia útil e a folga passa
          para a próxima posição toda semana, com o domingo fechado. Para abrir
          aos domingos, marque o domingo acima: a escala passa para 5×2.
        </p>
      )}
      {weekly && draft.rest.rhythm !== "rotating" && rest > 0 && (
        <details className="agreements">
          <summary>
            <Handshake size={16} /> Folga fixa de cada pessoa (opcional)
          </summary>
          <p>
            Marque {rest} {rest === 1 ? "dia" : "dias"} de folga para quem tem
            um acordo, como “folga toda quinta”. Quem ficar sem marcação recebe
            uma folga equilibrada automaticamente. Não é preciso informar o
            motivo.
          </p>
          {Object.keys(draft.agreements).length > 0 && (
            <button
              type="button"
              className="button secondary small"
              onClick={() => onChange({ ...draft, agreements: {} })}
            >
              Redistribuir as folgas automaticamente
            </button>
          )}
          {ordered.map((employee) => {
            const days = draft.agreements[employee.id] ?? [];
            return (
              <div className="agreement-row" key={employee.id}>
                <span>{employee.name}</span>
                <div role="group" aria-label={`Folga fixa de ${employee.name}`}>
                  {draft.schedule.openDays
                    .filter(
                      (day) =>
                        draft.rest.rhythm !== "hybrid" ||
                        !draft.rest.weekendDays.includes(day),
                    )
                    .map((day) => (
                      <button
                        type="button"
                        key={day}
                        aria-pressed={days.includes(day)}
                        aria-label={`${employee.name} folga ${shortDays[day]}`}
                        className={days.includes(day) ? "selected" : ""}
                        onClick={() => {
                          const nextDays = days.includes(day)
                            ? days.filter((d) => d !== day)
                            : [...days, day].sort((a, b) => a - b).slice(-rest);
                          const agreements = { ...draft.agreements };
                          if (nextDays.length)
                            agreements[employee.id] = nextDays;
                          else delete agreements[employee.id];
                          onChange({ ...draft, agreements });
                        }}
                      >
                        {shortDays[day]}
                      </button>
                    ))}
                </div>
                {days.length > 0 && days.length !== rest && (
                  <small>Marque {rest} dias para valer.</small>
                )}
              </div>
            );
          })}
        </details>
      )}
      {"kept" in preview && preview.kept && (
        <KeepLoadPreview
          plan={preview.kept}
          names={ordered.map((employee) => employee.name)}
          avoid={avoid ?? []}
          shiftMinutes={preview.shiftMinutes!}
        />
      )}
      {preview.error ? (
        <p className="notice red" role="alert">
          {preview.error}
        </p>
      ) : (
        preview.restFor && (
          <div className="rules-preview">
            <h4>Folgas nas próximas 8 semanas</h4>
            {"longestRun" in preview && (preview.longestRun ?? 0) > 6 && (
              <p className="notice amber" role="status">
                Com este jeito de folgar, alguém trabalha {preview.longestRun}{" "}
                dias seguidos na virada da folga. Prefira folgas fixas, o
                revezamento de domingo ou mais pessoas.
              </p>
            )}
            <RestPreview
              names={ordered.map((employee) => employee.name)}
              weeks={8}
              startMonday={startMonday}
              restFor={(position, week) =>
                preview.restFor!(
                  positions[ordered[position].id],
                  week + anchorOffset,
                )
              }
              caption="Folgas de cada pessoa nas próximas semanas"
              closedDays={[0, 1, 2, 3, 4, 5, 6].filter((day) =>
                weekly ? !draft.schedule.openDays.includes(day) : day === 6,
              )}
            />
          </div>
        )
      )}
    </div>
  );
}
