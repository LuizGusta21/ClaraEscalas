import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  Clock3,
  HeartHandshake,
  Lightbulb,
  Plus,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import type { AppData, SwapInput } from "../../domain/types";
import {
  defaultPlanningSettings,
  estimateDemand,
  evaluatePreferences,
  suggestPreferenceSwaps,
  backtestDemand,
  type PlanningSettings,
} from "../../domain/planning";
import {
  parseDemandRows,
  preparePlanning,
  prepareDemandCoverage,
  hasAvailabilityChanges,
} from "../../domain/planningInput";
import { addDays, DAY_NAMES, mondayOf, todayCivil } from "../../domain/dates";
import { engineIndex, getWeek } from "../../domain/engine";
import { earliestRuleChangeDate } from "../../domain/mutations";
import { closedOn, modelForWeek, openDaysOf } from "../../domain/rotation";
import {
  needFromMovement,
  sectorOf,
  usualNetHours,
} from "../../domain/staffingStudy";
import type { OpenSchedule } from "../schedule/answers";
import { appDataSchema } from "../../data/schema";
import { Badge, Dialog, Field, Notice, PageHeading } from "../../components/ui";
import { fmt } from "../../components/format";
import AdjustmentDialog from "../AdjustmentDialog";
import StaffingPlanner from "./StaffingPlanner";
import CapacityPanel from "../capacity/CapacityPanel";
import { staffingOperatingDays } from "../../domain/staffing";
import "./planning.css";

interface Props {
  data: AppData;
  monday: string;
  onSave: (next: AppData, message: string) => Promise<void>;
  onNavigate: (page: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Opens the optional salary settings (management only). */
  onAskSalary?: () => void;
  /** Opens Montar escala, at a part of it or trying a suggestion. */
  onSchedule: OpenSchedule;
}
const labels: Record<PlanningSettings["sector"], string> = {
  other: "Serviços e outros negócios",
  lottery: "Lotérica",
  retail: "Comércio e mercado",
  food: "Alimentação e hospedagem",
  dairy: "Fazenda e produção rural",
  industry: "Pequena indústria",
};
const sectorTips: Record<PlanningSettings["sector"], string> = {
  other:
    "Conte atendimentos ou tarefas comparáveis. Separe funções que exigem habilidades diferentes antes de decidir a escala.",
  lottery:
    "Observe vencimentos, pagamentos e datas especiais. Registre atendimentos; faturamento sozinho não mede a carga de trabalho.",
  retail:
    "Observe finais de semana, recebimento de mercadoria e promoções. Loja cheia e reposição podem precisar de funções diferentes.",
  food: "Almoço, jantar, entregas e limpeza têm ritmos diferentes. O total diário não revela os picos; confira cada período antes de escalar.",
  dairy:
    "Ordenha, alimentação e cuidados com animais seguem horários próprios. Use postos por período e planeje a substituição nas folgas.",
  industry:
    "Confira os postos e as habilitações para cada máquina. O estudo de horários distribui turnos anônimos; as habilitações de cada pessoa precisam ser conferidas na escala real.",
};
const shortDays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const number = (value: number | null, digits = 1) =>
  value === null
    ? "—"
    : value.toLocaleString("pt-BR", { maximumFractionDigits: digits });

function DayPicker({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: number[];
  onChange: (days: number[]) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="planning-days" role="group" aria-label={label}>
      {shortDays.map((day, index) => (
        <button
          type="button"
          disabled={disabled}
          key={day}
          aria-pressed={value.includes(index)}
          aria-label={`${label}: ${DAY_NAMES[index]}`}
          onClick={() =>
            onChange(
              value.includes(index)
                ? value.filter((d) => d !== index)
                : [...value, index].sort(),
            )
          }
        >
          {day}
        </button>
      ))}
    </div>
  );
}

export default function PlanningView(props: Props) {
  return (
    <PlanningEditor
      key={JSON.stringify([
        props.data.settings.planning,
        props.data.settings.availabilityVersions,
        props.monday,
      ])}
      {...props}
    />
  );
}

function PlanningEditor({
  data,
  monday,
  onSave,
  onNavigate,
  onDirtyChange,
  onAskSalary,
  onSchedule,
}: Props) {
  const version = useMemo(() => modelForWeek(data, monday), [data, monday]);
  const composed = Boolean(version.brief);
  const scheduleOpenDays = useMemo(() => openDaysOf(version), [version]);
  const knownSector = sectorOf(data.settings.businessSegment);
  const [draft, setDraft] = useState<PlanningSettings>(() => {
    if (data.settings.planning)
      return structuredClone(data.settings.planning);
    const base = defaultPlanningSettings();
    return {
      ...base,
      ...(knownSector ? { sector: knownSector } : {}),
      operatingDays: Array.from({ length: 7 }, (_, day) => day).filter(
        (day) => !closedOn(version, day),
      ),
      ...(composed ? { productiveHoursPerDay: usualNetHours(version) } : {}),
    };
  });
  const [tab, setTab] = useState<"demand" | "people" | "continuous">(
    "continuous",
  );
  const [dirty, setDirty] = useState(false);
  const [date, setDate] = useState(todayCivil());
  const [volume, setVolume] = useState("");
  const [bulk, setBulk] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{
    data: AppData;
    title: string;
    message: string;
    from: string;
  } | null>(null);
  const [swap, setSwap] = useState<SwapInput | null>(null);
  const [suggestions, setSuggestions] = useState<ReturnType<
    typeof suggestPreferenceSwaps
  > | null>(null);
  const [help, setHelp] = useState<string | null>(null);
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    [
      mondayOf(todayCivil()),
      data.modelVersions.map((version) => version.effectiveFrom).sort()[0],
      ...(data.settings.availabilityVersions?.map((v) => v.effectiveFrom) ??
        []),
    ]
      .sort()
      .at(-1)!,
  );
  const [coverageDate, setCoverageDate] = useState(() =>
    earliestRuleChangeDate(data),
  );
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const pendingInput = Boolean(volume.trim() || bulk.trim());
  const availabilityChanged = hasAvailabilityChanges(data, draft);
  useEffect(() => {
    onDirtyChange(dirty || pendingInput);
    return () => onDirtyChange(false);
  }, [dirty, pendingInput, onDirtyChange]);
  const week = useMemo(() => getWeek(data, monday), [data, monday]);
  const effectiveDraft = useMemo(
    () =>
      composed
        ? {
            ...draft,
            operatingDays: draft.staffing
              ? staffingOperatingDays(draft.staffing)
              : scheduleOpenDays,
          }
        : draft,
    [composed, draft, scheduleOpenDays],
  );
  const estimate = useMemo(() => {
    try {
      return { result: estimateDemand(effectiveDraft), error: "" };
    } catch (cause) {
      return { result: null, error: (cause as Error).message };
    }
  }, [effectiveDraft]);
  const historical = useMemo(() => {
    try {
      return backtestDemand(effectiveDraft);
    } catch {
      return null;
    }
  }, [effectiveDraft]);
  const absences = useMemo(() => engineIndex(data), [data]);
  const preferenceEvaluation = evaluatePreferences(
    week,
    draft.preferences.map((preference) => ({
      ...preference,
      unavailableDays: week.days
        .filter((day) =>
          availabilityChanged && day.date >= effectiveFrom
            ? preference.unavailableDays.includes(day.weekday)
            : absences.absent(preference.employeeId, day.date),
        )
        .map((day) => day.weekday),
    })),
  );
  const peakNames = estimate.result?.busiestDays
    .map((d) => DAY_NAMES[d])
    .join(", ");
  const completeDays = estimate.result?.days
    .filter((day) => day.open)
    .every((day) => day.samples > 0);
  function change<K extends keyof PlanningSettings>(
    key: K,
    value: PlanningSettings[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setError("");
    setSuggestions(null);
  }
  function record(rows: string) {
    try {
      change("observations", parseDemandRows(rows, draft.observations));
      setVolume("");
      setBulk("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function preference(id: string) {
    return (
      draft.preferences.find((item) => item.employeeId === id) ?? {
        employeeId: id,
        preferredOffDays: [],
        unavailableDays: [],
      }
    );
  }
  function changePreference(
    id: string,
    key: "preferredOffDays" | "unavailableDays",
    value: number[],
  ) {
    const next = { ...preference(id), [key]: value };
    change("preferences", [
      ...draft.preferences.filter((item) => item.employeeId !== id),
      next,
    ]);
  }
  function review() {
    try {
      if (pendingInput)
        throw new Error(
          "Há um registro preenchido que ainda não foi adicionado. Use Adicionar dia ou Adicionar registros, ou limpe o campo antes de salvar.",
        );
      const next = preparePlanning(data, draft, effectiveFrom);
      appDataSchema.parse(next);
      setPreview({
        data: next,
        title: "Confira antes de salvar",
        message: "Planejamento salvo neste navegador.",
        from: effectiveFrom,
      });
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function reviewCoverage() {
    try {
      if (!estimate.result || dirty)
        throw new Error(
          "Salve os registros de movimento antes de aplicar a estimativa.",
        );
      const next = prepareDemandCoverage(data, draft, coverageDate);
      setPreview({
        data: next,
        title: "Revisar os novos mínimos",
        message: "Mínimos de cobertura atualizados a partir da data escolhida.",
        from: coverageDate,
      });
      setCoverageOpen(false);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function confirm() {
    if (!preview || busy) return;
    setBusy(true);
    try {
      await onSave(preview.data, preview.message);
      setPreview(null);
      setDirty(false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const previewWeeks = useMemo(() => {
    if (!preview) return [];
    const lookup = engineIndex(preview.data);
    return Array.from(
      { length: Math.max(2, week.employees.length) },
      (_, index) =>
        getWeek(preview.data, addDays(preview.from, index * 7), lookup),
    );
  }, [preview, week.employees.length]);
  const previewDeficits = previewWeeks.flatMap((item) =>
    item.days.filter((day) => !day.closed && day.working.length < day.minimum),
  );

  return (
    <div className="planning-page">
      <PageHeading
        title="Planejar equipe"
        description="Horários de funcionamento, movimento e preferências das pessoas, para saber quanta gente a operação precisa."
      />
      <div className="planning-savebar">
        <span>
          <Badge tone={dirty ? "amber" : "green"}>
            {dirty
              ? "Alterações por salvar"
              : data.settings.planning
                ? "Dados salvos"
                : "Comece por aqui"}
          </Badge>{" "}
          <small>Estudos e sugestões não alteram a escala sozinhos.</small>
        </span>
        <button
          className="button primary"
          onClick={review}
          disabled={busy || Boolean(estimate.error)}
        >
          <Save size={16} /> Revisar e salvar
        </button>
      </div>
      <CapacityPanel
        data={data}
        monday={monday}
        onSave={onSave}
        onAskSalary={onAskSalary}
        onSchedule={onSchedule}
      />
      <div
        className="planning-tabs"
        role="tablist"
        aria-label="Etapas do planejamento"
      >
        {(
          [
            { id: "continuous", label: "1. Horários e equipe", icon: Clock3 },
            { id: "demand", label: "2. Movimento", icon: BarChart3 },
            { id: "people", label: "3. Pessoas", icon: HeartHandshake },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            role="tab"
            id={`tab-${id}`}
            aria-controls={`panel-${id}`}
            aria-selected={tab === id}
            key={id}
            onClick={() => {
              setTab(id);
              setError("");
            }}
            onKeyDown={(event) => {
              const tabs = ["continuous", "demand", "people"] as const;
              const index = tabs.indexOf(id);
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % 3
                  : event.key === "ArrowLeft"
                    ? (index + 2) % 3
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? 2
                        : -1;
              if (next < 0) return;
              event.preventDefault();
              setTab(tabs[next]);
              setError("");
              document.getElementById(`tab-${tabs[next]}`)?.focus();
            }}
            tabIndex={tab === id ? 0 : -1}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>
      {error && (
        <div role="alert">
          <Notice tone="red">{error}</Notice>
        </div>
      )}
      {estimate.error && <Notice tone="amber">{estimate.error}</Notice>}
      {tab === "demand" && (
        <section
          role="tabpanel"
          id="panel-demand"
          aria-labelledby="tab-demand"
          className="planning-panel"
        >
          <div className="planning-card">
            <div className="planning-section-title">
              <span className="planning-icon">
                <BarChart3 size={22} />
              </span>
              <div>
                <h2>Comece pelo seu movimento</h2>
                <p>Seu histórico vale mais que um palpite sobre o setor.</p>
              </div>
            </div>
            {(!knownSector || !composed) && (
              <Field label="Qual é o seu tipo de negócio?">
                <select
                  value={draft.sector}
                  onChange={(event) =>
                    change(
                      "sector",
                      event.target.value as PlanningSettings["sector"],
                    )
                  }
                >
                  {Object.entries(labels).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <p className="planning-tip">
              <Lightbulb size={18} />
              {sectorTips[draft.sector]}
            </p>
            {composed ? (
              <p className="muted">
                Dias de funcionamento vêm da sua escala:{" "}
                <strong>
                  {effectiveDraft.operatingDays
                    .map((day) => shortDays[day])
                    .join(", ")}
                </strong>
                . Para mudar os dias da escala, abra{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => onSchedule("hours")}
                >
                  Montar escala
                </button>
                .
              </p>
            ) : (
              <>
                <Field label="Em quais dias o negócio funciona?">
                  <DayPicker
                    label="Funcionamento"
                    value={
                      draft.staffing
                        ? staffingOperatingDays(draft.staffing)
                        : draft.operatingDays
                    }
                    disabled={Boolean(draft.staffing)}
                    onChange={(days) => change("operatingDays", days)}
                  />
                </Field>
                {draft.staffing && (
                  <p className="muted">
                    Dias definidos pelos horários, incluindo a continuação da
                    madrugada.{" "}
                    <button
                      className="text-button"
                      onClick={() => setTab("continuous")}
                    >
                      Alterar em Horários e equipe
                    </button>
                  </p>
                )}
                <p className="muted">
                  Essa escolha é para o estudo. Para mudar os dias da escala,
                  abra{" "}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onSchedule("hours")}
                  >
                    Montar escala
                  </button>
                  .
                </p>
              </>
            )}
            <div className="planning-fields">
              <Field label="Minutos por atendimento ou tarefa">
                <input
                  type="number"
                  min="0.1"
                  max="1440"
                  step="0.1"
                  value={draft.minutesPerTask}
                  onChange={(event) =>
                    change("minutesPerTask", Number(event.target.value))
                  }
                />
              </Field>
              <Field label="Horas disponíveis por pessoa no dia">
                <input
                  type="number"
                  min="0.1"
                  max="16"
                  step="0.1"
                  value={draft.productiveHoursPerDay}
                  onChange={(event) =>
                    change("productiveHoursPerDay", Number(event.target.value))
                  }
                />
              </Field>
            </div>
            <p className="muted">
              Valores iniciais são exemplos editáveis. Use horas líquidas,
              descontando intervalos. Meça tarefas semelhantes e não use
              faturamento como quantidade.
            </p>
            <details
              className="planning-details"
              open={
                data.settings.experienceLevel === "complete" ? true : undefined
              }
            >
              <summary>Ajustar a margem e entender o cálculo</summary>
              <div className="planning-fields">
                <Field label="Capacidade utilizada (%)">
                  <input
                    type="number"
                    min="10"
                    max="100"
                    step="1"
                    value={Math.round(draft.occupancyTarget * 100)}
                    onChange={(event) =>
                      change(
                        "occupancyTarget",
                        Number(event.target.value) / 100,
                      )
                    }
                  />
                </Field>
                <Field label="Percentil do movimento (%)">
                  <input
                    type="number"
                    min="50"
                    max="99"
                    step="1"
                    value={Math.round(draft.demandQuantile * 100)}
                    onChange={(event) =>
                      change("demandQuantile", Number(event.target.value) / 100)
                    }
                  />
                </Field>
                <Field label="Mínimo operacional de pessoas">
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    value={draft.minimumStaff}
                    onChange={(event) =>
                      change("minimumStaff", Number(event.target.value))
                    }
                  />
                </Field>
              </div>
              <p>
                80% de capacidade deixa 20% do tempo líquido para variações. O
                percentil de 80% seleciona um volume que alcança pelo menos 80%
                dos registros daquele dia; não garante o futuro nem o tempo de
                fila.
              </p>
              <p className="planning-formula">
                Pessoas = arredondar para cima (volume do percentil × minutos
                por tarefa ÷ horas disponíveis ÷ 60 ÷ capacidade utilizada),
                respeitando o mínimo.
              </p>
            </details>
          </div>
          <div className="planning-card">
            <h2>Registre um dia de cada vez</h2>
            <p>
              Quanto aconteceu, de verdade? Zero é um registro válido. Dias sem
              informação ficam sem estimativa.
            </p>
            <form
              className="planning-record"
              onSubmit={(event) => {
                event.preventDefault();
                record(`${date};${volume}`);
              }}
            >
              <Field label="Data do movimento">
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </Field>
              <Field label="Quantidade de atendimentos ou tarefas">
                <input
                  type="number"
                  required
                  min="0"
                  max="10000000"
                  step="any"
                  value={volume}
                  onChange={(event) => setVolume(event.target.value)}
                  placeholder="Ex.: 120"
                />
              </Field>
              <button type="submit" className="button secondary">
                <Plus size={16} /> Adicionar dia
              </button>
            </form>
            <details className="planning-details">
              <summary>Colar vários dias de uma planilha</summary>
              <Field label="Registros de movimento">
                <textarea
                  rows={5}
                  value={bulk}
                  onChange={(event) => setBulk(event.target.value)}
                  placeholder={"2026-11-16;120\n2026-11-17;95"}
                />
              </Field>
              <p>
                Uma linha por dia: data;quantidade, sem cabeçalho. Aceita data
                brasileira e colunas separadas por tabulação. Datas repetidas
                são recusadas para evitar contagem em dobro.
              </p>
              <button className="button secondary" onClick={() => record(bulk)}>
                Adicionar registros
              </button>
            </details>
            <button
              className="text-button"
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen(!historyOpen)}
            >
              {historyOpen ? "Ocultar" : "Ver"} {draft.observations.length}{" "}
              registros
            </button>
            {historyOpen && (
              <div className="planning-records">
                {[...draft.observations]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((row) => (
                    <div key={row.date}>
                      <span>{fmt(row.date)}</span>
                      <strong>{number(row.volume)} tarefas</strong>
                      <button
                        className="icon-button"
                        aria-label={`Remover registro de ${fmt(row.date)}`}
                        onClick={() =>
                          change(
                            "observations",
                            draft.observations.filter(
                              (item) => item.date !== row.date,
                            ),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
          <div className="planning-card planning-results">
            <div className="planning-section-title">
              <span className="planning-icon">
                <Users size={22} />
              </span>
              <div>
                <h2>O que os registros mostram</h2>
                <p>
                  {peakNames
                    ? `Maior média entre os dias informados: ${peakNames}.`
                    : "Ainda não sabemos qual dia tem mais movimento."}
                </p>
              </div>
            </div>
            {!completeDays && (
              <Notice tone="neutral">
                Preencha todos os dias de funcionamento para comparar a semana.
                Não presumimos que sábado é o mais movimentado.
              </Notice>
            )}
            <div className="planning-table-wrap">
              <table className="planning-table">
                <caption>
                  Estimativa diária de pessoas por volume de trabalho
                </caption>
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th>Pessoas estimadas</th>
                    <th>Registros</th>
                    <th>Média</th>
                    <th>Volume de referência</th>
                  </tr>
                </thead>
                <tbody>
                  {estimate.result?.days.map((day) => (
                    <tr key={day.weekday}>
                      <th>{shortDays[day.weekday]}</th>
                      <td>
                        <strong>
                          {day.open
                            ? (day.recommendedStaff ?? "Sem dados")
                            : "Fechado no estudo"}
                        </strong>
                        {day.open && day.samples > 0 && day.samples < 8 && (
                          <small>Amostra inicial</small>
                        )}
                      </td>
                      <td>{day.samples}</td>
                      <td>{number(day.mean)}</td>
                      <td>{number(day.quantile)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Estimativa pelo volume total do dia. Confira também picos de
              movimento, funções e pausas.
            </p>
            <details className="planning-details planning-explanations">
              <summary>O que considerar antes de decidir</summary>
              {estimate.result?.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </details>
            <button
              className="button secondary"
              disabled={
                dirty ||
                !estimate.result?.days.some(
                  (day) => day.open && day.recommendedStaff !== null,
                )
              }
              onClick={() => {
                setError("");
                if (composed && estimate.result) {
                  try {
                    const need = needFromMovement(
                      estimate.result.days,
                      version,
                    );
                    onSchedule("need", {
                      need,
                      why: "Estes mínimos vieram dos registros de movimento em Planejar equipe.",
                    });
                  } catch (cause) {
                    setError((cause as Error).message);
                  }
                  return;
                }
                setCoverageOpen(true);
              }}
            >
              Revisar mínimos para a escala <ArrowRight size={16} />
            </button>
            {dirty && (
              <p className="muted">
                Salve o estudo antes de levar os mínimos para a escala.
              </p>
            )}
            <details className="planning-details">
              <summary>Como avaliar a precisão com o tempo</summary>
              <p>
                A validação usa somente dias anteriores para estimar o próximo
                dia equivalente. Não usamos dados futuros para melhorar
                artificialmente o resultado.
              </p>
              {historical && historical.evaluated > 0 ? (
                <div className="planning-metrics">
                  <span>
                    <strong>{historical.evaluated}</strong> previsões históricas
                    avaliadas
                  </span>
                  <span>
                    <strong>{number(historical.mae)}</strong> tarefas de erro
                    absoluto médio da média histórica
                  </span>
                  <span>
                    <strong>
                      {number(
                        historical.observedQuantileCoverage === null
                          ? null
                          : historical.observedQuantileCoverage * 100,
                      )}
                      %
                    </strong>{" "}
                    dos valores ficaram até o percentil previsto
                  </span>
                </div>
              ) : (
                <p>
                  Sem histórico suficiente para medir erro. Registre ao menos
                  cinco ocorrências do mesmo dia da semana para iniciar essa
                  comparação.
                </p>
              )}
              {historical?.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </details>
          </div>
        </section>
      )}
      {tab === "people" && (
        <section
          role="tabpanel"
          id="panel-people"
          aria-labelledby="tab-people"
          className="planning-panel"
        >
          <div className="planning-card">
            <div className="planning-section-title">
              <span className="planning-icon">
                <HeartHandshake size={22} />
              </span>
              <div>
                <h2>Uma boa escala também escuta</h2>
                <p>
                  Uma preferência é um pedido. Uma indisponibilidade é um
                  limite.
                </p>
              </div>
            </div>
            <Notice tone="neutral">
              Não é preciso registrar o motivo pessoal. Combine os dias com cada
              pessoa. As preferências ficam no planejamento privado, fora do
              relatório da equipe.
            </Notice>
            <Field label="Aplicar mudanças de disponibilidade a partir de">
              <input
                type="date"
                value={effectiveFrom}
                disabled={!availabilityChanged}
                onChange={(event) => {
                  setEffectiveFrom(event.target.value);
                  setDirty(true);
                }}
              />
            </Field>
            <p className="muted">
              A data fica disponível quando você altera os dias em que alguém
              não pode trabalhar. Escolha uma segunda-feira. Versões anteriores
              e escalas já publicadas são preservadas; para mudar uma
              publicação, abra uma revisão.
            </p>
            <div className="planning-people">
              {data.employees
                .filter((person) => person.active)
                .map((person) => (
                  <article className="planning-person" key={person.id}>
                    <h3>{person.name}</h3>
                    <Field label="Prefere folgar">
                      <DayPicker
                        label={`${person.name} prefere folgar`}
                        value={preference(person.id).preferredOffDays}
                        onChange={(days) =>
                          changePreference(person.id, "preferredOffDays", days)
                        }
                      />
                    </Field>
                    <details>
                      <summary>
                        Tem algum dia em que não pode trabalhar?
                      </summary>
                      <DayPicker
                        label={`${person.name} não pode trabalhar`}
                        value={preference(person.id).unavailableDays}
                        onChange={(days) =>
                          changePreference(person.id, "unavailableDays", days)
                        }
                      />
                      <p>
                        Esse limite retira a pessoa do serviço, mesmo se faltar
                        cobertura. Confira o impacto antes de salvar.
                      </p>
                    </details>
                  </article>
                ))}
            </div>
          </div>
          <div className="planning-card">
            <h2>Conciliar os pedidos desta semana</h2>
            <p>
              Semana de {fmt(monday)}:{" "}
              <strong>
                {preferenceEvaluation.satisfied} de{" "}
                {preferenceEvaluation.requested}
              </strong>{" "}
              pedidos de folga atendidos pela escala{" "}
              {dirty ? "atual, comparada aos pedidos em edição" : "atual"}.
            </p>
            <p>
              Procuro trocas entre duas pessoas, preservando as regras
              verificadas. É uma busca limitada; pode haver soluções com mais
              mudanças.
            </p>
            {preferenceEvaluation.conflicts.length > 0 && (
              <Notice tone="amber">
                Há {preferenceEvaluation.conflicts.length} incompatibilidades
                entre os limites informados e esta semana. Confira a vigência e
                as publicações protegidas.
              </Notice>
            )}
            <button
              className="button secondary"
              disabled={dirty || busy}
              onClick={() => {
                try {
                  setSuggestions(
                    suggestPreferenceSwaps(data, monday, draft.preferences),
                  );
                } catch (cause) {
                  setError((cause as Error).message);
                }
              }}
            >
              <HeartHandshake size={17} /> Buscar trocas possíveis
            </button>
            {dirty && (
              <p className="muted">
                Salve as preferências para buscar sugestões sobre a escala
                atualizada.
              </p>
            )}
            {suggestions && (
              <div className="planning-suggestions">
                <p>
                  {suggestions.evaluated} pares avaliados. {suggestions.reason}
                </p>
                {suggestions.suggestions.map((item) => (
                  <article
                    key={`${item.input.employeeA}-${item.input.employeeB}`}
                  >
                    <h3>
                      {
                        week.employees.find(
                          (person) => person.id === item.input.employeeA,
                        )?.name
                      }{" "}
                      ↔{" "}
                      {
                        week.employees.find(
                          (person) => person.id === item.input.employeeB,
                        )?.name
                      }
                    </h3>
                    <p>
                      Pedidos atendidos: {item.satisfiedBefore} →{" "}
                      {item.satisfiedAfter}.
                    </p>
                    {item.warnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))}
                    <button
                      className="button secondary"
                      onClick={() => setSwap(item.input)}
                    >
                      Conferir troca
                    </button>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
      {tab === "continuous" && (
        <section
          role="tabpanel"
          id="panel-continuous"
          aria-labelledby="tab-continuous"
          className="planning-panel"
        >
          <StaffingPlanner
            data={data}
            monday={monday}
            value={draft.staffing}
            onChange={(value) => change("staffing", value)}
            onNavigate={onNavigate}
            onSchedule={onSchedule}
          />
        </section>
      )}
      {dirty && (
        <div className="planning-bottom-save">
          <button
            className="button primary"
            disabled={busy || Boolean(estimate.error)}
            onClick={review}
          >
            <Save size={16} /> Revisar e salvar alterações
          </button>
        </div>
      )}
      <section className="planning-coach">
        <div>
          <Lightbulb size={22} />
          <h2>Uma ajudinha para decidir</h2>
          <Badge tone="green">Local e gratuita</Badge>
        </div>
        <p>
          Orientação calculada pelos seus dados e por regras claras. Sem IA
          generativa, conta ou envio de informações.
        </p>
        <div className="planning-help-options">
          {[
            "Qual dia pede mais atenção?",
            "Quantas pessoas preciso?",
            "Como conciliar a quinta-feira?",
            "Como abrir nos sete dias?",
          ].map((question, index) => (
            <button
              className="button secondary"
              key={question}
              onClick={() =>
                setHelp(
                  [
                    peakNames
                      ? `A maior média observada foi em ${peakNames}. ${completeDays ? "Compare também o volume de referência e os picos dentro do dia." : "Faltam dados de outros dias; ainda não dá para concluir qual é o maior da semana inteira."}`
                      : "Comece anotando a quantidade de atendimentos por data. Sem isso, não vou escolher um dia movimentado por você.",
                    "Na aba Movimento, informe o tempo por tarefa e horas disponíveis. A tabela transforma o volume observado em pessoas por dia. Em Horários e equipe, informe a abertura e quantas pessoas precisam estar juntas: a sugestão vem com turnos, pausas e folgas conferidos no estudo. Confira também as funções e os limites de cada colaborador.",
                    "Em Pessoas, marque quinta em Prefere folgar. Se for um limite combinado que impede trabalhar, use Não pode trabalhar. Salve e confira as trocas possíveis; se faltar cobertura, ajuste a operação ou a equipe sem apagar o limite da pessoa.",
                    "O negócio abrir sete dias não significa cada pessoa trabalhar sete dias. Distribua folgas entre a equipe, confira cobertura e descanso. Em Horários e equipe, teste abrir novos dias ou funcionar 24 horas para ver quantas pessoas seriam precisas, com turnos e pausas. O estudo também mostra onde a sua escala atual deixa horários descobertos.",
                  ][index],
                )
              }
            >
              {question}
            </button>
          ))}
        </div>
        {help && (
          <p className="planning-answer" role="status">
            {help}
          </p>
        )}
      </section>
      {coverageOpen && (
        <Dialog
          title="Levar o estudo para a escala"
          subtitle="Muda os mínimos necessários; não contrata pessoas nem muda folgas automaticamente."
          onClose={() => setCoverageOpen(false)}
        >
          <Field label="Início dos novos mínimos">
            <input
              type="date"
              min={earliestRuleChangeDate(data)}
              value={coverageDate}
              onChange={(event) => setCoverageDate(event.target.value)}
            />
          </Field>
          <p>
            Dias sem dados conservam o mínimo atual. Confira as estimativas e o
            funcionamento antes de confirmar.
          </p>
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setCoverageOpen(false)}
            >
              Cancelar
            </button>
            <button className="button primary" onClick={reviewCoverage}>
              Ver impacto
            </button>
          </div>
        </Dialog>
      )}
      {preview && (
        <Dialog
          title={preview.title}
          subtitle={`Confira a escala desde ${fmt(preview.from)}. Publicações permanecem protegidas.`}
          onClose={() => !busy && setPreview(null)}
          wide
        >
          <p>
            Confira {previewWeeks.length} semanas desse período. Salvar não
            garante que a escala fique viável: os conflitos continuam visíveis.
          </p>
          <div className="planning-preview">
            <table className="planning-table">
              <thead>
                <tr>
                  <th>Dia da primeira semana</th>
                  <th>Em serviço</th>
                  <th>Mínimo</th>
                  <th>Indisponíveis</th>
                </tr>
              </thead>
              <tbody>
                {previewWeeks[0]?.days.map((day) => (
                  <tr key={day.date}>
                    <th>{DAY_NAMES[day.weekday]}</th>
                    <td>{day.closed ? "Fechado" : day.working.length}</td>
                    <td>{day.minimum}</td>
                    <td>{day.unavailable.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {previewDeficits.length ? (
            <Notice tone="amber">
              {previewDeficits.length} dias abaixo do mínimo nas{" "}
              {previewWeeks.length} semanas conferidas. Pessoas indisponíveis
              continuam fora do serviço. Revise equipe, cobertura ou operação.
            </Notice>
          ) : (
            <Notice tone="green">
              Nenhum déficit de cobertura nesse período. Confira também
              jornadas, feriados e funções.
            </Notice>
          )}
          {previewWeeks.some((item) =>
            item.issues.some((issue) => issue.code !== "coverage"),
          ) && (
            <Notice tone="amber">
              Há outros avisos de jornada, feriados ou ajustes nessas semanas.
              Eles continuam disponíveis na escala.
            </Notice>
          )}
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setPreview(null)}
            >
              Voltar e ajustar
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void confirm()}
            >
              <Check size={17} />
              {busy ? "Salvando…" : "Confirmar planejamento"}
            </button>
          </div>
        </Dialog>
      )}
      {swap && (
        <AdjustmentDialog
          kind="swap"
          data={data}
          monday={monday}
          initialSwap={swap}
          onClose={() => setSwap(null)}
          onSave={async (next, message) => {
            await onSave(next, message);
            setSuggestions(null);
          }}
        />
      )}
    </div>
  );
}
