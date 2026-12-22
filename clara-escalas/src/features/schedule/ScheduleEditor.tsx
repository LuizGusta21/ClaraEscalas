import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  History,
  RotateCcw,
  Scale,
  Sparkles,
  TrendingUp,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { AppData } from "../../domain/types";
import { mondayOf, todayCivil, weeksBetween } from "../../domain/dates";
import { setLaborAgreement } from "../../domain/laborLaw";
import {
  changeStart,
  lastVersion,
  savedPlanOf,
} from "../../domain/scheduleDraft";
import { newId } from "../../domain/shared";
import { Dialog, Notice, PageHeading } from "../../components/ui";
import { fmt } from "../../components/format";
import {
  briefOf,
  firstProblem,
  isProposal,
  planLimits,
  teamWeeklyHours,
  withOption,
  withProposal,
  type AnswerProblem,
  type AnswersChange,
  type EditorPart,
  type Identify,
  type ScheduleAnswers,
  type ScheduleProposal,
} from "./answers";
import DayDivision from "./DayDivision";
import DemandEditor from "./DemandEditor";
import {
  applyAnswers,
  changesBetween,
  divisionText,
  lunchesFitSavedTable,
  needText,
  planQuestion,
  sameAnswers,
  sameSchedule,
  savedAnswers,
} from "./editorModel";
import IdealTeamCard from "./IdealTeamCard";
import OpeningHours from "./OpeningHours";
import { usePlanner } from "./planClient";
import PlanResult from "./PlanResult";
import {
  daysText,
  decimal,
  openingText,
  peopleText,
  RHYTHM_TEXT,
} from "./scheduleText";
import StartChoice from "./StartChoice";
import TeamRules from "./TeamRules";
import "./schedule.css";

/** New people get their id here; the others keep the one they have. */
const identify: Identify = (people) =>
  people.map((person) => ({ ...person, id: person.id ?? newId() }));

/**
 * The schedule in one page (CLARA 2.15): the same answers of the signup, open
 * to change, and the schedule they give, made again at every tap. Nothing is
 * saved before the confirmation, which says what changes and since when.
 */
export default function ScheduleEditor({
  data,
  onSave,
  focus,
  apply,
  visit = 0,
  onDirtyChange,
  onPersonHours,
}: {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
  /** Part to open first. */
  focus?: EditorPart;
  /** Something to try at once, chosen on another screen. */
  apply?: ScheduleProposal;
  /** Changes when another link asks for a part of this page. */
  visit?: number;
  onDirtyChange?: (dirty: boolean) => void;
  /** Opens the arrival, lunch and overtime of one person. */
  onPersonHours?: (employeeId: string) => void;
}) {
  const start = useMemo(() => changeStart(data), [data]);
  const version = lastVersion(data);
  const [monday, setMonday] = useState(start.monday);
  const saved = useMemo(() => savedAnswers(data, start.monday), [data, start]);
  const [answers, setAnswers] = useState<ScheduleAnswers>(() =>
    isProposal(apply) ? withProposal(saved, apply) : saved,
  );
  const [why, setWhy] = useState(isProposal(apply) ? apply.why : "");
  const [open, setOpen] = useState<EditorPart | "">(
    focus && focus !== "result" ? focus : "",
  );
  const [problem, setProblem] = useState<AnswerProblem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [showLaw, setShowLaw] = useState(false);
  const [trying, setTrying] = useState(isProposal(apply) ? undefined : apply);
  const [seen, setSeen] = useState(visit);
  const top = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLElement>(null);
  const id = useId();

  const legacy = !version.brief;
  const sameLegalHours =
    teamWeeklyHours(saved, start.monday) === teamWeeklyHours(answers, monday);
  const unchanged = sameAnswers(saved, answers) && sameLegalHours;
  const lunchOnlySafe =
    !legacy &&
    sameLegalHours &&
    !sameSchedule(saved, answers) &&
    lunchesFitSavedTable(data, saved, answers, monday);
  // The schedule in force is read back as it is; another one would only confuse.
  const kept =
    !legacy && sameLegalHours && (sameSchedule(saved, answers) || lunchOnlySafe)
      ? (() => {
          const baseSaved = savedPlanOf(data, version, monday);
          if (!baseSaved || !lunchOnlySafe) return baseSaved;
          return {
            ...baseSaved,
            context: {
              ...baseSaved.context,
              members: baseSaved.context.members.map((member, index) => {
                const lunch = answers.people[index]?.lunch;
                return {
                  ...member,
                  ...(lunch ? { lunch: { ...lunch } } : { lunch: undefined }),
                };
              }),
            },
          };
        })()
      : null;
  const question = kept ?? planQuestion(data, answers, monday);
  const answered = answers.demand.normal !== null;
  const plan = usePlanner("plan", answered ? question : null);
  const options = usePlanner(
    "options",
    plan.value && !plan.pending
      ? { ...question, limits: planLimits(answers, monday) }
      : null,
  );
  const base = briefOf({ ...answers, people: [] });
  const { members: _members, ...context } = planQuestion(
    data,
    answers,
    monday,
  ).context;
  void _members;
  const ideal = usePlanner("ideal", answered ? { brief: base, context } : null);
  const weeklyHours = teamWeeklyHours(answers, monday);

  const change: AnswersChange = (patch) => {
    setAnswers((current) => ({ ...current, ...patch }));
    setProblem(null);
    setError("");
  };
  if (seen !== visit) {
    setSeen(visit);
    setTrying(isProposal(apply) ? undefined : apply);
    setWhy(isProposal(apply) ? apply.why : "");
    if (isProposal(apply)) setAnswers(withProposal(answers, apply));
    if (focus && focus !== "result") setOpen(focus);
  }
  // Chosen on another screen: it only waits for the options to be ready.
  if (trying && options.value && !options.pending) {
    const option = options.value.shortage.find((entry) => entry.id === trying);
    setTrying(undefined);
    if (option)
      setAnswers({ ...answers, ...withOption(answers, option, identify) });
  }

  useEffect(() => {
    onDirtyChange?.(!unchanged);
    return () => onDirtyChange?.(false);
  }, [unchanged, onDirtyChange]);
  useEffect(() => {
    if (!focus) return;
    const target =
      focus === "result"
        ? result.current
        : document.getElementById(`${id}-${focus}`);
    const frame = requestAnimationFrame(() =>
      target?.scrollIntoView({ block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [focus, id, visit]);

  function review() {
    const found = firstProblem(answers, monday);
    setProblem(found);
    if (!found) {
      setConfirming(true);
      return;
    }
    setOpen(found.part);
    requestAnimationFrame(() => {
      const field = found.field && document.getElementById(found.field);
      const target = field || document.getElementById(`${id}-${found.part}`);
      target?.scrollIntoView({ block: "center" });
      if (field) field.focus({ preventScroll: true });
    });
  }
  async function save() {
    setSaving(true);
    setError("");
    try {
      const next = applyAnswers(data, saved, answers, monday);
      const sameVersion =
        next.modelVersions.length === data.modelVersions.length &&
        next.modelVersions.at(-1)?.id === data.modelVersions.at(-1)?.id;
      const onlyNames = !legacy && sameLegalHours && sameSchedule(saved, answers);
      await onSave(
        next,
        onlyNames
          ? "Nomes salvos."
          : sameVersion
            ? `Almoço salvo. Vale a partir de ${fmt(monday)}.`
            : `Escala salva. Vale a partir de ${fmt(monday)}.`,
      );
      const following = changeStart(next);
      setMonday(following.monday);
      setAnswers(savedAnswers(next, following.monday));
      setConfirming(false);
      setOpen("");
      top.current?.scrollIntoView({ block: "start" });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const known = new Set(
    data.employees.flatMap((person) => (person.active ? [person.id] : [])),
  );
  const own = answers.people.filter(
    (person) =>
      person.weeklyHours !== undefined ||
      person.lunch !== undefined ||
      Object.values(person.rule ?? {}).some(
        (value) => value !== undefined && value !== false,
      ),
  ).length;
  const reliefCount = answers.people.filter(
    (person) => person.rule?.relief,
  ).length;
  const regularCount = answers.people.length - reliefCount;
  const parts = [
    {
      id: "hours" as const,
      icon: <Clock3 size={20} />,
      title: "Quando a empresa funciona",
      summary: openingText(answers.open),
      body: (
        <OpeningHours
          answers={answers}
          onChange={change}
          weeklyMinutes={weeklyHours * 60}
        />
      ),
    },
    {
      id: "team" as const,
      icon: <Users size={20} />,
      title: "Quem trabalha e a regra de cada um",
      summary: `${peopleText(answers.people.length)} · até ${daysText(answers.workDays)} e ${decimal(weeklyHours)} h por semana${own ? ` · ${own} com regra própria` : ""}`,
      body: (
        <TeamRules
          answers={answers}
          onChange={change}
          startDate={monday}
          ideal={ideal.value}
          identify={identify}
          onPersonHours={onPersonHours}
          known={known}
        />
      ),
    },
    {
      id: "need" as const,
      icon: <TrendingUp size={20} />,
      title: "Quanta gente cada dia pede",
      summary: `${needText(answers)} · ${divisionText(answers).toLocaleLowerCase("pt-BR")}`,
      body: (
        <div className="sb-stack">
          <DemandEditor answers={answers} onChange={change} />
          <DayDivision
            answers={answers}
            onChange={change}
            weeklyMinutes={weeklyHours * 60}
          />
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
              change({
                split: "staggered",
                turnHours: undefined,
                turnDelta: undefined,
                variant: 0,
              })
            }
          />
        </div>
      ),
    },
  ];
  const thisWeek = mondayOf(todayCivil());
  const ahead = version.effectiveFrom > thisWeek;
  const shownWeek = kept
    ? Math.max(0, weeksBetween(version.effectiveFrom, thisWeek)) %
      Math.max(1, plan.value?.report.weeks ?? 1)
    : 0;
  const changes = confirming ? changesBetween(saved, answers, monday) : [];

  return (
    <div className="sb-editor" ref={top}>
      <PageHeading
        title="Montar escala"
        description="Suas respostas viram a escala. Mude uma e veja o resultado na hora."
      />
      {legacy && (
        <Notice tone="neutral">
          Esta escala foi criada numa versão anterior da Clara. Confira as
          respostas abaixo: ao salvar, cada dia passa a ter exatamente a gente
          que você pedir.
        </Notice>
      )}
      {ahead && unchanged && !legacy && (
        <Notice tone="neutral">
          Esta escala começa em {fmt(version.effectiveFrom)}. Até lá vale a
          anterior.
        </Notice>
      )}
      {why && !unchanged && (
        <p className="sb-proposal" role="status">
          <Sparkles size={18} aria-hidden="true" />
          <span>
            <strong>{why}</strong> A escala abaixo já está com essa mudança.
            Nada foi salvo ainda.
          </span>
        </p>
      )}
      <section className="sb-parts" aria-label="Respostas da escala">
        {parts.map((part) => {
          const expanded = open === part.id;
          return (
            <div
              className={`sb-part ${expanded ? "expanded" : ""}`}
              key={part.id}
              id={`${id}-${part.id}`}
            >
              <h2>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${id}-${part.id}-body`}
                  onClick={() => setOpen(expanded ? "" : part.id)}
                >
                  <span className="sb-part-icon" aria-hidden="true">
                    {part.icon}
                  </span>
                  <span className="sb-part-text">
                    <strong>{part.title}</strong>
                    <span>{part.summary}</span>
                  </span>
                  <span className="sb-part-action" aria-hidden="true">
                    <span>{expanded ? "Fechar" : "Mudar"}</span>
                    <ChevronDown size={18} />
                  </span>
                </button>
              </h2>
              {expanded && (
                <div className="sb-part-body" id={`${id}-${part.id}-body`}>
                  {problem?.part === part.id && (
                    <p className="sb-problem" role="alert">
                      {problem.message}
                    </p>
                  )}
                  {part.body}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section
        className="sb-editor-result"
        ref={result}
        aria-label="A escala destas respostas"
      >
        <h2>
          {unchanged && kept
            ? "A sua escala"
            : "Como fica a escala com estas respostas"}
        </h2>
        {!answered ? (
          <p className="sb-hint">
            Diga quantas pessoas cada dia pede para a Clara montar a escala.
          </p>
        ) : plan.value ? (
          <PlanResult
            key={kept ? "saved" : "new"}
            answers={answers}
            onChange={change}
            plan={plan.value}
            options={options.value}
            pending={plan.pending}
            identify={identify}
            firstWeek={shownWeek}
          />
        ) : (
          <p className="sb-hint" role="status">
            {plan.error || "Montando a escala…"}
          </p>
        )}
      </section>

      {(!kept || lunchOnlySafe) && (
        <section className="sb-block sb-when">
          <StartChoice
            label="Quando a mudança começa a valer?"
            dateLabel="Aplicar a partir de (segunda-feira)"
            first={start.earliest}
            value={monday}
            onChange={setMonday}
          />
          <p className="sb-hint">
            {start.replaces && monday === start.monday
              ? "A equipe ainda não recebeu esta escala, então a mudança já vale desde o começo dela."
              : "As semanas que a equipe já recebeu continuam iguais."}
          </p>
        </section>
      )}

      <section className="sb-more">
        <button
          type="button"
          className="sb-disclosure"
          aria-expanded={showLaw}
          onClick={() => setShowLaw(!showLaw)}
        >
          <span>
            <strong>
              <Scale size={17} aria-hidden="true" /> A lei e o acordo da
              categoria
            </strong>
            <small>
              Até 42 h e 5 dias por semana (EC 141/2026).{" "}
              {answers.sixDays
                ? "Acordo informado: até 6 dias."
                : "Sem acordo para 6 dias."}
            </small>
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {showLaw && (
          <div className="sb-more-body">
            <p className="sb-hint">
              Desde 16/12/2026: até 42 h por semana, em 5 dias de trabalho e 2
              de descanso. A partir de 16/12/2027: até 40 h e 8 h por dia. Sem
              redução de salário. A Clara não confere o acordo: confirme com o
              sindicato ou o contador.
            </p>
            <label className="sb-check">
              <input
                type="checkbox"
                checked={answers.sixDays}
                disabled={saving}
                onChange={(event) => {
                  const sixDays = event.target.checked;
                  change({ sixDays });
                  onSave(
                    setLaborAgreement(data, sixDays),
                    sixDays
                      ? "Acordo coletivo para 6 dias registrado."
                      : "Sem acordo coletivo: 5 dias por pessoa.",
                  ).catch((cause: Error) => {
                    change({ sixDays: !sixDays });
                    setError(cause.message);
                  });
                }}
              />
              <span>
                <strong>
                  Minha categoria tem acordo ou convenção coletiva que permite 6
                  dias por semana
                </strong>
                <small>Com ele, 6 dias voltam a ser uma opção na escala.</small>
              </span>
            </label>
          </div>
        )}
        <button
          type="button"
          className="sb-disclosure"
          aria-expanded={showHistory}
          onClick={() => setShowHistory(!showHistory)}
        >
          <span>
            <strong>
              <History size={17} aria-hidden="true" /> Escalas anteriores e
              agendadas
            </strong>
            <small>
              {data.modelVersions.length === 1
                ? "Uma escala até agora."
                : `${data.modelVersions.length} escalas, cada uma com a sua data.`}
            </small>
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {showHistory && (
          <ol className="sb-history">
            {[...data.modelVersions]
              .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
              .map((item) => {
                const count = Object.keys(item.startingPositions).length;
                const need = Math.max(...item.coverage);
                return (
                  <li key={item.id}>
                    <strong>
                      A partir de{" "}
                      {fmt(item.effectiveFrom, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </strong>
                    <span>
                      {peopleText(count)}
                      {item.brief
                        ? `, até ${daysText(item.brief.workDays)} por semana`
                        : ""}
                      , até {peopleText(need)} por dia
                      {item.restPlan
                        ? `, folgas: ${RHYTHM_TEXT[item.restPlan.rhythm].label.toLocaleLowerCase("pt-BR")}`
                        : ""}
                      {item.effectiveFrom > thisWeek ? " · agendada" : ""}
                    </span>
                  </li>
                );
              })}
          </ol>
        )}
      </section>

      {error && !confirming && <Notice tone="red">{error}</Notice>}
      <div className={`sb-savebar ${unchanged && !legacy ? "idle" : ""}`}>
        <span role="status">
          {unchanged ? (
            legacy ? (
              "Pronta para salvar com as respostas de hoje."
            ) : (
              <>
                <Check size={16} aria-hidden="true" /> Nada para salvar. Mude
                uma resposta e veja a escala na hora.
              </>
            )
          ) : (
            <>
              <strong>Mudanças ainda não salvas.</strong>{" "}
              {plan.value && !plan.pending && (
                <span
                  className={
                    plan.value.status === "short" ? "short" : undefined
                  }
                >
                  {plan.value.status === "short"
                    ? "Falta gente em alguns dias."
                    : "Todos os dias com a gente que você pediu."}
                </span>
              )}
            </>
          )}
        </span>
        <span className="sb-savebar-actions">
          {!unchanged && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setAnswers(saved);
                setMonday(start.monday);
                setProblem(null);
                setError("");
                setWhy("");
              }}
            >
              <RotateCcw size={16} /> Desfazer
            </button>
          )}
          <button
            type="button"
            className="button primary"
            disabled={
              (unchanged && !legacy) ||
              (answered && (!plan.value || plan.pending))
            }
            onClick={review}
          >
            Salvar escala <ArrowRight size={16} />
          </button>
        </span>
      </div>

      {confirming && (
        <Dialog
          title="Salvar esta escala?"
          subtitle={
            kept && !lunchOnlySafe
              ? "Só os nomes mudam. Vale desde já, nas semanas que a equipe ainda não recebeu."
              : lunchOnlySafe
                ? `Só o almoço muda — as folgas continuam iguais. Vale a partir de segunda, ${fmt(monday, { day: "numeric", month: "long" })}.`
                : `Vale a partir de segunda, ${fmt(monday, { day: "numeric", month: "long" })}. As semanas já enviadas não mudam.`
          }
          onClose={() => !saving && setConfirming(false)}
        >
          {changes.length > 0 ? (
            <ul className="sb-changes">
              {changes.map((item, index) => (
                <li key={`${item.label}-${index}`}>
                  <strong>{item.label}</strong>
                  <span>
                    <s>{item.before}</s>
                    <ArrowRight size={15} aria-label="passa a ser" />
                    <b>{item.after}</b>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sb-hint">
              As respostas continuam as mesmas. A escala passa a seguir
              exatamente a gente que cada dia pede.
            </p>
          )}
          {plan.value && !kept && (
            <p
              className={`sb-change-result ${plan.value.status === "short" ? "short" : ""}`}
            >
              {plan.value.status === "short" ? (
                <TriangleAlert size={18} aria-hidden="true" />
              ) : (
                <Check size={18} aria-hidden="true" />
              )}
              {plan.value.status === "short"
                ? "Com estas respostas ainda falta gente em alguns dias. Você pode salvar assim: a falta continua à vista."
                : "Todos os dias têm a gente que você pediu."}
            </p>
          )}
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              type="button"
              className="button secondary"
              disabled={saving}
              onClick={() => setConfirming(false)}
            >
              Voltar
            </button>
            <button
              type="button"
              className="button primary"
              disabled={saving}
              onClick={() => void save()}
            >
              <Check size={17} /> {saving ? "Salvando…" : "Confirmar escala"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
