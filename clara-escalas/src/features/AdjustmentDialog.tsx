import { getLiveWeek } from "../domain/engine";
import { isWeeklyModel } from "../domain/rotation";
import { useState } from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  CalendarCheck,
  Check,
  ShieldCheck,
} from "lucide-react";
import type {
  AbsenceInput,
  AbsencePreview,
  AppData,
  SwapInput,
  SwapPreview,
} from "../domain/types";
import { isCoverageIssue } from "../domain/dayTurns";
import {
  addDays,
  getWeek,
  applyAbsence,
  applyAbsenceSolution,
  previewAbsenceSolution,
  suggestAbsenceSolutions,
  applySwap,
  mondayOf,
  previewAbsence,
  previewSwap,
  startRevision,
} from "../domain";
import { Dialog, Field, Issues, Notice } from "../components/ui";
import type { AbsenceSolutionPreview } from "../domain";
import { fmt, hours, restLabel } from "../components/format";

export default function AdjustmentDialog({
  kind,
  data,
  monday,
  onClose,
  onSave,
  initialSwap,
  initialAbsence,
}: {
  kind: "swap" | "absence";
  data: AppData;
  monday: string;
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
  initialSwap?: SwapInput;
  /** Prefilled from a direct edit on the week or agenda. */
  initialAbsence?: Pick<AbsenceInput, "employeeId" | "start" | "end">;
}) {
  const people = getWeek(data, monday).employees;
  const firstA = initialSwap?.employeeA || initialAbsence?.employeeId || people[0].id;
  const [a, setA] = useState(firstA);
  const [b, setB] = useState(
    initialSwap?.employeeB ||
      people.find(
        (person, index) =>
          person.id !== firstA && index >= Math.min(3, people.length - 1),
      )?.id ||
      people.find((person) => person.id !== firstA)!.id,
  );
  const [reason, setReason] = useState(initialSwap?.reason ?? "");
  const [start, setStart] = useState(initialAbsence?.start ?? addDays(monday, 1));
  const [end, setEnd] = useState(initialAbsence?.end ?? addDays(monday, 1));
  const [category, setCategory] = useState<AbsenceInput["category"]>("Falta");
  const [privateNote, setPrivateNote] = useState("");
  const [swap, setSwap] = useState<SwapPreview | null>(null);
  const [absence, setAbsence] = useState<AbsencePreview | null>(null);
  const [prepared, setPrepared] = useState<AppData | null>(null);
  const [compensate, setCompensate] = useState(true);
  const [acceptPending, setAcceptPending] = useState(false);
  const [override, setOverride] = useState("");
  const [allowRevisions, setAllowRevisions] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [solution, setSolution] = useState<AbsenceSolutionPreview | null>(null);
  const [suggestions, setSuggestions] = useState<SwapInput[] | null>(null);
  const displaySwap = solution?.swap ?? swap;
  const preview = solution || swap || absence;
  const affectedPublished =
    kind === "absence" && start && end
      ? data.publications
          .filter(
            (p) =>
              p.weekMonday >= mondayOf(start) &&
              p.weekMonday <= mondayOf(end) &&
              !data.revisions.includes(p.weekMonday),
          )
          .filter(
            (p, i, all) =>
              all.findIndex((other) => other.weekMonday === p.weekMonday) === i,
          )
      : [];
  const names = (id: string) =>
    data.employees.find((e) => e.id === id)?.name ?? id;
  function showPreview() {
    try {
      let base = data;
      if (allowRevisions)
        for (const pub of affectedPublished)
          base = startRevision(base, pub.weekMonday);
      setPrepared(base);
      if (kind === "swap") {
        setSwap(
          previewSwap(base, { monday, employeeA: a, employeeB: b, reason }),
        );
      } else {
        setAbsence(
          previewAbsence(base, {
            employeeId: a,
            start,
            end,
            category,
            privateNote,
          }),
        );
      }
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save() {
    if (!prepared) return;
    setSaving(true);
    try {
      const next = solution
        ? applyAbsenceSolution(prepared, solution, {
            acceptPending,
            overrideReason: override,
          })
        : swap
          ? applySwap(prepared, swap, {
              compensate,
              acceptPending,
              overrideReason: override,
            })
          : applyAbsence(prepared, absence!, override);
      await onSave(
        next,
        kind === "swap"
          ? "Troca de folgas salva com histórico."
          : "Imprevisto registrado. Confira a cobertura da semana.",
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const hasDeficit = Boolean(
    preview &&
      !preview.blocked &&
      preview.issues.some((i) => isCoverageIssue(i) && !i.authorized),
  );
  return (
    <Dialog
      title={
        kind === "swap" ? "Trocar folga" : "Faltou alguém?"
      }
      subtitle={
        preview
          ? "Confira o antes e o depois. Nada muda até você confirmar."
          : kind === "swap"
            ? "Escolha as duas pessoas. A Clara mostra o antes e o depois."
            : "Registre falta, férias ou afastamento. A Clara mostra quem cobre e o que fica descoberto."
      }
      onClose={onClose}
      wide={!!preview}
    >
      {!preview ? (
        <>
          <div className="form-grid">
            <Field
              label={kind === "swap" ? "Primeira pessoa" : "Quem vai faltar"}
            >
              <select value={a} onChange={(e) => setA(e.target.value)}>
                {people.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
            {kind === "swap" ? (
              <Field label="Trocar com">
                <select value={b} onChange={(e) => setB(e.target.value)}>
                  {people.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="O que aconteceu">
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as AbsenceInput["category"])
                  }
                >
                  {["Falta", "Afastamento", "Férias", "Outro"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {kind === "swap" ? (
            <>
              <div className="info-strip">
                <ArrowLeftRight size={19} />
                <p>
                  {isWeeklyModel(getLiveWeek(data, monday).model)
                    ? "A troca envolve todas as folgas das duas pessoas nesta semana. Nos dias fixos, o equilíbrio fica pendente para acompanhamento pelo gestor."
                    : `Trocar as folgas preserva o número de pessoas por dia. A Clara procura uma compensação segura nas próximas ${data.settings.compensationWindowWeeks} semanas.`}
                </p>
              </div>
              <Field label="Motivo da troca (opcional)">
                <input
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex.: compromisso pessoal"
                />
              </Field>
            </>
          ) : (
            <>
              <div className="form-grid">
                <Field
                  label="Primeiro dia"
                  hint="Em turnos noturnos, use a data de entrada. O turno inteiro será removido."
                >
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => {
                      setStart(e.target.value);
                      if (e.target.value > end) setEnd(e.target.value);
                    }}
                  />
                </Field>
                <Field label="Último dia">
                  <input
                    type="date"
                    min={start}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </Field>
              </div>
              <Field
                label="Observação privada (opcional)"
                hint="Visível apenas aqui. Não aparece no relatório compartilhado."
              >
                <textarea
                  value={privateNote}
                  maxLength={1000}
                  onChange={(e) => setPrivateNote(e.target.value)}
                  placeholder="Anotação para a gestão, sem detalhes médicos."
                />
              </Field>
              {affectedPublished.length > 0 && (
                <Notice>
                  <p>
                    O período inclui {affectedPublished.length} semana(s)
                    publicada(s).
                  </p>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={allowRevisions}
                      onChange={(e) => setAllowRevisions(e.target.checked)}
                    />{" "}
                    Criar revisões para{" "}
                    {affectedPublished.map((p) => fmt(p.weekMonday)).join(", ")}
                    . As versões antigas ficam preservadas.
                  </label>
                </Notice>
              )}
            </>
          )}
        </>
      ) : (
        <>
          {displaySwap && (
            <>
              <div className="preview-box">
                <span className="eyebrow">Mudanças agora · {fmt(monday)}</span>
                {displaySwap.changes
                  .filter((c) => c.monday === monday)
                  .map((c) => (
                    <div className="change-row" key={c.employeeId}>
                      <strong>{names(c.employeeId)}</strong>
                      <span>
                        {c.before === c.after && c.beforeTurn && c.afterTurn ? (
                          <>
                            Turno {c.beforeTurn} <ArrowRight size={15} />{" "}
                            <b>{c.afterTurn}</b>
                          </>
                        ) : (
                          <>
                            {restLabel(c.before)} <ArrowRight size={15} />{" "}
                            <b>{restLabel(c.after)}</b>
                            {c.beforeTurn && c.afterTurn && (
                              <>
                                {" "}
                                ({c.beforeTurn} → {c.afterTurn})
                              </>
                            )}
                          </>
                        )}
                      </span>
                      <small>
                        {hours(c.beforeMinutes)} → {hours(c.afterMinutes)}
                      </small>
                    </div>
                  ))}
              </div>
              <div className="preview-box">
                <h3>
                  <CalendarCheck size={19} /> Compensação nas próximas semanas
                </h3>
                {displaySwap.compensation.length ? (
                  <>
                    <p>
                      Uma troca inversa recompõe os dias de folga e as horas de
                      cada pessoa.
                    </p>
                    {displaySwap.compensation.map((step, i) => (
                      <div className="compensation-row" key={i}>
                        <span>
                          {fmt(step.monday)} <small>semana de</small>
                        </span>
                        <div>
                          <strong>
                            {names(step.employeeA)} ↔ {names(step.employeeB)}
                          </strong>
                          <p>
                            {restLabel(step.beforeA)} ↔{" "}
                            {restLabel(step.beforeB)}
                          </p>
                        </div>
                        <ShieldCheck size={19} />
                      </div>
                    ))}
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={compensate}
                        disabled={!!solution}
                        onChange={(e) => setCompensate(e.target.checked)}
                      />{" "}
                      Aplicar também esta compensação futura
                    </label>
                  </>
                ) : (
                  <Notice>
                    A troca altera todas as folgas da dupla nesta semana. Sem
                    compensação segura encontrada, ficará com equidade pendente.
                  </Notice>
                )}
              </div>
              {(!displaySwap.compensation.length || !compensate) && (
                <label className="checkbox important">
                  <input
                    type="checkbox"
                    checked={acceptPending}
                    onChange={(e) => setAcceptPending(e.target.checked)}
                  />{" "}
                  Entendo e aceito que a equidade ficará pendente.
                </label>
              )}
            </>
          )}
          {absence && (
            <>
              <div className="preview-box">
                <span className="eyebrow">Impacto no período</span>
                <h3>
                  {names(a)} · {fmt(start)} a {fmt(end)}
                </h3>
                <p>
                  Não será escalado(a) neste período. Folgas de rodízio
                  continuam registradas separadamente.
                </p>
                {absence.before.map((week, i) => (
                  <div className="change-row" key={week.monday}>
                    <strong>Semana de {fmt(week.monday)}</strong>
                    <span>
                      {hours(week.minutes[a] ?? 0)} <ArrowRight size={15} />{" "}
                      <b>
                        {hours(
                          (
                            solution?.after.find(
                              (w) => w.monday === week.monday,
                            ) ?? absence.after[i]
                          ).minutes[a] ?? 0,
                        )}
                      </b>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          {absence && !solution && hasDeficit && (
            <section className="solution-panel">
              <h3>Podemos reorganizar as folgas?</h3>
              <p>
                A Clara verifica trocas que melhoram a cobertura sem deslocar o
                déficit para outro dia.
              </p>
              <button
                className="button secondary"
                onClick={() => {
                  try {
                    setSuggestions(suggestAbsenceSolutions(prepared!, absence));
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <ShieldCheck size={17} /> Sugerir solução
              </button>
              {suggestions && (
                <div className="suggestion-list">
                  {suggestions.length ? (
                    suggestions.map((suggestion, i) => (
                      <div key={i}>
                        <span>
                          <strong>
                            {names(suggestion.employeeA)} ↔{" "}
                            {names(suggestion.employeeB)}
                          </strong>
                          <small>Semana de {fmt(suggestion.monday)}</small>
                        </span>
                        <button
                          className="button secondary small"
                          onClick={() => {
                            try {
                              setSolution(
                                previewAbsenceSolution(
                                  prepared!,
                                  absence.input,
                                  suggestion,
                                ),
                              );
                              setCompensate(true);
                              setAcceptPending(false);
                              setOverride("");
                            } catch (e) {
                              setError((e as Error).message);
                            }
                          }}
                        >
                          Ver esta solução
                        </button>
                      </div>
                    ))
                  ) : (
                    <Notice>
                      Não encontramos uma troca que recupere a cobertura sem
                      criar outro déficit. Revise o período ou autorize a
                      operação reduzida com justificativa.
                    </Notice>
                  )}
                </div>
              )}
            </section>
          )}
          {solution && (
            <div className="success-line">
              <ShieldCheck size={17} /> Ausência e troca serão salvas juntas,
              após sua confirmação.
            </div>
          )}
          <Issues issues={preview!.issues} />
          {hasDeficit && (
            <Field
              label="Justificativa para autorizar cobertura menor"
              hint="O déficit continua visível. Esta autorização não coloca pessoas ausentes em serviço."
            >
              <textarea
                value={override}
                onChange={(e) => setOverride(e.target.value)}
                placeholder="Descreva como a unidade vai operar com a cobertura reduzida."
                minLength={5}
              />
            </Field>
          )}
        </>
      )}
      {error && <Notice tone="red">{error}</Notice>}
      <div className="dialog-actions">
        <button
          className="button secondary"
          onClick={() => {
            if (preview) {
              setSwap(null);
              setAbsence(null);
              setSolution(null);
              setSuggestions(null);
              setAcceptPending(false);
              setError("");
            } else onClose();
          }}
        >
          {preview ? "Voltar" : "Cancelar"}
        </button>
        {preview ? (
          <button
            className="button primary"
            disabled={
              saving ||
              preview.blocked ||
              !!(hasDeficit && override.trim().length < 5) ||
              (!!displaySwap &&
                (!displaySwap.compensation.length || !compensate) &&
                !acceptPending)
            }
            onClick={save}
          >
            <Check size={17} />
            {saving ? "Salvando…" : "Confirmar alteração"}
          </button>
        ) : (
          <button
            className="button primary"
            disabled={
              kind === "absence" &&
              affectedPublished.length > 0 &&
              !allowRevisions
            }
            onClick={showPreview}
          >
            Ver impacto <ArrowRight size={17} />
          </button>
        )}
      </div>
    </Dialog>
  );
}
