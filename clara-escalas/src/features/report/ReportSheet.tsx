import { MODEL_LABELS } from "../../domain/rotation";
import { isWeeklyModel } from "../../domain/rotation";
import { shiftEnd, shiftLabel } from "../../domain/hours";
import { rhythmLabel } from "../../domain/restPlan";
import { forwardRef } from "react";
import type { ScheduleDay, Shift, WeekSnapshot } from "../../domain/types";
import { BrandMark } from "../../components/ui";
import { restingOnly } from "../../components/format";
import "./report.css";

export interface ReportSheetProps {
  snapshot: WeekSnapshot;
  version: number;
  generatedAt: string;
  nameStyle?: "full" | "first";
  publicNote?: string;
}

function shortDate(value: string): string {
  return `${value.slice(8, 10)}/${value.slice(5, 7)}`;
}
const key = (shift: Shift) =>
  `${shift.start}|${shift.end}|${shift.breakMinutes}`;

/** The hours most open days use; other days are highlighted for the team. */
function usualShiftKey(days: ScheduleDay[]): string | undefined {
  const counts = new Map<string, number>();
  for (const day of days)
    if (!day.closed)
      counts.set(key(day.shift), (counts.get(key(day.shift)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Public team report. It only shows names, days, hours and rest. Private notes,
 * absence categories, preferences, salaries and cost estimates never enter it.
 */
export const ReportSheet = forwardRef<HTMLElement, ReportSheetProps>(
  function ReportSheet(
    {
      snapshot,
      version,
      generatedAt,
      nameStyle = snapshot.nameStyle,
      publicNote = snapshot.publicNote,
    },
    ref,
  ) {
    const nameOf = (id: string) => {
      const full =
        snapshot.employees.find((employee) => employee.id === id)?.name ??
        "Colaborador";
      return nameStyle === "first" ? full.trim().split(/\s+/)[0] : full;
    };
    const names = (ids: string[]) => ids.map(nameOf);
    const days = snapshot.days.filter(
      (day) => day.weekday < 6 || isWeeklyModel(snapshot.model),
    );
    const usual = usualShiftKey(days);
    const end = days.at(-1)?.date ?? snapshot.monday;
    const updated = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Bahia",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(generatedAt));
    const rhythm = snapshot.restRhythm
      ? rhythmLabel(snapshot.restRhythm)
      : isWeeklyModel(snapshot.model)
        ? "Folgas fixas"
        : "Folgas em rodízio semanal";

    return (
      <article
        ref={ref}
        className="report-sheet"
        aria-label={`Relatório da semana, versão ${version}`}
        data-testid="report-sheet"
      >
        <header className="report-sheet__header">
          <div className="report-sheet__brand-row">
            <span className="report-sheet__brand">
              <span className="report-sheet__spark">
                <BrandMark size={30} />
              </span>
              clara<span className="report-sheet__brand-dot">.</span>
            </span>
            <span
              className={`report-sheet__version ${version > 1 ? "report-sheet__version--updated" : ""}`}
            >
              {version > 1 ? `ATUALIZADA · v${version}` : `v${version}`}
            </span>
          </div>
          <p className="report-sheet__eyebrow">
            {version > 1 ? "ESCALA ATUALIZADA" : "ESCALA DA SEMANA"}
          </p>
          <h2>
            {shortDate(snapshot.monday)} <span>a</span> {shortDate(end)}
            <small>{snapshot.monday.slice(0, 4)}</small>
          </h2>
          <p className="report-sheet__company">{snapshot.companyName}</p>
          <div className="report-sheet__model">
            Modelo {MODEL_LABELS[snapshot.model]}
            <span> · {rhythm}</span>
          </div>
        </header>
        {version > 1 && (
          <div className="report-sheet__revision">
            Esta versão substitui a escala anterior desta semana.
          </div>
        )}
        <div className="report-sheet__days">
          {days.map((day) => {
            const different =
              !day.closed && usual !== undefined && key(day.shift) !== usual;
            const personal = Object.entries(day.personShifts ?? {}).filter(
              ([, shift]) => key(shift) !== key(day.shift),
            );
            return (
              <section
                key={day.date}
                className={`report-sheet__day ${day.weekday === 5 ? "report-sheet__day--saturday" : ""} ${day.weekday === 6 ? "report-sheet__day--sunday" : ""} ${day.holiday ? "report-sheet__day--holiday" : ""} ${day.closed ? "report-sheet__day--closed" : ""}`}
              >
                <div className="report-sheet__day-heading">
                  <div>
                    <h3>{day.label}</h3>
                    <span className="report-sheet__date">
                      {shortDate(day.date)}
                    </span>
                  </div>
                  <span className="report-sheet__time">
                    {day.closed
                      ? "Unidade fechada"
                      : `${day.shift.start} – ${shiftEnd(day.shift)}`}
                    <small>
                      {!day.closed &&
                        `Intervalo de ${day.shift.breakMinutes} min`}
                    </small>
                    {different && (
                      <em className="report-sheet__different">
                        Horário diferente
                      </em>
                    )}
                  </span>
                </div>
                {day.holiday && (
                  <p className="report-sheet__holiday">
                    {day.holiday.title}
                    {day.holiday.operation === "needs_review"
                      ? " · Funcionamento a confirmar"
                      : day.holiday.operation === "special_hours"
                        ? " · Horário especial"
                        : ""}
                  </p>
                )}
                {!day.closed && (
                  <div className="report-sheet__people">
                    <span className="report-sheet__label">EM SERVIÇO</span>
                    <p>
                      {day.working.length
                        ? day.working
                            .map((id) => {
                              const own = day.personShifts?.[id];
                              return own && key(own) !== key(day.shift)
                                ? `${nameOf(id)} (${shiftLabel(own)})`
                                : nameOf(id);
                            })
                            .join(" · ")
                        : "Ninguém escalado"}
                    </p>
                    {personal.length > 0 && (
                      <small className="report-sheet__personal">
                        Horário individual indicado entre parênteses.
                      </small>
                    )}
                  </div>
                )}
                {restingOnly(day).length > 0 && (
                  <div className="report-sheet__people report-sheet__people--off">
                    <span className="report-sheet__label">DE FOLGA</span>
                    <p>
                      {names(restingOnly(day)).join(" · ")}
                      {day.closed ? " (rodízio previsto)" : ""}
                    </p>
                  </div>
                )}
                {day.unavailable.length > 0 && (
                  <div className="report-sheet__people report-sheet__people--unavailable">
                    <span className="report-sheet__label">INDISPONÍVEL</span>
                    <p>{names(day.unavailable).join(" · ")}</p>
                  </div>
                )}
                {day.closed && (
                  <p className="report-sheet__closed-note">
                    Sem início de turno neste dia.
                  </p>
                )}
              </section>
            );
          })}
        </div>
        {!isWeeklyModel(snapshot.model) && (
          <div className="report-sheet__sunday">
            <span>Domingo</span>
            <strong>Sem início de turno</strong>
          </div>
        )}
        <footer className="report-sheet__footer">
          {publicNote && <p className="report-sheet__note">{publicNote}</p>}
          <p>
            Confira suas folgas e horários. +1 dia indica saída no dia seguinte.
          </p>
          <div>
            <span>Atualizada em {updated}</span>
            <strong>CLARA · escala da equipe</strong>
          </div>
        </footer>
      </article>
    );
  },
);
