import { useMemo, useState } from "react";
import { ArrowRight, Scale } from "lucide-react";
import type { AppData } from "../../domain/types";
import { formatDate, mondayOf, todayCivil, weekdayOf } from "../../domain/dates";
import { liquidMinutes } from "../../domain/hours";
import { EC141, followingDivisor, setLaborAgreement } from "../../domain/laborLaw";
import { applyLawPlan, lawAdaptation, type LawAdaptation } from "../../domain/lawAdaptation";
import { dayWords, strategyCostText } from "../../domain/coverageAdvisor";
import { Dialog, Field, Notice } from "../../components/ui";
import { fmt, hours, modelNames } from "../../components/format";
import { upcomingMondays } from "../../components/mondays";

const names = (list: { name: string }[]) => {
  const all = list.map((item) => item.name);
  return all.length <= 1 ? all.join("") : `${all.slice(0, -1).join(", ")} e ${all.at(-1)}`;
};
const ON_DAYS = [
  "às segundas",
  "às terças",
  "às quartas",
  "às quintas",
  "às sextas",
  "aos sábados",
  "aos domingos",
];
const ON_DAY = [
  "na segunda",
  "na terça",
  "na quarta",
  "na quinta",
  "na sexta",
  "no sábado",
  "no domingo",
];
const longDate = (date: string) =>
  fmt(date, { day: "numeric", month: "long", year: "numeric" });
const onDate = (date: string) => `${ON_DAY[weekdayOf(date)]}, ${formatDate(date, true)}`;
/** "5×2" from "5×2 · cinco dias de trabalho"; other names stay whole. */
const shortModel = (label: string) => label.split(" · ")[0];

/** Trimmed days grouped by the same change: "segunda a sexta: 17:00 → 16:24". */
function trimLines(adaptation: LawAdaptation) {
  const groups = new Map<string, { days: number[]; before: string; after: string; net: number }>();
  for (const trim of adaptation.plan?.trims ?? []) {
    const key = `${trim.before.start}|${trim.before.end}|${trim.after.end}`;
    const group = groups.get(key);
    if (group) group.days.push(trim.weekday);
    else
      groups.set(key, {
        days: [trim.weekday],
        before: trim.before.end,
        after: trim.after.end,
        net: liquidMinutes(trim.after),
      });
  }
  return [...groups.values()];
}

/**
 * Adapting the schedule to EC 141/2026 (CLARA 2.12): what changed, how the
 * schedule reads today, one proposal from a future Monday (five work days,
 * shorter days only when needed, limits brought down) and what it does to
 * coverage. Preview first; saved only after confirming.
 */
export default function LawAdaptationDialog({
  data,
  monday,
  onClose,
  onSave,
  onCapacity,
}: {
  data: AppData;
  /** The week on screen; the proposal starts on a future Monday. */
  monday: string;
  onClose: () => void;
  onSave: (next: AppData, message: string) => Promise<void>;
  /** Opens "Sua equipe dá conta?" for the coverage options. */
  onCapacity?: () => void;
}) {
  const thisMonday = mondayOf(todayCivil());
  const mondays = useMemo(() => {
    const set = new Set(upcomingMondays(8));
    if (monday > thisMonday) set.add(monday);
    for (const milestone of ["2026-12-21", "2027-12-20"])
      if (milestone > thisMonday) set.add(milestone);
    return [...set].sort();
  }, [monday, thisMonday]);
  const [from, setFrom] = useState(() =>
    monday > thisMonday ? monday : mondays[0],
  );
  const [limits, setLimits] = useState(true);
  const [step, setStep] = useState<"plan" | "confirm" | "done">("plan");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The agreement saves at once; the box answers the tap before the save ends.
  const [agreementDraft, setAgreementDraft] = useState<boolean | null>(null);
  const agreement = agreementDraft ?? Boolean(data.settings.laborAgreement?.sixDays);
  const result = useMemo((): { value?: LawAdaptation; error?: string } => {
    try {
      return { value: lawAdaptation(data, from) };
    } catch (cause) {
      return { error: (cause as Error).message };
    }
  }, [data, from]);
  const adaptation = result.value;
  const plan = adaptation?.plan ?? null;
  const law = adaptation?.law;
  const limitChange = plan
    ? Boolean(plan.limits.contract || plan.limits.people.length)
    : false;
  const canApply = Boolean(
    plan && (plan.change || plan.composedSchedule || (limits && limitChange)),
  );
  const advice = plan?.advice;
  const chosen =
    advice && advice.status !== "enough"
      ? advice.strategies.find((strategy) => strategy.kind === advice.recommended)
      : undefined;
  const fewer = advice?.strategies.find((strategy) => strategy.kind === "fewer");
  const worst = (people: { regularMinutes: number }[]) =>
    Math.max(0, ...people.map((person) => person.regularMinutes));
  const mostDays = (people: { workDays: number }[]) =>
    Math.max(0, ...people.map((person) => person.workDays));
  const everyone = (list: unknown[]) =>
    Boolean(adaptation && adaptation.now.people.length > 1 && list.length === adaptation.now.people.length);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const changes: string[] = [];
  if (adaptation && plan) {
    if (plan.composedSchedule)
      changes.push(
        `A escala é recomposta a partir dessa data para até ${plan.workDays} dias e ${adaptation.law.weeklyHours} h por pessoa, mantendo os horários e quanta gente cada dia pede.`,
      );
    else if (plan.change && plan.workDays < adaptation.workDays)
      changes.push(
        `Cada pessoa passa a trabalhar ${plan.workDays} dias por semana (escala ${shortModel(modelNames[plan.change.mode])}). As folgas são reorganizadas para manter o mínimo onde der.`,
      );
    for (const line of trimLines(adaptation))
      changes.push(
        `Saída mais cedo ${line.days.length === 7 ? "todos os dias" : `em ${dayWords(line.days)}`}: ${line.before} → ${line.after} (${hours(line.net)} de trabalho por dia).`,
      );
    // One line per person: what changes in the first week of the new rule.
    for (const fix of plan.firstWeek)
      changes.push(
        `Na virada, ${fix.name} folga ${onDate(fix.date)}${fix.compensateDate ? `, e trabalha ${onDate(fix.compensateDate)}` : ""}, para não passar de 6 dias seguidos.${fix.short ? " Nesse dia a equipe fica abaixo do mínimo." : ""}`,
      );
  }

  return (
    <Dialog
      title={`Nova jornada: até ${law?.weeklyHours ?? 42} h em ${law?.maxWorkDays ?? 5} dias`}
      subtitle={`${EC141.label} · sem redução de salário`}
      onClose={onClose}
      wide
    >
      <div className="law-dialog">
        {step === "done" ? (
          <>
            <Notice tone="green">
              Pronto. A escala segue a nova jornada a partir de {longDate(from)}.
              Semanas já publicadas não mudam.
            </Notice>
            <p>
              Se faltar gente em algum dia, veja as opções em “Sua equipe dá
              conta?”. Para voltar atrás, ajuste a escala em Montar escala, a
              partir de uma segunda futura.
            </p>
            <div className="dialog-actions">
              {onCapacity && (
                <button type="button" className="button secondary" onClick={onCapacity}>
                  Ver se a equipe dá conta
                </button>
              )}
              <button type="button" className="button primary" onClick={onClose}>
                Fechar
              </button>
            </div>
          </>
        ) : (
          <>
            <section className="law-facts" aria-label="O que mudou">
              <ul>
                <li>
                  <strong>Desde 16/12/2026:</strong> até 42 h por semana, em 5
                  dias de trabalho e 2 de descanso.
                </li>
                <li>
                  <strong>A partir de 16/12/2027:</strong> até 40 h por semana e
                  8 h por dia.
                </li>
                <li>
                  <strong>Sem redução de salário.</strong> Seis dias por semana
                  (6×1) só com acordo ou convenção coletiva, com a folga
                  compensada no mesmo mês.
                </li>
              </ul>
              <p className="footnote">
                Fonte: Emenda Constitucional 141/2026 (Agência Brasil,
                16/10/2026). Uma lei complementar ainda pode trazer regras de
                transição para MEI e pequenas empresas. A Clara avisa e sugere;
                confirme os detalhes com seu contador ou sindicato.
              </p>
            </section>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={agreement}
                disabled={busy}
                onChange={(event) => {
                  const sixDays = event.target.checked;
                  setAgreementDraft(sixDays);
                  void run(() =>
                    onSave(
                      setLaborAgreement(data, sixDays),
                      sixDays
                        ? "Acordo coletivo para 6 dias registrado."
                        : "Sem acordo coletivo: 5 dias por pessoa.",
                    ),
                  ).finally(() => setAgreementDraft(null));
                }}
              />{" "}
              Minha categoria tem acordo ou convenção coletiva que permite 6
              dias de trabalho por semana
            </label>
            {error && <Notice tone="red">{error}</Notice>}
            {result.error && <Notice tone="red">{result.error}</Notice>}
            {adaptation && step === "plan" && (
              <>
                <section className="law-now" aria-label="Sua escala hoje">
                  <h3>Sua escala hoje</h3>
                  <p>
                    {adaptation.composed
                      ? `Até ${adaptation.workDays} ${adaptation.workDays === 1 ? "dia" : "dias"} de trabalho por pessoa`
                      : modelNames[adaptation.mode].includes("dias de trabalho")
                        ? modelNames[adaptation.mode]
                        : `${modelNames[adaptation.mode]} · ${adaptation.workDays} dias de trabalho por pessoa`}{" "}
                    · até {hours(worst(adaptation.now.people))} por semana
                  </p>
                  {adaptation.now.overHours.length > 0 && (
                    <p>
                      {everyone(adaptation.now.overHours)
                        ? `Toda a equipe passa de ${adaptation.law.weeklyHours} h de jornada normal.`
                        : `Passam de ${adaptation.law.weeklyHours} h de jornada normal: ${names(adaptation.now.overHours)}.`}
                    </p>
                  )}
                  {adaptation.now.extraDays.length > 0 && (
                    <p>
                      {everyone(adaptation.now.extraDays)
                        ? `Toda a equipe trabalha mais de ${adaptation.law.maxWorkDays} dias por semana.`
                        : `Trabalham mais de ${adaptation.law.maxWorkDays} dias por semana: ${names(adaptation.now.extraDays)}.`}
                    </p>
                  )}
                </section>
                {adaptation.fits ? (
                  <Notice tone="green">
                    Sua escala já cabe na nova jornada a partir de{" "}
                    {longDate(from)}.
                    {adaptation.law.next &&
                      ` Em ${fmt(adaptation.law.next.from, { day: "2-digit", month: "2-digit", year: "numeric" })}, o limite passa a ${adaptation.law.next.weeklyHours} h.`}
                  </Notice>
                ) : (
                  plan && (
                    <section className="law-plan" aria-label="Proposta da Clara">
                      <h3>
                        <Scale size={18} /> O que a Clara propõe
                      </h3>
                      <Field label="A partir de (segunda-feira)">
                        <select value={from} onChange={(event) => setFrom(event.target.value)}>
                          {mondays.map((date) => (
                            <option key={date} value={date}>
                              {fmt(date, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <ul className="law-changes">
                        {changes.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                        {limitChange && (
                          <li>
                            <label className="checkbox">
                              <input
                                type="checkbox"
                                checked={limits}
                                onChange={(event) => setLimits(event.target.checked)}
                              />{" "}
                              Atualizar o limite semanal para {adaptation.law.weeklyHours} h
                              {plan.limits.contract
                                ? ` (hoje ${plan.limits.contract.from} h)`
                                : ""}
                              {plan.limits.people.length > 0 &&
                                `, também para ${names(plan.limits.people)}`}
                              . A hora extra passa a contar a partir daí.
                              {(() => {
                                const divisor = plan.limits.contract
                                  ? followingDivisor(data.settings, plan.limits.contract.to)
                                  : null;
                                return divisor
                                  ? ` O divisor da hora passa de ${divisor.from} para ${divisor.to}, e o valor da hora sobe na mesma proporção.`
                                  : "";
                              })()}
                            </label>
                          </li>
                        )}
                      </ul>
                      <p className="law-result">
                        Com a proposta: até {hours(worst(plan.check.people))} de
                        jornada normal e {mostDays(plan.check.people)} dias por
                        pessoa
                        {plan.check.overHours.length === 0 &&
                        plan.check.extraDays.length === 0
                          ? ", dentro da nova jornada."
                          : "."}
                      </p>
                      {adaptation.transition.length > 0 && (
                        <Notice>
                          Na semana da mudança, {names(adaptation.transition)}{" "}
                          {adaptation.transition.length === 1 ? "ficaria" : "ficariam"} 7
                          dias seguidos de trabalho. Depois de aplicar, dê uma
                          folga avulsa no começo da semana (toque no nome, no dia).
                        </Notice>
                      )}
                      {adaptation.ownHours.length > 0 && (
                        <Notice>
                          {names(adaptation.ownHours)}{" "}
                          {adaptation.ownHours.length === 1 ? "tem" : "têm"} horário
                          próprio acima de {adaptation.law.weeklyHours} h por
                          semana. Ajuste em Equipe › Horário de cada pessoa.
                        </Notice>
                      )}
                      {advice && (
                        <section className="law-coverage" aria-label="Cobertura com a proposta">
                          <h4>E a cobertura dos dias?</h4>
                          <p>
                            <strong>{advice.headline}.</strong>
                          </p>
                          {chosen && (
                            <p>
                              Sugestão: {chosen.title} · {strategyCostText(chosen)}.
                            </p>
                          )}
                          {(adaptation.closeOne.length > 0 ||
                            adaptation.longOpening.length > 0 ||
                            fewer) && (
                            <ul className="law-options">
                              {adaptation.closeOne.length > 0 && (
                                <li>
                                  Fechar {ON_DAYS[adaptation.closeOne[0].weekday]}
                                  {adaptation.closeOne.length > 1
                                    ? ` (ou ${ON_DAYS[adaptation.closeOne[1].weekday]})`
                                    : ""}
                                  : a equipe atual cobre os outros dias.
                                </li>
                              )}
                              {adaptation.longOpening.length > 0 && (
                                <li>
                                  Turnos: o horário de funcionamento é maior que
                                  uma jornada. Com dois horários (abertura e
                                  fechamento), a loja continua aberta e ninguém
                                  passa do limite.{" "}
                                  {adaptation.composed
                                    ? "Defina turnos em Montar escala."
                                    : "Defina em Equipe › Horário de cada pessoa."}
                                </li>
                              )}
                              {fewer && (
                                <li>
                                  Aceitar menos gente nos dias mais calmos ·{" "}
                                  {fewer.summary}
                                </li>
                              )}
                            </ul>
                          )}
                        </section>
                      )}
                    </section>
                  )
                )}
                <div className="dialog-actions">
                  <button type="button" className="button secondary" onClick={onClose}>
                    Agora não
                  </button>
                  {plan && (
                    <button
                      type="button"
                      className="button primary"
                      disabled={!canApply || busy}
                      onClick={() => setStep("confirm")}
                    >
                      Revisar e aplicar <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              </>
            )}
            {adaptation && plan && step === "confirm" && (
              <section className="law-confirm" aria-label="Confirmar adaptação">
                <h3>Confirme a partir de {longDate(from)}</h3>
                <ul className="law-changes">
                  {changes.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                  {limits && limitChange && (
                    <li>Limite semanal: {adaptation.law.weeklyHours} h.</li>
                  )}
                </ul>
                <Notice tone="neutral">
                  Semanas já publicadas continuam iguais. As semanas antes de{" "}
                  {fmt(from)} seguem a regra atual.
                </Notice>
                <div className="dialog-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setStep("plan")}
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await onSave(
                          applyLawPlan(data, adaptation, { limits }),
                          `Escala adaptada à nova jornada a partir de ${fmt(from)}. Semanas publicadas não mudam.`,
                        );
                        setStep("done");
                      })
                    }
                  >
                    Confirmar adaptação
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
