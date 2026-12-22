import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  HardDrive,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Badge, Brand, Dialog, Notice } from "../../components/ui";
import ThemeToggle from "../../components/ThemeToggle";
import { downloadBackup, parseBackup } from "../../data/db";
import type { BackupEnvelope } from "../../data/db";
import { mondayOf, todayCivil } from "../../domain/dates";
import { needOfAnswer } from "../../domain/demandAnswer";
import { segmentOf } from "../../domain/segments";
import { createWorkspace } from "../../domain/setup";
import { divideDay, peoplePerDay } from "../../domain/teamBrief";
import type { AppData } from "../../domain/types";
import {
  briefOf,
  emptyPeople,
  planLimits,
  problemIn,
  signupContext,
  signupPeople,
  teamWeeklyHours,
  type ScheduleAnswers,
} from "../schedule/answers";
import DemandEditor from "../schedule/DemandEditor";
import DayDivision from "../schedule/DayDivision";
import HolidayChooser from "../schedule/HolidayChooser";
import type { HolidayAnswers } from "../schedule/holidayAnswers";
import IdealTeamCard from "../schedule/IdealTeamCard";
import OpeningHours from "../schedule/OpeningHours";
import { usePlanner } from "../schedule/planClient";
import PlanResult from "../schedule/PlanResult";
import StartChoice from "../schedule/StartChoice";
import { daysText, peopleText } from "../schedule/scheduleText";
import TeamRules from "../schedule/TeamRules";
import BusinessStep from "./BusinessStep";
import SeasonEditor from "./SeasonEditor";
import {
  dropDraft,
  keepDraft,
  keptDraft,
  setupInputOf,
  startingDraft,
  withSegment,
  type SetupDraft,
} from "./setupDraft";
import SetupSheet from "./SetupSheet";
import { rememberedTeam } from "./teamStarter";
import "./onboarding.css";

interface Props {
  previous: AppData | null;
  onComplete: (data: AppData) => Promise<void>;
  onCancel?: () => void;
  /** Adding another team to the same company (2.10). */
  newTeam?: { name: string; hint: string; onBack: () => void };
}
const STEPS = [
  {
    label: "Negócio",
    title: "Vou te ajudar a montar a sua escala.",
    text: "São 6 passos curtos. Primeiro você conta como a sua empresa funciona hoje; depois a Clara monta e otimiza a escala.",
    aside: "Comece pelo seu negócio.",
  },
  {
    label: "Horário",
    title: "Quando a sua empresa funciona?",
    text: "Só os dias, o horário de abrir e fechar e o tempo de almoço.",
    aside: "Os dias e os horários.",
  },
  {
    label: "Equipe",
    title: "Quem trabalha com você hoje?",
    text: "Comece pela equipe que já toca a operação — com folguistas ou regras próprias, se tiver.",
    aside: "A sua equipe de hoje.",
  },
  {
    label: "Movimento",
    title: "Como é o seu movimento?",
    text: "Com a demanda de cada dia, a Clara compara a sua equipe atual com o quadro ideal.",
    aside: "Demanda e divisão do dia.",
  },
  {
    label: "Feriados",
    title: "E nos feriados?",
    text: "Decida agora, de uma vez. Vale para todos os anos, e uma data sozinha pode mudar quando você quiser.",
    aside: "Os feriados do ano.",
  },
  {
    label: "Escala",
    title: "Aqui está a sua escala.",
    text: "Feita para a sua equipe e o seu movimento. Confira, ajuste o que quiser e comece.",
    aside: "Pronta para começar.",
  },
] as const;
const LAST = STEPS.length - 1;
const TEAM = 2;
const NEED = 3;
const HOLIDAYS = 4;
const RESULT = 5;
/** Starting team count on Step 3 before the manager adjusts it to their real team. */
const DEFAULT_TEAM = 4;

const NAME_FIELD = "setup-companyName";
/** What still keeps a step from being finished: a message and where it is. */
function problemOf(
  { step, companyName, startDate }: SetupDraft,
  answers: ScheduleAnswers,
): { message: string; field?: string } | null {
  if (step === 0)
    return companyName.trim()
      ? null
      : { message: "Informe o nome da unidade.", field: NAME_FIELD };
  const part = ({ 1: "hours", [TEAM]: "team", [NEED]: "need" } as const)[step];
  if (step === NEED) {
    const hoursProblem = problemIn("hours", answers, startDate);
    if (hoursProblem) return hoursProblem;
  }
  return part ? problemIn(part, answers, startDate) : null;
}

export default function OnboardingWizard({
  previous,
  onComplete,
  onCancel,
  newTeam,
}: Props) {
  const scope = previous ? "restart" : newTeam ? "team" : "first";
  const [draft, setDraft] = useState<SetupDraft>(
    () =>
      keptDraft(scope) ??
      startingDraft(newTeam ? (rememberedTeam() ?? undefined) : undefined),
  );
  const [problem, setProblem] = useState<ReturnType<typeof problemOf>>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState<BackupEnvelope | null>(null);
  const [dirty, setDirty] = useState(false);
  const [completed, setCompleted] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitLock = useRef(false);
  const { step, startDate, holidays } = draft;

  // The ideal team comes from the answers alone, whoever works there today.
  const base = briefOf({ ...draft.answers, people: [] });
  const answered = draft.answers.demand.normal !== null;
  const { members: _none, ...openContext } = signupContext(
    { ...draft.answers, people: [] },
    startDate,
  );
  void _none;
  const ideal = usePlanner(
    "ideal",
    answered && step >= NEED && step !== HOLIDAYS
      ? { brief: base, context: openContext }
      : null,
  );
  const [lastIdeal, setLastIdeal] = useState(ideal.value);
  if (!answered && lastIdeal !== null) setLastIdeal(null);
  else if (!ideal.pending && ideal.value !== lastIdeal)
    setLastIdeal(ideal.value);
  // Start from the manager's real team (never overwritten by the ideal count).
  const answers: ScheduleAnswers = draft.answers.people.length
    ? draft.answers
    : {
        ...draft.answers,
        people: emptyPeople(DEFAULT_TEAM),
      };
  const weeklyHours = teamWeeklyHours(answers, startDate);
  const question = {
    brief: briefOf(answers),
    context: signupContext(answers, startDate),
  };
  const plan = usePlanner(
    "plan",
    answered && (step === NEED || step === RESULT) ? question : null,
  );
  const options = usePlanner(
    "options",
    step === RESULT && plan.value && !plan.pending
      ? { ...question, limits: planLimits(answers, startDate) }
      : null,
  );

  const update = (patch: Partial<SetupDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setDirty(true);
    setProblem(null);
    setError("");
  };
  const changeAnswers = (patch: Partial<ScheduleAnswers>) =>
    update({
      answers: { ...answers, ...patch },
      changed: {
        ...draft.changed,
        ...(patch.open || "split" in patch ? { hours: true } : {}),
        ...(patch.demand ? { levels: true } : {}),
        // From the team step on, the size is what the manager saw there.
        ...(patch.people || step >= TEAM ? { people: true } : {}),
      },
    });
  const changeHolidays = (next: HolidayAnswers) =>
    update({
      holidays: next,
      changed: { ...draft.changed, holidays: true },
    });

  const shownStep = useRef(step);
  useEffect(() => {
    // The first screen keeps the focus where the page left it.
    if (shownStep.current === step) return;
    shownStep.current = step;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step]);
  useEffect(() => {
    if (dirty && !completed) keepDraft(draft, scope);
  }, [draft, dirty, completed, scope]);
  useEffect(() => {
    if (!dirty || completed) return;
    const preventLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [dirty, completed]);

  /** Moves to a step; going ahead checks every step up to the target. */
  function goTo(target: number) {
    if (target > step) {
      for (let check = 0; check < target; check++) {
        const found = problemOf({ ...draft, step: check }, answers);
        if (found) {
          setProblem(found);
          if (check !== step)
            setDraft((current) => ({ ...current, step: check }));
          if (found.field) {
            requestAnimationFrame(() => {
              const field = document.getElementById(found.field!);
              field?.scrollIntoView({ block: "center" });
              field?.focus({ preventScroll: true });
            });
          }
          return;
        }
      }
    }
    setProblem(null);
    setError("");
    setDraft((current) => ({
      ...current,
      ...(step === TEAM
        ? { answers, changed: { ...current.changed, people: true } }
        : {}),
      step: target,
      reached: Math.max(current.reached, target),
    }));
  }
  async function complete(data: AppData) {
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setError("");
    try {
      await onComplete(data);
      setCompleted(true);
      dropDraft();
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
    if (step < LAST) return goTo(step + 1);
    for (let check = 0; check < LAST; check++) {
      const found = problemOf({ ...draft, step: check }, answers);
      if (found) {
        setProblem(found);
        setDraft((current) => ({ ...current, step: check }));
        return;
      }
    }
    if (!plan.value || plan.pending) return;
    try {
      void complete(
        createWorkspace(setupInputOf({ ...draft, answers }, plan.value)),
      );
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function importFile(file?: File) {
    if (!file) return;
    setError("");
    try {
      if (file.size > 25 * 1024 * 1024)
        throw new Error("Escolha um backup de até 25 MB.");
      setBackup(parseBackup(await file.text()));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const segment = segmentOf(draft.segment);
  const firstWeek = step === RESULT && plan.value ? plan.value : null;
  const sheetPeople = answered
    ? firstWeek
      ? firstWeek.coverage
      : (() => {
          try {
            return peoplePerDay(divideDay(base, weeklyHours * 60).turns);
          } catch {
            return needOfAnswer(answers.demand, answers.open);
          }
        })()
    : undefined;
  const reliefCount = answers.people.filter((person) => person.rule?.relief).length;
  const regularCount = answers.people.length - reliefCount;
  const facts = [
    ...(draft.reached > TEAM
      ? [
          reliefCount > 0
            ? `${peopleText(regularCount)} + ${reliefCount} folguista${reliefCount > 1 ? "s" : ""}`
            : `${peopleText(answers.people.length)}, até ${daysText(answers.workDays)} por semana`,
        ]
      : []),
    ...(draft.reached > NEED && lastIdeal
      ? [`Quadro ideal: ${peopleText(lastIdeal.people)}`]
      : []),
    ...(draft.reached > HOLIDAYS
      ? [
          `${holidays.policy.mode === "open" ? "Trabalha" : "Fecha"} nos feriados${holidays.policy.except?.length ? ", com exceções" : ""}`,
        ]
      : []),
  ];
  const { title, text, aside } = STEPS[step];
  const planError = step === RESULT ? plan.error : "";
  return (
    <div className="setup-shell">
      <aside className="setup-aside">
        <Brand />
        <div className="setup-aside-story">
          <p className="setup-aside-kicker">{aside}</p>
          <h2>{draft.companyName.trim() || "Sua empresa"}</h2>
          <SetupSheet
            open={answers.open}
            people={sheetPeople}
            off={firstWeek?.report.working[0].map(
              (working) => answers.people.length - working,
            )}
            names={
              draft.reached >= TEAM
                ? answers.people.map((person) => person.name.trim())
                : []
            }
            startDate={startDate}
            facts={facts}
          />
        </div>
        <div className="setup-storage-note">
          <HardDrive size={21} />
          <div>
            <strong>Seu espaço, neste dispositivo.</strong>
            <p>Os dados ficam no seu navegador, sem conta e sem internet.</p>
          </div>
        </div>
      </aside>
      <main className="setup-main">
        <header className="setup-topbar">
          <span className="setup-mobile-brand">
            <Brand compact />
          </span>
          <span className="setup-topbar-label">
            {newTeam
              ? "Nova equipe"
              : previous
                ? "Nova configuração"
                : "Boas-vindas à Clara"}
          </span>
          <div className="setup-topbar-actions">
            <ThemeToggle />
            {onCancel && (
              <button
                className="setup-cancel"
                type="button"
                disabled={busy}
                onClick={() => {
                  dropDraft();
                  onCancel();
                }}
              >
                Cancelar
              </button>
            )}
          </div>
        </header>
        <div className="setup-content">
          <nav className="setup-progress" aria-label="Etapas do cadastro">
            {STEPS.map(({ label }, index) => (
              <button
                type="button"
                key={label}
                className={`${step === index ? "current" : ""} ${index < draft.reached && index !== step ? "done" : ""}`}
                aria-current={step === index ? "step" : undefined}
                aria-label={`${index + 1}. ${label}`}
                disabled={busy || index > draft.reached}
                onClick={() => index !== step && goTo(index)}
              >
                <span>
                  {index < draft.reached && index !== step ? (
                    <Check size={15} strokeWidth={2.6} />
                  ) : (
                    index + 1
                  )}
                </span>
                <strong>{label}</strong>
              </button>
            ))}
          </nav>
          <div className="setup-heading">
            <span className="setup-eyebrow">
              Passo {step + 1} de {STEPS.length}
              {step === 0
                ? " · cerca de 3 minutos"
                : step === LAST
                  ? " · último"
                  : ""}
            </span>
            <div
              className="setup-bar"
              role="progressbar"
              aria-label="Andamento do cadastro"
              aria-valuemin={1}
              aria-valuemax={STEPS.length}
              aria-valuenow={step + 1}
            >
              <i style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
            </div>
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            <p>{text}</p>
          </div>
          {newTeam && step === 0 && (
            <div className="setup-restart-note">
              <ShieldCheck size={20} />
              <div>
                <strong>Mais uma equipe, com a própria escala</strong>
                <p>
                  A escala de {newTeam.name} não muda. Já trouxemos os horários
                  e os feriados dela: mude só o que for diferente.
                </p>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    dropDraft();
                    newTeam.onBack();
                  }}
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
              <BusinessStep
                companyName={draft.companyName}
                onName={(companyName) => update({ companyName })}
                nameError={
                  problem?.field === NAME_FIELD ? problem.message : undefined
                }
                segment={draft.segment}
                onSegment={(id) => update(withSegment(draft, id))}
                baseTeamName={newTeam?.name}
              />
            )}
            {step === 1 && (
              <OpeningHours
                answers={answers}
                onChange={changeAnswers}
                weeklyMinutes={weeklyHours * 60}
              />
            )}
            {step === TEAM && (
              <TeamRules
                answers={answers}
                onChange={changeAnswers}
                startDate={startDate}
                ideal={answered ? lastIdeal : null}
                identify={signupPeople}
              />
            )}
            {step === NEED && (
              <div className="setup-step">
                <DemandEditor answers={answers} onChange={changeAnswers} />
                {answered && (
                  <DayDivision
                    answers={answers}
                    onChange={changeAnswers}
                    weeklyMinutes={weeklyHours * 60}
                  />
                )}
                <IdealTeamCard
                  ideal={ideal.value}
                  pending={ideal.pending}
                  error={ideal.error}
                  brief={answered ? base : null}
                  weeklyHours={weeklyHours}
                  currentTeam={{
                    total: answers.people.length,
                    regular: regularCount,
                    relief: reliefCount,
                    plan: plan.value,
                    pending: plan.pending,
                  }}
                  onUseStaggered={() =>
                    changeAnswers({
                      split: "staggered",
                      turnHours: undefined,
                      turnDelta: undefined,
                      variant: 0,
                    })
                  }
                />
                <SeasonEditor
                  season={draft.season}
                  usual={{
                    monthParts: [...(segment?.monthParts ?? [0, 0, 0])],
                    months: [...(segment?.months ?? Array(12).fill(0))],
                    holidayEves: segment?.holidayEves ?? false,
                  }}
                  onChange={(season) => update({ season })}
                />
              </div>
            )}
            {step === HOLIDAYS && (
              <HolidayChooser
                answers={holidays}
                onChange={changeHolidays}
                open={answers.open}
                from={startDate}
              />
            )}
            {step === RESULT && (
              <div className="setup-step">
                {plan.value ? (
                  <PlanResult
                    answers={answers}
                    onChange={changeAnswers}
                    plan={plan.value}
                    options={options.value}
                    pending={plan.pending}
                    identify={signupPeople}
                  />
                ) : (
                  !planError && (
                    <p className="setup-waiting" role="status">
                      Montando a sua escala…
                    </p>
                  )
                )}
                <section className="setup-start">
                  <StartChoice
                    label="Quando ela começa?"
                    dateLabel="Segunda-feira de início"
                    first={mondayOf(todayCivil())}
                    value={startDate}
                    onChange={(monday) => update({ startDate: monday })}
                  />
                </section>
                {previous && (
                  <p className="sb-hint">
                    A base anterior ficará guardada na recuperação de dados.
                  </p>
                )}
              </div>
            )}
            {(error ||
              planError ||
              (problem && problem.field !== NAME_FIELD)) && (
              <div className="setup-error" role="alert">
                {error || planError || problem?.message}
              </div>
            )}
            <div className="setup-actions">
              {step > 0 ? (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => goTo(step - 1)}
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
                disabled={
                  busy || (step === RESULT && (!plan.value || plan.pending))
                }
              >
                {busy
                  ? "Salvando sua configuração…"
                  : step === LAST
                    ? "Começar minha escala"
                    : "Continuar"}
                {!busy &&
                  (step === LAST ? (
                    <Check size={17} />
                  ) : (
                    <ArrowRight size={17} />
                  ))}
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
                onChange={(event) => void importFile(event.target.files?.[0])}
              />
            </div>
          )}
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
