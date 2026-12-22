import { ArrowRight, Sparkles } from "lucide-react";
import type { AppData, Week } from "../../domain/types";
import { weekLaw } from "../../domain/laborLaw";
import { MAX_TEAM } from "../../domain/rotation";
import {
  changeStart,
  lastVersion,
  savedPlanOf,
} from "../../domain/scheduleDraft";
import { planQuestion, savedAnswers } from "./editorModel";
import { bestOption, optionText } from "./optionText";
import { usePlanner } from "./planClient";
import type { OpenSchedule } from "./answers";
import { peopleText } from "./scheduleText";
import "./schedule.css";

/**
 * The best way out of a shortage of the week on screen, already composed: what
 * to do, what it gives and one tap to try it in Montar escala. A day short
 * only because of an absence or a swap has no such way: the day itself does.
 */
export default function WeekWayOut({
  data,
  week,
  onSchedule,
}: {
  data: AppData;
  week: Week;
  onSchedule: OpenSchedule;
}) {
  const version = lastVersion(data);
  const inForce = version.id === week.modelVersionId;
  const { monday } = changeStart(data);
  const question = inForce
    ? (savedPlanOf(data, version) ??
      planQuestion(data, savedAnswers(data, monday), monday))
    : null;
  const plan = usePlanner("plan", question);
  const options = usePlanner(
    "options",
    question && plan.value?.status === "short"
      ? {
          ...question,
          limits: {
            maxWorkDays: weekLaw(monday, data.settings).maxWorkDays,
            maxTeam: MAX_TEAM,
          },
        }
      : null,
  );
  if (!question || !plan.value) return null;
  // The rule itself covers every day: the gap is of this week only.
  if (plan.value.status !== "short")
    return version.brief ? null : (
      <div className="wk-way aura">
        <Tag />
        <strong>A sua equipe de hoje cobre todos os dias</strong>
        <p>
          Refazendo as folgas pela gente que cada dia pede, ninguém precisa ser
          contratado. Veja como fica antes de salvar.
        </p>
        <button
          type="button"
          className="button primary"
          onClick={() => onSchedule("result")}
        >
          Ver como ficaria <ArrowRight size={16} />
        </button>
      </div>
    );
  const best = options.value ? bestOption(options.value.shortage) : undefined;
  if (!best) return null;
  const { icon, title, text } = optionText(best, plan.value);
  const solves = best.missingPerWeek < 1e-9;
  const others = options.value!.shortage.length - 1;
  return (
    <div className="wk-way aura">
      <span className="wk-way-icon" aria-hidden="true">
        {icon}
      </span>
      <div>
        <Tag />
        <strong>{title}</strong>
        <p>
          {text}{" "}
          <b>
            {solves
              ? "Resolve todos os dias, toda semana."
              : `A falta cai para ${peopleText(Math.ceil(best.missingPerWeek))} por semana.`}
          </b>
        </p>
      </div>
      <span className="wk-way-actions">
        <button
          type="button"
          className="button primary"
          onClick={() => onSchedule("result", best.id)}
        >
          Ver como ficaria <ArrowRight size={16} />
        </button>
        {others > 0 && (
          <button
            type="button"
            className="text-button"
            onClick={() => onSchedule("result")}
          >
            {others === 1 ? "Outra opção" : `Outras ${others} opções`}
          </button>
        )}
      </span>
    </div>
  );
}
const Tag = () => (
  <em className="sb-tag">
    <Sparkles size={13} aria-hidden="true" /> Indicado pela Clara
  </em>
);
