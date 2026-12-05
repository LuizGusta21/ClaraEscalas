import type { CapacityDiagnosis } from "../../domain/capacity";

const people = (count: number) =>
  `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
const DAY_WORDS = [
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
  "domingo",
];
const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Why the verified plan asks for more people than the plain count shows: the
 * shortest day in the worst week, with its denominator.
 */
function tightText(diagnosis: CapacityDiagnosis): string {
  const tight = diagnosis.tightestDay;
  const plain = Math.max(0, diagnosis.mathMinimum - diagnosis.teamSize);
  if (!tight || diagnosis.extraPeople <= plain) return "";
  const day = DAY_WORDS[tight.weekday];
  if (tight.reason === "weekend-turn") {
    const turn =
      diagnosis.weekendTurn?.days.length === 2
        ? "do fim de semana livre"
        : "do domingo livre";
    return ` Na semana ${turn}, o ${day} fica com ${tight.working} de ${tight.minimum}.`;
  }
  return ` ${capitalized(day)} fica com ${tight.working} de ${tight.minimum}, porque há quem não possa trabalhar nesse dia.`;
}

/** Honest, denominator-first sentence for the current team. */
export function capacityHeadline(diagnosis: CapacityDiagnosis): {
  tone: "ok" | "warn" | "bad";
  title: string;
  detail: string;
} {
  const open = diagnosis.days.filter((day) => day.open);
  const covered = open.filter((day) => day.scheduled >= day.minimum).length;
  if (diagnosis.noPlanWithin !== undefined)
    return {
      tone: "bad",
      title:
        "Com estes dias de trabalho e este jeito de folgar, falta gente em algum dia, mesmo contratando",
      detail: `Os mínimos pedem ${diagnosis.requiredPersonDays} dias de trabalho por semana; nem uma equipe de ${diagnosis.noPlanWithin} pessoas cumpre todos os dias com ${diagnosis.workDays} ${diagnosis.workDays === 1 ? "dia" : "dias"} de trabalho por pessoa e esse jeito de folgar. Mude os dias de trabalho ou o jeito de folgar em Equipe → Horários e regras. ${covered} de ${open.length} dias abertos ficam cobertos.`,
    };
  if (diagnosis.extraPeople > 0)
    return {
      tone: "bad",
      title: `Precisa de +${people(diagnosis.extraPeople)} para cumprir os mínimos sem hora extra`,
      detail: `Os mínimos pedem ${diagnosis.requiredPersonDays} dias de trabalho por semana; ${people(diagnosis.teamSize)} × ${diagnosis.workDays} dias entregam ${diagnosis.availablePersonDays}.${tightText(diagnosis)} ${covered} de ${open.length} dias abertos ficam cobertos.`,
    };
  if (diagnosis.redistributionHelps)
    return {
      tone: "warn",
      title: "A equipe dá conta, mas as folgas estão concentradas",
      detail: `${covered} de ${open.length} dias abertos cobertos. Redistribuir as folgas fecha ${diagnosis.arrangementGaps - diagnosis.structuralGap} lacuna(s) sem contratar.`,
    };
  return {
    tone: "ok",
    title: "Sua equipe cobre os mínimos da semana",
    detail: `${covered} de ${open.length} dias abertos cobertos com ${people(diagnosis.teamSize)}, sem contar faltas e férias.`,
  };
}
