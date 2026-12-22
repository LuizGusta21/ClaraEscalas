import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Minus, Plus } from "lucide-react";
import type { AppData, CostSettings, StaffingPolicy } from "../../domain/types";
import { applySegment, SEGMENTS, segmentOf } from "../../domain/segments";
import {
  defaultStaffingPolicy,
  MAX_POLICY_OVERTIME_HOURS,
  SHORTFALL_OPTIONS,
} from "../../domain/staffingPolicy";
import {
  CHARGE_PRESETS,
  chargePresetOf,
  MAX_DAILY_OVERTIME_HOURS,
  type ChargePreset,
} from "../../domain/laborRules";
import { costSettings } from "../../domain/overtime";
import {
  MONTH_NAMES,
  MONTH_PARTS,
  MONTH_SHORT,
  PROFILE_MAX_PEOPLE,
  PROFILE_NOTE_LIMIT,
  peakPeople,
  startingProfile,
  type DemandProfile,
  type ProfileLevel,
} from "../../domain/demandProfile";
import { DAY_NAMES, SHORT_DAYS } from "../../domain/dates";
import {
  employeesForWeek,
  modelForWeek,
  openDaysOf,
  workDaysOf,
} from "../../domain/rotation";
import { Dialog, Notice } from "../../components/ui";
import NumberInput from "../../components/NumberInput";
import ProfileGlance, {
  MonthShape,
  WeekShape,
  YearShape,
} from "./ProfileGlance";
import "./suggestions.css";

type StepId =
  | "business"
  | "week"
  | "month"
  | "year"
  | "people"
  | "coverage"
  | "summary";
const ALL_STEPS: readonly { id: StepId; label: string }[] = [
  { id: "business", label: "Negócio" },
  { id: "week", label: "Semana" },
  { id: "month", label: "Mês" },
  { id: "year", label: "Ano" },
  { id: "people", label: "Pessoas" },
  { id: "coverage", label: "Cobertura" },
  { id: "summary", label: "Resumo" },
];
const COMPOSED_STEPS: readonly { id: StepId; label: string }[] = [
  { id: "month", label: "Mês" },
  { id: "year", label: "Ano" },
  { id: "coverage", label: "Cobertura" },
  { id: "summary", label: "Resumo" },
];
/** Extra answers saved with the profile (2.5). */
export interface QuestionnaireExtras {
  staffingPolicy: StaffingPolicy;
  businessSegment?: string;
  costs?: CostSettings;
}
/** "1.800,50" or "1800" → 1800.5; undefined when empty or invalid. */
function parseMoney(text: string): number | undefined {
  const clean = text.replace(/[R$\s]/g, "");
  if (!clean) return undefined;
  const value = Number(
    clean.includes(",")
      ? clean.replace(/\./g, "").replace(",", ".")
      : /^\d{1,3}(\.\d{3})+$/.test(clean)
        ? clean.replace(/\./g, "")
        : clean,
  );
  return Number.isFinite(value) && value > 0 ? value : undefined;
}
const PEOPLE_KEYS = ["calmPeople", "normalPeople", "busyPeople"] as const;
type PeopleKey = (typeof PEOPLE_KEYS)[number];

function ChipRow({
  label,
  options,
  isOn,
  onToggle,
}: {
  label: string;
  options: { value: number; label: string; full: string }[];
  isOn: (value: number) => boolean;
  onToggle: (value: number) => void;
}) {
  return (
    <div className="q-chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className="q-chip"
          aria-pressed={isOn(option.value)}
          aria-label={`${label}: ${option.full}`}
          onClick={() => onToggle(option.value)}
        >
          {isOn(option.value) && <Check size={14} strokeWidth={2.6} />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Stepper({
  label,
  hint,
  value,
  onChange,
  min = 1,
  max = PROFILE_MAX_PEOPLE,
  unit = "pessoas",
  less = "uma pessoa a menos",
  more = "uma pessoa a mais",
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  unit?: string;
  less?: string;
  more?: string;
}) {
  return (
    <div className="q-stepper" role="group" aria-label={label}>
      <span className="q-stepper-label">
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <span className="q-stepper-controls">
        <button
          type="button"
          className="icon-button"
          aria-label={`${label}: ${less}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          <Minus size={16} />
        </button>
        <output aria-live="polite" aria-label={`${label}: ${value} ${unit}`}>
          {value}
        </output>
        <button
          type="button"
          className="icon-button"
          aria-label={`${label}: ${more}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          <Plus size={16} />
        </button>
      </span>
    </div>
  );
}

/**
 * Seven short questions, one per screen, each with a live picture of the
 * answer. The first answers come from the minimums already saved (see
 * startingProfile), or from the type of business when the manager picks one,
 * so skipping a question is always safe. The last questions say how missing
 * people should be covered (overtime, hiring or fewer people) and, optionally,
 * the salary and charges for the estimates.
 */
export default function ProfileQuestionnaire({
  data,
  onClose,
  onSave,
  saving,
}: {
  data: AppData;
  onClose: () => void;
  onSave: (
    profile: DemandProfile,
    extras: QuestionnaireExtras,
  ) => Promise<boolean>;
  saving: boolean;
}) {
  const context = useMemo(() => {
    const lastRule = data.modelVersions
      .map((version) => version.effectiveFrom)
      .sort()
      .at(-1)!;
    const version = modelForWeek(data, lastRule);
    return {
      version,
      openDays: openDaysOf(version),
      team: employeesForWeek(data, lastRule).length,
      workDays: workDaysOf(version),
    };
  }, [data]);
  const composed = Boolean(context.version.brief);
  const steps = composed ? COMPOSED_STEPS : ALL_STEPS;
  const [step, setStep] = useState(0);
  const currentStep = steps[step]?.id ?? "summary";
  const [error, setError] = useState("");
  const [segment, setSegment] = useState(data.settings.businessSegment ?? "");
  const [draft, setDraft] = useState<DemandProfile>(() => {
    if (data.settings.demandProfile) return data.settings.demandProfile;
    const start = startingProfile(
      context.version.coverage,
      context.openDays,
      new Date().toISOString(),
    );
    const known = segmentOf(data.settings.businessSegment);
    return known ? applySegment(start, known, context.openDays) : start;
  });
  const [policy, setPolicy] = useState<StaffingPolicy>(
    () =>
      data.settings.staffingPolicy ??
      defaultStaffingPolicy(new Date().toISOString()),
  );
  const savedCosts = data.settings.costs;
  const [salaryText, setSalaryText] = useState(
    savedCosts?.defaultMonthlySalary
      ? String(savedCosts.defaultMonthlySalary).replace(".", ",")
      : "",
  );
  const [chargeChoice, setChargeChoice] = useState<ChargePreset["id"]>(() =>
    chargePresetOf(savedCosts?.chargesPercent),
  );
  const [customCharges, setCustomCharges] = useState(
    savedCosts?.chargesPercent ?? 35,
  );
  // First answers read from the saved minimums (or the type of business): say so.
  const [prefilled, setPrefilled] = useState<"minimums" | "segment" | null>(
    () =>
      data.settings.demandProfile
        ? null
        : segmentOf(data.settings.businessSegment)
          ? "segment"
          : draft.weekdays.some((level) => level !== 0)
            ? "minimums"
            : null,
  );
  function chooseSegment(id: string) {
    const chosen = segmentOf(id);
    setSegment(id);
    if (!chosen) return;
    setDraft((current) => applySegment(current, chosen, context.openDays));
    setPrefilled("segment");
  }
  const openWeekdays = context.openDays.map((day) => ({
    value: day,
    label: SHORT_DAYS[day],
    full: DAY_NAMES[day],
  }));
  const months = MONTH_SHORT.map((label, value) => ({
    value,
    label,
    full: MONTH_NAMES[value],
  }));
  const setLevel = (
    key: "weekdays" | "monthParts" | "months",
    index: number,
    level: ProfileLevel,
  ) =>
    setDraft((current) => {
      const values = [...current[key]];
      values[index] = values[index] === level ? 0 : level;
      return { ...current, [key]: values };
    });
  const setPeople = (key: PeopleKey, value: number) =>
    setDraft((current) => {
      const next = {
        ...current,
        [key]: Math.max(1, Math.min(PROFILE_MAX_PEOPLE, value)),
      };
      // Keep calm ≤ normal ≤ busy by moving the neighbours along.
      const order = PEOPLE_KEYS.indexOf(key);
      for (let i = order + 1; i < 3; i++)
        next[PEOPLE_KEYS[i]] = Math.max(
          next[PEOPLE_KEYS[i]],
          next[PEOPLE_KEYS[i - 1]],
        );
      for (let i = order - 1; i >= 0; i--)
        next[PEOPLE_KEYS[i]] = Math.min(
          next[PEOPLE_KEYS[i]],
          next[PEOPLE_KEYS[i + 1]],
        );
      return next;
    });
  // Any open weekday, part of the month or month marked with this level.
  const marked = (level: ProfileLevel) =>
    context.openDays.some((day) => draft.weekdays[day] === level) ||
    draft.monthParts.includes(level) ||
    draft.months.includes(level);
  const average =
    context.openDays.length > 0
      ? (context.team * context.workDays) / context.openDays.length
      : 0;
  const last = step === steps.length - 1;
  async function save() {
    setError("");
    const note = draft.note?.trim();
    const salary = parseMoney(salaryText);
    if (salaryText.trim() && salary === undefined) {
      setError("Confira o salário: use só números, por exemplo 1.800.");
      return;
    }
    const chargesPercent =
      chargeChoice === "custom"
        ? customCharges
        : CHARGE_PRESETS.find((preset) => preset.id === chargeChoice)?.percent;
    const touchesCosts =
      savedCosts !== undefined ||
      salary !== undefined ||
      Boolean(chargesPercent);
    const base = costSettings(data.settings);
    const costs: CostSettings | undefined = touchesCosts
      ? {
          monthlyDivisor: base.monthlyDivisor,
          overtimePercent: base.overtimePercent,
          sundayHolidayPercent: base.sundayHolidayPercent,
          salaries: base.salaries ?? {},
          ...(salary !== undefined
            ? { defaultMonthlySalary: salary }
            : base.defaultMonthlySalary !== undefined && salaryText.trim()
              ? { defaultMonthlySalary: base.defaultMonthlySalary }
              : {}),
          ...(chargesPercent ? { chargesPercent, overtimeReflex: true } : {}),
        }
      : undefined;
    const extras: QuestionnaireExtras = {
      staffingPolicy: { ...policy, updatedAt: new Date().toISOString() },
      ...(segmentOf(segment) ? { businessSegment: segment } : {}),
      ...(costs ? { costs } : {}),
    };
    const profile: DemandProfile = {
      weekdays: draft.weekdays,
      ...(draft.weekdayScale ? { weekdayScale: [...draft.weekdayScale] } : {}),
      monthParts: draft.monthParts,
      months: draft.months,
      holidayEves: draft.holidayEves,
      calmPeople: draft.calmPeople,
      normalPeople: draft.normalPeople,
      busyPeople: draft.busyPeople,
      ...(note ? { note } : {}),
      updatedAt: new Date().toISOString(),
    };
    try {
      if (!(await onSave(profile, extras)))
        setError("Não foi possível salvar agora. Tente de novo.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <Dialog
      title="Como é o seu movimento?"
      subtitle={
        composed
          ? "Quatro perguntas rápidas sobre as épocas do mês e do ano. O negócio, os dias da semana e quanta gente cada dia pede já vêm da sua escala."
          : "Sete perguntas rápidas. Se não souber alguma, deixe como está e continue."
      }
      onClose={onClose}
      wide
    >
      <div className="questionnaire">
        <ol className="q-progress" aria-label="Perguntas">
          {steps.map(({ id, label }, index) => (
            <li
              key={id}
              className={
                index === step ? "current" : index < step ? "done" : ""
              }
              aria-current={index === step ? "step" : undefined}
            >
              <button
                type="button"
                onClick={() => setStep(index)}
                aria-label={`${index + 1}. ${label}`}
              >
                <span>
                  {index < step ? (
                    <Check size={12} strokeWidth={3} />
                  ) : (
                    index + 1
                  )}
                </span>
                {label}
              </button>
            </li>
          ))}
        </ol>
        <div className="q-body" key={currentStep}>
          {currentStep === "business" && (
            <div className="q-step single">
              <div className="q-ask">
                <h3>Qual é o tipo do seu negócio?</h3>
                <p className="q-hint">
                  A Clara marca o que costuma acontecer nesse ramo. Nas próximas
                  perguntas você confirma ou muda. Se preferir, é só continuar.
                </p>
                <div
                  className="q-segments"
                  role="group"
                  aria-label="Tipo de negócio"
                >
                  {SEGMENTS.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className="q-segment"
                      aria-pressed={segment === item.id}
                      onClick={() => chooseSegment(item.id)}
                    >
                      <strong>
                        {segment === item.id && (
                          <Check size={14} strokeWidth={2.6} />
                        )}
                        {item.label}
                      </strong>
                      <small>{item.examples}</small>
                    </button>
                  ))}
                </div>
                {segmentOf(segment) && (
                  <p className="q-tip">{segmentOf(segment)!.tip}</p>
                )}
              </div>
            </div>
          )}
          {currentStep === "week" && (
            <div className="q-step">
              <div className="q-ask">
                <h3>Quais dias da semana costumam ser mais cheios?</h3>
                <ChipRow
                  label="Mais cheios"
                  options={openWeekdays}
                  isOn={(day) => draft.weekdays[day] === 1}
                  onToggle={(day) => setLevel("weekdays", day, 1)}
                />
                <h3>E os mais calmos?</h3>
                <ChipRow
                  label="Mais calmos"
                  options={openWeekdays}
                  isOn={(day) => draft.weekdays[day] === -1}
                  onToggle={(day) => setLevel("weekdays", day, -1)}
                />
                <p className="q-hint">
                  {prefilled === "segment"
                    ? `Já marcamos o comum para ${segmentOf(segment)?.label.toLowerCase() ?? "o seu ramo"}. Mude o que for diferente; o que ficar sem marcar conta como dia normal.`
                    : prefilled === "minimums"
                      ? "Já marcamos pelos mínimos que você salvou. Mude o que for diferente; o que ficar sem marcar conta como dia normal."
                      : "O que ficar sem marcar conta como dia normal."}
                </p>
              </div>
              <div className="q-preview" aria-hidden="true">
                <span>Sua semana</span>
                <WeekShape
                  levels={draft.weekdays}
                  openDays={context.openDays}
                />
              </div>
            </div>
          )}
          {currentStep === "month" && (
            <div className="q-step">
              <div className="q-ask">
                <h3>E ao longo do mês?</h3>
                <p className="q-hint">
                  Pagamentos, vencimentos e começo de mês costumam mudar o
                  movimento.
                </p>
                {MONTH_PARTS.map((part, index) => (
                  <fieldset className="q-part" key={part.label}>
                    <legend>
                      {part.label} <small>{part.range}</small>
                    </legend>
                    <div className="q-levels">
                      {([-1, 0, 1] as ProfileLevel[]).map((level) => (
                        <label
                          key={level}
                          className={
                            draft.monthParts[index] === level ? "selected" : ""
                          }
                        >
                          <input
                            type="radio"
                            name={`month-part-${index}`}
                            checked={draft.monthParts[index] === level}
                            onChange={() =>
                              setDraft((current) => {
                                const monthParts = [...current.monthParts];
                                monthParts[index] = level;
                                return { ...current, monthParts };
                              })
                            }
                          />
                          {level < 0
                            ? "Mais calmo"
                            : level > 0
                              ? "Mais cheio"
                              : "Normal"}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              <div className="q-preview" aria-hidden="true">
                <span>Seu mês</span>
                <MonthShape levels={draft.monthParts} />
              </div>
            </div>
          )}
          {currentStep === "year" && (
            <div className="q-step">
              <div className="q-ask">
                <h3>Tem meses mais cheios?</h3>
                <ChipRow
                  label="Meses mais cheios"
                  options={months}
                  isOn={(month) => draft.months[month] === 1}
                  onToggle={(month) => setLevel("months", month, 1)}
                />
                <h3>E meses mais calmos?</h3>
                <ChipRow
                  label="Meses mais calmos"
                  options={months}
                  isOn={(month) => draft.months[month] === -1}
                  onToggle={(month) => setLevel("months", month, -1)}
                />
                <p className="q-hint">
                  Festas, férias escolares, colheita, temporada… Se o ano é todo
                  parecido, é só continuar.
                </p>
              </div>
              <div className="q-preview" aria-hidden="true">
                <span>Seu ano</span>
                <YearShape levels={draft.months} />
              </div>
            </div>
          )}
          {currentStep === "people" && (
            <div className="q-step single">
              <div className="q-ask">
                <h3>Quantas pessoas cada tipo de dia pede?</h3>
                <p className="q-hint">
                  Gente trabalhando no dia, somando todos os horários.
                </p>
                <div className="q-people">
                  <Stepper
                    label="Dia calmo"
                    hint="dá conta com"
                    value={draft.calmPeople}
                    onChange={(value) => setPeople("calmPeople", value)}
                  />
                  <Stepper
                    label="Dia normal"
                    hint="pede"
                    value={draft.normalPeople}
                    onChange={(value) => setPeople("normalPeople", value)}
                  />
                  <Stepper
                    label="Dia cheio"
                    hint="pede"
                    value={draft.busyPeople}
                    onChange={(value) => setPeople("busyPeople", value)}
                  />
                </div>
                {marked(-1) && draft.calmPeople === draft.normalPeople && (
                  <p className="q-tip">
                    Você marcou dias ou épocas mais calmos, mas o dia calmo está
                    pedindo a mesma gente de um dia normal. Se der conta com
                    menos, diminua o dia calmo.
                  </p>
                )}
                {marked(1) && draft.busyPeople === draft.normalPeople && (
                  <p className="q-tip">
                    Você marcou dias ou épocas mais cheios, mas o dia cheio está
                    pedindo a mesma gente de um dia normal. Se pede mais,
                    aumente o dia cheio.
                  </p>
                )}
                <p className="q-peak">
                  Num <strong>dia de pico</strong>, quando um dia cheio cai numa
                  época mais cheia, a Clara considera{" "}
                  <strong>{peakPeople(draft)} pessoas</strong>.
                </p>
                <p className="q-capacity">
                  Hoje são {context.team} pessoas e cada uma trabalha{" "}
                  {context.workDays} dias por semana: em média{" "}
                  {average.toLocaleString("pt-BR", {
                    maximumFractionDigits: 1,
                  })}{" "}
                  por dia aberto.
                </p>
                <label className="q-check">
                  <input
                    type="checkbox"
                    checked={draft.holidayEves}
                    onChange={(event) =>
                      setDraft({ ...draft, holidayEves: event.target.checked })
                    }
                  />
                  A véspera de feriado costuma ser mais cheia
                </label>
              </div>
            </div>
          )}
          {currentStep === "coverage" && (
            <div className="q-step single">
              <div className="q-ask">
                <h3>Quando faltar gente, o que você prefere?</h3>
                <div
                  className="q-levels q-policy"
                  role="radiogroup"
                  aria-label="Quando faltar gente"
                >
                  {SHORTFALL_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className={
                        policy.whenShort === option.value ? "selected" : ""
                      }
                    >
                      <input
                        type="radio"
                        name="when-short"
                        checked={policy.whenShort === option.value}
                        onChange={() =>
                          setPolicy({ ...policy, whenShort: option.value })
                        }
                      />
                      <span>
                        <strong>{option.label}</strong>
                        <small>{option.detail}</small>
                      </span>
                    </label>
                  ))}
                </div>
                <Stepper
                  label="Hora extra por pessoa"
                  hint="no máximo, por semana"
                  value={policy.maxWeeklyOvertimeHours}
                  min={0}
                  max={MAX_POLICY_OVERTIME_HOURS}
                  unit="horas por semana"
                  less="uma hora a menos"
                  more="uma hora a mais"
                  onChange={(value) =>
                    setPolicy({
                      ...policy,
                      maxWeeklyOvertimeHours: Math.max(
                        0,
                        Math.min(MAX_POLICY_OVERTIME_HOURS, value),
                      ),
                    })
                  }
                />
                {policy.maxWeeklyOvertimeHours >
                  MAX_DAILY_OVERTIME_HOURS * 5 && (
                  <p className="q-tip">
                    Mais de {MAX_DAILY_OVERTIME_HOURS * 5} h por semana costuma
                    passar das 2 h extras por dia que a lei permite (CLT, art.
                    59) e cansa a equipe.
                  </p>
                )}
                <label className="q-check">
                  <input
                    type="checkbox"
                    checked={policy.partTimeOk}
                    onChange={(event) =>
                      setPolicy({ ...policy, partTimeOk: event.target.checked })
                    }
                  />
                  Contratar alguém de meio período para as folgas (folguista) é
                  uma opção
                </label>
                <div className="q-money">
                  <label className="field">
                    <span>Salário médio por pessoa (opcional)</span>
                    <input
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="Ex.: 1.800"
                      value={salaryText}
                      onChange={(event) => setSalaryText(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Encargos na conta</span>
                    <select
                      value={chargeChoice}
                      onChange={(event) =>
                        setChargeChoice(
                          event.target.value as ChargePreset["id"],
                        )
                      }
                    >
                      {CHARGE_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                          {preset.percent ? ` (≈ ${preset.percent}%)` : ""}
                        </option>
                      ))}
                      <option value="custom">Outro valor</option>
                    </select>
                  </label>
                  {chargeChoice === "custom" && (
                    <label className="field">
                      <span>Encargos (% do salário)</span>
                      <NumberInput
                        min={0}
                        max={150}
                        value={customCharges}
                        onChange={setCustomCharges}
                      />
                    </label>
                  )}
                </div>
                <p className="q-hint">
                  Salário e encargos ficam só com a gestão e servem para mostrar
                  quanto custa cada caminho, em reais. Com encargos, a hora
                  extra frequente também soma o reflexo no descanso semanal.
                </p>
              </div>
            </div>
          )}
          {currentStep === "summary" && (
            <div className="q-step single">
              <div className="q-ask">
                <h3>Pronto. Este é o seu movimento</h3>
                <ProfileGlance profile={draft} openDays={context.openDays} />
                <p className="q-people-line">
                  Calmo: {draft.calmPeople} · Normal: {draft.normalPeople} ·
                  Cheio: {draft.busyPeople} · Pico: {peakPeople(draft)} pessoas
                </p>
                <label className="field">
                  <span>
                    Algo mais que muda o movimento? (opcional, só você vê)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={PROFILE_NOTE_LIMIT}
                    value={draft.note ?? ""}
                    placeholder="Ex.: dia de pagamento da prefeitura, feira aos sábados"
                    onChange={(event) =>
                      setDraft({ ...draft, note: event.target.value })
                    }
                  />
                </label>
              </div>
            </div>
          )}
        </div>
        {error && <Notice tone="red">{error}</Notice>}
        <div className="q-footer">
          <span className="q-count">
            Pergunta {step + 1} de {steps.length}
          </span>
          <div className="dialog-actions">
            {step > 0 && (
              <button
                type="button"
                className="button secondary"
                onClick={() => setStep(step - 1)}
              >
                <ArrowLeft size={16} /> Voltar
              </button>
            )}
            {last ? (
              <button
                type="button"
                className="button primary"
                disabled={saving}
                onClick={save}
              >
                {saving ? "Salvando…" : "Salvar e ver sugestões"}{" "}
                <Check size={17} />
              </button>
            ) : (
              <button
                type="button"
                className="button primary"
                onClick={() => setStep(step + 1)}
              >
                Continuar <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
