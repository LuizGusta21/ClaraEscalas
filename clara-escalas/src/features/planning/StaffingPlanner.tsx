import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  Check,
  Clock3,
  Download,
  Lightbulb,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { AppData } from "../../domain/types";
import { DAY_NAMES } from "../../domain/dates";
import { employeesForWeek } from "../../domain/rotation";
import {
  validateStaffingInput,
  type StaffingInput,
  type StaffingResult,
  type StaffingShift,
} from "../../domain/staffing";
import { compareRosterToStaffing } from "../../domain/staffingComparison";
import {
  answersFromStudy,
  sameStudyHours,
  studyFromSchedule,
  studyIdeas,
} from "../../domain/staffingStudy";
import { Badge, Field, Notice } from "../../components/ui";
import { fmt } from "../../components/format";
import type { OpenSchedule } from "../schedule/answers";
import { Stepper } from "../schedule/controls";
import { onDays } from "../schedule/scheduleText";
import "./staffing.css";

interface Props {
  data: AppData;
  monday: string;
  value: StaffingInput | undefined;
  onChange: (value: StaffingInput) => void;
  onNavigate: (page: string) => void;
  /** Takes the hours of the study to Montar escala, as a suggestion. */
  onSchedule: OpenSchedule;
}
type Period = StaffingInput["days"][number]["periods"][number];
type Completed = { key: string; result: StaffingResult };
const DAY_MINUTES = 1440;
const WEEK_MINUTES = 10080;
const shortDays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const standardPeriod: Period = { start: "08:00", end: "18:00", posts: 1 };
const number = (value: number, digits = 1) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: digits });
const time = (minutes: number) => {
  const value = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${Math.floor(value / 60)
    .toString()
    .padStart(2, "0")}:${(value % 60).toString().padStart(2, "0")}`;
};
const clockChoices = Array.from({ length: 48 }, (_, index) => time(index * 30));
// A single disposable cache preserves the reviewed result when the parent saves
// and remounts the editor. The persisted source of truth is always the input.
let recentStudy: Completed | null = null;

function uniformDays(input: StaffingInput) {
  const open = input.days.filter((day) => day.periods.length);
  return open.every(
    (day) => JSON.stringify(day.periods) === JSON.stringify(open[0].periods),
  );
}

function PeriodEditor({
  periods,
  label,
  onChange,
}: {
  periods: Period[];
  label: string;
  onChange: (periods: Period[]) => void;
}) {
  const change = (index: number, key: keyof Period, value: string | number) =>
    onChange(
      periods.map((period, i) =>
        i === index ? { ...period, [key]: value } : period,
      ),
    );
  return (
    <div>
      {periods.map((period, index) => (
        <div className="staffing-period" key={index}>
          <div className="staffing-period-fields">
            <Field label={`Abre · ${label} ${index + 1}`}>
              <select
                value={period.start}
                onChange={(event) => change(index, "start", event.target.value)}
              >
                {clockChoices.map((clock) => (
                  <option key={clock}>{clock}</option>
                ))}
              </select>
            </Field>
            <Field label={`Fecha · ${label} ${index + 1}`}>
              <select
                value={period.end}
                onChange={(event) => change(index, "end", event.target.value)}
              >
                {[...clockChoices, "24:00"].map((clock) => (
                  <option key={clock}>{clock}</option>
                ))}
              </select>
            </Field>
            <button
              className="icon-button"
              aria-label={`Remover ${label} ${index + 1}`}
              onClick={() => onChange(periods.filter((_, i) => i !== index))}
            >
              <Trash2 size={17} />
            </button>
          </div>
          <Stepper
            label={`Pessoas juntas · ${label} ${index + 1}`}
            value={period.posts}
            onChange={(posts) => change(index, "posts", posts)}
            size="small"
          />
          {period.end < period.start && (
            <p>Termina na madrugada do dia seguinte.</p>
          )}
          {period.start === "00:00" && period.end === "24:00" && (
            <p>Aberto durante as 24 horas deste dia.</p>
          )}
        </div>
      ))}
      <div className="staffing-day-actions">
        <button
          className="button secondary"
          disabled={periods.length >= 4}
          onClick={() =>
            onChange([...periods, { start: "18:00", end: "22:00", posts: 1 }])
          }
        >
          <Plus size={16} /> Adicionar período
        </button>
        <button
          className="text-button"
          onClick={() =>
            onChange([
              { start: "00:00", end: "24:00", posts: periods[0]?.posts ?? 1 },
            ])
          }
        >
          Usar 24 horas
        </button>
      </div>
    </div>
  );
}

function shiftRange(shift: StaffingShift) {
  const extra =
    Math.floor(shift.endMinute / DAY_MINUTES) -
    Math.floor(shift.startMinute / DAY_MINUTES);
  return `${time(shift.startMinute)}–${time(shift.endMinute)}${extra ? " (+1 dia)" : ""}`;
}

function shiftCell(shifts: StaffingShift[], day: number) {
  const starts = shifts.filter(
    (shift) => Math.floor(shift.startMinute / DAY_MINUTES) === day,
  );
  const continuation = shifts
    .flatMap((shift) =>
      [-WEEK_MINUTES, 0].map((offset) => ({
        start: shift.startMinute + offset,
        end: shift.endMinute + offset,
      })),
    )
    .find(
      (shift) =>
        shift.start < day * DAY_MINUTES && shift.end > day * DAY_MINUTES,
    );
  if (!starts.length && !continuation)
    return <span className="staffing-free">Livre</span>;
  return (
    <>
      {continuation && <small>Da véspera até {time(continuation.end)}</small>}
      {starts.map((shift, index) => (
        <span className="staffing-shift" key={index}>
          {shiftRange(shift)}
          {shift.breakStartMinute !== null && shift.breakEndMinute !== null && (
            <small>
              Pausa {time(shift.breakStartMinute)}–{time(shift.breakEndMinute)}
              {Math.floor(shift.breakStartMinute / DAY_MINUTES) > day
                ? " no dia seguinte"
                : ""}
            </small>
          )}
        </span>
      ))}
    </>
  );
}

function exportStudy(result: StaffingResult, input: StaffingInput) {
  const rows: (string | number)[][] = [
    ["CLARA — estudo de dimensionamento; não é uma escala nominal publicada"],
    ["Equipe no plano", result.scheduledPeople ?? "Sem plano verificado"],
    [
      "Equipe com reserva estimada",
      result.recommendedPeople ?? "Sem estimativa",
    ],
    ["Reserva (%)", input.reserveFraction * 100],
    ["Limite de horas por semana", input.weeklyHoursPerPerson],
    ["Limite de horas líquidas por dia", input.maxDailyHours],
    ["Limite de dias de início de jornada", input.maxDaysPerWeek],
    ["Descanso entre jornadas (horas)", input.minRestHours],
    ["Pausa por jornada (minutos)", input.breakMinutes],
    [
      "Verificação",
      "Cobertura, pausas e limites do modelo; conferir regras e contratos aplicáveis",
    ],
    [],
    ["Funcionamento informado", "Abre", "Fecha", "Pessoas juntas"],
    ...input.days.flatMap((day) =>
      day.periods.map((period) => [
        DAY_NAMES[day.weekday],
        period.start,
        period.end,
        period.posts,
      ]),
    ),
    [],
    [
      "Pessoa",
      "Dia de início",
      "Início",
      "Fim",
      "Termina no dia seguinte",
      "Pausa início",
      "Pausa fim",
      "Horas líquidas",
    ],
    ...result.shifts.map((shift) => [
      `Pessoa ${shift.person + 1}`,
      DAY_NAMES[Math.floor(shift.startMinute / DAY_MINUTES)],
      time(shift.startMinute),
      time(shift.endMinute),
      Math.floor(shift.endMinute / DAY_MINUTES) >
      Math.floor(shift.startMinute / DAY_MINUTES)
        ? "Sim"
        : "Não",
      shift.breakStartMinute === null ? "" : time(shift.breakStartMinute),
      shift.breakEndMinute === null ? "" : time(shift.breakEndMinute),
      number(
        (shift.endMinute -
          shift.startMinute -
          ((shift.breakEndMinute ?? 0) - (shift.breakStartMinute ?? 0))) /
          60,
        2,
      ),
    ]),
  ];
  const safeCell = (value: string | number) => {
    const text = String(value);
    return `"${(/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
  };
  const blob = new Blob(
    ["\uFEFF", rows.map((row) => row.map(safeCell).join(";")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "CLARA-estudo-de-equipe.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function StaffingPlanner({
  data,
  monday,
  value,
  onChange,
  onNavigate,
  onSchedule,
}: Props) {
  // The schedule already answers hours, people and limits: the study starts
  // there, and only a study the manager kept replaces it.
  const saved = useMemo(() => studyFromSchedule(data, monday), [data, monday]);
  const input = value ?? saved;
  const asSchedule = sameStudyHours(input, saved);
  const ideas = useMemo(
    () => studyIdeas(input, (day) => onDays([day])),
    [input],
  );
  const wanted = asSchedule ? null : answersFromStudy(input);
  const key = JSON.stringify(input);
  const [customDays, setCustomDays] = useState(() => !uniformDays(input));
  const [completed, setCompleted] = useState<Completed | null>(() =>
    recentStudy?.key === key ? recentStudy : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [idea, setIdea] = useState("");
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const result = completed?.key === key ? completed.result : null;
  const configuredPeople = employeesForWeek(data, monday).length;
  const commonPeriods = input.days.find((day) => day.periods.length)
    ?.periods ?? [standardPeriod];
  const openDays = input.days.filter((day) => day.periods.length).length;
  const invalid = (() => {
    try {
      validateStaffingInput(input);
      return "";
    } catch (cause) {
      return (cause as Error).message;
    }
  })();
  const comparison = useMemo(() => {
    if (!result || invalid) return null;
    try {
      return compareRosterToStaffing(data, monday, input);
    } catch {
      return null;
    }
  }, [data, monday, input, result, invalid]);

  useEffect(
    () => () => {
      worker.current?.terminate();
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );

  function stop() {
    worker.current?.terminate();
    worker.current = null;
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = null;
    setBusy(false);
  }
  function update(next: StaffingInput) {
    stop();
    setError("");
    setIdea("");
    setCompleted(null);
    onChange(next);
  }
  function change<K extends keyof StaffingInput>(
    field: K,
    next: StaffingInput[K],
  ) {
    update({ ...input, [field]: next });
  }
  function periodsForDay(weekday: number, periods: Period[]) {
    change(
      "days",
      input.days.map((day) =>
        day.weekday === weekday ? { ...day, periods } : day,
      ),
    );
  }
  function sharedPeriods(periods: Period[]) {
    change(
      "days",
      input.days.map((day) =>
        day.periods.length
          ? { ...day, periods: structuredClone(periods) }
          : day,
      ),
    );
  }
  /** One tap: the new hours and the answer for them, without another button. */
  function tryDays(days: StaffingInput["days"], label: string) {
    const next = { ...input, days: structuredClone(days) };
    update(next);
    setCustomDays(!uniformDays(next));
    setIdea(label);
    generate(next);
  }
  function showResult(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    const target = document.getElementById("resultado-do-estudo");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
    target?.focus({ preventScroll: true });
  }
  function generate(study: StaffingInput = input) {
    stop();
    setError("");
    try {
      validateStaffingInput(study);
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    const key = JSON.stringify(study);
    setCompleted(null);
    try {
      const job = new Worker(new URL("./staffing.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = job;
      setBusy(true);
      timeout.current = setTimeout(() => {
        if (worker.current !== job) return;
        stop();
        setError(
          "A busca demorou mais que o esperado. Revise os períodos e tente novamente. Nenhuma escala foi alterada.",
        );
      }, 25000);
      job.onmessage = (
        event: MessageEvent<{ result?: StaffingResult; error?: string }>,
      ) => {
        if (worker.current !== job) return;
        stop();
        if (event.data.error || !event.data.result)
          setError(event.data.error ?? "Não foi possível concluir o estudo.");
        else {
          const study = { key, result: event.data.result };
          recentStudy = study;
          setCompleted(study);
        }
      };
      job.onerror = () => {
        if (worker.current !== job) return;
        stop();
        setError(
          "Não foi possível iniciar o cálculo local. Recarregue o aplicativo e tente novamente.",
        );
      };
      job.postMessage(study);
    } catch (cause) {
      stop();
      setError((cause as Error).message);
    }
  }

  return (
    <div className="staffing-planner">
      <section className="staffing-intro" aria-label="E se…?">
        <Badge tone="violet">
          <Lightbulb size={13} /> TESTE SEM MEXER NA ESCALA
        </Badge>
        <h2>E se o seu negócio funcionasse de outro jeito?</h2>
        <p>
          {asSchedule
            ? "Os horários vieram da sua escala. Toque em uma ideia e a CLARA calcula quantas pessoas ela pediria, com pausas e descansos."
            : "Você está testando horários diferentes dos da sua escala. Ela continua como está."}
        </p>
        <div className="staffing-examples" role="group" aria-label="Ideias">
          {ideas.map(({ id, label, days }) => (
            <button
              key={id}
              type="button"
              className="button secondary"
              onClick={() => tryDays(days, label)}
            >
              {label}
            </button>
          ))}
          {!asSchedule && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                update({ ...input, days: structuredClone(saved.days) });
                setCustomDays(!uniformDays(saved));
              }}
            >
              <RotateCcw size={16} /> Voltar aos horários da escala
            </button>
          )}
        </div>
        <div className="staffing-answer" role="status">
          {busy ? (
            <p>
              {idea ? `${idea}: ` : ""}calculando quantas pessoas seriam
              precisas…
            </p>
          ) : result?.recommendedPeople ? (
            <>
              <strong>{result.recommendedPeople}</strong>
              <p>
                {result.recommendedPeople === 1 ? "pessoa" : "pessoas"} para
                {idea ? ` “${idea}”` : " estes horários"}, já com reserva para
                férias e faltas. Hoje você tem {configuredPeople}.{" "}
                <a href="#resultado-do-estudo" onClick={showResult}>
                  Ver turnos e folgas <ArrowDown size={15} />
                </a>
              </p>
            </>
          ) : null}
        </div>
      </section>

      <section className="planning-card">
        <div className="planning-section-title">
          <span className="planning-icon">
            <Clock3 size={22} />
          </span>
          <div>
            <h2>
              1. {asSchedule ? "Os horários da sua escala" : "Horários do teste"}
            </h2>
            <p>
              Ajuste o que quiser testar. Para mudar a escala de verdade, use{" "}
              <button
                type="button"
                className="text-button"
                onClick={() => onSchedule("hours")}
              >
                Montar escala
              </button>
              .
            </p>
          </div>
        </div>
        <div
          className="planning-days staffing-days"
          role="group"
          aria-label="Dias de abertura para dimensionar equipe"
        >
          {input.days.map((day) => (
            <button
              key={day.weekday}
              aria-pressed={day.periods.length > 0}
              aria-label={`Abrir ${DAY_NAMES[day.weekday]}`}
              onClick={() =>
                periodsForDay(
                  day.weekday,
                  day.periods.length ? [] : structuredClone(commonPeriods),
                )
              }
            >
              {shortDays[day.weekday]}
            </button>
          ))}
          <button
            className="text-button"
            onClick={() =>
              change(
                "days",
                input.days.map((day) => ({
                  ...day,
                  periods: day.periods.length
                    ? day.periods
                    : structuredClone(commonPeriods),
                })),
              )
            }
          >
            Abrir os 7 dias
          </button>
        </div>
        <div className="staffing-title-row">
          <strong>
            {openDays}{" "}
            {openDays === 1 ? "dia de funcionamento" : "dias de funcionamento"}
          </strong>
          <button
            className="text-button"
            onClick={() => {
              if (customDays) sharedPeriods(structuredClone(commonPeriods));
              setCustomDays(!customDays);
            }}
          >
            {customDays
              ? "Repetir o primeiro horário nos dias abertos"
              : "Personalizar horários por dia"}
          </button>
        </div>
        {customDays ? (
          input.days.map((day) => (
            <details className="staffing-custom-day" key={day.weekday}>
              <summary>
                <strong>{DAY_NAMES[day.weekday]}</strong>
                <span>
                  {day.periods.length
                    ? day.periods
                        .map(
                          (period) =>
                            `${period.start}–${period.end} · ${period.posts} ${period.posts === 1 ? "pessoa" : "pessoas"}`,
                        )
                        .join(" / ")
                    : "Fechado"}
                </span>
              </summary>
              <PeriodEditor
                periods={day.periods}
                label={shortDays[day.weekday]}
                onChange={(periods) => periodsForDay(day.weekday, periods)}
              />
            </details>
          ))
        ) : openDays > 0 ? (
          <>
            <p>O horário abaixo vale para todos os dias selecionados.</p>
            <PeriodEditor
              periods={commonPeriods}
              label="período"
              onChange={sharedPeriods}
            />
          </>
        ) : (
          <Notice tone="amber">
            Selecione pelo menos um dia para informar o funcionamento.
          </Notice>
        )}
        <p>
          <small>
            Use períodos separados para horários com quantidades diferentes de
            pessoas. Os horários têm passos de 30 minutos; um fechamento
            anterior à abertura termina no dia seguinte. Não sobreponha
            períodos.
          </small>
        </p>
      </section>

      <section className="planning-card">
        <div className="planning-section-title">
          <span className="planning-icon">
            <Users size={22} />
          </span>
          <div>
            <h2>2. O que cada pessoa pode cumprir</h2>
            <p>
              Até {number(input.weeklyHoursPerPerson)} h por semana,{" "}
              {number(input.maxDailyHours)} h por dia e {input.maxDaysPerWeek}{" "}
              {input.maxDaysPerWeek === 1 ? "dia" : "dias"}, com{" "}
              {number(input.minRestHours)} h entre um dia e outro
              {input.breakMinutes
                ? ` e ${input.breakMinutes} min de pausa`
                : ""}
              {value ? "." : ", como na sua escala."}
            </p>
          </div>
        </div>
        <details className="planning-details">
          <summary>Mudar estes limites para o teste</summary>
        <div className="staffing-constraints">
          <Field
            label="Horas semanais por pessoa"
            hint="Limite de horas líquidas de trabalho."
          >
            <input
              type="number"
              min="1"
              max="84"
              step="0.5"
              value={input.weeklyHoursPerPerson}
              onChange={(event) =>
                change("weeklyHoursPerPerson", Number(event.target.value))
              }
            />
          </Field>
          <Field
            label="Horas de trabalho por jornada"
            hint="Limite líquido; a pausa é somada à duração."
          >
            <input
              type="number"
              min="1"
              max="12"
              step="0.5"
              value={input.maxDailyHours}
              onChange={(event) =>
                change("maxDailyHours", Number(event.target.value))
              }
            />
          </Field>
          <Field
            label="Dias de trabalho por semana"
            hint="No máximo um início de jornada por dia."
          >
            <input
              type="number"
              min="1"
              max="6"
              step="1"
              value={input.maxDaysPerWeek}
              onChange={(event) =>
                change("maxDaysPerWeek", Number(event.target.value))
              }
            />
          </Field>
        </div>
          <div className="staffing-constraints">
            <Field label="Descanso entre jornadas (horas)">
              <input
                type="number"
                min="0"
                max="48"
                step="0.5"
                value={input.minRestHours}
                onChange={(event) =>
                  change("minRestHours", Number(event.target.value))
                }
              />
            </Field>
            <Field label="Pausa por jornada (minutos)">
              <select
                value={input.breakMinutes}
                onChange={(event) =>
                  change("breakMinutes", Number(event.target.value))
                }
              >
                {[0, 30, 60, 90, 120].map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutos
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Reserva para férias, faltas e treinamento (%)">
              <input
                type="number"
                min="0"
                max="80"
                step="1"
                value={Math.round(input.reserveFraction * 100)}
                onChange={(event) =>
                  change("reserveFraction", Number(event.target.value) / 100)
                }
              />
            </Field>
          </div>
          <p>
            A pausa informada entra em cada jornada e precisa ser coberta por
            outra pessoa quando o negócio está aberto. A reserva estima a
            parcela de horas que ficará indisponível; não é uma simulação de
            quem tira férias em cada data.
          </p>
          <p>
            O estudo usa uma semana que se repete, confere o descanso de domingo
            para segunda e exige ao menos uma janela contínua de 24 horas sem
            jornada. Valores editáveis são hipóteses: confira contratos, funções
            e regras aplicáveis antes de usar um plano com pessoas reais.
          </p>
        </details>
        {invalid && <Notice tone="amber">{invalid}</Notice>}
        {error && (
          <div role="alert">
            <Notice tone="red">{error}</Notice>
          </div>
        )}
        <div className="staffing-actions">
          <button
            className="button primary"
            onClick={() => generate()}
            disabled={busy || Boolean(invalid)}
          >
            <Sparkles size={18} />{" "}
            {busy
              ? "Procurando cobertura e folgas…"
              : "Calcular a equipe"}
          </button>
          {busy && (
            <button className="button secondary" onClick={stop}>
              <X size={17} /> Cancelar cálculo
            </button>
          )}
        </div>
        <p>
          <small>
            O cálculo roda neste aparelho e funciona offline. Use “Revisar e
            salvar” para guardar os horários e limites.
          </small>
        </p>
      </section>

      {!result && (
        <div className="staffing-pending" role="status">
          {busy
            ? "Estou testando a cobertura dos horários e o encaixe das jornadas. Você pode continuar usando a página ou cancelar."
            : "O resultado aparece aqui: o tamanho da equipe, a cobertura de cada dia e um exemplo de turnos."}
        </div>
      )}

      {result && (
        <section
          className="planning-card staffing-result"
          aria-label="Resultado do dimensionamento"
          id="resultado-do-estudo"
          tabIndex={-1}
        >
          <div className="staffing-title-row">
            <h2>3. A equipe para este funcionamento</h2>
            <Badge tone={result.status === "verified" ? "green" : "amber"}>
              {result.status === "verified" ? (
                <>
                  <Check size={13} /> Cobertura conferida no estudo
                </>
              ) : (
                "Busca sem plano completo"
              )}
            </Badge>
          </div>
          {result.status === "verified" &&
          result.scheduledPeople !== null &&
          result.recommendedPeople !== null ? (
            <>
              <div className="staffing-recommendation">
                <strong>{result.recommendedPeople}</strong>
                <div>
                  <h3>
                    {result.recommendedPeople === 1
                      ? "pessoa para planejar a equipe"
                      : "pessoas para planejar a equipe"}
                  </h3>
                  <p>
                    {result.scheduledPeople} no plano de turnos
                    {result.reservePeople
                      ? ` + ${result.reservePeople} para a reserva estimada`
                      : ", sem reserva adicional"}
                    .
                  </p>
                </div>
              </div>
              <p>
                Encontrei turnos que mantêm as pessoas necessárias durante todo
                o funcionamento, descontando as pausas. Esta é uma proposta de
                capacidade com pessoas de limites iguais.
              </p>
              <Notice
                tone={
                  configuredPeople < result.recommendedPeople
                    ? "amber"
                    : "neutral"
                }
              >
                Você tem {configuredPeople} pessoas na escala de {fmt(monday)}.
                {configuredPeople < result.recommendedPeople
                  ? ` A sugestão de capacidade tem ${result.recommendedPeople - configuredPeople} ${result.recommendedPeople - configuredPeople === 1 ? "pessoa" : "pessoas"} a mais.`
                  : " A quantidade cadastrada alcança esta referência."}{" "}
                Isso ainda não confirma o encaixe de cada colaborador:
                contratos, habilidades, ausências e preferências individuais
                precisam ser conciliados.
              </Notice>
            </>
          ) : (
            <Notice tone="amber">
              A busca não encontrou um plano completo dentro do limite de 30
              pessoas e das alternativas avaliadas. O limite matemático abaixo
              ajuda a estudar a necessidade, mas não é uma equipe com cobertura
              confirmada. Reveja horários, pessoas simultâneas ou regras de
              jornada.
            </Notice>
          )}
          <div className="staffing-summary">
            <div>
              <strong>{number(result.weeklyPostHours)}h</strong>de trabalho a
              cobrir na semana
            </div>
            <div>
              <strong>{result.lowerBound}</strong>pessoas no limite matemático,
              antes da reserva
            </div>
            <div>
              <strong>{result.scheduledPeople ?? "—"}</strong>pessoas no plano
              conferido, antes da reserva
            </div>
          </div>
          {result.status === "verified" && (
            <p>
              {result.search.optimal
                ? "O plano alcançou o limite matemático: encontrou a menor equipe possível dentro das regras deste estudo."
                : "O plano cobre os horários, mas a busca limitada não prova que esta seja a menor equipe possível. Outras divisões de turnos podem usar menos pessoas."}
            </p>
          )}
          <div
            className="staffing-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Cobertura por dia, tabela com rolagem"
          >
            <table
              className="staffing-table staffing-coverage"
              aria-label="Cobertura dos sete dias"
            >
              <thead>
                <tr>
                  <th>Dia</th>
                  <th>Horas abertas</th>
                  <th>Pessoas juntas no pico</th>
                  <th>Pessoas que passam pelo dia</th>
                </tr>
              </thead>
              <tbody>
                {result.days.map((day) => (
                  <tr key={day.weekday}>
                    <th scope="row">{shortDays[day.weekday]}</th>
                    <td>
                      {day.openHours ? `${number(day.openHours)}h` : "Fechado"}
                    </td>
                    <td>{day.peakPosts}</td>
                    <td>
                      {result.status === "verified"
                        ? day.peopleWorking
                        : "Sem plano"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <small>
              “Pessoas que passam pelo dia” conta pessoas diferentes ao longo
              daquele dia, incluindo jornadas iniciadas na véspera. Não some
              essa coluna para chegar ao total da equipe.
            </small>
          </p>

          {comparison && (
            <div className="staffing-current-roster">
              <h3>E a sua escala atual?</h3>
              <Notice
                tone={comparison.uncoveredPostHours > 0 ? "amber" : "neutral"}
              >
                {comparison.uncoveredPostHours > 0 ? (
                  <>
                    Na semana de {fmt(monday)}, faltam{" "}
                    <strong>
                      {number(comparison.uncoveredPostHours)} horas de pessoas
                    </strong>{" "}
                    para cobrir o funcionamento informado, mesmo antes de
                    posicionar as pausas. No maior buraco, faltam{" "}
                    {comparison.peakMissingStaff} pessoas ao mesmo tempo.
                  </>
                ) : (
                  <>
                    A presença prevista na semana de {fmt(monday)} alcança os
                    postos informados antes de posicionar as pausas. Ainda é
                    preciso conferir a cobertura durante cada intervalo.
                  </>
                )}
              </Notice>
              {comparison.gaps.length > 0 && (
                <details className="planning-details">
                  <summary>
                    Ver horários que ficam sem cobertura suficiente
                  </summary>
                  <div
                    className="staffing-table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Lacunas da escala atual"
                  >
                    <table className="staffing-table">
                      <thead>
                        <tr>
                          <th>Dia</th>
                          <th>Horário</th>
                          <th>Faltam</th>
                        </tr>
                      </thead>
                      <tbody>
                        {comparison.gaps.map((gap, index) => (
                          <tr key={index}>
                            <th scope="row">{shortDays[gap.weekday]}</th>
                            <td>
                              {gap.start}–{gap.end}
                            </td>
                            <td>{gap.missingPosts} pessoas</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
              {comparison.warnings.map((warning) => (
                <p key={warning}>
                  <small>{warning}</small>
                </p>
              ))}
              <button
                className="button secondary"
                onClick={() => onNavigate("semana")}
              >
                Ver escala atual <ArrowRight size={16} />
              </button>
            </div>
          )}

          {result.status === "verified" && (
            <details className="planning-details">
              <summary>Ver os turnos, as pausas e os dias livres</summary>
              <p>
                Esta semana de referência se repete e já teve sua transição para
                a próxima semana conferida. As pessoas são anônimas: o estudo
                ainda não distribui nomes ou publica uma escala.
              </p>
              <div
                className="staffing-table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Turnos por pessoa, tabela com rolagem"
              >
                <table
                  className="staffing-table staffing-roster"
                  aria-label="Plano semanal de referência"
                >
                  <thead>
                    <tr>
                      <th>Pessoa / horas líquidas</th>
                      {shortDays.map((day) => (
                        <th key={day}>{day}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(
                      { length: result.scheduledPeople ?? 0 },
                      (_, person) => {
                        const shifts = result.shifts.filter(
                          (shift) => shift.person === person,
                        );
                        const minutes = shifts.reduce(
                          (sum, shift) =>
                            sum +
                            shift.endMinute -
                            shift.startMinute -
                            ((shift.breakEndMinute ?? 0) -
                              (shift.breakStartMinute ?? 0)),
                          0,
                        );
                        return (
                          <tr key={person}>
                            <th scope="row">
                              Pessoa {person + 1}
                              <small>{number(minutes / 60)}h / semana</small>
                            </th>
                            {shortDays.map((day, index) => (
                              <td key={day}>{shiftCell(shifts, index)}</td>
                            ))}
                          </tr>
                        );
                      },
                    )}
                  </tbody>
                </table>
              </div>
              <p>
                <small>
                  “Livre” significa que nenhuma jornada ocupa esse dia. Nas
                  jornadas noturnas, o dia seguinte mostra a continuação. A
                  reserva adicional não está alocada neste plano.
                </small>
              </p>
              <button
                className="button secondary"
                onClick={() => exportStudy(result, input)}
              >
                <Download size={17} /> Baixar estudo em CSV
              </button>
            </details>
          )}
          <details className="planning-details">
            <summary>Como chegamos à sugestão e o que conferir</summary>
            <p>
              Foram avaliadas {number(result.search.candidates, 0)} alternativas
              de jornada em {number(result.search.attempts, 0)} tentativas de
              montagem. A divisão das horas fornece um limite inferior; o
              verificador confere o plano encontrado de forma separada.
            </p>
            <ul>
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
            {result.verification.errors.length > 0 && (
              <ul>
                {result.verification.errors.map((message, index) => (
                  <li key={index}>{message}</li>
                ))}
              </ul>
            )}
          </details>
          <div className="staffing-next">
            <p>
              <strong>Sua escala continua como está.</strong>{" "}
              {asSchedule
                ? "Para mudar horários, pessoas por dia ou folgas, abra Montar escala."
                : wanted
                  ? "Gostou destes horários? Veja como ficaria a escala com a sua equipe, antes de decidir."
                  : "Estes horários mudam de quantidade de pessoas no mesmo dia. Em Montar escala, isso se resolve com turnos."}
            </p>
            <button
              type="button"
              className="button primary"
              onClick={() =>
                wanted
                  ? onSchedule("result", {
                      ...wanted,
                      why: "Estes são os horários e as pessoas que você testou em Planejar equipe.",
                    })
                  : onSchedule("hours")
              }
            >
              {wanted ? "Montar a escala com estes horários" : "Montar escala"}{" "}
              <ArrowRight size={17} />
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
