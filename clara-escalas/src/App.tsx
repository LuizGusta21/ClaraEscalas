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
  ArrowLeftRight,
  Bell,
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
  SlidersHorizontal,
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
import type { QuestionnaireExtras } from "./features/suggestions/ProfileQuestionnaire";
import ReportNavigation from "./features/report/ReportNavigation";
import AppUpdateNotice from "./components/AppUpdateNotice";
import { useInstallPromptCapture } from "./components/installation";

const CycleView = lazy(() => import("./features/CycleView"));
const ModelsView = lazy(() => import("./features/ModelsView"));
const HolidaysView = lazy(() => import("./features/HolidaysView"));
const HistoryView = lazy(() => import("./features/HistoryView"));
const SettingsView = lazy(() => import("./features/SettingsView"));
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

const navigation = [
  { id: "semana", label: "Semana", icon: CalendarDays },
  { id: "sugestoes", label: "Sugestões", icon: Lightbulb },
  { id: "planejamento", label: "Planejar equipe", icon: Compass },
  { id: "ciclo", label: "Agenda e ciclo", icon: LayoutGrid },
  { id: "modelos", label: "Modelos de escala", icon: SlidersHorizontal },
  { id: "ajustes", label: "Ajustes e histórico", icon: ArrowLeftRight },
  { id: "feriados", label: "Feriados", icon: Coffee },
  { id: "equipe", label: "Equipe e preferências", icon: Users },
];
const reportNavigation = [
  { id: "gestao", label: "Análise gerencial", icon: ChartNoAxesCombined },
  { id: "relatorio", label: "Relatório da equipe", icon: FileImage },
];
// Only with two or more teams (2.10): all teams side by side.
const overviewNavigation = {
  id: "geral",
  label: "Visão geral das equipes",
  icon: UsersRound,
};
const validPages = [
  ...navigation,
  ...reportNavigation,
  overviewNavigation,
].map((n) => n.id);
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
  const [page, setPage] = useState(() =>
    validPages.includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : "semana",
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
  const [initialSwap, setInitialSwap] = useState<SwapInput | undefined>();
  const [initialAbsence, setInitialAbsence] = useState<
    Pick<AbsenceInput, "employeeId" | "start" | "end"> | undefined
  >();
  const [settingsTab, setSettingsTab] = useState<string | undefined>();
  const [error, setError] = useState("");
  const [undoReason, setUndoReason] = useState("");
  // A chosen adjustment to undo (from a person or day); none = the last one.
  const [undoTarget, setUndoTarget] = useState<string | undefined>();
  const [toast, setToast] = useState("");
  const [saving, setSaving] = useState(false);
  const [planningDirty, setPlanningDirty] = useState(false);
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
    const sync = () => {
      const hashPage = location.hash.slice(1);
      if (hashPage && !validPages.includes(hashPage)) return;
      const next = hashPage || "semana";
      if (page === "planejamento" && planningDirty && next !== page) {
        history.replaceState(null, "", "#planejamento");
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
  }, [page, planningDirty]);
  useEffect(() => {
    if (!planningDirty) return;
    const protectDraft = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [planningDirty]);
  const week = useMemo(
    () => (data ? getWeek(data, monday) : null),
    [data, monday],
  );
  const ready = loaded && !settingUp && Boolean(data);
  useEffect(() => (ready ? prefetchWhenIdle() : undefined), [ready]);
  function navigate(next: string) {
    if (page === "planejamento" && planningDirty && next !== page) {
      setPendingNavigation(next);
      return;
    }
    navigateNow(next);
  }
  function navigateNow(next: string) {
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
    if (planningDirty) {
      notify("Salve ou descarte o planejamento antes de trocar de equipe.");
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
  function addTeam() {
    try {
      sessionStorage.setItem("clara.team.hint", data?.settings.companyName ?? "");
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
  const active = [...navigation, ...reportNavigation, overviewNavigation].find(
    (n) => n.id === page,
  );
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
    ["semana", "sugestoes", "equipe", "relatorio"].includes(id) ||
    (experienceLevel === "guided" && id !== "gestao");
  const mobileShortcuts =
    experienceLevel === "essential"
      ? [
          { id: "semana", label: "Semana", icon: CalendarDays },
          { id: "relatorio", label: "Enviar", icon: FileImage },
          { id: "equipe", label: "Equipe", icon: Users },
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
            <strong>{data.settings.companyName}</strong>
            <small>
              {data.employees.filter((e) => e.active).length} pessoas
            </small>
            <small className="unit-action">
              {teams.length > 1 ? "Trocar de equipe" : "Adicionar turno"}
            </small>
          </span>
          <ChevronRight size={14} />
        </button>
        <span className="nav-label">Organizar</span>
        <nav aria-label="Navegação principal">
          {navigation
            .filter((item) => visiblePage(item.id))
            .map((item) => (
              <button
                key={item.id}
                className={`nav-item ${page === item.id ? "active" : ""}`}
                aria-current={page === item.id ? "page" : undefined}
                onClick={() => navigate(item.id)}
              >
                <item.icon size={19} strokeWidth={1.7} />
                <span>{item.label}</span>
                {item.id === "semana" && <span className="nav-active-dot" />}
              </button>
            ))}
        </nav>
        <span className="nav-label nav-label-reports">Acompanhar</span>
        <nav aria-label="Relatórios">
          {reportNavigation
            .filter((item) => visiblePage(item.id))
            .map((item) => (
              <button
                key={item.id}
                className={`nav-item ${page === item.id ? "active" : ""}`}
                aria-current={page === item.id ? "page" : undefined}
                onClick={() => navigate(item.id)}
              >
                <item.icon size={19} strokeWidth={1.7} />
                <span>{item.label}</span>
              </button>
            ))}
        </nav>
        {teams.length > 1 && (
          <nav aria-label="Várias equipes">
            <button
              className={`nav-item ${page === "geral" ? "active" : ""}`}
              aria-current={page === "geral" ? "page" : undefined}
              onClick={() => navigate("geral")}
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
          <button className="local-status" onClick={() => navigate("equipe")}>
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
                : planningDirty
                  ? "Alterações não salvas"
                  : "Tudo salvo"}
            </span>
            <button
              className="icon-button notifications"
              aria-label="Ver pontos de atenção"
              onClick={() => {
                navigate("semana");
                document
                  .querySelector(".holiday-banner,.issue-list")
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
              onClick={() => navigate("equipe")}
            >
              G
            </button>
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          <AppUpdateNotice saving={saving || planningDirty} />
          {offline && (
            <div className="offline-banner">
              <WifiOff size={15} /> Você está offline. As alterações continuam
              salvas neste navegador.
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
                onOpenRules={() => {
                  setSettingsTab("rules");
                  navigate("equipe");
                }}
                onProfile={() => setModal("profile")}
                onKeepLoad={() => {
                  setSettingsTab("keep-load");
                  navigate("equipe");
                }}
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
                            id: "guide",
                            label: "Conhecer a Clara em 1 minuto",
                            done: guideSeen,
                            action: "Ver o guia",
                            onAction: openGuide,
                          },
                          {
                            id: "profile",
                            label: "Contar como é o movimento",
                            done: Boolean(data.settings.demandProfile),
                            action: "Responder",
                            onAction: () => setModal("profile"),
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
                onDirtyChange={setPlanningDirty}
                onAskSalary={askSalary}
              />
            )}
            {page === "modelos" && <ModelsView data={data} onSave={commit} />}{" "}
            {page === "feriados" && (
              <HolidaysView
                data={data}
                year={Number(monday.slice(0, 4))}
                onEdit={setHoliday}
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
          {page === "semana" && data.settings.showInsights !== false && (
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
              <span>versão 2.10</span>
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
            onClick={() => navigate(item.id)}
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
          title="Seu planejamento ainda não foi salvo"
          subtitle="Há alterações ou registros digitados nesta tela. Volte para revisar e salvar antes de sair."
          onClose={() => setPendingNavigation(null)}
        >
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => {
                const next = pendingNavigation;
                setPendingNavigation(null);
                setPlanningDirty(false);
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
              onOpenTeam={() => {
                setModal(null);
                setSettingsTab("team");
                navigate("equipe");
              }}
              onAdjustRules={() => {
                setModal(null);
                setSettingsTab("rules");
                navigate("equipe");
              }}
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
                (i) => i.code === "coverage" && !i.authorized,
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
                  (i) => i.code === "coverage" && !i.authorized,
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
            onAdd={addTeam}
            onOverview={() => {
              close();
              navigate("geral");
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
