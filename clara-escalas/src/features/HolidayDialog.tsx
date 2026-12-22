import { endsNextDay, shiftEnd } from "../domain/hours";
import { useState } from "react";
import { ArrowRight, Check, Trash2 } from "lucide-react";
import type { AppData, Holiday } from "../domain/types";
import {
  getWeek,
  HOLIDAY_LEVEL_LABELS,
  isCivilDate,
  mondayOf,
  removeHoliday,
  saveHoliday,
  startRevision,
} from "../domain";
import { Dialog, Field, Issues, Notice } from "../components/ui";
import { fmt, hours } from "../components/format";
export default function HolidayDialog({
  data,
  holiday,
  onClose,
  onSave,
}: {
  data: AppData;
  holiday: Holiday;
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(holiday);
  const [preview, setPreview] = useState<AppData | null>(null);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(
    holiday.verification === "confirmed",
  );
  const [revision, setRevision] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const publishedMondays = [
    ...new Set(
      [draft.date, holiday.date]
        .filter((date) => isCivilDate(date))
        .map((date) => mondayOf(date))
        .filter(
          (monday) =>
            data.publications.some((p) => p.weekMonday === monday) &&
            !data.revisions.includes(monday),
        ),
    ),
  ];
  const published = publishedMondays.length > 0;
  function prepare(remove = false) {
    try {
      let base = data;
      if (published && revision)
        for (const pubMonday of publishedMondays)
          base = startRevision(base, pubMonday);
      if (published && !revision)
        throw new Error(
          "Crie uma revisão explícita para mudar o funcionamento desta semana publicada.",
        );
      const next = remove
        ? removeHoliday(base, draft.id)
        : saveHoliday(base, {
            ...draft,
            specialHours:
              draft.operation === "special_hours" ? shift : undefined,
            sourceUrl: draft.sourceUrl?.trim() || undefined,
            verification: confirmed
              ? "confirmed"
              : draft.verification === "projected"
                ? "projected"
                : "needs_review",
            validatedBy: confirmed ? "Gestor" : undefined,
          });
      setPreview(next);
      setDeleting(remove);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save() {
    if (!preview) return;
    setSaving(true);
    try {
      await onSave(
        preview,
        deleting ? "Data removida do calendário." : "Funcionamento atualizado.",
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const shift = draft.specialHours ?? {
    start: "08:00",
    end: "13:15",
    breakMinutes: 15,
  };
  return (
    <Dialog
      title={holiday.title ? "Revisar funcionamento" : "Uma data para lembrar"}
      subtitle="A decisão vale para esta unidade e fica registrada no histórico."
      onClose={onClose}
    >
      {!preview ? (
        <>
          <Field label="Nome da data">
            <input
              value={draft.title}
              maxLength={120}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </Field>
          <div className="form-grid">
            <Field label="Data">
              <input
                type="date"
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            </Field>
            <Field
              label="O que é esta data"
              hint={
                draft.level === "optional" || draft.level === "custom"
                  ? "Não é feriado: quem trabalha recebe como num dia normal."
                  : "Feriado oficial: a hora extra usa o adicional de domingo e feriado."
              }
            >
              <select
                value={draft.level}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    level: e.target.value as Holiday["level"],
                  })
                }
              >
                <option value="national">{HOLIDAY_LEVEL_LABELS.national}</option>
                <option value="state">{HOLIDAY_LEVEL_LABELS.state}</option>
                <option value="municipal">
                  {HOLIDAY_LEVEL_LABELS.municipal}
                </option>
                <option value="optional">
                  {HOLIDAY_LEVEL_LABELS.optional} (não é feriado)
                </option>
                <option value="custom">
                  {HOLIDAY_LEVEL_LABELS.custom} (não é feriado)
                </option>
              </select>
            </Field>
          </div>
          <Field label="Funcionamento da unidade">
            <select
              value={draft.operation}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  operation: e.target.value as Holiday["operation"],
                })
              }
            >
              <option value="needs_review">Pendente de confirmação</option>
              <option value="open">Aberta normalmente</option>
              <option value="closed">Fechada</option>
              <option value="special_hours">Horário especial</option>
            </select>
          </Field>
          {draft.operation === "special_hours" && (
            <div className="form-grid three">
              <Field label="Entrada">
                <input
                  type="time"
                  value={shift.start}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      specialHours: { ...shift, start: e.target.value },
                    })
                  }
                />
              </Field>
              <Field
                label="Saída"
                hint={endsNextDay(shift) ? "Termina no dia seguinte (+1 dia)." : undefined}
              >
                <input
                  type="time"
                  value={shift.end}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      specialHours: { ...shift, end: e.target.value },
                    })
                  }
                />
              </Field>
              <Field label="Intervalo (min)">
                <input
                  type="number"
                  min={0}
                  value={shift.breakMinutes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      specialHours: {
                        ...shift,
                        breakMinutes: Number(e.target.value),
                      },
                    })
                  }
                />
              </Field>
            </div>
          )}
          <Field label="Fonte de referência (opcional)">
            <input
              type="url"
              value={draft.sourceUrl ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, sourceUrl: e.target.value || undefined })
              }
              placeholder="https://…"
            />
          </Field>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            Confirmei esta data e o funcionamento com a unidade.
          </label>
          {published && (
            <label className="checkbox important">
              <input
                type="checkbox"
                checked={revision}
                onChange={(e) => setRevision(e.target.checked)}
              />{" "}
              Criar revisão da semana publicada. A versão anterior fica
              preservada.
            </label>
          )}
        </>
      ) : (
        <>
          <div className="preview-box">
            <span className="eyebrow">Antes → depois</span>
            <h3>
              {draft.title} · {fmt(draft.date)}
            </h3>
            <p>
              {deleting
                ? "Remover a exceção de calendário e usar o funcionamento regular."
                : draft.operation === "closed"
                  ? "A unidade ficará fechada. Ninguém será escalado neste dia."
                  : draft.operation === "special_hours"
                    ? `A unidade abrirá das ${shift.start} às ${shiftEnd(shift)}, com ${shift.breakMinutes}min de intervalo.`
                    : draft.operation === "open"
                      ? "A unidade abrirá no horário normal."
                      : "O funcionamento continuará pendente de confirmação."}
            </p>
            <p>Folgas do rodízio não viram créditos adicionais.</p>
            <div className="preview-summary">
              {getWeek(data, mondayOf(draft.date)).employees.map((e) => (
                <div key={e.id}>
                  <span>{e.name}</span>
                  <strong>
                    {hours(getWeek(data, mondayOf(draft.date)).minutes[e.id] ?? 0)} →{" "}
                    {hours(getWeek(preview, mondayOf(draft.date)).minutes[e.id] ?? 0)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <Issues issues={getWeek(preview, mondayOf(draft.date)).issues} />
        </>
      )}
      {error && <Notice tone="red">{error}</Notice>}
      <div className="dialog-actions">
        {!preview && holiday.title ? (
          <button className="button danger-ghost" onClick={() => prepare(true)}>
            <Trash2 size={16} /> Remover data
          </button>
        ) : (
          <button
            className="button secondary"
            onClick={() => (preview ? setPreview(null) : onClose())}
          >
            {preview ? "Voltar" : "Cancelar"}
          </button>
        )}
        <button
          className="button primary"
          disabled={saving}
          onClick={() => (preview ? void save() : prepare())}
        >
          {preview ? (
            <>
              <Check size={17} /> Confirmar funcionamento
            </>
          ) : (
            <>
              Ver impacto <ArrowRight size={17} />
            </>
          )}
        </button>
      </div>
    </Dialog>
  );
}
