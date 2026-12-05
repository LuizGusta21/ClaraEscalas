import {
  closedMaskOf,
  daysOfMask,
  keptLoadReport,
  maskOf,
  type RestAvoid,
} from "../../domain/restPlan";
import type { RestPlan } from "../../domain/types";
import { hours, shortDays } from "../../components/format";
import { keepLoadReason } from "../../components/keepLoadText";

/** What "Manter carga cheia" does for each person, before anything is saved. */
export default function KeepLoadPreview({
  plan,
  names,
  avoid,
  shiftMinutes,
}: {
  plan: RestPlan;
  /** One name per rotation position. */
  names: string[];
  avoid: readonly (RestAvoid | undefined)[];
  /** Net minutes of the shift of each weekday. */
  shiftMinutes: number[];
}) {
  const weekend = maskOf(plan.weekendDays ?? []);
  const closed = closedMaskOf(plan.openDays);
  const worked = (rest: number) =>
    plan.openDays
      .filter((day) => !((rest | closed) & (1 << day)))
      .reduce((sum, day) => sum + shiftMinutes[day], 0);
  const rows = keptLoadReport(plan, avoid);
  const gains = Array.from(
    { length: 7 },
    (_, day) => rows.filter((row) => row.gainedDays.includes(day)).length,
  );
  const gained = daysOfMask(127).filter((day) => gains[day] > 0);
  const fullWeekend = plan.workDays === 5 && plan.weekendDays?.length === 2;
  return (
    <section className="keep-load-preview" aria-label="Como fica a carga cheia">
      <h4>Na semana do fim de semana livre de cada pessoa</h4>
      <ul>
        {rows.map((row) => {
          const slot = plan.slots[row.position];
          const before = worked(slot | weekend);
          const after = worked(plan.turnSlots?.[row.position] ?? slot | weekend);
          return (
            <li key={row.position}>
              <strong>{names[row.position]}</strong>
              {row.swapped ? (
                <span>
                  trabalha{" "}
                  {row.gainedDays.map((day) => shortDays[day]).join(" e ")} ·{" "}
                  {hours(before)} → {hours(after)}
                </span>
              ) : (
                <span>
                  continua com {hours(worked(slot) - before)} a menos:{" "}
                  {keepLoadReason(row.reason)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {gained.length > 0 && (
        <p className="footnote">
          Pessoas a mais, na semana de cada uma:{" "}
          {gained.map((day) => `${shortDays[day]} +${gains[day]}`).join(", ")}.
          Os domingos livres continuam os mesmos.
        </p>
      )}
      {fullWeekend && rows.some((row) => !row.swapped) && (
        <p className="footnote">
          Para completar a carga no 5×2, experimente revezar só o domingo.
        </p>
      )}
    </section>
  );
}
