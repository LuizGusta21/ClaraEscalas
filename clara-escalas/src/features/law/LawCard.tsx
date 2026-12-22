import { useMemo, useState } from "react";
import { ArrowRight, Scale } from "lucide-react";
import type { AppData, Week } from "../../domain/types";
import { legalWeekCheck, legalWeekHeadline } from "../../domain/laborLaw";

/** UI flag of this browser: the Monday whose card was put away. */
const HIDDEN = "clara.law141.hidden";
function hiddenWeek(): string {
  try {
    return localStorage.getItem(HIDDEN) ?? "";
  } catch {
    return "";
  }
}

/**
 * The new working-time law on the week (CLARA 2.12): shown only when the
 * week, the contract hours or someone's limit do not fit EC 141/2026. Put
 * away for one week at a time; it comes back while something does not fit.
 */
export default function LawCard({
  data,
  week,
  onAdapt,
}: {
  data: AppData;
  week: Week;
  onAdapt: () => void;
}) {
  const [hidden, setHidden] = useState(hiddenWeek);
  const check = useMemo(
    () => legalWeekCheck(week, data.settings, data.events),
    [week, data.settings, data.events],
  );
  if (!check.ec141 || hidden === week.monday) return null;
  const headline = legalWeekHeadline(check);
  const contract = data.settings.contractWeeklyHours;
  const limitsOver =
    (contract !== undefined && contract > check.weeklyHours) ||
    week.employees.some((employee) => (employee.maxWeeklyHours ?? 0) > check.weeklyHours);
  if (headline.tone === "ok" && !limitsOver) return null;
  return (
    <section className="law-card aura" aria-label="Nova jornada de trabalho">
      <span className="law-card-icon" aria-hidden="true">
        <Scale size={20} />
      </span>
      <div className="law-card-text">
        <strong>
          {headline.tone === "warn"
            ? headline.title
            : `O limite de horas da equipe passa de ${check.weeklyHours} h por semana`}
        </strong>
        <p>
          {headline.tone === "warn"
            ? headline.detail
            : `Pela EC 141/2026, a jornada é de até ${check.weeklyHours} h por semana. Atualize o limite para a Clara contar a hora extra do jeito certo.`}
        </p>
      </div>
      <div className="law-card-actions">
        <button type="button" className="button primary" onClick={onAdapt}>
          Adaptar a escala <ArrowRight size={16} />
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            try {
              localStorage.setItem(HIDDEN, week.monday);
            } catch {
              /* private mode: hide for this visit only */
            }
            setHidden(week.monday);
          }}
        >
          Agora não
        </button>
      </div>
    </section>
  );
}
