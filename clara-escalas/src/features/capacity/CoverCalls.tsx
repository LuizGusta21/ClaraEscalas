import { useMemo, useState } from "react";
import type { AppData } from "../../domain/types";
import { hoursText } from "../../domain/coverageAdvisor";
import { applyCoverCalls, planCoverCalls } from "../../domain/coveragePlan";
import { formatMoney } from "../../domain/overtime";
import { fmt } from "../../components/format";
import "./coverage.css";

/**
 * Overtime calls that cover the short days of the next four weeks: who, how
 * many hours and how much, before anything is recorded. Shared by the advice
 * of the earlier schedules and by the capacity of the composed ones (2.15).
 */
export default function CoverCalls({
  data,
  start,
  onSave,
  onClose,
}: {
  data: AppData;
  /** First Monday of the plan. */
  start: string;
  onSave: (next: AppData, message: string) => Promise<void>;
  onClose: () => void;
}) {
  const plan = useMemo(() => planCoverCalls(data, start, 4), [data, start]);
  const [lawAware, setLawAware] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = plan.weeks.filter((week) => !week.skipped);
  const left = plan.weeks.filter((week) => week.skipped);
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onSave(
        applyCoverCalls(data, plan, { acknowledgeLaw: lawAware }),
        `${plan.calls} chamadas de hora extra planejadas. Confira na semana.`,
      );
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="cov-confirm"
      role="group"
      aria-label="Confirmar o plano de hora extra"
    >
      {plan.calls ? (
        <p>
          <strong>
            {plan.calls} {plan.calls === 1 ? "chamada" : "chamadas"} em dia de
            folga
          </strong>{" "}
          em {ready.length} {ready.length === 1 ? "semana" : "semanas"} a partir
          de {fmt(start)}: {hoursText(plan.overtimeMinutes / 60)} extras
          {plan.cost !== null && plan.cost > 0
            ? `, cerca de ${formatMoney(plan.cost)}`
            : ""}
          . Cada chamada aparece na semana e pode ser desfeita.
        </p>
      ) : (
        <p>
          Nas próximas semanas, não há chamada que cubra o dia inteiro sem tirar
          a folga da semana de alguém.
        </p>
      )}
      {left.length > 0 && (
        <p className="cov-soft">
          {left.length === 1
            ? "Uma semana fica"
            : `${left.length} semanas ficam`}{" "}
          de fora (
          {left
            .map(
              (week) =>
                `${fmt(week.monday)}: ${week.skipped === "published" ? "já enviada; abra uma revisão" : "a hora extra não cobre tudo"}`,
            )
            .join("; ")}
          ). Resolva na própria semana.
        </p>
      )}
      {plan.lawNotes.length > 0 && (
        <>
          <p className="cov-caution-line">
            Pela EC 141/2026, sem acordo ou convenção coletiva, a semana tem até{" "}
            {plan.lawWorkDays ?? 5} dias de trabalho. Para cobrir tudo, estas
            chamadas passam disso:{" "}
            {plan.lawNotes
              .map(
                (note) =>
                  `${note.name} (${note.workDays} dias na semana de ${fmt(note.monday)})`,
              )
              .join(", ")}
            . Confirme só se a sua categoria permite, ou compense com folga no
            mesmo mês; a folga trabalhada sem compensar sai em dobro (TST,
            Súmula 146).
          </p>
          <label className="cov-law">
            <input
              type="checkbox"
              checked={lawAware}
              onChange={(event) => setLawAware(event.target.checked)}
            />
            <span>Estou ciente e decido manter essas chamadas.</span>
          </label>
        </>
      )}
      {error && (
        <p className="cov-error" role="alert">
          {error}
        </p>
      )}
      <div className="cov-confirm-actions">
        <button
          type="button"
          className="button secondary small"
          onClick={onClose}
        >
          Cancelar
        </button>
        {plan.calls > 0 && (
          <button
            type="button"
            className="button primary small"
            disabled={busy || (plan.lawNotes.length > 0 && !lawAware)}
            onClick={confirm}
          >
            {busy ? "Salvando…" : "Confirmar as chamadas"}
          </button>
        )}
      </div>
    </div>
  );
}
