import { useState } from "react";
import { ArrowLeftRight, CircleAlert, History, Undo2 } from "lucide-react";
import type { AppData } from "../domain/types";
import { Badge, PageHeading } from "../components/ui";

/** Most recent decisions shown first; older ones load in pages on request. */
const HISTORY_PAGE = 60;
// One formatter for every row: creating Intl formatters is the costly part.
const stampFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Bahia",
});
function auditKind(type: string): string {
  return type.includes("publish")
    ? "Publicação"
    : type.includes("revers")
      ? "Reversão"
      : type.includes("swap")
        ? "Troca"
        : type === "shift_change"
          ? "Horário"
          : type === "extra_duty"
            ? "Chamada extra"
            : "Registro";
}
export default function HistoryView({
  data,
  onSwap,
  onAbsence,
  onUndo,
}: {
  data: AppData;
  onSwap: () => void;
  onAbsence: () => void;
  onUndo: () => void;
}) {
  const [visible, setVisible] = useState(HISTORY_PAGE);
  const total = data.audit.length;
  const shown = data.audit.slice(Math.max(0, total - visible)).reverse();
  const remaining = total - shown.length;
  return (
    <>
      <PageHeading
        title="Ajustes e histórico"
        description="Trocas, faltas, horários e publicações, dos mais recentes aos mais antigos. O último ajuste pode ser desfeito, com prévia."
        action={
          <button className="button primary" onClick={onSwap}>
            <ArrowLeftRight size={18} /> Trocar folga
          </button>
        }
      />
      <div className="action-cards">
        <button onClick={onSwap}>
          <span className="metric-icon violet">
            <ArrowLeftRight size={22} />
          </span>
          <span>
            <strong>Trocar folga</strong>
            <small>Com prévia e compensação.</small>
          </span>
        </button>
        <button onClick={onAbsence}>
          <span className="metric-icon peach">
            <CircleAlert size={22} />
          </span>
          <span>
            <strong>Faltou alguém</strong>
            <small>Faltas, férias e afastamentos.</small>
          </span>
        </button>
        <button
          onClick={onUndo}
          disabled={
            !data.events.some((e) => e.kind !== "reversal" && !e.reversedBy)
          }
        >
          <span className="metric-icon neutral">
            <Undo2 size={22} />
          </span>
          <span>
            <strong>Desfazer último ajuste</strong>
            <small>Uma reversão com histórico.</small>
          </span>
        </button>
      </div>
      <div className="section-toolbar">
        <h2>Histórico de decisões</h2>
        <Badge>{total} registros</Badge>
      </div>
      {total ? (
        <>
          <div className="panel audit-list">
            {shown.map((event) => (
              <article key={event.id}>
                <span
                  className={`audit-icon ${event.type.includes("publish") ? "mint" : "violet"}`}
                >
                  <History size={18} />
                </span>
                <div>
                  <strong>{event.description}</strong>
                  <span>
                    {event.actor} · {stampFormat.format(new Date(event.at))}
                  </span>
                </div>
                <Badge>{auditKind(event.type)}</Badge>
              </article>
            ))}
          </div>
          {remaining > 0 && (
            <button
              type="button"
              className="button secondary full history-more"
              onClick={() => setVisible((count) => count + HISTORY_PAGE)}
            >
              Mostrar registros mais antigos ({remaining}{" "}
              {remaining === 1 ? "restante" : "restantes"})
            </button>
          )}
        </>
      ) : (
        <div className="empty-state">
          <History size={36} />
          <h2>Uma história que começa organizada.</h2>
          <p>Quando você fizer uma alteração, a decisão aparecerá aqui.</p>
        </div>
      )}
    </>
  );
}
