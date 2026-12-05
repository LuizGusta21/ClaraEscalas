import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import type { AppData } from "../domain/types";
import { effectivePlan, isWeeklyModel } from "../domain/rotation";
import { keptLoadReport } from "../domain/restPlan";
import { restAvoidAt } from "../domain/profileInsights";

const HIDDEN = "clara.keepload.hidden";
function wasHidden() {
  try {
    return localStorage.getItem(HIDDEN) === "1";
  } catch {
    return false;
  }
}

/** People who get an extra rest day that "Manter carga cheia" could swap. */
function shortPeople(data: AppData): number {
  const latest = [...data.modelVersions].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom),
  ).at(-1);
  if (!latest || !isWeeklyModel(latest.mode)) return 0;
  const plan = effectivePlan(latest);
  if (!plan || plan.rhythm !== "hybrid" || plan.turnSlots) return 0;
  return keptLoadReport(
    plan,
    restAvoidAt(data, latest.effectiveFrom, latest.startingPositions),
  ).filter((row) => row.swapped).length;
}

export default function KeepLoadNotice({
  data,
  onPreview,
}: {
  data: AppData;
  onPreview: () => void;
}) {
  const [hidden, setHidden] = useState(wasHidden);
  const people = shortPeople(data);
  if (hidden || people === 0) return null;
  return (
    <section className="keep-load-notice" aria-label="Dias a menos na escala">
      <p>
        <strong>
          {people} {people === 1 ? "pessoa fica" : "pessoas ficam"} com um dia a
          menos em algumas semanas
        </strong>
        Na semana do fim de semana livre, dá para trocar a folga em vez de somar.
      </p>
      <button type="button" className="button primary" onClick={onPreview}>
        Ver como ficaria <ArrowRight size={16} />
      </button>
      <button
        type="button"
        className="text-button"
        aria-label="Dispensar aviso"
        onClick={() => {
          try {
            localStorage.setItem(HIDDEN, "1");
          } catch {
            // Without storage the notice only stays hidden until a reload.
          }
          setHidden(true);
        }}
      >
        <X size={16} />
      </button>
    </section>
  );
}
