import WeeklyModels from "./WeeklyModels";
import {
  rotationSequence,
  defaultCoverage,
  modelForWeek,
  employeesForWeek,
  isRestDay,
  isWeeklyModel,
  openDaysOf,
  shiftForWeekday,
  effectivePlan,
} from "../domain/rotation";
import { rhythmLabel } from "../domain/restPlan";
import { shiftLabel } from "../domain/hours";
import { liquidMinutes } from "../domain/hours";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Coffee,
  Eye,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { AppData, Model, Week } from "../domain/types";
import {
  addDays,
  changeModel,
  earliestRuleChangeDate,
  engineIndex,
  getWeek,
  mondayOf,
  todayCivil,
} from "../domain";
import { Badge, Dialog, Field, Notice, PageHeading } from "../components/ui";
import { fmt, hours, modelNames, shortDays } from "../components/format";

export default function ModelsView({
  data,
  onSave,
}: {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const current = getWeek(data, mondayOf(todayCivil())).model;
  const [simulation, setSimulation] = useState<Model | null>(null);
  const [selected, setSelected] = useState<Model | null>(null);
  const minimumDate = earliestRuleChangeDate(data);
  const [date, setDate] = useState(minimumDate);
  const [preview, setPreview] = useState<AppData | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const people = employeesForWeek(data, date);
  const count = people.length;
  const rule = modelForWeek(data, date);
  // Each rotation week: Monday–Saturday except the rest day, with that day's hours.
  const cycleMinutes = (mode: Model) =>
    rotationSequence(mode, count).reduce(
      (sum, rest) =>
        sum +
        [0, 1, 2, 3, 4, 5]
          .filter((day) => day !== rest)
          .reduce(
            (total, day) => total + liquidMinutes(shiftForWeekday(rule, day)),
            0,
          ),
      0,
    );
  const plan = effectivePlan(rule);
  // Free Saturdays per person in the next cycle, before → after. Each week is
  // computed once (it used to be recomputed for every person, twice).
  const saturdays = useMemo(() => {
    if (!preview) return null;
    const team = employeesForWeek(data, date);
    const span = team.length;
    const before = engineIndex(data);
    const after = engineIndex(preview);
    const weeksOf = (source: AppData, index: typeof before) =>
      Array.from({ length: span }, (_, i) =>
        getWeek(source, addDays(date, i * 7), index),
      );
    const free = (weeks: Week[], id: string) =>
      weeks.filter((week) => isRestDay(week.assignments[id], 5)).length;
    const current = weeksOf(data, before);
    const next = weeksOf(preview, after);
    return new Map(
      team.map((person) => [
        person.id,
        { before: free(current, person.id), after: free(next, person.id) },
      ]),
    );
  }, [data, preview, date]);

  function simulate(mode: Model) {
    setSimulation(mode);
  }
  async function save() {
    if (!preview) return;
    setSaving(true);
    try {
      await onSave(preview, `Mudança agendada para ${fmt(date)}.`);
      setSelected(null);
      setPreview(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Modelos de escala"
        description="Quantos dias cada pessoa trabalha, como as folgas se distribuem e a partir de quando vale."
      />
      <section className="current-rhythm panel" aria-label="Ritmo atual">
        <div>
          <span className="eyebrow">
            Em uso hoje · desde {fmt(rule.effectiveFrom)}
          </span>
          <h2>{modelNames[rule.mode]}</h2>
          <p>
            {plan
              ? rhythmLabel(plan)
              : "Rodízio: a folga passa para a próxima posição toda semana"}{" "}
            · {openDaysOf(rule).length} dias abertos por semana
          </p>
        </div>
        <ul>
          {openDaysOf(rule).map((day) => (
            <li key={day}>
              <strong>{shortDays[day]}</strong>{" "}
              {shiftLabel(shiftForWeekday(rule, day))}
              <small> · mínimo {rule.coverage[day]}</small>
            </li>
          ))}
        </ul>
        {isWeeklyModel(rule.mode) && (
          <p className="footnote">
            Para mudar horários de um dia, mínimos ou o ritmo das folgas, use
            “Configurar” no regime em uso ou Equipe e preferências → Horários e
            regras.
          </p>
        )}
      </section>
      <WeeklyModels data={data} onSave={onSave} />
      <h2 className="section-toolbar">
        Duas formas de revezar as folgas (5×2)
      </h2>
      <p className="models-lead">
        Escolha como as folgas passam de uma pessoa para outra a cada semana.
        “Simular” só mostra o resultado: nada muda até você agendar.
      </p>
      <div className="model-grid">
        {(["M1", "M2"] as Model[]).map((mode) => (
          <section
            className={`model-card ${mode === current ? "selected" : ""}`}
            key={mode}
          >
            <div className="model-card-top">
              <span className="model-number">
                Opção {mode === "M1" ? "1" : "2"}
              </span>
              {mode === current && (
                <Badge tone="violet">
                  <Check size={12} /> Em uso hoje
                </Badge>
              )}
            </div>
            <span
              className={`model-symbol ${mode === "M1" ? "mint" : "violet"}`}
            >
              {mode === "M1" ? <Coffee size={29} /> : <Users size={29} />}
            </span>
            <h2>{modelNames[mode]}</h2>
            <p>
              {mode === "M1"
                ? "Mais tempo para descansar, com uma equipe reduzida aos sábados."
                : "Prioriza o atendimento de sábado, com folgas distribuídas."}
            </p>
            <div className="model-main-stat">
              <strong>{defaultCoverage(mode, count)[5]}</strong>
              <span>
                pessoas trabalhando
                <br />
                no sábado
              </span>
            </div>
            <ul className="model-benefits">
              <li>
                <Check size={16} />
                <strong>
                  {
                    rotationSequence(mode, count).filter((day) => day === 5)
                      .length
                  }{" "}
                  sábados livres
                </strong>{" "}
                por pessoa / ciclo
              </li>
              <li>
                <Check size={16} />
                <strong>{hours(cycleMinutes(mode))}</strong> planejadas por
                ciclo
              </li>
              <li>
                <Check size={16} />
                <strong>
                  {hours(Math.round(cycleMinutes(mode) / count))}
                </strong>{" "}
                de média semanal
              </li>
              <li>
                <Check size={16} />
                {count} pessoas:{" "}
                {mode === "M1" ? "segunda, quarta e sexta" : "segunda e sexta"}
              </li>
            </ul>
            <div className="model-sequence">
              {rotationSequence(mode, count).map((d, i) => (
                <span key={i} className={d === 5 ? "sat" : ""}>
                  {shortDays[d]}
                </span>
              ))}
            </div>
            <button
              className="button secondary full"
              onClick={() => simulate(mode)}
            >
              <Eye size={17} /> Simular modelo
            </button>
            <button
              className="text-button full"
              onClick={() => {
                setSelected(mode);
                setPreview(null);
                setError("");
              }}
            >
              Agendar mudança <ArrowRight size={16} />
            </button>
          </section>
        ))}
      </div>
      <Notice tone="neutral">
        <strong>Uma mudança vale daqui para a frente.</strong>
        <br />
        Semanas publicadas e versões anteriores ficam preservadas. As horas são
        previsões, sem certificação trabalhista.
      </Notice>
      <section className="panel">
        <h3>
          <ShieldCheck size={20} /> Mudanças agendadas
        </h3>
        <div className="version-list">
          {data.modelVersions.map((v, i) => (
            <div key={v.id}>
              <span className="timeline-dot" />
              <div>
                <strong>{modelNames[v.mode]}</strong>
                <p>
                  {i === 0 ? "Referência inicial" : "Vigência"} em{" "}
                  {fmt(v.effectiveFrom, {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
              <Badge>{v.mode}</Badge>
            </div>
          ))}
        </div>
      </section>
      {simulation && (
        <Dialog
          title={`Simulação · ${modelNames[simulation]}`}
          subtitle="Uma prévia do rodízio padrão, sem ajustes ou feriados. Sua escala continua igual."
          onClose={() => setSimulation(null)}
          wide
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Pessoa</th>
                  {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
                    <th key={n}>Semana {n}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {people.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <strong>{e.name}</strong>
                    </td>
                    {Array.from({ length: count }, (_, i) => i).map((n) => (
                      <td key={n}>
                        <Badge tone="violet">
                          {
                            shortDays[
                              rotationSequence(simulation, count)[
                                (e.position + n) % count
                              ]
                            ]
                          }
                        </Badge>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="footnote">
            Cada pessoa percorre todas as posições do ciclo. A simulação não
            grava alterações.
          </p>
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setSimulation(null)}
            >
              Fechar simulação
            </button>
            <button
              className="button primary"
              onClick={() => {
                setSelected(simulation);
                setSimulation(null);
                setPreview(null);
              }}
            >
              Agendar este modelo
            </button>
          </div>
        </Dialog>
      )}
      {selected && (
        <Dialog
          title="Agendar novo modelo"
          subtitle={`Agendar ${modelNames[selected]}.`}
          onClose={() => setSelected(null)}
        >
          <Field label="Começar em uma segunda-feira futura">
            <input
              type="date"
              value={date}
              min={minimumDate}
              onChange={(e) => {
                setDate(e.target.value);
                setPreview(null);
              }}
            />
          </Field>
          {error && <Notice tone="red">{error}</Notice>}
          {preview && (
            <div className="preview-box">
              <span className="eyebrow">Antes → depois</span>
              <h3>
                {getWeek(data, date).model} → {selected} em {fmt(date)}
              </h3>
              <p>
                {defaultCoverage(selected, count)[5]} pessoas no sábado. Novo
                ciclo de
                {count} semanas a partir desta data.
              </p>
              <p>
                As {data.publications.length} publicações salvas continuam
                preservadas.
              </p>
              <p>Próximas {count} semanas · sábados livres por pessoa:</p>
              <div className="preview-summary">
                {people.map((e) => (
                  <div key={e.id}>
                    <span>{e.name}</span>
                    <strong>
                      {saturdays?.get(e.id)?.before ?? 0} →{" "}
                      {saturdays?.get(e.id)?.after ?? 0}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setSelected(null)}
            >
              Cancelar
            </button>
            {preview ? (
              <button
                className="button primary"
                disabled={saving}
                onClick={save}
              >
                Confirmar mudança
              </button>
            ) : (
              <button
                className="button primary"
                onClick={() => {
                  try {
                    setPreview(
                      changeModel(data, {
                        mode: selected,
                        effectiveFrom: date,
                      }),
                    );
                    setError("");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Ver impacto <ArrowRight size={17} />
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
