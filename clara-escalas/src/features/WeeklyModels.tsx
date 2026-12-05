import { restAvoidAt } from "../domain/profileInsights";
import { useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import type { AppData, Model } from "../domain/types";
import { changeModel, earliestRuleChangeDate } from "../domain/mutations";
import {
  employeesForWeek,
  MODEL_LABELS,
  modelForWeek,
} from "../domain/rotation";
import { getLiveWeek } from "../domain/engine";
import { addDays } from "../domain/dates";
import { Badge, Dialog, Field, Issues, Notice } from "../components/ui";
import { fmt } from "../components/format";
import WeekMatrix from "./WeekMatrix";
import RulesEditor from "./rules/RulesEditor";
import {
  draftFromVersion,
  ruleChangeFor,
  type RulesDraft,
} from "./rules/rulesDraft";

const CARDS: { mode: Model; title: string; text: string }[] = [
  {
    mode: "5X2",
    title: "5×2",
    text: "5 dias de trabalho e 2 de folga por semana.",
  },
  {
    mode: "6X1",
    title: "6×1",
    text: "6 dias de trabalho e 1 de folga por semana.",
  },
  {
    mode: "4X3",
    title: "4×3",
    text: "4 dias de trabalho e 3 de folga por semana.",
  },
  {
    mode: "CUSTOM",
    title: "Personalizada",
    text: "Você escolhe quantos dias cada pessoa trabalha.",
  },
];

export default function WeeklyModels({
  data,
  onSave,
}: {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const lastRule = data.modelVersions
    .map((v) => v.effectiveFrom)
    .sort()
    .at(-1)!;
  const minimum = [earliestRuleChangeDate(data), addDays(lastRule, 7)]
    .sort()
    .at(-1)!;
  const current = modelForWeek(data, lastRule);
  const employees = employeesForWeek(data, lastRule);
  const [draft, setDraft] = useState<RulesDraft | null>(null);
  const [date, setDate] = useState(minimum);
  const [preview, setPreview] = useState<AppData | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const week = useMemo(
    () => (preview ? getLiveWeek(preview, date) : null),
    [preview, date],
  );
  function open(mode: Model) {
    const base = draftFromVersion(current, employees);
    // The manager's minimums stay with any regime; the editor shows the gap
    // when the new regime cannot meet them.
    const next: RulesDraft = {
      ...base,
      mode,
      agreements: mode === current.mode ? base.agreements : {},
    };
    setDraft(next);
    setDate(minimum);
    setPreview(null);
    setError("");
  }
  return (
    <>
      <div className="weekly-model-grid">
        {CARDS.map(({ mode, title, text }) => (
          <section className="weekly-model-card" key={mode}>
            <CalendarDays size={24} />
            <Badge tone="neutral">
              {mode === current.mode ? "Em uso" : "Semanal"}
            </Badge>
            <h2>{title}</h2>
            <p>{text}</p>
            <button className="button secondary" onClick={() => open(mode)}>
              Configurar {mode === "CUSTOM" ? "dias" : title}
            </button>
          </section>
        ))}
      </div>
      {draft && (
        <Dialog
          title={`Configurar ${MODEL_LABELS[draft.mode]}`}
          subtitle="Escolha dias, horários e como as folgas funcionam. Publicações anteriores ficam preservadas."
          onClose={() => {
            if (!saving) setDraft(null);
          }}
          wide
        >
          <RulesEditor
            draft={draft}
            onChange={(value) => {
              setDraft(value);
              setPreview(null);
            }}
            employees={employees}
            positions={current.startingPositions}
            startMonday={date}
            avoid={restAvoidAt(data, date, current.startingPositions)}
            allowModeChange={draft.mode === "CUSTOM"}
            sundayRule={data.settings.sundayRestWeeks ?? 3}
          />
          <Field label="Iniciar a nova jornada em (segunda-feira)">
            <input
              type="date"
              min={minimum}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPreview(null);
              }}
            />
          </Field>
          {error && <Notice tone="red">{error}</Notice>}
          {week && (
            <div className="weekly-model-preview">
              <h3>Prévia da semana de {fmt(date)}</h3>
              <WeekMatrix week={week} />
              <Issues issues={week.issues} />
            </div>
          )}
          <div className="dialog-actions">
            <button
              className="button secondary"
              disabled={saving}
              onClick={() => setDraft(null)}
            >
              Cancelar
            </button>
            {preview ? (
              <button
                className="button primary"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onSave(
                      preview,
                      `Jornada agendada para ${fmt(date)}.`,
                    );
                    setDraft(null);
                  } catch (cause) {
                    setError((cause as Error).message);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Confirmar jornada
              </button>
            ) : (
              <button
                className="button primary"
                onClick={() => {
                  try {
                    setPreview(
                      changeModel(
                        data,
                        ruleChangeFor(
                          draft,
                          current,
                          date,
                          date,
                          employees,
                          restAvoidAt(data, date, current.startingPositions),
                        ),
                      ),
                    );
                    setError("");
                  } catch (cause) {
                    setError((cause as Error).message);
                  }
                }}
              >
                Ver prévia da jornada
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
