import { useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
} from "lucide-react";
import type { AppData, Holiday } from "../domain/types";
import {
  addDays,
  decideHolidays,
  getHolidays,
  HOLIDAY_LEVEL_LABELS,
  holidayExceptionKey,
  latestPublication,
  mondayOf,
  policyWith,
  setHolidayPolicy,
  todayCivil,
} from "../domain";
import { scopedHolidayCatalog } from "../domain/setup";
import { Badge, Dialog, Notice, PageHeading } from "../components/ui";
import { fmt } from "../components/format";
const operations = {
  needs_review: "Decidir: abre ou fecha?",
  open: "Aberta normalmente",
  closed: "Unidade fechada",
  special_hours: "Horário especial",
};
const LEVEL_LABELS = HOLIDAY_LEVEL_LABELS;
const WEEKDAY_INITIALS = ["S", "T", "Q", "Q", "S", "S", "D"];

/** A new date of the company, on the day tapped: closed until said otherwise. */
function companyDate(date: string): Holiday {
  return {
    id: crypto.randomUUID(),
    date,
    title: "",
    level: "custom",
    verification: "confirmed",
    operation: "closed",
    referenceYear: Number(date.slice(0, 4)),
  };
}
function locked(data: AppData, date: string): boolean {
  const monday = mondayOf(date);
  return (
    Boolean(latestPublication(data, monday)) && !data.revisions.includes(monday)
  );
}

export default function HolidaysView({
  data,
  year: initialYear,
  onEdit,
  onSave,
}: {
  data: AppData;
  year: number;
  onEdit: (holiday: Holiday) => void;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const [year, setYear] = useState(initialYear);
  const [filter, setFilter] = useState("next");
  const [bulk, setBulk] = useState<"open" | "closed" | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [yearlyPrompt, setYearlyPrompt] = useState<{
    id: string;
    date: string;
    title: string;
    level: Holiday["level"];
    operation: "open" | "closed";
  } | null>(null);
  const all = getHolidays(data, year);
  const policy = data.settings.holidayPolicy;
  const currentPolicy = policy ?? {
    mode: "closed" as const,
    optional: "open" as const,
    updatedAt: "",
  };
  const optionalTitles = useMemo(
    () =>
      new Set(
        [2026, 2027, year].flatMap((y) =>
          scopedHolidayCatalog(y, data.settings.holidayScope)
            .filter((holiday) => holiday.level === "optional")
            .map((holiday) => holiday.title),
        ),
      ),
    [year, data.settings.holidayScope],
  );
  const isOptionalException = (entry: string) =>
    optionalTitles.has(entry) ||
    [...optionalTitles].some((name) => entry.startsWith(`${name} (`));
  const exceptKeeping = (keepOptional: boolean) => {
    const kept = (currentPolicy.except ?? []).filter((entry) =>
      keepOptional ? isOptionalException(entry) : !isOptionalException(entry),
    );
    return kept.length ? kept : undefined;
  };
  async function updateStanding(
    nextPolicy: Pick<typeof currentPolicy, "mode" | "optional" | "except">,
    message: string,
    clearTitle?: string,
  ) {
    setPolicyBusy(true);
    try {
      await onSave(
        setHolidayPolicy(data, nextPolicy, clearTitle ? { clearTitle } : {}),
        message,
      );
      if (clearTitle) setYearlyPrompt(null);
    } finally {
      setPolicyBusy(false);
    }
  }
  async function quickDecide(holiday: Holiday, operation: "open" | "closed") {
    if (policyBusy || locked(data, holiday.date)) return;
    setPolicyBusy(true);
    try {
      const result = decideHolidays(data, [holiday], operation);
      if (!result.decided.length) return;
      await onSave(
        result.next,
        `${holiday.title} (${fmt(holiday.date)}): ${operation === "open" ? "aberta normalmente" : "unidade fechada"}.`,
      );
      if (holiday.level !== "custom")
        setYearlyPrompt({
          id: holiday.id,
          date: holiday.date,
          title: holiday.title,
          level: holiday.level,
          operation,
        });
    } finally {
      setPolicyBusy(false);
    }
  }
  const today = todayCivil();
  const thisYear = Number(today.slice(0, 4));
  const limit = addDays(today, 90);
  const pending = all.filter((h) => h.operation === "needs_review");
  // The decisions that matter now: the next 12 months, whatever year is shown.
  const ahead = useMemo(() => {
    const horizon = addDays(today, 365);
    return [...getHolidays(data, thisYear), ...getHolidays(data, thisYear + 1)]
      .filter(
        (h) =>
          h.operation === "needs_review" && h.date >= today && h.date < horizon,
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data, today, thisYear]);
  const shownAhead = pending.filter((h) => h.date >= today);
  const toDecide = ahead.length ? ahead : shownAhead;
  const holidays = all.filter(
    (h) =>
      filter === "all" ||
      (filter === "pending"
        ? h.operation === "needs_review"
        : h.date >= today && h.date <= limit),
  );
  const months = [...new Set(holidays.map((h) => h.date.slice(0, 7)))];
  return (
    <>
      <PageHeading
        title="Feriados"
        description="As datas são sugestões do calendário. Abrir, fechar ou mudar o horário é decisão da sua empresa."
        action={
          <button
            className="button primary"
            onClick={() =>
              onEdit(
                companyDate(year === thisYear ? today : `${year}-01-01`),
              )
            }
          >
            <Plus size={18} /> Adicionar data
          </button>
        }
      />
      <div
        className={`holiday-verdict ${toDecide.length ? "bad" : "ok"}`}
        role="status"
      >
        {toDecide.length ? <CalendarDays size={20} /> : <Check size={20} />}
        <span>
          {toDecide.length
            ? `Faltam ${toDecide.length} ${toDecide.length === 1 ? "data" : "datas"} para você decidir se a unidade abre ou fecha${ahead.length ? " nos próximos 12 meses" : ` em ${year}`}. A próxima é ${toDecide[0].title}, em ${fmt(toDecide[0].date, { day: "2-digit", month: "long" })}.`
            : pending.length
              ? "Nenhuma data a decidir daqui para a frente. As que sobraram já passaram."
              : "Todas as datas deste ano já foram decididas."}
        </span>
        {toDecide.length > 0 && (
          <div className="holiday-verdict-actions">
            <button
              type="button"
              className="button primary small"
              onClick={() => onEdit(toDecide[0])}
            >
              Decidir a próxima
            </button>
            {toDecide.length > 1 && (
              <>
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => setBulk("open")}
                >
                  Abrimos em todas
                </button>
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => setBulk("closed")}
                >
                  Fechamos em todas
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <section
        className="holiday-policy-card"
        aria-label="Regra geral dos feriados"
      >
        <div className="holiday-policy-head">
          <h2>Regra geral dos feriados</h2>
          <p>
            Vale para todos os anos nos feriados do calendário. Qualquer data
            sozinha pode ser diferente abaixo.
          </p>
        </div>
        <div className="holiday-policy-controls">
          <div className="holiday-policy-group">
            <span>Nos feriados oficiais</span>
            <div className="segmented" role="group" aria-label="Nos feriados oficiais">
              <button
                type="button"
                disabled={policyBusy}
                className={policy?.mode === "closed" ? "active" : ""}
                aria-pressed={policy?.mode === "closed"}
                onClick={() =>
                  void updateStanding(
                    {
                      ...currentPolicy,
                      mode: "closed",
                      except: exceptKeeping(true),
                    },
                    "Regra geral salva: unidade fechada nos feriados oficiais.",
                  )
                }
              >
                Fechamos
              </button>
              <button
                type="button"
                disabled={policyBusy}
                className={policy?.mode === "open" ? "active" : ""}
                aria-pressed={policy?.mode === "open"}
                onClick={() =>
                  void updateStanding(
                    {
                      ...currentPolicy,
                      mode: "open",
                      except: exceptKeeping(true),
                    },
                    "Regra geral salva: unidade aberta nos feriados oficiais.",
                  )
                }
              >
                Abrimos
              </button>
            </div>
          </div>
          <div className="holiday-policy-group">
            <span>Nos pontos facultativos</span>
            <div className="segmented" role="group" aria-label="Nos pontos facultativos">
              <button
                type="button"
                disabled={policyBusy}
                className={policy?.optional === "open" ? "active" : ""}
                aria-pressed={policy?.optional === "open"}
                onClick={() =>
                  void updateStanding(
                    {
                      ...currentPolicy,
                      optional: "open",
                      except: exceptKeeping(false),
                    },
                    "Regra geral salva: unidade aberta nos pontos facultativos.",
                  )
                }
              >
                Abrimos
              </button>
              <button
                type="button"
                disabled={policyBusy}
                className={policy?.optional === "closed" ? "active" : ""}
                aria-pressed={policy?.optional === "closed"}
                onClick={() =>
                  void updateStanding(
                    {
                      ...currentPolicy,
                      optional: "closed",
                      except: exceptKeeping(false),
                    },
                    "Regra geral salva: unidade fechada nos pontos facultativos.",
                  )
                }
              >
                Fechamos
              </button>
            </div>
          </div>
        </div>
        {policy?.except && policy.except.length > 0 && (
          <p className="holiday-policy-except">
            Exceções que valem todo ano: {policy.except.join(", ")}.
          </p>
        )}
      </section>
      <div className="section-toolbar">
        <div className="year-switch">
          <button
            className="icon-button"
            aria-label="Ano anterior"
            onClick={() => setYear(year - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <strong>{year}</strong>
          <button
            className="icon-button"
            aria-label="Próximo ano"
            onClick={() => setYear(year + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="segmented holiday-filters">
          <button
            className={filter === "next" ? "active" : ""}
            onClick={() => setFilter("next")}
          >
            Próximos 90 dias
          </button>
          <button
            className={filter === "all" ? "active" : ""}
            onClick={() => setFilter("all")}
          >
            Todas as datas
          </button>
          <button
            className={filter === "pending" ? "active" : ""}
            onClick={() => setFilter("pending")}
          >
            Para revisar{" "}
            <span>
              {pending.length}
            </span>
          </button>
          <button
            className={filter === "calendar" ? "active" : ""}
            onClick={() => setFilter("calendar")}
          >
            Calendário
          </button>
        </div>
      </div>
      <div className="info-strip">
        <CalendarDays size={21} />
        <p>
          {year === 2026
            ? "Calendário de 2026 com fontes para consulta."
            : "Datas projetadas: confirme no calendário oficial deste ano."}{" "}
          {data.settings.holidayScope === "national"
            ? "Sugerimos só os feriados nacionais; inclua as datas da sua cidade e da sua empresa no calendário. "
            : data.settings.holidayScope === "bahia"
              ? "Feriados nacionais e da Bahia; inclua as datas do seu município. "
              : "Inclui as datas de Vitória da Conquista, BA. "}
          Nada fecha a unidade sozinho: você decide cada data. Ponto facultativo
          e data da empresa não são feriado: contam como dia normal no custo da
          hora extra.
        </p>
      </div>
      {filter === "calendar" ? (
        <YearCalendar
          year={year}
          today={today}
          holidays={all}
          onPick={(date, holiday) => onEdit(holiday ?? companyDate(date))}
        />
      ) : (
        <>
          <div className="holidays-list">
            {months.map((month) => (
              <section key={month}>
                <h2>{fmt(`${month}-01`, { month: "long" })}</h2>
                <div className="panel holiday-month">
                  {holidays
                    .filter((h) => h.date.startsWith(month))
                    .map((h) => (
                      <div className="holiday-row" key={h.id}>
                        <div className="holiday-date">
                          <strong>{fmt(h.date, { day: "2-digit" })}</strong>
                          <span>
                            {fmt(h.date, { weekday: "short" }).replace(".", "")}
                          </span>
                        </div>
                        <div className="holiday-info">
                          <h3>{h.title}</h3>
                          <div>
                            <span>{LEVEL_LABELS[h.level]}</span>
                            <span>·</span>
                            <span>
                              {h.verification === "confirmed"
                                ? "Confirmado"
                                : h.verification === "projected"
                                  ? "Projeção a validar"
                                  : "Validar data"}
                            </span>
                            {h.sourceUrl && (
                              <a
                                href={h.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Fonte de ${h.title}`}
                              >
                                <ExternalLink size={13} /> Fonte
                              </a>
                            )}
                          </div>
                        </div>
                        <div className="holiday-row-actions">
                          {!locked(data, h.date) && (
                            <div
                              className="holiday-quick"
                              role="group"
                              aria-label={`${h.title}: abre ou fecha`}
                            >
                              <button
                                type="button"
                                disabled={policyBusy}
                                className={h.operation === "open" ? "active" : ""}
                                aria-pressed={h.operation === "open"}
                                onClick={() => void quickDecide(h, "open")}
                              >
                                Abre
                              </button>
                              <button
                                type="button"
                                disabled={policyBusy}
                                className={h.operation === "closed" ? "active" : ""}
                                aria-pressed={h.operation === "closed"}
                                onClick={() => void quickDecide(h, "closed")}
                              >
                                Fecha
                              </button>
                            </div>
                          )}
                          <button
                            className={`operation-button ${h.operation === "needs_review" ? "pending" : ""}`}
                            onClick={() => onEdit(h)}
                          >
                            {h.operation === "needs_review" ? (
                              <CalendarDays size={15} />
                            ) : (
                              <Check size={15} />
                            )}{" "}
                            {operations[h.operation]} <ChevronRight size={15} />
                          </button>
                          {yearlyPrompt?.id === h.id && (
                            <div
                              className="holiday-yearly"
                              role="status"
                            >
                              <span>
                                Valer todo ano ({yearlyPrompt.operation === "open" ? "abrir" : "fechar"} em {yearlyPrompt.title})?
                              </span>
                              <button
                                type="button"
                                className="text-button"
                                disabled={policyBusy}
                                onClick={() =>
                                  void updateStanding(
                                    policyWith(
                                      currentPolicy,
                                      yearlyPrompt,
                                      yearlyPrompt.operation,
                                    ),
                                    `Combinado: ${yearlyPrompt.title} fica como ${yearlyPrompt.operation === "open" ? "aberta" : "fechada"} todos os anos.`,
                                    holidayExceptionKey(yearlyPrompt),
                                  )
                                }
                              >
                                Valer todo ano
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            ))}
          </div>
          {!holidays.length && (
            <div className="empty-state">
              <Check size={30} />
              <h2>
                {filter === "next"
                  ? "Nenhuma data nos próximos 90 dias."
                  : "Tudo revisado por aqui."}
              </h2>
              <p>
                {filter === "next"
                  ? "Veja “Todas as datas” ou o “Calendário” para consultar o ano inteiro."
                  : "Não há datas pendentes neste ano."}
              </p>
              <Badge tone="green">Calendário revisado</Badge>
            </div>
          )}
        </>
      )}
      {bulk && (
        <BulkDecisionDialog
          data={data}
          operation={bulk}
          dates={toDecide}
          onClose={() => setBulk(null)}
          onSave={onSave}
        />
      )}
    </>
  );
}

/**
 * The year at a glance: tap any day to decide how the unit works on it
 * (a holiday) or to mark a date of the company (inventory, collective leave).
 */
function YearCalendar({
  year,
  today,
  holidays,
  onPick,
}: {
  year: number;
  today: string;
  holidays: Holiday[];
  onPick: (date: string, holiday?: Holiday) => void;
}) {
  const byDate = new Map<string, Holiday>();
  for (const holiday of holidays)
    if (!byDate.has(holiday.date)) byDate.set(holiday.date, holiday);
  return (
    <>
      <p className="holiday-calendar-tip">
        Toque em um dia para dizer se a unidade abre, fecha ou muda o horário.
        Num dia sem data marcada, você inclui um fechamento da empresa, como
        inventário ou férias coletivas.
      </p>
      <ul className="holiday-legend" aria-label="Legenda do calendário">
        <li className="pending">A decidir</li>
        <li className="open">Aberta</li>
        <li className="closed">Fechada</li>
        <li className="special_hours">Horário especial</li>
      </ul>
      <div className="holiday-calendar">
        {Array.from({ length: 12 }, (_, month) => {
          const first = `${year}-${String(month + 1).padStart(2, "0")}-01`;
          const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
          const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
          return (
            <section key={month} className="holiday-calendar-month">
              <h2>{fmt(first, { month: "long" })}</h2>
              <div className="holiday-calendar-grid" role="grid">
                {WEEKDAY_INITIALS.map((initial, index) => (
                  <span key={`h${index}`} className="weekday" aria-hidden>
                    {initial}
                  </span>
                ))}
                {Array.from({ length: lead }, (_, index) => (
                  <span key={`b${index}`} aria-hidden />
                ))}
                {Array.from({ length }, (_, index) => {
                  const date = addDays(first, index);
                  const holiday = byDate.get(date);
                  const state = holiday
                    ? holiday.operation === "needs_review"
                      ? "pending"
                      : holiday.operation
                    : "";
                  const label = `${fmt(date, { day: "numeric", month: "long" })}: ${
                    holiday
                      ? `${holiday.title}, ${operations[holiday.operation].toLowerCase()}`
                      : "sem data marcada"
                  }`;
                  return (
                    <button
                      key={date}
                      type="button"
                      className={`day ${state} ${date === today ? "today" : ""}`}
                      aria-label={label}
                      title={holiday?.title}
                      onClick={() => onPick(date, holiday)}
                    >
                      {index + 1}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

/**
 * "Abrimos em todas" / "Fechamos em todas": one decision for the dates still
 * open, with every date listed so the exceptions can be unticked first.
 */
function BulkDecisionDialog({
  data,
  operation,
  dates,
  onClose,
  onSave,
}: {
  data: AppData;
  operation: "open" | "closed";
  dates: Holiday[];
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(
    () => new Set(dates.filter((h) => !locked(data, h.date)).map((h) => h.id)),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const selected = dates.filter((h) => chosen.has(h.id));
  async function save() {
    setSaving(true);
    try {
      const result = decideHolidays(data, selected, operation);
      if (!result.decided.length)
        throw new Error("Escolha ao menos uma data.");
      await onSave(
        result.next,
        `${result.decided.length} ${result.decided.length === 1 ? "data decidida" : "datas decididas"}.${result.skipped.length ? ` ${result.skipped.length} de semana publicada ficaram como estavam.` : ""}`,
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      title={
        operation === "open"
          ? "Abrimos em todas estas datas"
          : "Fechamos em todas estas datas"
      }
      subtitle="Desmarque as datas que forem diferentes. Depois, dá para mudar cada uma."
      onClose={onClose}
    >
      <ul className="holiday-bulk-list">
        {dates.map((holiday) => {
          const blocked = locked(data, holiday.date);
          return (
            <li key={holiday.id}>
              <label className="checkbox">
                <input
                  type="checkbox"
                  disabled={blocked}
                  checked={chosen.has(holiday.id)}
                  onChange={(event) => {
                    const next = new Set(chosen);
                    if (event.target.checked) next.add(holiday.id);
                    else next.delete(holiday.id);
                    setChosen(next);
                  }}
                />
                <span>
                  <strong>
                    {fmt(holiday.date, { day: "2-digit", month: "short" })}
                  </strong>{" "}
                  {holiday.title}
                  <small>
                    {LEVEL_LABELS[holiday.level]}
                    {blocked
                      ? " · semana publicada: abra uma revisão para mudar"
                      : ""}
                  </small>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="footnote">
        {operation === "closed"
          ? "Nesses dias ninguém é escalado. As datas ficam confirmadas por você."
          : "A escala segue normal nesses dias. Em feriado oficial, a hora extra usa o adicional de domingo e feriado. As datas ficam confirmadas por você."}
      </p>
      {error && <Notice tone="red">{error}</Notice>}
      <div className="dialog-actions">
        <button className="button secondary" onClick={onClose}>
          Cancelar
        </button>
        <button
          className="button primary"
          disabled={saving || !selected.length}
          onClick={() => void save()}
        >
          <Check size={17} /> Confirmar {selected.length}{" "}
          {selected.length === 1 ? "data" : "datas"}
        </button>
      </div>
    </Dialog>
  );
}
