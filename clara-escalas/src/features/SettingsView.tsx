import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Clock3,
  Database,
  Download,
  HandCoins,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Users,
} from "lucide-react";
import type { AppData, AppSettings, CostSettings } from "../domain/types";
import { addDays, updateSettings } from "../domain";
import { mondayOf, todayCivil } from "../domain/dates";
import { shiftLabel } from "../domain/hours";
import { divisorFor, legalWeeklyHoursOn } from "../domain/laborLaw";
import {
  CHARGE_PRESETS,
  chargePresetOf,
  type ChargePreset,
} from "../domain/laborRules";
import { costSettings, DEFAULT_COSTS } from "../domain/overtime";
import { modelForWeek } from "../domain/rotation";
import { routineOn, routineSummary } from "../domain/personRoutines";
import { lastVersion } from "../domain/scheduleDraft";
import { standingShiftOn } from "../domain/standingShifts";
import {
  downloadBackup,
  listRecoveryBackups,
  parseBackup,
  restoreData,
} from "../data/db";
import type { BackupEnvelope, RecoveryBackup } from "../data/db";
import {
  Avatar,
  Badge,
  Dialog,
  Field,
  Notice,
  PageHeading,
} from "../components/ui";
import DeviceHelp from "../components/DeviceHelp";
import { APP_VERSION } from "../version";
import type { OpenSchedule } from "./schedule/answers";
import { personRuleText } from "./schedule/scheduleText";
import BreaksPlanner from "./team/BreaksPlanner";
import PersonRoutineDialog from "./team/PersonRoutineDialog";

interface Props {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
  onRestore: (next: AppData) => void;
  notify: (message: string) => void;
  onRestart: () => void;
  /** team · costs · data; "breaks" opens the team at Almoço e descanso. */
  initialTab?: string;
  /** Opens the list of teams (another team has its own schedule). */
  onTeams?: () => void;
  /** Hours, need, people and rules live in Montar escala (2.15). */
  onSchedule: OpenSchedule;
}
type Tab = "team" | "costs" | "data";
const TABS: [Tab, string, typeof Users][] = [
  ["team", "Equipe e unidade", Users],
  ["costs", "Custos e horas extras", HandCoins],
  ["data", "Dados e backup", Database],
];
const moneyValue = (value: number | undefined) =>
  value === undefined ? "" : String(value);
const parseMoney = (value: string) => {
  const number = Number(value);
  return value.trim() === "" || !Number.isFinite(number) || number <= 0
    ? undefined
    : number;
};
export default function SettingsView({
  data,
  onSave,
  onRestore,
  notify,
  onRestart,
  initialTab,
  onTeams,
  onSchedule,
}: Props) {
  const breaksAsked = initialTab === "breaks";
  const [tab, setTab] = useState<Tab>(
    TABS.find(([key]) => key === initialTab)?.[0] ?? "team",
  );
  useEffect(() => {
    if (!breaksAsked) return;
    const frame = requestAnimationFrame(() =>
      document
        .getElementById("breaks-title")
        ?.scrollIntoView({ block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [breaksAsked]);
  const [settings, setSettings] = useState<AppSettings>(data.settings);
  const [chargeChoice, setChargeChoice] = useState<ChargePreset["id"]>(() =>
    chargePresetOf(data.settings.costs?.chargesPercent),
  );
  const [costs, setCosts] = useState<CostSettings>(() =>
    costSettings(data.settings),
  );
  const [dailyLimit, setDailyLimit] = useState<number | undefined>(
    data.settings.dailyHoursLimit,
  );
  const [preview, setPreview] = useState<AppData | null>(null);
  const [backup, setBackup] = useState<BackupEnvelope | null>(null);
  const [recoveries, setRecoveries] = useState<RecoveryBackup[] | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // One person's usual hours (shift, lunch, agreed overtime), saved on its own.
  const [routineFor, setRoutineFor] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const active = data.employees.filter((employee) => employee.active);
  // What is in force next week (changes usually start on a coming Monday).
  const routineDate = addDays(mondayOf(todayCivil()), 7);
  const activeVersion = modelForWeek(data, routineDate);
  const turnNames = activeVersion.turns ?? [];
  const { brief } = lastVersion(data);
  // Divisor reference: the contract hours, never above the law in force.
  const legalHours = legalWeeklyHoursOn(todayCivil());
  const referenceHours = Math.min(
    settings.contractWeeklyHours ?? legalHours,
    legalHours,
  );
  function syncRestored(next: AppData) {
    onRestore(next);
    setSettings(next.settings);
    setCosts(costSettings(next.settings));
    setChargeChoice(chargePresetOf(next.settings.costs?.chargesPercent));
    setDailyLimit(next.settings.dailyHoursLimit);
  }
  function prepare() {
    try {
      setPreview(
        tab === "costs"
          ? updateSettings(data, {
              costs: {
                ...Object.fromEntries(
                  Object.entries(costs).filter(
                    ([, value]) => value !== undefined,
                  ),
                ),
                monthlyDivisor: costs.monthlyDivisor,
                overtimePercent: costs.overtimePercent,
                sundayHolidayPercent: costs.sundayHolidayPercent,
                salaries: Object.fromEntries(
                  Object.entries(costs.salaries ?? {}).filter(
                    ([, value]) => value !== undefined,
                  ),
                ),
              },
              dailyHoursLimit: dailyLimit,
            })
          : updateSettings(data, {
              companyName: settings.companyName,
              compensationWindowWeeks: settings.compensationWindowWeeks,
              demo: settings.demo,
            }),
      );
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save() {
    if (!preview) return;
    setSaving(true);
    try {
      await onSave(
        preview,
        "Preferências salvas. Publicações anteriores preservadas.",
      );
      setSettings(preview.settings);
      setPreview(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function importFile(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 25 * 1024 * 1024)
        throw new Error(
          "Este arquivo é muito grande. Use um backup de até 25 MB.",
        );
      setBackup(parseBackup(await file.text()));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
    if (fileInput.current) fileInput.current.value = "";
  }
  async function restore() {
    if (!backup) return;
    setSaving(true);
    try {
      const next = await restoreData(backup.data, data.revision);
      syncRestored(next);
      setBackup(null);
      notify("Backup restaurado. Uma cópia anterior foi guardada.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Equipe e preferências"
        description="A unidade, o horário de cada pessoa, custos e cópias de segurança."
      />
      <div className="settings-tabs" role="tablist" aria-label="Preferências">
        {TABS.map(([key, label, TabIcon]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() => {
              setTab(key);
              setError("");
            }}
          >
            <TabIcon size={18} />
            {label}
          </button>
        ))}
      </div>
      {error && <Notice tone="red">{error}</Notice>}
      {tab === "team" && (
        <div className="settings-grid">
          <section className="panel" aria-labelledby="team-people-title">
            <h2 id="team-people-title">Pessoas da equipe · {active.length}</h2>
            <div className="employee-fields">
              {active.map((person) => {
                const own = standingShiftOn(
                  data.settings.standingShifts,
                  person.id,
                  routineDate,
                );
                const routine = routineSummary(
                  routineOn(
                    data.settings.personRoutines,
                    person.id,
                    routineDate,
                  ),
                );
                const personalLimit =
                  activeVersion.weeklyLimits &&
                  Object.hasOwn(activeVersion.weeklyLimits, person.id)
                    ? (activeVersion.weeklyLimits[person.id] ?? undefined)
                    : person.maxWeeklyHours;
                const rule = personRuleText(
                  brief?.people?.[person.id],
                  personalLimit,
                  turnNames,
                );
                return (
                  <div key={person.id} className="employee-row">
                    <Avatar employee={person} />
                    <div className="employee-main">
                      <strong>{person.name}</strong>
                      <small className="employee-routine">
                        {[
                          own ? shiftLabel(own) : "Horário da escala",
                          routine,
                          rule,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="button secondary small employee-hours"
                      aria-label={`Ajustar horário de ${person.name}`}
                      onClick={() => setRoutineFor(person.id)}
                    >
                      <Clock3 size={15} /> Horário
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="button secondary"
              onClick={() => onSchedule("team")}
            >
              <SlidersHorizontal size={16} /> Incluir, tirar ou mudar regras
            </button>
            <p className="footnote">
              Em <strong>Horário</strong> você ajusta a entrada, o almoço e a
              hora extra combinada de cada um. Nomes, folgas, dias e horas por
              semana ficam em Montar escala.
            </p>
          </section>
          <section className="panel">
            <h2>A sua unidade</h2>
            <Field label="Nome da unidade">
              <input
                value={settings.companyName}
                maxLength={200}
                onChange={(e) =>
                  setSettings({ ...settings, companyName: e.target.value })
                }
              />
            </Field>
            <Field
              label="Buscar compensação em até (semanas)"
              hint="Quando alguém troca uma folga, a Clara procura o dia de volta dentro deste prazo. Entre 1 e 26."
            >
              <input
                type="number"
                min={1}
                max={26}
                value={settings.compensationWindowWeeks}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    compensationWindowWeeks: Number(e.target.value),
                  })
                }
              />
            </Field>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.demo}
                onChange={(e) =>
                  setSettings({ ...settings, demo: e.target.checked })
                }
              />{" "}
              Identificar estes dados como demonstração
            </label>
            <p className="footnote">
              A mensagem para a equipe e o jeito de mostrar os nomes ficam em
              Relatório da equipe, ao lado da imagem que a equipe recebe.
            </p>
          </section>
          {routineFor &&
            data.employees.some((person) => person.id === routineFor) && (
              <PersonRoutineDialog
                data={data}
                employeeId={routineFor}
                onClose={() => setRoutineFor(null)}
                onSave={onSave}
              />
            )}
        </div>
      )}
      {tab === "costs" && (
        <div className="settings-grid">
          <section className="panel costs-panel">
            <h2>
              <HandCoins size={20} /> Custos e horas extras
            </h2>
            <p>
              Opcional. Serve só para estimar o custo das horas extras e
              comparar com uma contratação. <strong>Só a gestão vê</strong>:
              salários e valores nunca aparecem no relatório da equipe.
            </p>
            <Field
              label="Salário-base padrão da equipe (R$ por mês)"
              hint="Usado para quem não tiver salário próprio e para uma nova contratação."
            >
              <input
                type="number"
                min={0}
                step={0.01}
                inputMode="decimal"
                placeholder="Ex.: 1800"
                value={moneyValue(costs.defaultMonthlySalary)}
                onChange={(e) =>
                  setCosts({
                    ...costs,
                    defaultMonthlySalary: parseMoney(e.target.value),
                  })
                }
              />
            </Field>
            <Field
              label="Benefícios por pessoa (R$ por mês, opcional)"
              hint="Vale-transporte, vale-refeição, plano de saúde… Entra só no custo de contratar alguém."
            >
              <input
                type="number"
                min={0}
                step={0.01}
                inputMode="decimal"
                placeholder="Ex.: 600"
                value={moneyValue(costs.benefitsPerPerson)}
                onChange={(e) =>
                  setCosts({
                    ...costs,
                    benefitsPerPerson: parseMoney(e.target.value),
                  })
                }
              />
            </Field>
            <details className="individual-hours">
              <summary>
                Salário de cada pessoa (opcional)
                {Object.keys(costs.salaries ?? {}).length ? " · em uso" : ""}
              </summary>
              {active.map((person) => (
                <Field key={person.id} label={`Salário · ${person.name}`}>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    inputMode="decimal"
                    placeholder={
                      costs.defaultMonthlySalary
                        ? `Padrão: ${costs.defaultMonthlySalary}`
                        : "Sem salário informado"
                    }
                    value={moneyValue(costs.salaries?.[person.id])}
                    onChange={(e) => {
                      const salaries = { ...(costs.salaries ?? {}) };
                      const value = parseMoney(e.target.value);
                      if (value === undefined) delete salaries[person.id];
                      else salaries[person.id] = value;
                      setCosts({ ...costs, salaries });
                    }}
                  />
                </Field>
              ))}
            </details>
          </section>
          <section className="panel costs-panel">
            <h2>Como a hora extra é calculada</h2>
            <div className="form-grid">
              <Field
                label="Divisor mensal de horas"
                hint={`Valor da hora = salário ÷ divisor. Referência para ${referenceHours} h por semana: ${divisorFor(referenceHours)} (confirme com seu contador).`}
              >
                <input
                  type="number"
                  min={1}
                  max={400}
                  value={costs.monthlyDivisor}
                  onChange={(e) =>
                    setCosts({
                      ...costs,
                      monthlyDivisor: Number(e.target.value),
                    })
                  }
                />
              </Field>
              <Field
                label="Limite de horas por dia (opcional)"
                hint="Horas líquidas. Ex.: 8."
              >
                <input
                  type="number"
                  min={1}
                  max={24}
                  step={0.5}
                  placeholder="Sem limite diário"
                  value={dailyLimit ?? ""}
                  onChange={(e) =>
                    setDailyLimit(
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                    )
                  }
                />
              </Field>
              <Field label="Adicional em dia normal (%)">
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={costs.overtimePercent}
                  onChange={(e) =>
                    setCosts({
                      ...costs,
                      overtimePercent: Number(e.target.value),
                    })
                  }
                />
              </Field>
              <Field
                label="Adicional em domingo ou feriado (%)"
                hint={
                  costs.everySundayPremium
                    ? "Vale no feriado oficial e em todo domingo trabalhado."
                    : "Vale no feriado oficial e no domingo de folga trabalhado."
                }
              >
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={costs.sundayHolidayPercent}
                  onChange={(e) =>
                    setCosts({
                      ...costs,
                      sundayHolidayPercent: Number(e.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={costs.everySundayPremium ?? false}
                onChange={(event) =>
                  setCosts({
                    ...costs,
                    everySundayPremium: event.target.checked || undefined,
                  })
                }
              />
              A convenção paga o adicional de domingo em todo domingo trabalhado
            </label>
            <p className="footnote">
              Desmarcado: quem trabalha no domingo como dia normal da escala
              recebe o adicional de dia normal; o de domingo vale quando a
              pessoa é chamada no domingo de folga. Feriado oficial sempre usa o
              adicional de domingo ou feriado.
            </p>
            <div className="form-grid">
              <Field
                label="Encargos sobre o salário"
                hint="Deixa a conta mais perto do custo real. Valores aproximados: confirme com o contador."
              >
                <select
                  value={chargeChoice}
                  onChange={(event) => {
                    const choice = event.target.value as ChargePreset["id"];
                    setChargeChoice(choice);
                    const preset = CHARGE_PRESETS.find(
                      (item) => item.id === choice,
                    );
                    if (choice === "custom") return;
                    setCosts({
                      ...costs,
                      chargesPercent: preset?.percent || undefined,
                      overtimeReflex: choice === "none" ? undefined : true,
                    });
                  }}
                >
                  {CHARGE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                      {preset.percent ? ` (≈ ${preset.percent}%)` : ""}
                    </option>
                  ))}
                  <option value="custom">Outro valor</option>
                </select>
              </Field>
              {chargeChoice === "custom" && (
                <Field label="Encargos (% do salário)">
                  <input
                    type="number"
                    min={0}
                    max={150}
                    step={0.5}
                    placeholder="Ex.: 35"
                    value={costs.chargesPercent ?? ""}
                    onChange={(e) =>
                      setCosts({
                        ...costs,
                        chargesPercent:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </Field>
              )}
            </div>
            <p className="footnote">
              {CHARGE_PRESETS.find((preset) => preset.id === chargeChoice)
                ?.detail ??
                "Use o percentual que o seu contador indicar para salários e horas extras."}
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={costs.overtimeReflex ?? false}
                onChange={(event) =>
                  setCosts({
                    ...costs,
                    overtimeReflex: event.target.checked || undefined,
                  })
                }
              />
              Somar o reflexo da hora extra frequente no descanso semanal (≈
              +1/6)
            </label>
            <p className="footnote">
              Primeiro contamos as horas acima do limite diário; depois, as
              acima do limite semanal, sem contar a mesma hora duas vezes. A
              hora acima do limite semanal fica no dia de folga trabalhado; sem
              folga trabalhada, num dia comum. Ponto facultativo e data da
              empresa não são feriado: usam o adicional de dia normal. É uma
              estimativa gerencial: não inclui adicional noturno, ponto nem
              outras regras da convenção coletiva.
            </p>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setCosts({
                  ...DEFAULT_COSTS,
                  monthlyDivisor: divisorFor(referenceHours),
                  defaultMonthlySalary: costs.defaultMonthlySalary,
                  salaries: costs.salaries,
                  chargesPercent: costs.chargesPercent,
                  overtimeReflex: costs.overtimeReflex,
                  everySundayPremium: costs.everySundayPremium,
                  benefitsPerPerson: costs.benefitsPerPerson,
                })
              }
            >
              Voltar aos padrões ({divisorFor(referenceHours)}h · 50% · 100%)
            </button>
          </section>
        </div>
      )}
      {tab !== "data" && (
        <div className="settings-save">
          <span>
            <ShieldCheck size={15} /> Sem alterar publicações anteriores.
          </span>
          <button className="button primary" onClick={prepare}>
            Revisar alterações <ArrowRight size={17} />
          </button>
        </div>
      )}
      {tab === "team" && (
        <div className="settings-extra">
          {/* Saved on its own, apart from the unit above. */}
          <BreaksPlanner data={data} onSave={onSave} />
          {onTeams && (
            <aside className="panel team-or-teams" aria-label="Outras equipes">
              <p>
                <strong>Tem outra loja ou um setor com escala própria?</strong>{" "}
                Cada um vira uma equipe separada, com as suas pessoas, folgas e
                relatório.
              </p>
              <button
                type="button"
                className="button secondary small"
                onClick={onTeams}
              >
                <Users size={15} /> Ver ou criar equipes
              </button>
            </aside>
          )}
        </div>
      )}
      {tab === "data" && (
        <>
          <div className="local-panel">
            <span className="metric-icon violet">
              <HardDrive size={26} />
            </span>
            <div>
              <Badge tone="green">Modo local ativo</Badge>
              <h2>Seus dados ficam neste navegador.</h2>
              <p>
                O app funciona sem conta. Não há sincronização entre
                dispositivos. Limpar os dados do navegador pode apagar as
                escalas; mantenha um backup.
              </p>
            </div>
          </div>
          <div className="settings-grid">
            <section className="panel backup-panel">
              <Download size={25} />
              <h2>Uma cópia para guardar</h2>
              <p>
                Exporte equipe, regras, ajustes, feriados e snapshots das
                publicações em um único arquivo JSON.
              </p>
              <button
                className="button primary"
                onClick={() => {
                  downloadBackup(data);
                  notify("Backup baixado. Guarde-o em um local seguro.");
                }}
              >
                <Download size={17} /> Baixar backup
              </button>
              <small>
                Os PNGs originais ficam no navegador. Guarde também as imagens
                compartilhadas.
              </small>
            </section>
            <section className="panel backup-panel">
              <Upload size={25} />
              <h2>Continuar de um backup</h2>
              <p>
                Confira os dados antes de restaurar. Uma cópia automática da
                base atual será guardada para recuperação.
              </p>
              <input
                type="file"
                accept="application/json,.json"
                ref={fileInput}
                aria-label="Arquivo de backup"
                hidden
                onChange={(e) => void importFile(e.target.files?.[0])}
              />
              <button
                className="button secondary"
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={17} /> Importar backup
              </button>
              <small>Formato CLARA · esquema versão 2 · até 25 MB</small>
            </section>
          </div>
          <section className="panel recovery-panel">
            <div>
              <h3>Um novo começo, quando precisar</h3>
              <p>
                Cadastre outra equipe e escolha sua escala inicial. A base atual
                só muda na confirmação final, com uma cópia de recuperação.
              </p>
            </div>
            <div className="actions-inline">
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    setRecoveries(await listRecoveryBackups());
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Ver cópias de recuperação
              </button>
              <button className="button secondary" onClick={onRestart}>
                <RotateCcw size={16} /> Começar nova configuração
              </button>
            </div>
          </section>
          <DeviceHelp />
          <div className="settings-info">
            <span>Fuso: America/Bahia</span>
            <span>Armazenamento: IndexedDB</span>
            <span>
              CLARA {APP_VERSION} · {active.length} pessoas
            </span>
          </div>
        </>
      )}
      {preview && (
        <Dialog
          title="Tudo certo para salvar?"
          subtitle="Confira a alteração antes de continuar."
          onClose={() => setPreview(null)}
        >
          <div className="preview-box">
            {tab === "costs" ? (
              <>
                <h3>Estimativa de custos (só gestão)</h3>
                <p>
                  Salário padrão:{" "}
                  {costs.defaultMonthlySalary
                    ? `R$ ${costs.defaultMonthlySalary.toLocaleString("pt-BR")}`
                    : "não informado"}
                  . {Object.keys(costs.salaries ?? {}).length} salário(s)
                  individual(is).
                  {costs.benefitsPerPerson
                    ? ` Benefícios por pessoa: R$ ${costs.benefitsPerPerson.toLocaleString("pt-BR")} por mês.`
                    : ""}{" "}
                  Divisor {costs.monthlyDivisor}h; adicionais{" "}
                  {costs.overtimePercent}% e {costs.sundayHolidayPercent}% em{" "}
                  {costs.everySundayPremium
                    ? "todo domingo e feriado oficial"
                    : "domingo de folga e feriado oficial"}
                  .
                </p>
                <p>
                  Limite diário:{" "}
                  {dailyLimit ? `${dailyLimit}h líquidas` : "não definido"}.
                  Nada disso entra no relatório da equipe.
                </p>
              </>
            ) : (
              <>
                <h3>{preview.settings.companyName}</h3>
                <p>
                  Compensação de folgas em até{" "}
                  {preview.settings.compensationWindowWeeks} semana(s).
                </p>
                {preview.settings.demo && (
                  <p>Dados marcados como demonstração.</p>
                )}
              </>
            )}
            <p>
              {data.publications.length} publicação(ões) anterior(es)
              preservada(s).
            </p>
          </div>
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setPreview(null)}
            >
              Voltar
            </button>
            <button className="button primary" disabled={saving} onClick={save}>
              <Check size={17} /> Confirmar preferências
            </button>
          </div>
        </Dialog>
      )}
      {backup && (
        <Dialog
          title="Restaurar este backup?"
          subtitle={`Arquivo criado em ${new Date(backup.createdAt).toLocaleString("pt-BR")}`}
          onClose={() => setBackup(null)}
        >
          <div className="preview-box">
            <h3>{backup.data.settings.companyName}</h3>
            <p>
              {backup.data.employees.filter((e) => e.active).length} pessoas ·{" "}
              {backup.data.events.length} ajustes ·{" "}
              {backup.data.publications.length} publicações
            </p>
            <p>
              Os dados atuais serão substituídos. Uma cópia de recuperação será
              salva automaticamente antes.
            </p>
          </div>
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setBackup(null)}
            >
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={saving}
              onClick={restore}
            >
              Confirmar restauração
            </button>
          </div>
        </Dialog>
      )}
      {recoveries && (
        <Dialog
          title="Cópias de recuperação"
          subtitle="Criadas automaticamente antes de restaurar, recomeçar ou atualizar o app."
          onClose={() => setRecoveries(null)}
        >
          {recoveries.length ? (
            recoveries.map((r) => (
              <div className="recovery-row" key={r.id}>
                <span>
                  <strong>
                    {new Date(r.createdAt).toLocaleString("pt-BR")}
                  </strong>
                  <small>
                    {r.backup.data.settings.companyName} ·{" "}
                    {r.reason === "upgrade"
                      ? "Antes da atualização do app"
                      : r.reason === "reset"
                        ? "Antes de recomeçar"
                        : "Antes de restaurar um backup"}
                  </small>
                </span>
                <button
                  className="button secondary small"
                  onClick={() => {
                    setBackup(r.backup);
                    setRecoveries(null);
                  }}
                >
                  Revisar cópia
                </button>
              </div>
            ))
          ) : (
            <p className="empty-state">
              Nenhuma restauração ou reinício foi realizado.
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
