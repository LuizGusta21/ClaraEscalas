import { useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
} from "lucide-react";
import type { AppData, Holiday } from "../domain/types";
import { addDays, getHolidays, todayCivil } from "../domain";
import { Badge, PageHeading } from "../components/ui";
import { fmt } from "../components/format";
const operations = {
  needs_review: "Decidir: abre ou fecha?",
  open: "Aberta normalmente",
  closed: "Unidade fechada",
  special_hours: "Horário especial",
};
export default function HolidaysView({
  data,
  year: initialYear,
  onEdit,
}: {
  data: AppData;
  year: number;
  onEdit: (holiday: Holiday) => void;
}) {
  const [year, setYear] = useState(initialYear);
  const [filter, setFilter] = useState("next");
  const all = getHolidays(data, year);
  const today = todayCivil();
  const limit = addDays(today, 90);
  const pending = all.filter((h) => h.operation === "needs_review");
  const upcoming = pending.filter((h) => h.date >= today);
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
        description="A data vem do calendário. Abrir, fechar ou mudar o horário é decisão da sua unidade."
        action={
          <button
            className="button primary"
            onClick={() =>
              onEdit({
                id: crypto.randomUUID(),
                date: `${year}-12-01`,
                title: "",
                level: "custom",
                verification: "needs_review",
                operation: "needs_review",
                referenceYear: year,
              })
            }
          >
            <Plus size={18} /> Adicionar data
          </button>
        }
      />
      <p
        className={`holiday-verdict ${upcoming.length ? "bad" : "ok"}`}
        role="status"
      >
        {upcoming.length ? <CalendarDays size={20} /> : <Check size={20} />}
        <span>
          {upcoming.length
            ? `Faltam ${upcoming.length} ${upcoming.length === 1 ? "data" : "datas"} para você decidir se a unidade abre ou fecha. A próxima é ${upcoming[0].title}, em ${fmt(upcoming[0].date, { day: "2-digit", month: "long" })}.`
            : pending.length
              ? "Nenhuma data a decidir daqui para a frente. As que sobraram já passaram."
              : "Todas as datas deste ano já foram decididas."}
        </span>
        {upcoming.length > 0 && (
          <button
            type="button"
            className="button primary small"
            onClick={() => onEdit(upcoming[0])}
          >
            Decidir a próxima
          </button>
        )}
      </p>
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
        <div className="segmented">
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
        </div>
      </div>
      <div className="info-strip">
        <CalendarDays size={21} />
        <p>
          {year === 2026
            ? "Calendário de 2026 com fontes para consulta."
            : "Datas projetadas: confirme no calendário oficial deste ano."}{" "}
          {data.settings.holidayScope === "national"
            ? "Feriados nacionais; adicione as datas estaduais e municipais da sua região. "
            : data.settings.holidayScope === "bahia"
              ? "Feriados nacionais e da Bahia; adicione as datas do seu município. "
              : "Inclui as datas de Vitória da Conquista, BA. "}
          Feriados e pontos facultativos não fecham a unidade automaticamente.
        </p>
      </div>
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
                        <span>
                          {h.level === "national"
                            ? "Nacional"
                            : h.level === "state"
                              ? "Bahia"
                              : h.level === "municipal"
                                ? "Vitória da Conquista"
                                : h.level === "optional"
                                  ? "Ponto facultativo"
                                  : "Data manual"}
                        </span>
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
            {filter === "next" ? "Nenhuma data nos próximos 90 dias." : "Tudo revisado por aqui."}
          </h2>
          <p>
            {filter === "next"
              ? "Veja “Todas as datas” para consultar o ano inteiro."
              : "Não há datas pendentes neste ano."}
          </p>
          <Badge tone="green">Calendário revisado</Badge>
        </div>
      )}
    </>
  );
}
