import ThemeToggle from "./components/ThemeToggle";
import ExperiencePicker, {
  type ExperienceLevel,
} from "./components/ExperiencePicker";
import DailyInsight from "./components/DailyInsight";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Bell,
  CalendarCog,
  ChartNoAxesCombined,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  Coffee,
  Compass,
  FileImage,
  HardDrive,
  LayoutGrid,
  Lightbulb,
  Menu,
  PanelLeftClose,
  Settings2,
  ShieldCheck,
  Users,
  UsersRound,
  ChevronDown,
  WifiOff,
  X,
} from "lucide-react";
import type { AbsenceInput, AppData, Holiday, SwapInput } from "./domain/types";
import {
  getWeek,
  previewUndo,
  mondayOf,
  todayCivil,
  startRevision,
  undoLast,
  updateSettings,
} from "./domain";
import { isCoverageIssue } from "./domain/dayTurns";
import {
  activeWorkspaceId,
  backWorkspaceId,
  listTeams,
  newWorkspaceId,
  saveData,
  setActiveWorkspace,
  startWorkspace,
  takeSavedData,
  type TeamSummary,
} from "./data/db";
import {
  Brand,
  Dialog,
  Field,
  Issues,
  Notice,
  PageHeading,
} from "./components/ui";
import { fmt } from "./components/format";
import WeekView from "./features/WeekView";
import type { QuickEditTarget } from "./features/QuickEditDialog";
import type { EditorPart, ScheduleProposal } from "./features/schedule/answers";
import type { QuestionnaireExtras } from "./features/suggestions/ProfileQuestionnaire";
import ReportNavigation from "./features/report/ReportNavigation";
import AppUpdateNotice from "./components/AppUpdateNotice";
import { useInstallPromptCapture } from "./components/installation";
import { APP_VERSION } from "./version";

const CycleView = lazy(() => import("./features/CycleView"));
const HolidaysView = lazy(() => import("./features/HolidaysView"));
const HistoryView = lazy(() => import("./features/HistoryView"));
const SettingsView = lazy(() => import("./features/SettingsView"));
const ScheduleEditor = lazy(() => import("./features/schedule/ScheduleEditor"));
const OnboardingWizard = lazy(
  () => import("./features/onboarding/OnboardingWizard"),
);
const ReportView = lazy(() => import("./features/ReportView"));
const ManagementReport = lazy(
  () => import("./features/management/ManagementReport"),
);
const PlanningView = lazy(() => import("./features/planning/PlanningView"));
const SuggestionsView = lazy(
  () => import("./features/suggestions/SuggestionsView"),
);
const ProfileQuestionnaire = lazy(
  () => import("./features/suggestions/ProfileQuestionnaire"),
);
const QuickGuide = lazy(() => import("./features/guide/QuickGuide"));
const WelcomeMenu = lazy(() => import("./features/guide/WelcomeMenu"));
const TeamSwitcher = lazy(() => import("./features/teams/TeamSwitcher"));
const CompanyOverview = lazy(() => import("./features/teams/CompanyOverview"));
const CapacityPanel = lazy(() => import("./features/capacity/CapacityPanel"));
// Dialogs open on demand; keeping them out of the first download speeds up
// startup. They are fetched while the browser is idle after the week appears,
// so the first tap on a person or day does not wait for them.
const loadAdjustmentDialog = () => import("./features/AdjustmentDialog");
const loadQuickEditDialog = () => import("./features/QuickEditDialog");
const AdjustmentDialog = lazy(loadAdjustmentDialog);
const QuickEditDialog = lazy(loadQuickEditDialog);
const HolidayDialog = lazy(() => import("./features/HolidayDialog"));
const LawAdaptationDialog = lazy(
  () => import("./features/law/LawAdaptationDialog"),
);
const DayMapDialog = lazy(() => import("./features/DayMapDialog"));
const PersonRoutineDialog = lazy(
  () => import("./features/team/PersonRoutineDialog"),
);
function prefetchWhenIdle(): () => void {
  const load = () => {
    void loadQuickEditDialog();
    void loadAdjustmentDialog();
  };
  // Browsers without an idle callback (such as Safari) use a short delay.
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(load, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(load, 1500);
  return () => window.clearTimeout(id);
}

// The menu follows the manager's tasks (CLARA 2.14): run the week, decide,
// set up. Each setting has one home; hours, need, people and rules are all in
// "Montar escala" (2.15), beside the schedule they give.
const navigationGroups = [
  {
    label: "Escala",
    items: [
      { id: "semana", label: "Semana", icon: CalendarDays },
      { id: "ciclo", label: "Agenda e ciclo", icon: LayoutGrid },
      { id: "ajustes", label: "Ajustes e histórico", icon: ArrowLeftRight },
      { id: "relatorio", label: "Relatório da equipe", icon: FileImage },
    ],
  },
  {
    label: "Análise",
    items: [
      { id: "sugestoes", label: "Sugestões", icon: Lightbulb },
      { id: "planejamento", label: "Planejar equipe", icon: Compass },
      { id: "gestao", label: "Análise gerencial", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Configurar",
    items: [
      { id: "escala", label: "Montar escala", icon: CalendarCog },
      { id: "equipe", label: "Equipe e preferências", icon: Users },
      { id: "feriados", label: "Feriados", icon: Coffee },
    ],
  },
];
const navigation = navigationGroups.flatMap((group) => group.items);
// Only with two or more teams (2.10): all teams side by side.
const overviewNavigation = {
  id: "geral",
  label: "Visão geral das equipes",
  icon: UsersRound,
};
const validPages = [...navigation, overviewNavigation].map((n) => n.id);
/**
 * Old or shortcut addresses: #modelos and #regras open Montar escala, where
 * those answers live now (2.15), and #custos a tab of Equipe e preferências.
 */
const PAGE_ALIASES: Record<string, { page: string; tab?: string }> = {
  modelos: { page: "escala" },
  regras: { page: "escala" },
  custos: { page: "equipe", tab: "costs" },
};
/** Pages where the manager changes settings, opened from other pages. */
const SETTINGS_PAGES = ["escala", "equipe", "feriados"];
/** Pages with a draft that leaving would lose, and how the warning names it. */
const DRAFT_PAGES: Record<string, string> = {
  planejamento: "Seu planejamento ainda não foi salvo",
  escala: "A escala nova ainda não foi salva",
};
/** How the way back reads ("Voltar para a análise gerencial"). */
const RETURN_LABELS: Record<string, string> = {
  semana: "a semana",
  ciclo: "a agenda",
  ajustes: "os ajustes",
  relatorio: "o relatório da equipe",
  sugestoes: "as sugestões",
  planejamento: "o planejamento",
  gestao: "a análise gerencial",
  geral: "a visão geral",
};
const routeOf = (hash: string): { page: string; tab?: string } | null =>
  PAGE_ALIASES[hash] ?? (validPages.includes(hash) ? { page: hash } : null);
const experienceLabels: Record<ExperienceLevel, string> = {
  essential: "Essencial",
  guided: "Guiado",
  complete: "Completo",
};
type Modal =
  | "swap"
  | "absence"
  | "revision"
  | "undo"
  | "guide"
  | "welcome"
  | "teams"
  | "profile"
  | "experience"
  | "capacity"
  | "law"
  | null;
/** UI-only flags of this browser (never part of the saved data or backups). */
const flag = {
  get(key: string): boolean {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  },
  set(key: string) {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private mode: the flag lasts for this visit */
    }
  },
};
const FIRST_STEPS_DAYS = 21;
// Browser-owned values read at call time, kept out of the render function.
const nowMs = () => Date.now();
const setHash = (page: string) => {
  location.hash = page;
};
export default function App() {
  // The install prompt arrives early; keep it for Settings, loaded on demand.
  useInstallPromptCapture();
  return <AppContent />;
}
function AppContent() {
  const [data, setData] = useState<AppData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [monday, setMonday] = useState(() => mondayOf(todayCivil()));
  const [page, setPage] = useState(
    () => routeOf(location.hash.slice(1))?.page ?? "semana",
  );
  const [sidebar, setSidebar] = useState(false);
  const [showAllTools, setShowAllTools] = useState(false);
  const [experienceDraft, setExperienceDraft] =
    useState<ExperienceLevel>("complete");
  const [insightsDraft, setInsightsDraft] = useState(true);
  const [modal, setModal] = useState<Modal>(null);
  const [afterRevision, setAfterRevision] = useState<"swap" | "absence" | null>(
    null,
  );
  const [holiday, setHoliday] = useState<Holiday | null>(null);
  const [quickEdit, setQuickEdit] = useState<QuickEditTarget | null>(null);
  // CLARA 2.12: one person's usual hours, and one day hour by hour.
  const [routineFor, setRoutineFor] = useState<string | null>(null);
  const [dayMapAt, setDayMapAt] = useState<{
    monday: string;
    date: string;
  } | null>(null);
  const [initialSwap, setInitialSwap] = useState<SwapInput | undefined>();
  const [initialAbsence, setInitialAbsence] = useState<
    Pick<AbsenceInput, "employeeId" | "start" | "end"> | undefined
  >();
  const [settingsTab, setSettingsTab] = useState<string | undefined>(
    () => routeOf(location.hash.slice(1))?.tab,
  );
  // Where Montar escala opens: a part of it, or a way out chosen elsewhere.
  const [scheduleAt, setScheduleAt] = useState<{
    focus?: EditorPart;
    apply?: ScheduleProposal;
    /** Grows at every link followed, even with the page already open. */
    visit: number;
  }>({ visit: 0 });
  // The page a settings link was followed from, for the way back (2.14).
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [undoReason, setUndoReason] = useState("");
  // A chosen adjustment to undo (from a person or day); none = the last one.
  const [undoTarget, setUndoTarget] = useState<string | undefined>();
  const [toast, setToast] = useState("");
  const [saving, setSaving] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );
  const [offline, setOffline] = useState(!navigator.onLine);
  const [guideSeen, setGuideSeen] = useState(() =>
    flag.get("clara.guide.seen"),
  );
  const [firstStepsHidden, setFirstStepsHidden] = useState(() =>
    flag.get("clara.firstSteps.hidden"),
  );
  const activeTeam = activeWorkspaceId();
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const lock = useRef(false);
  const notify = useCallback((message: string) => setToast(message), []);
  useEffect(() => {
    let alive = true;
    takeSavedData()
      .then((d) => {
        if (alive) {
          setData(d);
          setSettingUp(!d || (d.settings.demo && !d.settings.setupCompletedAt));
          if (d) {
            const firstWeek = d.modelVersions
              .map((version) => version.effectiveFrom)
              .sort()[0];
            const thisWeek = mondayOf(todayCivil());
            setMonday(thisWeek < firstWeek ? firstWeek : thisWeek);
          }
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (alive) setLoadError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    listTeams()
      .then((list) => alive && setTeams(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [loaded, data?.settings.setupCompletedAt]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    // An old address (#modelos) opens its new place and shows that address.
    const hash = location.hash.slice(1);
    if (PAGE_ALIASES[hash])
      history.replaceState(null, "", `#${PAGE_ALIASES[hash].page}`);
  }, []);
  useEffect(() => {
    const sync = () => {
      const hashPage = location.hash.slice(1);
      const route = hashPage ? routeOf(hashPage) : null;
      if (hashPage && !route) return;
      const next = route?.page ?? "semana";
      if (route?.tab) setSettingsTab(route.tab);
      else if (page === "equipe" && next !== page) setSettingsTab(undefined);
      if (hashPage !== next) history.replaceState(null, "", `#${next}`);
      if (page === "escala" && next !== page && !draftDirty)
        setScheduleAt({ visit: 0 });
      if (DRAFT_PAGES[page] && draftDirty && next !== page) {
        history.replaceState(null, "", `#${page}`);
        setPendingNavigation(next);
      } else setPage(next);
    };
    const network = () => setOffline(!navigator.onLine);
    window.addEventListener("hashchange", sync);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, [page, draftDirty]);
  useEffect(() => {
    if (!draftDirty) return;
    const protectDraft = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [draftDirty]);
  const week = useMemo(
    () => (data ? getWeek(data, monday) : null),
    [data, monday],
  );
  const ready = loaded && !settingUp && Boolean(data);
  useEffect(() => (ready ? prefetchWhenIdle() : undefined), [ready]);
  /**
   * Links inside a page. A link to a settings page (Montar escala, Equipe e
   * preferências, Feriados) remembers where it came from, so the way back is
   * one tap.
   * The tab a link chose lasts while the page is open: leaving it, or coming
   * from the menu, opens Equipe e preferências on its first tab again.
   */
  function navigate(target: string, fromMenu = false) {
    const alias = PAGE_ALIASES[target];
    const next = alias?.page ?? target;
    if (alias) setSettingsTab(alias.tab);
    else if (fromMenu && next !== page) setSettingsTab(undefined);
    if (fromMenu || !SETTINGS_PAGES.includes(next)) setReturnTo(null);
    else if (!SETTINGS_PAGES.includes(page) && next !== page) setReturnTo(page);
    if (DRAFT_PAGES[page] && draftDirty && next !== page) {
      setPendingNavigation(next);
      return;
    }
    navigateNow(next);
  }
  /** Montar escala at the part that answers what the other page showed. */
  function openSchedule(focus?: EditorPart, apply?: ScheduleProposal) {
    setModal(null);
    setScheduleAt(({ visit }) => ({ focus, apply, visit: visit + 1 }));
    navigate("escala");
  }
  /** The menu, the bottom bar and the top bar: no way back to offer. */
  const navigateFromMenu = (next: string) => navigate(next, true);
  function navigateNow(next: string) {
    if (page === "equipe" && next !== page) setSettingsTab(undefined);
    if (page === "escala" && next !== page) setScheduleAt({ visit: 0 });
    setPage(next);
    setHash(next);
    setSidebar(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function commit(next: AppData, message: string) {
    if (lock.current)
      throw new Error("Aguarde a alteração atual terminar de salvar.");
    lock.current = true;
    setSaving(true);
    try {
      const saved = await saveData(next);
      setData(saved);
      notify(message);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function finishSetup(next: AppData) {
    if (lock.current) throw new Error("Aguarde o salvamento terminar.");
    lock.current = true;
    setSaving(true);
    try {
      const saved = await startWorkspace(next, data?.revision ?? null);
      setData(saved);
      setMonday(saved.modelVersions[0].anchorMonday);
      setSettingUp(false);
      setModal(null);
      setHoliday(null);
      navigate("semana");
      // Once per browser: a plain "where to?" menu right after the signup.
      if (!flag.get("clara.welcome.seen")) {
        flag.set("clara.welcome.seen");
        setModal("welcome");
      }
      notify("Tudo pronto. Sua escala está salva neste navegador.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function saveExperience(patch: {
    experienceLevel?: ExperienceLevel;
    showInsights?: boolean;
  }) {
    if (!data) return;
    try {
      await commit(
        { ...data, settings: { ...data.settings, ...patch } },
        "Seu jeito de usar a Clara foi salvo.",
      );
      if (patch.experienceLevel) setShowAllTools(false);
      return true;
    } catch (cause) {
      notify((cause as Error).message);
      return false;
    }
  }
  function edit(kind: "swap" | "absence", keepInitial = false) {
    setError("");
    if (!keepInitial) {
      setInitialSwap(undefined);
      setInitialAbsence(undefined);
    }
    if (
      data!.publications.some((p) => p.weekMonday === monday) &&
      !data!.revisions.includes(monday)
    ) {
      setAfterRevision(kind);
      setModal("revision");
    } else setModal(kind);
  }
  async function createRevision() {
    try {
      await commit(
        startRevision(data!, monday),
        "Revisão aberta. A publicação anterior continua preservada.",
      );
      setModal(afterRevision);
      setAfterRevision(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function close() {
    setModal(null);
    setError("");
    setAfterRevision(null);
    setInitialSwap(undefined);
    setInitialAbsence(undefined);
    setUndoTarget(undefined);
    setUndoReason("");
  }
  /** Each team is its own saved workspace; the page restarts on the chosen one. */
  function openTeam(id: string, back?: string) {
    if (draftDirty) {
      notify(
        page === "escala"
          ? "Salve ou desfaça as mudanças da escala antes de trocar de equipe."
          : "Salve ou descarte o planejamento antes de trocar de equipe.",
      );
      return;
    }
    try {
      setActiveWorkspace(id, back);
    } catch (cause) {
      notify((cause as Error).message);
      return;
    }
    try {
      if (page === "geral" && id !== activeTeam) location.hash = "semana";
      location.reload();
    } catch {
      /* the reload is the whole job */
    }
  }
  async function addTeam() {
    try {
      sessionStorage.setItem("clara.team.hint", data?.settings.companyName ?? "");
      if (data) {
        const { rememberTeam } = await import(
          "./features/onboarding/teamStarter"
        );
        rememberTeam(data);
      }
    } catch {
      /* the name just starts empty */
    }
    openTeam(newWorkspaceId(), activeTeam);
  }
  function openGuide() {
    setModal("guide");
    if (!guideSeen) {
      flag.set("clara.guide.seen");
      setGuideSeen(true);
    }
  }
  async function saveProfile(
    profile: NonNullable<AppData["settings"]["demandProfile"]>,
    extras?: QuestionnaireExtras,
  ) {
    if (!data) return false;
    await commit(
      updateSettings(data, {
        demandProfile: profile,
        ...(extras?.staffingPolicy
          ? { staffingPolicy: extras.staffingPolicy }
          : {}),
        ...(extras?.businessSegment
          ? { businessSegment: extras.businessSegment }
          : {}),
        ...(extras?.costs ? { costs: extras.costs } : {}),
      }),
      "Movimento salvo. As sugestões já levam em conta as suas respostas.",
    );
    setModal(null);
    navigate("sugestoes");
    return true;
  }
  function askSalary() {
    setModal(null);
    setQuickEdit(null);
    setSettingsTab("costs");
    navigate("equipe");
  }
  if (!loaded || loadError)
    return (
      <div className="boot-screen">
        <Brand />
        {loadError ? (
          <>
            <h1>Não foi possível abrir os dados.</h1>
            <p>{loadError}</p>
            <button
              className="button primary"
              onClick={() => location.reload()}
            >
              Tentar novamente
            </button>
          </>
        ) : (
          <>
            <span className="loading-ring" />
            <p>Organizando a sua semana…</p>
          </>
        )}
      </div>
    );
  if (settingUp || !data || !week)
    return (
      <Suspense
        fallback={
          <div className="boot-screen">
            <Brand />
            <p>Preparando seu espaço…</p>
          </div>
        }
      >
        <OnboardingWizard
          previous={data}
          onComplete={finishSetup}
          onCancel={data ? () => setSettingUp(false) : undefined}
          newTeam={
            !data && backWorkspaceId()
              ? {
                  name:
                    teams.find((team) => team.id === backWorkspaceId())
                      ?.name ?? "a equipe anterior",
                  hint: (() => {
                    try {
                      return sessionStorage.getItem("clara.team.hint") ?? "";
                    } catch {
                      return "";
                    }
                  })(),
                  onBack: () => openTeam(backWorkspaceId()!),
                }
              : undefined
          }
        />
      </Suspense>
    );
  let undo: ReturnType<typeof previewUndo> | null = null;
  let undoError = "";
  if (modal === "undo") {
    try {
      undo = previewUndo(data, undoTarget);
    } catch (e) {
      undoError = (e as Error).message;
    }
  }
  const active = [...navigation, overviewNavigation].find((n) => n.id === page);
  // The way back after following a settings link from another page.
  const backTo =
    returnTo && SETTINGS_PAGES.includes(page) && returnTo !== page
      ? returnTo
      : null;
  const experienceLevel = data.settings.experienceLevel ?? "complete";
  // First steps: only for a workspace set up in the last few weeks, until
  // hidden or done. Demonstrations never show them.
  const setupAt = Date.parse(data.settings.setupCompletedAt ?? "");
  const showFirstSteps =
    !firstStepsHidden &&
    !data.settings.demo &&
    Number.isFinite(setupAt) &&
    nowMs() - setupAt < FIRST_STEPS_DAYS * 86_400_000 &&
    !(guideSeen && data.settings.demandProfile && data.publications.length);
  // Essential keeps the 60-second flow: see the week, fix it, send it.
  const visiblePage = (id: string) =>
    showAllTools ||
    experienceLevel === "complete" ||
    id === page ||
    ["semana", "sugestoes", "escala", "equipe", "relatorio"].includes(id) ||
    (experienceLevel === "guided" && id !== "gestao");
  const mobileShortcuts =
    experienceLevel === "essential"
      ? [
          { id: "semana", label: "Semana", icon: CalendarDays },
          { id: "relatorio", label: "Enviar", icon: FileImage },
          { id: "escala", label: "Escala", icon: CalendarCog },
        ]
      : [
          { id: "semana", label: "Semana", icon: CalendarDays },
          { id: "ciclo", label: "Agenda", icon: LayoutGrid },
          experienceLevel === "guided"
            ? { id: "planejamento", label: "Planejar", icon: Compass }
            : { id: "gestao", label: "Análise", icon: ChartNoAxesCombined },
        ];
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Pular para o conteúdo
      </a>
      {sidebar && (
        <button
          className="sidebar-backdrop"
          aria-label="Fechar navegação"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside className={`sidebar ${sidebar ? "open" : ""}`}>
        <div className="sidebar-brand">
          <Brand />
          <button
            className="mobile-only icon-button"
            aria-label="Fechar menu"
            onClick={() => setSidebar(false)}
          >
            <PanelLeftClose size={20} />
          </button>
        </div>
        <button
          className="unit-switch"
          aria-label={`Trocar ou adicionar equipe. Equipe atual: ${data.settings.companyName}`}
          onClick={() => setModal("teams")}
        >
          <span className="unit-icon">
            <Users size={18} />
          </span>
          <span>
            <small className="unit-kind">
              {teams.length > 1 ? "Equipe" : "Sua equipe"}
            </small>
            <strong>{data.settings.companyName}</strong>
            <small>
              {data.employees.filter((e) => e.active).length} pessoas
            </small>
            <small className="unit-action">
              {teams.length > 1 ? "Trocar ou criar equipe" : "Criar outra equipe"}
            </small>
          </span>
          <ChevronRight size={14} />
        </button>
        <nav aria-label="Navegação principal" className="task-nav">
          {navigationGroups.map((group) => {
            const items = group.items.filter((item) => visiblePage(item.id));
            if (!items.length) return null;
            const labelId = `nav-group-${group.label.toLowerCase()}`;
            return (
              <div
                className="nav-group"
                role="group"
                aria-labelledby={labelId}
                key={group.label}
              >
                <span className="nav-label" id={labelId}>
                  {group.label}
                </span>
                {items.map((item) => {
                  const essential =
                    item.id === "sugestoes" &&
                    week.issues.some(
                      (issue) =>
                        !issue.authorized &&
                        (issue.severity === "error" ||
                          issue.code === "coverage" ||
                          issue.code === "turn_coverage"),
                    );
                  return (
                    <button
                      key={item.id}
                      className={`nav-item ${page === item.id ? "active" : ""} ${essential ? "nav-essential" : ""}`}
                      aria-current={page === item.id ? "page" : undefined}
                      onClick={() => navigateFromMenu(item.id)}
                    >
                      <item.icon size={19} strokeWidth={1.7} />
                      <span>{item.label}</span>
                      {essential && (
                        <span
                          className="nav-essential-dot"
                          aria-label="Atenção essencial"
                        />
                      )}
                      {item.id === "semana" && (
                        <span className="nav-active-dot" />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
        {teams.length > 1 && (
          <nav aria-label="Várias equipes">
            <button
              className={`nav-item ${page === "geral" ? "active" : ""}`}
              aria-current={page === "geral" ? "page" : undefined}
              onClick={() => navigateFromMenu("geral")}
            >
              <overviewNavigation.icon size={19} strokeWidth={1.7} />
              <span>{overviewNavigation.label}</span>
            </button>
          </nav>
        )}
        <div className="experience-controls">
          <button
            className="experience-mode-button"
            type="button"
            onClick={() => {
              setExperienceDraft(experienceLevel);
              setInsightsDraft(data.settings.showInsights !== false);
              setModal("experience");
            }}
          >
            Modo {experienceLabels[experienceLevel]} <Settings2 size={14} />
          </button>
          {experienceLevel !== "complete" && (
            <button
              type="button"
              className="experience-tools-toggle"
              aria-expanded={showAllTools}
              onClick={() => setShowAllTools(!showAllTools)}
            >
              {showAllTools
                ? "Voltar ao menu do meu modo"
                : "Mostrar todas as ferramentas"}
            </button>
          )}
        </div>
        <div className="sidebar-bottom">
          <button
            className="local-status"
            onClick={() => navigateFromMenu("equipe")}
          >
            <HardDrive size={18} />
            <span>
              <strong>Salvo neste navegador</strong>
              <small>
                {saving
                  ? "Salvando alterações…"
                  : "Modo local · sem sincronização"}
              </small>
            </span>
            <span className="status-dot" />
          </button>
          <button className="help-button" onClick={openGuide}>
            <CircleHelp size={16} /> Como usar a Clara{" "}
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-only"
              aria-label="Abrir menu"
              onClick={() => setSidebar(true)}
            >
              <Menu size={21} />
            </button>
            {teams.length > 1 ? (
              <button
                type="button"
                className="team-chip"
                onClick={() => setModal("teams")}
              >
                <Users size={15} /> {data.settings.companyName}
                <ChevronDown size={14} />
              </button>
            ) : (
              <span className="desktop-only">Meu espaço</span>
            )}
            <ChevronRight className="desktop-only" size={13} />
            <strong>{active?.label ?? "Relatório semanal"}</strong>
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
            {data.settings.demo && (
              <span className="demo-badge">
                <span /> Demonstração
              </span>
            )}
            <span className="saved-label">
              <Check size={13} />
              {saving
                ? "Salvando…"
                : draftDirty
                  ? "Alterações não salvas"
                  : "Tudo salvo"}
            </span>
            <button
              className="icon-button notifications"
              aria-label="Ver pontos de atenção"
              onClick={() => {
                navigate("semana");
                document
                  .querySelector(".wk-status,.holiday-banner,.issue-list")
                  ?.scrollIntoView({ block: "center", behavior: "smooth" });
                if (!week.issues.length)
                  notify("Nenhum ponto de atenção nesta semana.");
              }}
            >
              <Bell size={19} />
              {week.issues.length > 0 && <i />}
            </button>
            <button
              className="profile"
              aria-label="Preferências do gestor"
              onClick={() => navigateFromMenu("equipe")}
            >
              G
            </button>
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          <AppUpdateNotice saving={saving || draftDirty} />
          {offline && (
            <div className="offline-banner">
              <WifiOff size={15} /> Você está offline. As alterações continuam
              salvas neste navegador.
            </div>
          )}
          {backTo && (
            <div className="return-bar">
              <button
                type="button"
                className="text-button"
                onClick={() => navigate(backTo)}
              >
                <ArrowLeft size={16} /> Voltar para {RETURN_LABELS[backTo]}
              </button>
              <span>O que você salvar aqui já vale lá.</span>
            </div>
          )}
          <Suspense
            fallback={
              <div className="page-loading" role="status">
                <span className="loading-ring" /> Preparando sua visualização…
              </div>
            }
          >
            {page === "semana" && (
              <WeekView
                data={data}
                week={week}
                experienceLevel={experienceLevel}
                onWeek={setMonday}
                onNavigate={navigate}
                onSwap={() => edit("swap")}
                onAbsence={() => edit("absence")}
                onRevision={() => {
                  setAfterRevision(null);
                  setModal("revision");
                }}
                onQuickEdit={setQuickEdit}
                onCapacity={() => setModal("capacity")}
                onLaw={() => setModal("law")}
                onSchedule={openSchedule}
                onProfile={() => setModal("profile")}
                firstSteps={
                  showFirstSteps
                    ? {
                        steps: [
                          {
                            id: "setup",
                            label: "Criar a escala",
                            done: true,
                            action: "",
                            onAction: () => undefined,
                          },
                          {
                            id: "profile",
                            label: "Contar como é o movimento",
                            done: Boolean(data.settings.demandProfile),
                            action: "Responder",
                            onAction: () => setModal("profile"),
                          },
                          {
                            id: "guide",
                            label: "Conhecer a Clara em 1 minuto",
                            done: guideSeen,
                            action: "Ver o guia",
                            onAction: openGuide,
                          },
                          {
                            id: "send",
                            label: "Enviar a primeira semana à equipe",
                            done: data.publications.length > 0,
                            action: "Ver o relatório",
                            onAction: () => navigate("relatorio"),
                          },
                        ],
                        onHide: () => {
                          flag.set("clara.firstSteps.hidden");
                          setFirstStepsHidden(true);
                        },
                      }
                    : undefined
                }
              />
            )}
            {page === "sugestoes" && (
              <SuggestionsView
                data={data}
                onSave={commit}
                onNavigate={navigate}
                onOpenWeek={(date) => {
                  setMonday(date);
                  navigate("semana");
                }}
                onQuickEdit={setQuickEdit}
                onEditProfile={() => setModal("profile")}
                onAskSalary={askSalary}
                onAbsence={() => {
                  setInitialAbsence(undefined);
                  edit("absence");
                }}
                onOpenReport={(date) => {
                  setMonday(date);
                  navigate("relatorio");
                }}
                onOpenHolidays={(date) => {
                  setMonday(date);
                  navigate("feriados");
                }}
                onOpenTeam={(tab) => {
                  if (tab === "team") return openSchedule("team");
                  setSettingsTab(tab);
                  navigate("equipe");
                }}
                onSchedule={openSchedule}
              />
            )}
            {page === "escala" && (
              <ScheduleEditor
                data={data}
                onSave={commit}
                {...scheduleAt}
                onDirtyChange={setDraftDirty}
                onPersonHours={setRoutineFor}
              />
            )}
            {page === "ciclo" && (
              <CycleView
                data={data}
                monday={monday}
                onSelect={(date) => {
                  setMonday(date);
                  navigate("semana");
                }}
                onQuickEdit={setQuickEdit}
              />
            )}
            {page === "planejamento" && (
              <PlanningView
                data={data}
                monday={monday}
                onSave={commit}
                onNavigate={navigate}
                onDirtyChange={setDraftDirty}
                onAskSalary={askSalary}
                onSchedule={openSchedule}
              />
            )}
            {page === "feriados" && (
              <HolidaysView
                data={data}
                year={Number(monday.slice(0, 4))}
                onEdit={setHoliday}
                onSave={commit}
              />
            )}{" "}
            {page === "geral" && teams.length > 1 && (
              <>
                <PageHeading
                  title="Visão geral das equipes"
                  description="Todas as equipes lado a lado, para você ver se cada turno está coberto. Aqui só se olha: para mudar uma escala, abra a equipe."
                />
                <Suspense fallback={null}>
                  <CompanyOverview monday={monday} onOpen={openTeam} />
                </Suspense>
              </>
            )}
            {page === "ajustes" && (
              <HistoryView
                data={data}
                onSwap={() => edit("swap")}
                onAbsence={() => edit("absence")}
                onUndo={() => {
                  setError("");
                  setUndoTarget(undefined);
                  setModal("undo");
                }}
              />
            )}
            {page === "equipe" && (
              <SettingsView
                key={settingsTab ?? "team"}
                data={data}
                initialTab={settingsTab}
                onSave={commit}
                onRestore={(next) => {
                  setData(next);
                  setMonday(next.modelVersions[0].anchorMonday);
                }}
                onRestart={() => {
                  setSettingUp(true);
                  setSidebar(false);
                  window.scrollTo(0, 0);
                }}
                onTeams={() => setModal("teams")}
                onSchedule={openSchedule}
                notify={notify}
              />
            )}{" "}
            {(page === "relatorio" || page === "gestao") &&
              (experienceLevel !== "essential" ||
                showAllTools ||
                page === "gestao") && (
                <ReportNavigation current={page} onNavigate={navigate} />
              )}
            {page === "gestao" && (
              <ManagementReport
                data={data}
                monday={monday}
                onSelectWeek={(date) => {
                  setMonday(date);
                  navigate("semana");
                }}
                onAskSalary={askSalary}
                onSchedule={openSchedule}
              />
            )}
            {page === "relatorio" && (
              <ReportView
                key={monday}
                data={data}
                week={week}
                onNavigate={navigate}
                onSave={commit}
                notify={notify}
              />
            )}
          </Suspense>
          {page === "sugestoes" && data.settings.showInsights !== false && (
            <DailyInsight
              week={week}
              onNavigate={navigate}
              disabled={saving}
              onHide={() => void saveExperience({ showInsights: false })}
            />
          )}
          <footer className="app-footer">
            <span>
              clara<span className="brand-period">.</span>{" "}
              <span>versão {APP_VERSION}</span>
            </span>
            <span>
              <HardDrive size={12} /> Dados salvos só neste navegador
            </span>
          </footer>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Atalhos de navegação">
        {mobileShortcuts.map((item) => (
          <button
            key={item.id}
            className={page === item.id ? "active" : ""}
            onClick={() => navigateFromMenu(item.id)}
          >
            <item.icon size={20} />
            {item.label}
          </button>
        ))}
        <button onClick={() => setSidebar(true)}>
          <Menu size={20} /> Mais
        </button>
      </nav>
      {toast && (
        <div className="toast" role="status">
          <span>
            <Check size={17} />
          </span>
          {toast}
          {backTo && (
            <button
              type="button"
              className="text-button toast-back"
              onClick={() => {
                setToast("");
                navigate(backTo);
              }}
            >
              Voltar para {RETURN_LABELS[backTo]}
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Fechar aviso"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {pendingNavigation && (
        <Dialog
          title={DRAFT_PAGES[page] ?? "Há alterações que ainda não foram salvas"}
          subtitle="Há alterações ou registros digitados nesta tela. Volte para revisar e salvar antes de sair."
          onClose={() => setPendingNavigation(null)}
        >
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => {
                const next = pendingNavigation;
                setPendingNavigation(null);
                setDraftDirty(false);
                navigateNow(next);
              }}
            >
              Descartar e sair
            </button>
            <button
              className="button primary"
              onClick={() => setPendingNavigation(null)}
            >
              Continuar editando
            </button>
          </div>
        </Dialog>
      )}
      {(modal === "swap" || modal === "absence") && (
        <Suspense fallback={null}>
          <AdjustmentDialog
            kind={modal}
            data={data}
            monday={monday}
            onClose={close}
            onSave={commit}
            initialSwap={initialSwap}
            initialAbsence={initialAbsence}
          />
        </Suspense>
      )}
      {quickEdit && (
        <Suspense fallback={null}>
          <QuickEditDialog
            key={`${quickEdit.date}-${quickEdit.employeeId ?? "day"}`}
            data={data}
            target={quickEdit}
            onClose={() => setQuickEdit(null)}
            onSave={commit}
            onSelectPerson={(employeeId) =>
              setQuickEdit({ ...quickEdit, employeeId })
            }
            onSwap={(input) => {
              setQuickEdit(null);
              setMonday(input.monday);
              setInitialSwap(input);
              setInitialAbsence(undefined);
              setModal("swap");
            }}
            onAbsence={(input) => {
              setQuickEdit(null);
              setMonday(quickEdit.monday);
              setInitialAbsence(input);
              setInitialSwap(undefined);
              setModal("absence");
            }}
            onUndo={(eventId) => {
              setQuickEdit(null);
              setError("");
              setUndoReason("");
              setUndoTarget(eventId);
              setModal("undo");
            }}
            onRoutine={(employeeId) => {
              setQuickEdit(null);
              setRoutineFor(employeeId);
            }}
            onDayMap={() => {
              setQuickEdit(null);
              setDayMapAt({ monday: quickEdit.monday, date: quickEdit.date });
            }}
          />
        </Suspense>
      )}
      {modal === "law" && (
        <Suspense fallback={null}>
          <LawAdaptationDialog
            data={data}
            monday={monday}
            onClose={close}
            onSave={commit}
            onCapacity={() => setModal("capacity")}
          />
        </Suspense>
      )}
      {routineFor && (
        <Suspense fallback={null}>
          <PersonRoutineDialog
            data={data}
            employeeId={routineFor}
            onClose={() => setRoutineFor(null)}
            onSave={commit}
          />
        </Suspense>
      )}
      {dayMapAt && (
        <Suspense fallback={null}>
          <DayMapDialog
            data={data}
            monday={dayMapAt.monday}
            date={dayMapAt.date}
            onClose={() => setDayMapAt(null)}
            onSave={commit}
          />
        </Suspense>
      )}
      {modal === "capacity" && (
        <Dialog
          title="Sua equipe dá conta?"
          subtitle="Dias, horários, mínimos e limites de horas da regra desta semana."
          onClose={close}
          wide
        >
          <Suspense fallback={<p role="status">Calculando…</p>}>
            <CapacityPanel
              data={data}
              monday={monday}
              onAskSalary={askSalary}
              onSave={async (next, message) => {
                // After a confirmed change the week shows the result.
                await commit(next, message);
                setModal(null);
              }}
              onSchedule={openSchedule}
            />
          </Suspense>
        </Dialog>
      )}
      {holiday && (
        <Suspense fallback={null}>
          <HolidayDialog
            data={data}
            holiday={holiday}
            onClose={() => setHoliday(null)}
            onSave={commit}
          />
        </Suspense>
      )}
      {modal === "experience" && (
        <Dialog
          title="Seu jeito de usar a Clara"
          subtitle="Comece com o que precisa. As outras ferramentas continuam ao seu alcance."
          onClose={close}
          wide
        >
          <ExperiencePicker
            value={experienceDraft}
            disabled={saving}
            onChange={setExperienceDraft}
          />
          <label className="experience-insights-toggle">
            <input
              type="checkbox"
              checked={insightsDraft}
              disabled={saving}
              onChange={(event) => setInsightsDraft(event.target.checked)}
            />
            Mostrar dicas curtas de liderança e organização
          </label>
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={close}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={saving}
              onClick={async () => {
                if (
                  await saveExperience({
                    experienceLevel: experienceDraft,
                    showInsights: insightsDraft,
                  })
                )
                  close();
              }}
            >
              {saving ? "Salvando…" : "Salvar preferências"}
            </button>
          </div>
        </Dialog>
      )}
      {modal === "revision" && (
        <Dialog
          title="Esta semana está protegida"
          subtitle={`Publicação da semana de ${fmt(monday)}.`}
          onClose={close}
        >
          <div className="revision-illustration">
            <ShieldCheck size={36} />
          </div>
          <p>
            Crie uma revisão para ajustar a escala. A imagem e os dados já
            publicados ficam preservados no histórico.
          </p>
          <Notice tone="neutral">
            Depois de ajustar, gere a nova versão do relatório e compartilhe
            novamente com a equipe.
          </Notice>
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button className="button secondary" onClick={close}>
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={saving}
              onClick={createRevision}
            >
              Criar revisão <ArrowLeftRight size={17} />
            </button>
          </div>
        </Dialog>
      )}
      {modal === "undo" && (
        <Dialog
          title="Desfazer com segurança"
          subtitle="A reversão também fica registrada no histórico."
          onClose={close}
        >
          {undo ? (
            <>
              <div className="preview-box">
                <h3>{undo.description}</h3>
                <p>
                  Semanas envolvidas:{" "}
                  {undo.before.map((w) => fmt(w.monday)).join(", ")}.
                </p>
                <p>
                  {undo.kind === "swap"
                    ? "As trocas e compensações deste ajuste serão revertidas juntas."
                    : undo.kind === "absence"
                      ? "A pessoa volta à escala nos dias da ausência."
                      : undo.kind === "dayoff"
                        ? "A folga, a cobertura e a compensação são desfeitas juntas."
                      : undo.kind === "extra"
                        ? "A pessoa volta a folgar nesse dia."
                        : "O horário volta ao que era antes deste ajuste."}
                </p>
              </div>
              <Issues issues={undo.issues} />
              {undo.issues.some((i) => i.code === "published") && (
                <button
                  className="button secondary full"
                  disabled={saving}
                  onClick={async () => {
                    try {
                      let next = data;
                      for (const issue of undo!.issues.filter(
                        (i) => i.code === "published" && i.date,
                      ))
                        next = startRevision(next, issue.date!);
                      await commit(
                        next,
                        "Revisões abertas. Confira a reversão antes de confirmar.",
                      );
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  Criar revisões necessárias
                </button>
              )}
              {undo.issues.some(
                (i) => isCoverageIssue(i) && !i.authorized,
              ) && (
                <Field label="Justificativa para a cobertura após desfazer">
                  <textarea
                    value={undoReason}
                    onChange={(e) => setUndoReason(e.target.value)}
                    placeholder="Explique a operação com a cobertura reduzida."
                  />
                </Field>
              )}
            </>
          ) : (
            <Notice tone="red">{undoError}</Notice>
          )}
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button className="button secondary" onClick={close}>
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={
                !undo ||
                undo.blocked ||
                saving ||
                (undo.issues.some(
                  (i) => isCoverageIssue(i) && !i.authorized,
                ) &&
                  undoReason.trim().length < 5)
              }
              onClick={async () => {
                try {
                  await commit(
                    undoLast(data, undoReason, undoTarget),
                    "Ajuste desfeito. A reversão foi registrada.",
                  );
                  close();
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Confirmar reversão
            </button>
          </div>
        </Dialog>
      )}
      {modal === "teams" && (
        <Suspense fallback={null}>
          <TeamSwitcher
            teams={teams}
            onClose={close}
            onOpen={(id) => openTeam(id)}
            onAdd={() => void addTeam()}
            onOverview={() => {
              close();
              navigate("geral");
            }}
            onSchedule={(part) => {
              close();
              openSchedule(part);
            }}
          />
        </Suspense>
      )}
      {modal === "welcome" && (
        <Suspense fallback={null}>
          <WelcomeMenu
            level={experienceLevel}
            onClose={close}
            onPage={navigate}
            onProfile={() => setModal("profile")}
            onTeams={() => setModal("teams")}
            onTour={openGuide}
          />
        </Suspense>
      )}
      {modal === "guide" && (
        <Suspense fallback={null}>
          <QuickGuide
            onClose={close}
            onNavigate={navigate}
            onProfile={() => setModal("profile")}
          />
        </Suspense>
      )}
      {modal === "profile" && (
        <Suspense fallback={null}>
          <ProfileQuestionnaire
            data={data}
            onClose={close}
            onSave={saveProfile}
            saving={saving}
          />
        </Suspense>
      )}
    </div>
  );
}
