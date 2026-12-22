import { isWeeklyModel } from "../../domain/rotation";
import { breakLabel, shiftLabel } from "../../domain/hours";
import {
  dayWindow,
  hasTurns,
  sameBreak,
  turnGroups,
} from "../../domain/dayTurns";
import { rhythmLabel } from "../../domain/restPlan";
import { forwardRef } from "react";
import type { ScheduleDay, Shift, WeekSnapshot } from "../../domain/types";
import { BrandMark } from "../../components/ui";
import { firstName, regimeLabel, restingOnly } from "../../components/format";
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
// The lunch time (2.12) is part of a person's hours: same hours with another
// lunch time still shows as individual hours.
const key = (shift: Shift) =>
  `${shift.start}|${shift.end}|${shift.breakMinutes}|${shift.breakStart ?? ""}`;
/** "almoço 12:00–13:00" or "intervalo 30 min" alone when only the break differs. */
function individual(own: Shift, day: Shift): string {
  const lunch = breakLabel(own);
  const sameWindow = own.start === day.start && own.end === day.end;
  if (lunch) return sameWindow ? lunch : `${shiftLabel(own)}, ${lunch}`;
  if (sameWindow && own.breakMinutes !== day.breakMinutes)
    return `intervalo ${own.breakMinutes} min`;
  return shiftLabel(own);
}

/** The hours of a day, turn by turn. */
const hoursKey = (day: ScheduleDay) =>
  turnGroups(day)
    .map((turn) => key(turn.shift))
    .join("/");

/** The hours most open days use; other days are highlighted for the team. */
function usualHours(days: ScheduleDay[]): string | undefined {
  const counts = new Map<string, number>();
  for (const day of days)
    if (!day.closed)
      counts.set(hoursKey(day), (counts.get(hoursKey(day)) ?? 0) + 1);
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
      return nameStyle === "first" ? firstName(full) : full;
    };
    const names = (ids: string[]) => ids.map(nameOf);
    const days = snapshot.days.filter(
      (day) => day.weekday < 6 || isWeeklyModel(snapshot.model),
    );
    const usual = usualHours(days);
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
            {regimeLabel(snapshot)}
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
              !day.closed && usual !== undefined && hoursKey(day) !== usual;
            const turns = turnGroups(day);
            const divided = hasTurns(day);
            const ownHours = (id: string, shift: Shift) => {
              const own = day.personShifts?.[id];
              return own && key(own) !== key(shift)
                ? individual(own, shift)
                : "";
            };
            const personal = turns.some((turn) =>
              turn.people.some((id) => ownHours(id, turn.shift)),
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
                    {day.closed ? "Unidade fechada" : dayWindow(day)}
                    <small>
                      {!day.closed &&
                        sameBreak(day) &&
                        turns[0].shift.breakMinutes > 0 &&
                        `Intervalo de ${turns[0].shift.breakMinutes} min`}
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
                {!day.closed &&
                  turns.map((turn, index) => (
                    <div
                      className={`report-sheet__people ${divided ? "report-sheet__people--turn" : ""}`}
                      key={turn.label}
                    >
                      <span className="report-sheet__label">
                        {divided ? (
                          <>
                            <i className={`report-sheet__turn-${index}`} />
                            {turn.label}
                            <small>{shiftLabel(turn.shift)}</small>
                          </>
                        ) : (
                          "EM SERVIÇO"
                        )}
                      </span>
                      <p>
                        {turn.people.length
                          ? turn.people
                              .map((id) => {
                                const own = ownHours(id, turn.shift);
                                return own
                                  ? `${nameOf(id)} (${own})`
                                  : nameOf(id);
                              })
                              .join(" · ")
                          : "Ninguém escalado"}
                      </p>
                      {personal && index === turns.length - 1 && (
                        <small className="report-sheet__personal">
                          Horário individual indicado entre parênteses.
                        </small>
                      )}
                    </div>
                  ))}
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
