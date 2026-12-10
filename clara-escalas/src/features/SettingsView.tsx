import { restAvoidAt } from "../domain/profileInsights";
import WeeklyHoursFields from "../components/WeeklyHoursFields";
import { liquidMinutes, shiftLabel } from "../domain/hours";
import { useMemo, useRef, useState } from "react";
import RulesEditor from "./rules/RulesEditor";
import {
  draftFromVersion,
  ruleChangeFor,
  type RulesDraft,
} from "./rules/rulesDraft";
import { costSettings, DEFAULT_COSTS } from "../domain/overtime";
import {
  CHARGE_PRESETS,
  chargePresetOf,
  type ChargePreset,
} from "../domain/laborRules";
import { rhythmLabel } from "../domain/restPlan";
import { DEFAULT_SUNDAY_REST_WEEKS } from "../domain/sundayRules";
import {
  ArrowRight,
  Plus,
  X,
  Check,
  Database,
  HandCoins,
  Download,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import type { AppData, AppSettings, CostSettings } from "../domain/types";
import {
  changeModel,
  changeTeam,
  addDays,
  earliestRuleChangeDate,
  employeesForWeek,
  modelForWeek,
  getLiveWeek,
  updateSettings,
  weeksBetween,
} from "../domain";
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
  Issues,
  Field,
  Notice,
  PageHeading,
} from "../components/ui";
import { fmt, hours, shortDays } from "../components/format";
import { MIN_TEAM, MAX_TEAM } from "../domain/rotation";
import DeviceHelp from "../components/DeviceHelp";
import PersonSchedules from "./team/PersonSchedules";

interface Props {
  data: AppData;
  onSave: (next: AppData, message: string) => Promise<void>;
  onRestore: (next: AppData) => void;
  notify: (message: string) => void;
  onRestart: () => void;
  /** team · rules · costs · data */
  initialTab?: string;
}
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
}: Props) {
  // "keep-load" opens the rules with "Manter carga cheia" already on.
  const keepLoadAsked = initialTab === "keep-load";
  const [tab, setTab] = useState(
    keepLoadAsked ? "rules" : (initialTab ?? "team"),
  );
  const [settings, setSettings] = useState<AppSettings>(data.settings);
  const [names, setNames] = useState<Record<string, string>>(
    Object.fromEntries(data.employees.map((e) => [e.id, e.name])),
  );
  const [limits, setLimits] = useState<Record<string, number | undefined>>(
    Object.fromEntries(data.employees.map((e) => [e.id, e.maxWeeklyHours])),
  );
  const [team, setTeam] = useState(data.employees.filter((e) => e.active));
  const teamChanged =
    team.map((e) => e.id).join() !==
    data.employees
      .filter((e) => e.active)
      .map((e) => e.id)
      .join();
  const lastRule = data.modelVersions
    .map((v) => v.effectiveFrom)
    .sort()
    .at(-1)!;
  const teamMinimum = [earliestRuleChangeDate(data), addDays(lastRule, 7)]
    .sort()
    .at(-1)!;
  const [teamDate, setTeamDate] = useState(teamMinimum);
  const rule = modelForWeek(data, lastRule);
  const ruleEmployees = employeesForWeek(data, lastRule);
  const [draft, setDraft] = useState<RulesDraft>(() => {
    const saved = draftFromVersion(rule, ruleEmployees);
    return keepLoadAsked
      ? { ...saved, rest: { ...saved.rest, keepLoad: true } }
      : saved;
  });
  const [chargeChoice, setChargeChoice] = useState<ChargePreset["id"]>(() =>
    chargePresetOf(data.settings.costs?.chargesPercent),
  );
  const [costs, setCosts] = useState<CostSettings>(() =>
    costSettings(data.settings),
  );
  const [dailyLimit, setDailyLimit] = useState<number | undefined>(
    data.settings.dailyHoursLimit,
  );
  const minimumEffective = teamMinimum;
  const [effective, setEffective] = useState(minimumEffective);
  const [anchor, setAnchor] = useState(rule.anchorMonday);
  const [preview, setPreview] = useState<AppData | null>(null);
  const [backup, setBackup] = useState<BackupEnvelope | null>(null);
  const [recoveries, setRecoveries] = useState<RecoveryBackup[] | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const ruleAvoid = useMemo(
    () => restAvoidAt(data, effective, rule.startingPositions),
    [data, effective, rule],
  );
  // The rules preview shows the same week in three places: computed once.
  const previewWeek = useMemo(
    () => (preview && tab === "rules" ? getLiveWeek(preview, effective) : null),
    [preview, tab, effective],
  );
  function syncRestored(next: AppData) {
    onRestore(next);
    setSettings(next.settings);
    setLimits(
      Object.fromEntries(next.employees.map((e) => [e.id, e.maxWeeklyHours])),
    );
    setTeam(next.employees.filter((e) => e.active));
    setNames(Object.fromEntries(next.employees.map((e) => [e.id, e.name])));
    const restoredRule = [...next.modelVersions]
      .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
      .at(-1)!;
    setDraft(
      draftFromVersion(
        restoredRule,
        employeesForWeek(next, restoredRule.effectiveFrom),
      ),
    );
    setCosts(costSettings(next.settings));
    setChargeChoice(chargePresetOf(next.settings.costs?.chargesPercent));
    setDailyLimit(next.settings.dailyHoursLimit);
    setAnchor(restoredRule.anchorMonday);
    const nextDate = [
      earliestRuleChangeDate(next),
      addDays(restoredRule.effectiveFrom, 7),
    ]
      .sort()
      .at(-1)!;
    setEffective(nextDate);
    setTeamDate(nextDate);
  }
  function prepare() {
    try {
      if (tab === "rules")
        for (const day of draft.schedule.openDays)
          liquidMinutes(draft.schedule.dayShifts[day]);
      let next =
        tab === "rules"
          ? changeModel(
              updateSettings(data, {
                compensationWindowWeeks: settings.compensationWindowWeeks,
                sundayRestWeeks: settings.sundayRestWeeks,
              }),
              ruleChangeFor(
                draft,
                rule,
                effective,
                anchor,
                ruleEmployees,
                restAvoidAt(data, effective, rule.startingPositions),
              ),
            )
          : tab === "costs"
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
            : teamChanged
              ? changeTeam(
                  updateSettings(data, settings),
                  team.map((e) => ({ id: e.id, name: names[e.id] ?? e.name })),
                  teamDate,
                )
              : updateSettings(data, settings, names);
      if (tab === "team") next = updateSettings(next, {}, undefined, limits);
      setPreview(next);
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
      setTeam(preview.employees.filter((e) => e.active));
      const latest = [...preview.modelVersions]
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
        .at(-1)!;
      setDraft(
        draftFromVersion(
          latest,
          employeesForWeek(preview, latest.effectiveFrom),
        ),
      );
      setAnchor(latest.anchorMonday);
      const nextDate = [
        earliestRuleChangeDate(preview),
        addDays(latest.effectiveFrom, 7),
      ]
        .sort()
        .at(-1)!;
      setEffective(nextDate);
      setTeamDate(nextDate);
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
      if (file.size > 10 * 1024 * 1024)
        throw new Error(
          "Este arquivo é muito grande. Use um backup de até 10 MB.",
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
        description="Pessoas, horários, regras de folga e de domingo, custos e cópias de segurança."
      />
      <div className="settings-tabs" role="tablist" aria-label="Preferências">
        {[
          ["team", "Equipe e unidade", Users],
          ["rules", "Horários e regras", ShieldCheck],
          ["costs", "Custos e horas extras", HandCoins],
          ["data", "Dados e backup", Database],
        ].map(([key, label, Icon]) => {
          const TabIcon = Icon as typeof Users;
          return (
            <button
              key={String(key)}
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? "active" : ""}
              onClick={() => {
                setTab(String(key));
                setError("");
              }}
            >
              <TabIcon size={18} />
              {String(label)}
            </button>
          );
        })}
      </div>
      {error && <Notice tone="red">{error}</Notice>}
      {tab === "team" && (
        <div className="settings-grid">
          <section className="panel">
            <h2>Sua equipe · {team.length} pessoas</h2>
            <p>
              Adicione ou remova pessoas. Mudanças na composição iniciam um novo
              ciclo na data escolhida, sem apagar o histórico.
            </p>
            <div className="employee-fields">
              {team.map((e, index) => (
                <div key={e.id}>
                  <Avatar employee={e} />
                  <Field label={`Nome · pessoa ${index + 1}`}>
                    <input
                      value={names[e.id]}
                      maxLength={100}
                      onChange={(event) =>
                        setNames({ ...names, [e.id]: event.target.value })
                      }
                    />
                  </Field>
                  <button
                    className="icon-button"
                    aria-label={`Remover pessoa ${index + 1}`}
                    disabled={team.length <= MIN_TEAM}
                    onClick={() => setTeam(team.filter((p) => p.id !== e.id))}
                  >
                    <X size={17} />
                  </button>
                </div>
              ))}
            </div>
            <button
              className="button secondary"
              disabled={team.length >= MAX_TEAM}
              onClick={() => {
                const person = {
                  id: crypto.randomUUID(),
                  name: "",
                  position: team.length,
                  active: true,
                  createdAt: new Date().toISOString(),
                };
                setTeam([...team, person]);
                setNames({ ...names, [person.id]: "" });
              }}
            >
              <Plus size={16} /> Adicionar funcionário
            </button>
            <p className="footnote">
              De {MIN_TEAM} a {MAX_TEAM} pessoas.
            </p>
            {teamChanged && (
              <Field
                label="Aplicar nova equipe a partir de"
                hint="Escolha uma segunda-feira. A ordem acima define a primeira semana do novo rodízio."
              >
                <input
                  type="date"
                  min={teamMinimum}
                  value={teamDate}
                  onChange={(e) => setTeamDate(e.target.value)}
                />
              </Field>
            )}
            {teamChanged && (
              <Notice tone="neutral">
                Novo ciclo de {team.length} semanas. A cobertura mínima será
                recalculada para esta equipe; confira em Horários e regras.
              </Notice>
            )}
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
            <Field label="Nomes no relatório">
              <select
                value={settings.nameStyle}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    nameStyle: e.target.value as "full" | "first",
                  })
                }
              >
                <option value="full">Nome completo</option>
                <option value="first">Primeiro nome</option>
              </select>
            </Field>
            <Field
              label="Mensagem pública no relatório"
              hint="Esta mensagem será vista por toda a equipe."
            >
              <textarea
                value={settings.publicNote}
                maxLength={300}
                onChange={(e) =>
                  setSettings({ ...settings, publicNote: e.target.value })
                }
              />
            </Field>
            <WeeklyHoursFields
              value={settings.contractWeeklyHours}
              onChange={(value) =>
                setSettings({ ...settings, contractWeeklyHours: value })
              }
              people={team.map((person) => ({
                name: names[person.id] ?? person.name,
                limit: limits[person.id],
              }))}
              onPersonChange={(index, value) =>
                setLimits({ ...limits, [team[index].id]: value })
              }
            />
            <p className="footnote">
              Os limites atualizados valem para semanas não publicadas.
              Relatórios já publicados mantêm os valores originais.
            </p>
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
          </section>
          <PersonSchedules data={data} onSave={onSave} />
        </div>
      )}
      {tab === "rules" && (
        <div className="settings-rules">
          <section className="panel">
            <h2>Dias, horários e folgas</h2>
            <p>
              Horas líquidas = permanência menos o intervalo. Cada dia pode ter
              um horário diferente; as mudanças valem a partir de uma
              segunda-feira e não alteram semanas já enviadas.
            </p>
            <RulesEditor
              draft={draft}
              onChange={(value) => {
                setDraft(value);
                setPreview(null);
              }}
              employees={ruleEmployees}
              positions={rule.startingPositions}
              startMonday={effective}
              avoid={ruleAvoid}
              sundayRule={settings.sundayRestWeeks ?? DEFAULT_SUNDAY_REST_WEEKS}
              onSundayRule={(weeks) => {
                setSettings({ ...settings, sundayRestWeeks: weeks });
                setPreview(null);
              }}
              anchorOffset={(() => {
                try {
                  return weeksBetween(anchor, effective);
                } catch {
                  return 0;
                }
              })()}
            />
          </section>
          <section className="panel">
            <h2>Quando começa a valer</h2>
            <Field label="Aplicar regras a partir de (segunda-feira)">
              <input
                type="date"
                value={effective}
                min={minimumEffective}
                onChange={(e) => setEffective(e.target.value)}
              />
            </Field>
            <Field
              label="Segunda-feira de referência do rodízio"
              hint="É a semana 1 das folgas que giram. Mudar reinicia a contagem."
            >
              <input
                type="date"
                value={anchor}
                onChange={(e) => setAnchor(e.target.value)}
              />
            </Field>
            <Field
              label="Buscar compensação em até (semanas)"
              hint="Entre 1 e 26. É salvo com as preferências da equipe."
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
            <Notice>
              Alterações de horário, folgas e cobertura só valem a partir da
              data escolhida. Semanas publicadas continuam iguais.
            </Notice>
          </section>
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
            <details className="individual-hours">
              <summary>
                Salário de cada pessoa (opcional)
                {Object.keys(costs.salaries ?? {}).length ? " · em uso" : ""}
              </summary>
              {team.map((person) => (
                <Field
                  key={person.id}
                  label={`Salário · ${names[person.id] ?? person.name}`}
                >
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
                hint="Valor da hora = salário ÷ divisor. Comum: 220."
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
              <Field label="Adicional em domingo ou feriado (%)">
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
              Somar o reflexo da hora extra frequente no descanso semanal (≈ +1/6)
            </label>
            <p className="footnote">
              Primeiro contamos as horas acima do limite diário; depois, as
              acima do limite semanal, sem contar a mesma hora duas vezes. É uma
              estimativa gerencial: não inclui adicional noturno, ponto ou
              regras da convenção coletiva.
            </p>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setCosts({
                  ...DEFAULT_COSTS,
                  defaultMonthlySalary: costs.defaultMonthlySalary,
                  salaries: costs.salaries,
                  chargesPercent: costs.chargesPercent,
                  overtimeReflex: costs.overtimeReflex,
                })
              }
            >
              Voltar aos padrões (220h · 50% · 100%)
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
              <small>Formato CLARA · esquema versão 1 · até 10 MB</small>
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
              CLARA 2.10 · {data.employees.filter((e) => e.active).length}{" "}
              pessoas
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
            {tab === "rules" ? (
              <>
                <h3>Novas regras em {fmt(effective)}</h3>
                <ul className="rules-summary">
                  {previewWeek?.days.map((day) => (
                    <li key={day.date}>
                      <strong>{shortDays[day.weekday]}</strong>{" "}
                      {day.closed
                        ? "Fechado"
                        : `${shiftLabel(day.shift)} · ${hours(liquidMinutes(day.shift))} · intervalo ${day.shift.breakMinutes}min · mínimo ${day.minimum}`}
                    </li>
                  ))}
                </ul>
                {previewWeek?.restRhythm && (
                  <p>{rhythmLabel(previewWeek.restRhythm)}.</p>
                )}
              </>
            ) : tab === "costs" ? (
              <>
                <h3>Estimativa de custos (só gestão)</h3>
                <p>
                  Salário padrão:{" "}
                  {costs.defaultMonthlySalary
                    ? `R$ ${costs.defaultMonthlySalary.toLocaleString("pt-BR")}`
                    : "não informado"}
                  . {Object.keys(costs.salaries ?? {}).length} salário(s)
                  individual(is). Divisor {costs.monthlyDivisor}h; adicionais{" "}
                  {costs.overtimePercent}% e {costs.sundayHolidayPercent}% em
                  domingo/feriado.
                </p>
                <p>
                  Limite diário:{" "}
                  {dailyLimit ? `${dailyLimit}h líquidas` : "não definido"}.
                  Nada disso entra no relatório da equipe.
                </p>
              </>
            ) : (
              <>
                <h3>{settings.companyName}</h3>
                <p>{team.map((e) => names[e.id]).join(" · ")}</p>
                {teamChanged && (
                  <p>
                    {team.length} pessoas · novo ciclo em {fmt(teamDate)}.
                    Publicações e equipe anterior preservadas no histórico.
                  </p>
                )}
                <p>
                  Máximo semanal padrão:{" "}
                  {settings.contractWeeklyHours
                    ? `${settings.contractWeeklyHours}h`
                    : "não definido"}
                  . Limites individuais prevalecem.
                </p>
                {team
                  .filter((person) => limits[person.id] !== undefined)
                  .map((person) => (
                    <p key={person.id}>
                      {names[person.id]}: {limits[person.id]}h por semana.
                    </p>
                  ))}
                <p>
                  Relatório com{" "}
                  {settings.nameStyle === "full"
                    ? "nomes completos"
                    : "primeiros nomes"}
                  .
                </p>
              </>
            )}
            <p>
              {data.publications.length} publicação(ões) anterior(es)
              preservada(s).
            </p>
          </div>
          {tab === "rules" && (
            <Issues
              issues={(previewWeek?.issues ?? []).filter(
                (issue) =>
                  issue.code === "contract_hours" ||
                  issue.code === "rest_interval",
              )}
            />
          )}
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
