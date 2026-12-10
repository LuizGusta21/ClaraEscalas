import WeeklyHoursFields from "../../components/WeeklyHoursFields";
import DayScheduleEditor, {
  type DaySchedule,
} from "../../components/DayScheduleEditor";
import RestPlanEditor from "../../components/RestPlanEditor";
import NumberInput from "../../components/NumberInput";
import {
  DEFAULT_REST_CHOICE,
  recommendRestChoice,
  type RestChoice,
} from "../../components/restChoice";
import { DEFAULT_SUNDAY_REST_WEEKS } from "../../domain/sundays";
import ThemeToggle from "../../components/ThemeToggle";
import ExperiencePicker from "../../components/ExperiencePicker";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Coffee,
  Download,
  HardDrive,
  Lightbulb,
  MapPin,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import type { AppData, Model, Shift, Week } from "../../domain/types";
import {
  createWorkspace,
  REGIME_WORK_DAYS,
  setupRestPlan,
  suggestedMinimums,
  type SetupInput,
} from "../../domain/setup";
import { diagnoseCapacity } from "../../domain/capacity";
import { capacityHeadline } from "../capacity/headline";
import { adviseCoverageFor } from "../../domain/coveragePlan";
import { SEGMENTS, segmentOf } from "../../domain/segments";
import CoverageOptions from "../capacity/CoverageOptions";
import { addDays, isCivilDate, mondayOf, todayCivil } from "../../domain/dates";
import { getWeek } from "../../domain/engine";
import { liquidMinutes, validateWeeklyHours } from "../../domain/hours";
import {
  rotationSequence,
  defaultCoverage,
  legacyDayShifts,
  MIN_TEAM,
  MAX_TEAM,
  MODEL_LABELS,
  isWeeklyModel,
  isRestDay,
} from "../../domain/rotation";
import { DAY_NAMES, SHORT_DAYS } from "../../domain/dates";
import { downloadBackup, parseBackup } from "../../data/db";
import type { BackupEnvelope } from "../../data/db";
import { Badge, Brand, Dialog, Field, Notice } from "../../components/ui";
import { fmt, hours, restLabel } from "../../components/format";
import "./onboarding.css";

interface Props {
  previous: AppData | null;
  onComplete: (data: AppData) => Promise<void>;
  onCancel?: () => void;
  /** Adding another team to the same company (2.10). */
  newTeam?: { name: string; hint: string; onBack: () => void };
}
const steps = ["Sua equipe", "Horários", "Folgas"];
const titles = [
  "Vamos montar a sua escala.",
  "Quando você abre?",
  "Quem folga em cada dia?",
];
const descriptions = [
  "Conte o nome da sua empresa e quem trabalha com você. Dá para mudar tudo depois.",
  "Diga os dias e horários em que você abre e quantos dias cada pessoa trabalha por semana.",
  "Confira quem folga em cada dia. A Clara continua a escala nas próximas semanas, sozinha.",
];
const timeHints = ["cerca de 1 minuto", "cerca de 1 minuto", "últimos toques"];
const dayLabels: Record<number, string> = {
  1: "Terça-feira",
  2: "Quarta-feira",
  3: "Quinta-feira",
  5: "Sábado",
};
const scopeLabels = {
  "vitoria-da-conquista": "Vitória da Conquista · BA",
  bahia: "Outra cidade na Bahia",
  national: "Outro estado · feriados nacionais",
};
const REGIMES: { mode: Model; group: string; detail: string }[] = [
  {
    mode: "M2",
    group: "Seg a sáb · rodízio",
    detail: "Mais gente no sábado · domingo fechado",
  },
  {
    mode: "M1",
    group: "Seg a sáb · rodízio",
    detail: "Mais sábados livres · domingo fechado",
  },
  {
    mode: "5X2",
    group: "Qualquer dia, inclusive domingo",
    detail: "5 dias de trabalho e 2 de folga",
  },
  {
    mode: "6X1",
    group: "Qualquer dia, inclusive domingo",
    detail: "6 dias de trabalho e 1 de folga",
  },
  {
    mode: "4X3",
    group: "Qualquer dia, inclusive domingo",
    detail: "4 dias de trabalho e 3 de folga",
  },
  {
    mode: "CUSTOM",
    group: "Qualquer dia, inclusive domingo",
    detail: "Você escolhe quantos dias",
  },
];
const asideLines = [
  "Comece pela equipe.",
  "Agora, os dias e os horários.",
  "Por fim, as folgas.",
];
/** "08:00" → "8h", "13:15" → "13h15". */
const clock = (value: string) => {
  const [h, m] = value.split(":");
  return `${Number(h)}h${m && m !== "00" ? m : ""}`;
};

/**
 * A wall-calendar page that mirrors the form while it is filled in: the
 * company, the open days with their hours, the people and, in the last step,
 * how many rest on each day of the first week. It repeats what the form says,
 * so it is hidden from assistive technology.
 */
function SetupSheet({
  names,
  openDays,
  dayShifts,
  startDate,
  week,
}: {
  names: string[];
  openDays: number[];
  dayShifts: Shift[];
  startDate: string;
  week?: Week;
}) {
  const valid = isCivilDate(startDate);
  return (
    <div className="setup-sheet" aria-hidden="true">
      <div className="setup-sheet-rings">
        <i />
        <i />
      </div>
      <div className="setup-sheet-head">
        <strong>
          {valid ? `Semana de ${fmt(startDate)}` : "Primeira semana"}
        </strong>
        <span>
          {openDays.length}{" "}
          {openDays.length === 1 ? "dia aberto" : "dias abertos"}
        </span>
      </div>
      <div className="setup-sheet-days">
        {SHORT_DAYS.map((label, day) => {
          const open = openDays.includes(day);
          const shift = dayShifts[day];
          const planned = week?.days[day];
          return (
            <div
              key={label}
              className={`setup-sheet-day ${open ? "" : "closed"} ${day === 6 ? "sunday" : ""}`}
            >
              <span>{label}</span>
              <b>
                {valid ? fmt(addDays(startDate, day), { day: "2-digit" }) : "·"}
              </b>
              <small>
                {open && shift?.start && shift?.end
                  ? `${clock(shift.start)}–${clock(shift.end)}`
                  : "fechado"}
              </small>
              {planned && !planned.closed && (
                <em>
                  {planned.off.length
                    ? `${planned.off.length} folga${planned.off.length > 1 ? "m" : ""}`
                    : "todos"}
                </em>
              )}
            </div>
          );
        })}
      </div>
      <div className="setup-sheet-team">
        {names.length ? (
          names.map((name, index) => (
            <span
              key={`${name}-${index}`}
              className={`avatar small color-${index % 5}`}
              title={name}
            >
              {name.slice(0, 1).toUpperCase()}
            </span>
          ))
        ) : (
          <small>Os nomes da equipe aparecem aqui.</small>
        )}
      </div>
    </div>
  );
}
/** People needed on each open day for one answer ("2 at the same time"). */
function needCoverage(
  openDays: readonly number[],
  count: number,
  need: number,
): number[] {
  return Array.from({ length: 7 }, (_, day) =>
    openDays.includes(day) ? Math.max(1, Math.min(count, need)) : 0,
  );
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
const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
/** What a schedule guarantees, day by day, in one sentence. */
function guaranteeLine(week: Week | undefined): string {
  if (!week) return "";
  const groups = new Map<number, string[]>();
  for (const day of week.days.filter((item) => !item.closed)) {
    const list = groups.get(day.working.length) ?? [];
    list.push(SHORT_DAYS[day.weekday]);
    groups.set(day.working.length, list);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([count, days]) => `${people(count)} em ${days.join(", ")}`)
    .join("; ");
}
function initialInput(): SetupInput {
  const weekdayShift = { start: "08:00", end: "17:00", breakMinutes: 60 };
  const saturdayShift = { start: "08:00", end: "13:15", breakMinutes: 15 };
  return {
    companyName: "",
    names: ["", "", "", "", ""],
    mode: "M2",
    startDate: mondayOf(todayCivil()),
    slotEmployees: [0, 1, 2, 3, 4],
    weekdayShift,
    saturdayShift,
    dayShifts: legacyDayShifts(weekdayShift, saturdayShift),
    openDays: [0, 1, 2, 3, 4, 5],
    holidayScope: "national",
    experienceLevel: "essential",
  };
}
export default function OnboardingWizard({
  previous,
  onComplete,
  onCancel,
  newTeam,
}: Props) {
  const [step, setStep] = useState(0);
  const [input, setInput] = useState<SetupInput>(() => ({
    ...initialInput(),
    companyName: newTeam?.hint ?? "",
  }));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState<BackupEnvelope | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitLock = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [restChoice, setRestChoice] = useState<RestChoice>(DEFAULT_REST_CHOICE);
  // Until the person picks a rest rhythm, the suggestion for Sundays applies.
  const [restTouched, setRestTouched] = useState(false);
  const [sundayRestWeeks, setSundayRestWeeks] = useState(
    DEFAULT_SUNDAY_REST_WEEKS,
  );
  const [regimeNote, setRegimeNote] = useState("");
  const [customWorkDays, setCustomWorkDays] = useState(5);
  const [minimumsTouched, setMinimumsTouched] = useState(false);
  // People needed at the same time: a number, "unknown" or not answered yet.
  const [need, setNeed] = useState<number | "unknown" | null>(null);
  const [segment, setSegment] = useState("");
  const [salaryText, setSalaryText] = useState("");
  const salary = parseMoney(salaryText);
  const knownNeed = typeof need === "number" ? need : null;
  const weekly = isWeeklyModel(input.mode);
  const workDays =
    REGIME_WORK_DAYS[input.mode] ?? (weekly ? customWorkDays : 5);
  const openDays = weekly
    ? (input.openDays ?? [0, 1, 2, 3, 4, 5])
    : [0, 1, 2, 3, 4, 5];
  const sundayOpen = weekly && openDays.includes(6);
  const mondayToSaturday = openDays.join(",") === "0,1,2,3,4,5";
  const openKey = openDays.join(",");
  const teamSize = input.names.length;
  const typedMinimums = minimumsTouched ? input.coverage : undefined;
  const suggestion = useMemo(() => {
    if (!weekly) return null;
    const days = openKey.split(",").map(Number);
    return recommendRestChoice({
      openDays: days,
      workDays,
      teamSize,
      minimums: typedMinimums ?? suggestedMinimums(days, workDays, teamSize),
      sundayRule: sundayRestWeeks,
    });
  }, [weekly, openKey, workDays, teamSize, typedMinimums, sundayRestWeeks]);
  const activeRest =
    restTouched || !suggestion ? restChoice : suggestion.choice;
  // The draft actually submitted: per-day hours, open days, rest rhythm, minimums.
  const effective: SetupInput = {
    ...input,
    openDays,
    weekdayShift: input.dayShifts?.[0] ?? input.weekdayShift,
    saturdayShift: input.dayShifts?.[5] ?? input.saturdayShift,
    ...(weekly
      ? {
          rest: {
            rhythm: activeRest.rhythm,
            everyWeeks:
              activeRest.rhythm === "fixed" ? 1 : activeRest.everyWeeks,
            weekendDays: activeRest.weekendDays,
            keepLoad: activeRest.keepLoad,
            workDays,
          },
        }
      : { rest: undefined }),
    coverage: minimumsTouched ? input.coverage : undefined,
    sundayRestWeeks: sundayOpen ? sundayRestWeeks : undefined,
    businessSegment: segmentOf(segment) ? segment : undefined,
    monthlySalary: salary,
  };
  /** Keeps the answered need on the open days (new open days get it too). */
  function applyNeed(value: number | "unknown") {
    setNeed(value);
    if (value === "unknown") {
      setMinimumsTouched(false);
      setInput((current) => ({ ...current, coverage: undefined }));
    } else {
      setMinimumsTouched(true);
      setInput((current) => ({
        ...current,
        coverage: needCoverage(openDays, current.names.length, value),
      }));
    }
    setDirty(true);
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.need;
      return next;
    });
  }
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  useEffect(() => {
    if (!dirty || completed) return;
    const preventLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [dirty, completed]);
  const previewWeeks = weekly ? 8 : input.names.length;
  // Closed days are rest for everyone; labels show only the rest on open days.
  const openRestLabel = (rest: number) => {
    if (rest < 128 || !weekly) return restLabel(rest);
    const label = restLabel(
      128 +
        ((rest - 128) & openDays.reduce((mask, day) => mask | (1 << day), 0)),
    );
    return label || "Só os dias fechados";
  };
  const preview = useMemo(() => {
    if (step !== 2) return null;
    try {
      const data = createWorkspace(effective);
      return {
        data,
        weeks: Array.from({ length: previewWeeks }, (_, i) =>
          getWeek(data, addDays(input.startDate, i * 7)),
        ),
        diagnosis: diagnoseCapacity(data, input.startDate),
        error: "",
      };
    } catch (cause) {
      return {
        data: null,
        weeks: [],
        diagnosis: null,
        error: (cause as Error).message,
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    step,
    input,
    activeRest,
    customWorkDays,
    minimumsTouched,
    previewWeeks,
    sundayRestWeeks,
    segment,
    salary,
  ]);
  const advice = useMemo(() => {
    if (!preview?.data || knownNeed === null) return null;
    try {
      return adviseCoverageFor(preview.data, input.startDate);
    } catch {
      return null;
    }
  }, [preview, knownNeed, input.startDate]);
  const restSequence = useMemo(() => {
    try {
      const plan = setupRestPlan({
        ...effective,
        coverage: effective.coverage,
      });
      return plan
        ? plan.slots.map((mask) => 128 + mask)
        : rotationSequence(input.mode, input.names.length);
    } catch {
      return [] as number[];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, activeRest, customWorkDays, minimumsTouched, segment]);
  function change<K extends keyof SetupInput>(key: K, value: SetupInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setError("");
  }
  function validateCurrent() {
    const next: Record<string, string> = {};
    if (step === 0) {
      if (!input.companyName.trim())
        next.companyName = "Informe o nome da unidade.";
      const normalized = input.names.map((name) =>
        name
          .trim()
          .replace(/\s+/g, " ")
          .normalize("NFD")
          .replace(/\p{M}/gu, "")
          .toLocaleLowerCase("pt-BR"),
      );
      if (need === null)
        next.need =
          "Escolha quantas pessoas precisam trabalhar ao mesmo tempo, ou toque em “Ainda não sei”.";
      input.names.forEach((name, index) => {
        if (!name.trim()) next[`name${index}`] = "Informe o nome desta pessoa.";
        else if (
          normalized.filter((item) => item === normalized[index]).length > 1
        )
          next[`name${index}`] =
            "Use um sobrenome para diferenciar as pessoas.";
      });
    } else if (step === 1) {
      if (weekly && workDays > openDays.length)
        next.pattern = `Cada pessoa trabalharia ${workDays} dias, mas a empresa abre ${openDays.length}. Abra mais dias ou escolha outro regime.`;
      if (!openDays.length)
        next.pattern = "Escolha pelo menos um dia de funcionamento.";
      if (
        !isCivilDate(input.startDate) ||
        input.startDate < "2000-01-03" ||
        input.startDate > "2099-12-28"
      )
        next.startDate = "Escolha uma segunda-feira entre 2000 e 2099.";
      else if (mondayOf(input.startDate) !== input.startDate)
        next.startDate = "A escala deve começar em uma segunda-feira.";
      for (const day of openDays) {
        try {
          liquidMinutes(input.dayShifts![day]);
        } catch (cause) {
          next.dayShifts = `${DAY_NAMES[day]}: ${(cause as Error).message}`;
          break;
        }
      }
      if (
        input.contractWeeklyHours !== undefined &&
        (!Number.isFinite(input.contractWeeklyHours) ||
          input.contractWeeklyHours <= 0 ||
          input.contractWeeklyHours > 168)
      )
        next.contractWeeklyHours =
          "Informe mais de zero e até 168 horas ou deixe em branco.";
    }
    input.employeeWeeklyHours?.forEach((value, index) => {
      try {
        validateWeeklyHours(value);
      } catch {
        next[`hours${index}`] =
          `Confira o limite semanal de ${input.names[index]}.`;
      }
    });
    setFieldErrors(next);
    if (Object.keys(next).length) {
      document.getElementById(`setup-${Object.keys(next)[0]}`)?.focus();
      return false;
    }
    return true;
  }
  function selectPerson(slot: number, person: number) {
    const next = [...input.slotEmployees];
    const occupied = next.indexOf(person);
    if (occupied >= 0) next[occupied] = next[slot];
    next[slot] = person;
    change("slotEmployees", next);
  }
  async function complete(data: AppData) {
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setError("");
    try {
      await onComplete(data);
      setCompleted(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (step < 2) {
      if (validateCurrent()) {
        setStep(step + 1);
        setError("");
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      return;
    }
    if (preview?.data) void complete(preview.data);
    else if (preview?.error) setError(preview.error);
  }
  async function importFile(file?: File) {
    if (!file) return;
    setError("");
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error("Escolha um backup de até 10 MB.");
      setBackup(parseBackup(await file.text()));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  return (
    <div className="setup-shell">
      <aside className="setup-aside">
        <Brand />
        <div className="setup-aside-story">
          <p className="setup-aside-kicker">{asideLines[step]}</p>
          <h2>{input.companyName.trim() || "Sua empresa"}</h2>
          <p>O que você preenche aparece nesta folha.</p>
          <SetupSheet
            names={input.names.map((name) => name.trim()).filter(Boolean)}
            openDays={openDays}
            dayShifts={input.dayShifts ?? []}
            startDate={input.startDate}
            week={step === 2 ? preview?.weeks[0] : undefined}
          />
        </div>
        <div className="setup-storage-note">
          <HardDrive size={21} />
          <div>
            <strong>Seu espaço, neste dispositivo.</strong>
            <p>
              Os dados ficam no navegador usado por você. Cada cliente começa
              com a própria configuração.
            </p>
          </div>
        </div>
      </aside>
      <main className="setup-main">
        <header className="setup-topbar">
          <span className="setup-mobile-brand">
            <Brand compact />
          </span>
          <span className="setup-topbar-label">
            {previous ? "Nova configuração" : "Boas-vindas à Clara"}
          </span>
          <div className="setup-topbar-actions">
            <ThemeToggle />
            {onCancel && (
              <button
                className="setup-cancel"
                type="button"
                disabled={busy}
                onClick={onCancel}
              >
                Cancelar
              </button>
            )}
          </div>
        </header>
        <div className="setup-content">
          <nav className="setup-progress" aria-label="Etapas do cadastro">
            {steps.map((label, index) => (
              <div
                key={label}
                className={`${step === index ? "current" : ""} ${step > index ? "done" : ""}`}
                aria-current={step === index ? "step" : undefined}
              >
                <span>{step > index ? <Check size={15} /> : index + 1}</span>
                <strong>{label}</strong>
              </div>
            ))}
          </nav>
          <div className="setup-heading">
            <span className="setup-eyebrow">
              Passo {step + 1} de 3 · {timeHints[step]}
            </span>
            <div
              className="setup-bar"
              role="progressbar"
              aria-label="Andamento do cadastro"
              aria-valuemin={1}
              aria-valuemax={3}
              aria-valuenow={step + 1}
            >
              <i style={{ width: `${((step + 1) / 3) * 100}%` }} />
            </div>
            <h1 ref={heading} tabIndex={-1}>
              {titles[step]}
            </h1>
            <p>{descriptions[step]}</p>
          </div>
          {newTeam && step === 0 && (
            <div className="setup-restart-note">
              <ShieldCheck size={20} />
              <div>
                <strong>Nova equipe da mesma empresa</strong>
                <p>
                  A escala de {newTeam.name} não muda. Dê um nome que diferencie
                  este turno, por exemplo “Padaria · Turno da tarde”.
                </p>
                <button
                  type="button"
                  className="text-button"
                  onClick={newTeam.onBack}
                >
                  Voltar para {newTeam.name}
                </button>
              </div>
            </div>
          )}
          {previous && step === 0 && (
            <div className="setup-restart-note">
              <ShieldCheck size={20} />
              <div>
                <strong>Recomeçar {previous.settings.companyName}</strong>
                <p>
                  A configuração atual continua salva até você concluir este
                  cadastro. Ao finalizar, uma cópia anterior ficará disponível
                  em Dados e backup.
                </p>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => downloadBackup(previous)}
                >
                  <Download size={14} /> Baixar backup antes de recomeçar
                </button>
              </div>
            </div>
          )}
          <form onSubmit={submit} noValidate>
            {step === 0 && (
              <div className="setup-step">
                <div className="setup-unit-fields">
                  <Field label="Nome da unidade">
                    <input
                      id="setup-companyName"
                      autoComplete="organization"
                      placeholder="Como sua unidade se chama?"
                      maxLength={150}
                      value={input.companyName}
                      aria-invalid={Boolean(fieldErrors.companyName)}
                      aria-describedby={
                        fieldErrors.companyName
                          ? "setup-company-error"
                          : undefined
                      }
                      onChange={(e) => change("companyName", e.target.value)}
                    />
                    {fieldErrors.companyName && (
                      <small
                        id="setup-company-error"
                        className="setup-field-error"
                      >
                        {fieldErrors.companyName}
                      </small>
                    )}
                  </Field>
                </div>
                <Field
                  label="Quantidade de funcionários"
                  hint="De 2 a 30 pessoas. A escala se adapta ao tamanho da equipe."
                >
                  <select
                    value={input.names.length}
                    onChange={(e) => {
                      const count = Number(e.target.value);
                      setInput((current) => ({
                        ...current,
                        names: Array.from(
                          { length: count },
                          (_, i) => current.names[i] ?? "",
                        ),
                        employeeWeeklyHours: current.employeeWeeklyHours
                          ? Array.from(
                              { length: count },
                              (_, i) => current.employeeWeeklyHours?.[i],
                            )
                          : undefined,
                        slotEmployees: Array.from(
                          { length: count },
                          (_, i) => i,
                        ),
                        ...(knownNeed !== null
                          ? {
                              coverage: needCoverage(
                                openDays,
                                count,
                                Math.min(knownNeed, count),
                              ),
                            }
                          : {}),
                      }));
                      if (knownNeed !== null && knownNeed > count)
                        setNeed(count);
                      setDirty(true);
                      setFieldErrors({});
                    }}
                  >
                    {Array.from(
                      { length: MAX_TEAM - MIN_TEAM + 1 },
                      (_, i) => i + MIN_TEAM,
                    ).map((count) => (
                      <option key={count} value={count}>
                        {count} pessoas
                      </option>
                    ))}
                  </select>
                </Field>
                <section className="setup-team">
                  <div className="setup-section-heading">
                    <div>
                      <h2>Quem faz parte da equipe?</h2>
                      <p>
                        Use o nome pelo qual cada pessoa será reconhecida na
                        escala.
                      </p>
                    </div>
                    <span>
                      <Users size={15} />{" "}
                      {input.names.filter((name) => name.trim()).length}/
                      {input.names.length}
                    </span>
                  </div>
                  <div className="setup-name-list">
                    {input.names.map((name, index) => (
                      <div key={index} className="setup-name-row">
                        <span
                          className={`setup-person-number color-${index % 5}`}
                        >
                          {name.trim().slice(0, 1).toUpperCase() ||
                            String(index + 1).padStart(2, "0")}
                        </span>
                        <Field label={`Nome da pessoa ${index + 1}`}>
                          <input
                            id={`setup-name${index}`}
                            autoComplete="off"
                            maxLength={100}
                            placeholder="Digite o nome"
                            value={name}
                            aria-invalid={Boolean(fieldErrors[`name${index}`])}
                            aria-describedby={
                              fieldErrors[`name${index}`]
                                ? `setup-name-error${index}`
                                : undefined
                            }
                            onChange={(e) => {
                              const next = [...input.names];
                              next[index] = e.target.value;
                              change("names", next);
                            }}
                          />
                          {fieldErrors[`name${index}`] && (
                            <small
                              id={`setup-name-error${index}`}
                              className="setup-field-error"
                            >
                              {fieldErrors[`name${index}`]}
                            </small>
                          )}
                        </Field>
                        {name.trim() && (
                          <CheckCircle2
                            className="setup-name-check"
                            size={17}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
                <fieldset
                  className={`setup-need ${fieldErrors.need ? "invalid" : ""}`}
                  id="setup-need"
                  tabIndex={-1}
                  aria-describedby={
                    fieldErrors.need ? "setup-need-error" : undefined
                  }
                >
                  <legend>
                    Quantas pessoas precisam estar trabalhando ao mesmo tempo?
                  </legend>
                  <p>
                    Num dia normal. Sábado, domingo e outros dias podem ser
                    ajustados na próxima etapa.
                  </p>
                  <div className="setup-need-options">
                    {Array.from(
                      { length: Math.min(teamSize, 12) },
                      (_, index) => index + 1,
                    ).map((value) => (
                      <label
                        key={value}
                        className={`setup-need-option ${need === value ? "selected" : ""}`}
                      >
                        <input
                          type="radio"
                          name="setup-need"
                          aria-label={`${people(value)} ao mesmo tempo`}
                          checked={need === value}
                          onChange={() => applyNeed(value)}
                        />
                        {value}
                      </label>
                    ))}
                    {teamSize > 12 && (
                      <label className="setup-need-more">
                        <span className="visually-hidden">
                          Mais pessoas ao mesmo tempo
                        </span>
                        <select
                          value={
                            knownNeed !== null && knownNeed > 12
                              ? knownNeed
                              : ""
                          }
                          onChange={(event) =>
                            event.target.value &&
                            applyNeed(Number(event.target.value))
                          }
                        >
                          <option value="">Mais…</option>
                          {Array.from(
                            { length: teamSize - 12 },
                            (_, index) => index + 13,
                          ).map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label
                      className={`setup-need-option unknown ${need === "unknown" ? "selected" : ""}`}
                    >
                      <input
                        type="radio"
                        name="setup-need"
                        checked={need === "unknown"}
                        onChange={() => applyNeed("unknown")}
                      />
                      Ainda não sei
                    </label>
                  </div>
                  {knownNeed !== null && knownNeed === teamSize && (
                    <small className="setup-need-note">
                      Todo mundo ao mesmo tempo: a folga de cada pessoa vai
                      precisar de alguém para cobrir. A Clara mostra como e
                      quanto custa.
                    </small>
                  )}
                  {need === "unknown" && (
                    <small className="setup-need-note">
                      A Clara usa o que a equipe consegue cobrir sem hora extra.
                      Quando souber, informe em Equipe → Horários e regras.
                    </small>
                  )}
                  {fieldErrors.need && (
                    <small id="setup-need-error" className="setup-field-error">
                      {fieldErrors.need}
                    </small>
                  )}
                </fieldset>
                <section className="setup-optional">
                  <div className="setup-section-heading">
                    <div>
                      <h2>Ajustes opcionais</h2>
                      <p>Pode pular: a Clara já escolhe o mais comum.</p>
                    </div>
                  </div>
                  <Field
                    label="Calendário de feriados"
                    hint="Você confirma o funcionamento de cada feriado depois."
                  >
                    <select
                      value={input.holidayScope}
                      onChange={(e) =>
                        change(
                          "holidayScope",
                          e.target.value as SetupInput["holidayScope"],
                        )
                      }
                    >
                      {Object.entries(scopeLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Tipo de negócio (opcional)"
                    hint="As folgas vão primeiro para os dias mais calmos desse ramo. Dá para mudar depois."
                  >
                    <select
                      value={segment}
                      onChange={(event) => {
                        setSegment(event.target.value);
                        setDirty(true);
                      }}
                    >
                      <option value="">Prefiro não dizer</option>
                      {SEGMENTS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <ExperiencePicker
                    value={input.experienceLevel ?? "essential"}
                    onChange={(value) => change("experienceLevel", value)}
                    disabled={busy}
                  />
                </section>
              </div>
            )}
            {step === 1 && (
              <div className="setup-step">
                <DayScheduleEditor
                  value={{
                    openDays,
                    dayShifts: input.dayShifts!,
                    ...(knownNeed !== null && input.coverage
                      ? { coverage: input.coverage }
                      : {}),
                  }}
                  showMinimums={knownNeed !== null}
                  maxPeople={teamSize}
                  onChange={(value: DaySchedule) => {
                    const leavesRotation =
                      !weekly && value.openDays.join(",") !== "0,1,2,3,4,5";
                    const nextMode: Model | undefined = leavesRotation
                      ? value.openDays.length >= 5
                        ? "5X2"
                        : "CUSTOM"
                      : undefined;
                    setInput((current) => ({
                      ...current,
                      dayShifts: value.dayShifts,
                      openDays:
                        weekly || leavesRotation
                          ? value.openDays
                          : current.openDays,
                      ...(nextMode
                        ? {
                            mode: nextMode,
                            weeklyPattern: undefined,
                            slotEmployees: current.names.map((_, i) => i),
                          }
                        : {}),
                      // The answered need follows the open days; days that
                      // open get it, closed days ask for nobody.
                      coverage:
                        knownNeed !== null
                          ? Array.from({ length: 7 }, (_, day) =>
                              value.openDays.includes(day)
                                ? openDays.includes(day) && value.coverage
                                  ? Math.max(1, value.coverage[day])
                                  : Math.min(knownNeed, current.names.length)
                                : 0,
                            )
                          : undefined,
                    }));
                    if (nextMode === "CUSTOM")
                      setCustomWorkDays(Math.max(1, value.openDays.length - 1));
                    if (nextMode)
                      setRegimeNote(
                        value.openDays.includes(6)
                          ? "Com o domingo aberto, o rodízio de segunda a sábado não se aplica. Passamos para 5×2, que mantém 5 dias de trabalho por pessoa. Escolha outro regime abaixo, se preferir."
                          : "O rodízio de segunda a sábado vale só com os seis dias abertos. Escolhemos um regime semanal para os dias marcados; confira abaixo.",
                      );
                    setMinimumsTouched(knownNeed !== null);
                    setDirty(true);
                    setError("");
                  }}
                />
                {regimeNote && weekly && (
                  <p className="setup-regime-note" role="status">
                    {regimeNote}
                  </p>
                )}
                {fieldErrors.dayShifts && (
                  <p className="setup-field-error" role="alert">
                    {fieldErrors.dayShifts}
                  </p>
                )}
                <fieldset className="setup-models">
                  <legend>Quantos dias cada pessoa trabalha por semana?</legend>
                  <p className="setup-tip">
                    <Lightbulb size={16} aria-hidden="true" /> Sem certeza? Na
                    dúvida, escolha “5×2”: cada pessoa trabalha 5 dias e folga
                    2. Você muda quando quiser.
                  </p>
                  {!mondayToSaturday && (
                    <p className="setup-regime-hint">
                      {openDays.includes(6)
                        ? "Com o domingo aberto, as folgas incluem o revezamento de domingos."
                        : "Regimes para os dias marcados acima."}{" "}
                      Os rodízios de segunda a sábado aparecem quando a empresa
                      abre de segunda a sábado.
                    </p>
                  )}
                  {REGIMES.filter(
                    ({ mode }) => isWeeklyModel(mode) || mondayToSaturday,
                  ).map(({ mode, group, detail }) => (
                    <label
                      key={mode}
                      className={`setup-model ${input.mode === mode ? "selected" : ""}`}
                    >
                      <input
                        type="radio"
                        name="setup-model"
                        value={mode}
                        checked={input.mode === mode}
                        onChange={() => {
                          setInput((current) => ({
                            ...current,
                            mode,
                            weeklyPattern: undefined,
                            coverage:
                              knownNeed !== null
                                ? isWeeklyModel(mode)
                                  ? current.coverage
                                  : needCoverage(
                                      [0, 1, 2, 3, 4, 5],
                                      current.names.length,
                                      knownNeed,
                                    ).map(
                                      (value, day) =>
                                        current.coverage?.[day] || value,
                                    )
                                : undefined,
                            slotEmployees: current.names.map((_, i) => i),
                          }));
                          setRegimeNote("");
                          setMinimumsTouched(knownNeed !== null);
                          setDirty(true);
                          setFieldErrors({});
                        }}
                      />
                      <span className="setup-model-icon">
                        <CalendarDays size={22} />
                      </span>
                      <span className="setup-model-text">
                        <small>{group}</small>
                        <strong>
                          {MODEL_LABELS[mode]}
                          {mode === "5X2" && (
                            <em className="setup-badge">Mais comum</em>
                          )}
                        </strong>
                        <span>
                          {isWeeklyModel(mode)
                            ? detail
                            : `${detail} · ${people(defaultCoverage(mode, input.names.length)[5])} no sábado`}
                        </span>
                      </span>
                      <span className="setup-radio-mark">
                        {input.mode === mode && <Check size={12} />}
                      </span>
                    </label>
                  ))}
                </fieldset>
                {input.mode === "CUSTOM" && (
                  <Field label="Dias de trabalho por pessoa">
                    <select
                      value={customWorkDays}
                      onChange={(event) => {
                        setCustomWorkDays(Number(event.target.value));
                        setDirty(true);
                      }}
                    >
                      {[1, 2, 3, 4, 5, 6].map((days) => (
                        <option key={days} value={days}>
                          {days} {days === 1 ? "dia" : "dias"} por semana
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                {fieldErrors.pattern && (
                  <Notice tone="red">{fieldErrors.pattern}</Notice>
                )}
                <Field
                  label="Segunda-feira de início"
                  hint="Esta será a primeira semana da escala. Ao escolher outro dia, usamos a segunda-feira daquela semana."
                >
                  <input
                    id="setup-startDate"
                    type="date"
                    min="2000-01-03"
                    max="2099-12-28"
                    value={input.startDate}
                    aria-invalid={Boolean(fieldErrors.startDate)}
                    onChange={(e) => {
                      const value = e.target.value;
                      change(
                        "startDate",
                        isCivilDate(value) &&
                          value >= "2000-01-03" &&
                          value <= "2099-12-28"
                          ? mondayOf(value)
                          : value,
                      );
                    }}
                  />
                  {fieldErrors.startDate && (
                    <small className="setup-field-error">
                      {fieldErrors.startDate}
                    </small>
                  )}
                </Field>
                <WeeklyHoursFields
                  value={input.contractWeeklyHours}
                  onChange={(value) => change("contractWeeklyHours", value)}
                  people={input.names.map((name, index) => ({
                    name,
                    limit: input.employeeWeeklyHours?.[index],
                  }))}
                  onPersonChange={(index, value) =>
                    change(
                      "employeeWeeklyHours",
                      input.names.map((_, i) =>
                        i === index ? value : input.employeeWeeklyHours?.[i],
                      ),
                    )
                  }
                />
                {Object.entries(fieldErrors)
                  .filter(
                    ([key]) =>
                      key.startsWith("hours") || key === "contractWeeklyHours",
                  )
                  .map(([key, message]) => (
                    <Notice key={key} tone="red">
                      {message}
                    </Notice>
                  ))}
                <Notice tone="neutral">
                  Trabalho à noite é aceito: a saída pode ser no dia seguinte.
                  Escalas 12×36 e mais de um turno no mesmo dia para a mesma
                  pessoa ainda não estão incluídas.
                </Notice>
              </div>
            )}
            {step === 2 && (
              <div className="setup-step">
                <div className="setup-review-summary">
                  <CalendarDays size={22} />
                  <div>
                    <strong>{input.companyName}</strong>
                    <span>
                      {fmt(input.startDate, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}{" "}
                      a{" "}
                      {fmt(addDays(input.startDate, 6), {
                        day: "2-digit",
                        month: "short",
                      })}
                    </span>
                  </div>
                  <Badge tone="violet">{MODEL_LABELS[input.mode]}</Badge>
                </div>
                {weekly && (
                  <RestPlanEditor
                    openDays={openDays}
                    workDays={workDays}
                    teamSize={input.names.length}
                    value={activeRest}
                    minimums={
                      effective.coverage ??
                      suggestedMinimums(openDays, workDays, input.names.length)
                    }
                    onChange={(value) => {
                      setRestChoice(value);
                      setRestTouched(true);
                      setDirty(true);
                    }}
                    sundayRule={sundayRestWeeks}
                    onSundayRule={(weeks) => {
                      setSundayRestWeeks(weeks);
                      setDirty(true);
                    }}
                    suggested={suggestion?.choice}
                  />
                )}
                <details className="setup-minimums">
                  <summary>
                    Ajustar quantas pessoas precisam trabalhar em cada dia
                  </summary>
                  <p>
                    A Clara usa estes mínimos para distribuir as folgas, avisar
                    quando faltar gente e mostrar como cobrir.
                    {knownNeed === null
                      ? " Sem mudança, vale o que a equipe consegue cobrir sem hora extra."
                      : ""}
                  </p>
                  <div className="coverage-fields">
                    {DAY_NAMES.map((name, day) => {
                      const base =
                        input.coverage ??
                        (weekly
                          ? suggestedMinimums(
                              openDays,
                              workDays,
                              input.names.length,
                            )
                          : defaultCoverage(input.mode, input.names.length));
                      const open = weekly ? openDays.includes(day) : day < 6;
                      return (
                        <Field key={name} label={`Mínimo · ${name}`}>
                          <NumberInput
                            min={open ? 1 : 0}
                            max={input.names.length}
                            disabled={!open}
                            value={open ? base[day] : 0}
                            onChange={(value) => {
                              setInput((current) => ({
                                ...current,
                                coverage: base.map((entry, index) =>
                                  index === day ? value : entry,
                                ),
                              }));
                              setMinimumsTouched(true);
                              setDirty(true);
                            }}
                          />
                        </Field>
                      );
                    })}
                  </div>
                </details>
                {preview?.diagnosis && advice && (
                  <div
                    className={`setup-capacity ${advice.status === "enough" ? "ok" : advice.status === "fixable" ? "warn" : "bad"}`}
                    role="status"
                  >
                    <strong>{advice.headline}</strong>
                    <span>{advice.detail}</span>
                  </div>
                )}
                {preview?.diagnosis && !advice && (
                  <div
                    className={`setup-capacity ${minimumsTouched ? capacityHeadline(preview.diagnosis).tone : "warn"}`}
                    role="status"
                  >
                    <strong>
                      {minimumsTouched
                        ? capacityHeadline(preview.diagnosis).title
                        : "Você ainda não disse quantas pessoas precisa"}
                    </strong>
                    <span>
                      {minimumsTouched
                        ? capacityHeadline(preview.diagnosis).detail
                        : `Esta escala garante ${guaranteeLine(preview.weeks[0])}. Se precisa de mais gente em algum dia, ajuste os mínimos acima.`}
                    </span>
                  </div>
                )}
                {preview?.data && advice && advice.status !== "enough" && (
                  <div className="setup-coverage">
                    <CoverageOptions
                      data={preview.data}
                      monday={input.startDate}
                      advice={advice}
                      compact
                    />
                    <Field
                      label="Salário médio por pessoa (opcional)"
                      hint="Só para mostrar em reais. Fica só com a gestão, nunca no relatório da equipe."
                    >
                      <input
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="Ex.: 1.800"
                        value={salaryText}
                        onChange={(event) => {
                          setSalaryText(event.target.value);
                          setDirty(true);
                        }}
                      />
                    </Field>
                  </div>
                )}
                <div className="setup-section-heading">
                  <div>
                    <h2>Quem folga em cada dia?</h2>
                    <p>
                      Se escolher alguém que já está em outra linha, as duas
                      pessoas trocam de lugar.
                      {weekly && activeRest.rhythm === "rotating"
                        ? " Esta é a primeira semana; depois, as folgas giram."
                        : ""}
                    </p>
                  </div>
                </div>
                <div className="setup-slot-list">
                  {restSequence.map((day, index) => {
                    const repeat =
                      restSequence
                        .slice(0, index)
                        .filter((value) => value === day).length + 1;
                    const label = `${dayLabels[day] ?? openRestLabel(day)}${restSequence.filter((d) => d === day).length > 1 ? ` · ${repeat}ª pessoa` : ""}`;
                    return (
                      <div
                        className={`setup-slot ${day === 5 ? "saturday" : ""}`}
                        key={index}
                      >
                        <div className="setup-slot-day">
                          <Coffee size={17} />
                          <span>
                            <strong>
                              {dayLabels[day] ?? openRestLabel(day)}
                            </strong>
                            <small>
                              {day < 7
                                ? fmt(addDays(input.startDate, day))
                                : "Folgas semanais"}
                              {restSequence.filter((d) => d === day).length > 1
                                ? ` · ${repeat}ª pessoa`
                                : ""}
                            </small>
                          </span>
                        </div>
                        <label>
                          <span className="visually-hidden">
                            Folga inicial · {label}
                          </span>
                          <select
                            value={input.slotEmployees[index]}
                            onChange={(e) =>
                              selectPerson(index, Number(e.target.value))
                            }
                          >
                            {input.names.map((name, person) => (
                              <option key={person} value={person}>
                                {name.trim()}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    );
                  })}
                </div>
                <p className="setup-slot-footnote">
                  <CheckCircle2 size={15} />{" "}
                  {weekly
                    ? activeRest.rhythm === "fixed"
                      ? "As folgas escolhidas se repetem toda semana. Acordos individuais podem ser ajustados depois em Horários e regras."
                      : activeRest.rhythm === "rotating"
                        ? "Cada pessoa começa nas folgas da linha escolhida; depois, as folgas giram entre todos."
                        : "A folga do dia útil é fixa; o domingo livre reveza entre as pessoas."
                    : "Cada pessoa tem uma folga no rodízio e domingo livre. A ordem escolhida define a continuação do ciclo."}
                </p>
                {preview?.weeks.some((week) =>
                  week.issues.some((issue) => issue.code === "contract_hours"),
                ) && (
                  <Notice tone="amber">
                    <strong>
                      Algumas semanas ultrapassam o máximo informado.
                    </strong>
                    <p>
                      Volte em Horários para ajustar os horários ou confira os
                      limites individuais. O relatório gerencial detalha cada
                      excesso.
                    </p>
                    <ul>
                      {preview.data?.employees.map((person) => {
                        const limit =
                          person.maxWeeklyHours ?? input.contractWeeklyHours;
                        const peak = Math.max(
                          ...preview.weeks.map(
                            (week) => week.minutes[person.id],
                          ),
                        );
                        return limit !== undefined && peak > limit * 60 ? (
                          <li key={person.id}>
                            {person.name}: até {hours(peak)} por semana · limite{" "}
                            {limit}h
                          </li>
                        ) : null;
                      })}
                    </ul>
                  </Notice>
                )}
                <button
                  type="button"
                  className="setup-preview-toggle"
                  aria-expanded={showPreview}
                  onClick={() => setShowPreview(!showPreview)}
                >
                  <span>
                    <CalendarDays size={18} />
                    {showPreview
                      ? "Ocultar as próximas semanas"
                      : `Ver como ficam as ${previewWeeks} semanas`}
                  </span>
                  <ArrowRight size={17} />
                </button>
                {showPreview && preview?.data && (
                  <div className="setup-preview">
                    <div
                      className="setup-table-scroll"
                      role="region"
                      tabIndex={0}
                      aria-label={`Prévia de ${previewWeeks} semanas; deslize para ver todas as colunas`}
                    >
                      <table>
                        <caption className="visually-hidden">
                          Folgas de cada pessoa nas primeiras {previewWeeks}{" "}
                          semanas
                        </caption>
                        <thead>
                          <tr>
                            <th>Pessoa</th>
                            {preview.weeks.map((week, index) => (
                              <th key={week.monday}>
                                Semana {index + 1}
                                <small>{fmt(week.monday)}</small>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.data.employees.map((employee) => (
                            <tr key={employee.id}>
                              <th scope="row">{employee.name}</th>
                              {preview.weeks.map((week) => (
                                <td key={week.monday}>
                                  <span
                                    className={
                                      (isRestDay(
                                        week.assignments[employee.id],
                                        5,
                                      ) &&
                                        !week.days[5].closed) ||
                                      (isRestDay(
                                        week.assignments[employee.id],
                                        6,
                                      ) &&
                                        !week.days[6].closed)
                                        ? "setup-saturday-cell"
                                        : ""
                                    }
                                  >
                                    {openRestLabel(
                                      week.assignments[employee.id],
                                    )}
                                  </span>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p>
                      Prévia das folgas do rodízio. Feriados e horários
                      especiais serão confirmados na agenda.
                    </p>
                  </div>
                )}
                <div className="setup-final-note">
                  <HardDrive size={19} />
                  <p>
                    Ao começar, esta configuração fica salva neste navegador. As
                    próximas semanas serão calculadas com a estratégia
                    escolhida.
                    {previous &&
                      " A base anterior ficará guardada na recuperação de dados."}
                  </p>
                </div>
              </div>
            )}
            {(error || preview?.error) && (
              <div className="setup-error" role="alert">
                {error || preview?.error}
              </div>
            )}
            <div className="setup-actions">
              {step > 0 ? (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    setStep(step - 1);
                    setFieldErrors({});
                    setError("");
                  }}
                >
                  <ArrowLeft size={16} /> Voltar
                </button>
              ) : (
                <span className="setup-action-note">
                  <ShieldCheck size={15} /> Sem conta e sem cadastro na
                  internet.
                </span>
              )}
              <button
                type="submit"
                className="button primary"
                disabled={busy || (step === 2 && !preview?.data)}
              >
                {busy
                  ? "Salvando sua configuração…"
                  : step === 2
                    ? "Começar minha escala"
                    : "Continuar"}
                {!busy &&
                  (step === 2 ? <Check size={17} /> : <ArrowRight size={17} />)}
              </button>
            </div>
          </form>
          {step === 0 && (
            <div className="setup-import">
              <span>Já usava a Clara em outro lugar?</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={15} /> Importar meu backup
              </button>
              <input
                ref={fileInput}
                className="visually-hidden"
                type="file"
                accept=".json,application/json"
                aria-label="Selecionar backup inicial"
                onChange={(e) => void importFile(e.target.files?.[0])}
              />
            </div>
          )}
          <footer className="setup-footer">
            <MapPin size={13} />
            <span>
              Uma configuração por navegador. Sem sincronização automática entre
              dispositivos.
            </span>
          </footer>
        </div>
      </main>
      {backup && (
        <Dialog
          title="Continuar a partir deste backup?"
          subtitle="Confira a unidade e as pessoas antes de importar."
          onClose={() => {
            if (!busy) {
              setBackup(null);
              setError("");
            }
          }}
        >
          <div className="setup-backup-preview">
            <h3>{backup.data.settings.companyName}</h3>
            <p>
              {backup.data.employees
                .map((employee) => employee.name)
                .join(" · ")}
            </p>
            <div>
              <Badge tone="violet">{backup.counts.employees} pessoas</Badge>
              <Badge tone="neutral">
                {backup.counts.publications} publicações
              </Badge>
              <Badge tone="neutral">{backup.counts.adjustments} ajustes</Badge>
            </div>
            <small>
              Backup de {new Date(backup.createdAt).toLocaleString("pt-BR")}
            </small>
          </div>
          <Notice tone="neutral">
            Os dados serão copiados para este navegador. O dispositivo de origem
            continua independente.
            {previous &&
              " A configuração atual será substituída, com uma cópia guardada para recuperação."}
          </Notice>
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setBackup(null);
                setError("");
              }}
            >
              Cancelar importação
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void complete(backup.data)}
            >
              <Upload size={16} />
              {busy ? "Importando…" : "Importar e continuar"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
