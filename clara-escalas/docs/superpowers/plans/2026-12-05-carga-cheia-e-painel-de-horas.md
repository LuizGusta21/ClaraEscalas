# Carga cheia e painel de horas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a folga (em vez de somar) no fim de semana revezado e mostrar horas escaladas × contratadas por semana e mês na tela inicial.

**Architecture:** `RestPlan.turnSlots` (opcional) guarda a máscara de cada posição na semana da vez; `planRestMask` a usa, então escala, domingo e cobertura herdam a mudança. O campo é calculado por uma única função e recalculado por todo código que remonta um plano. O painel é um módulo de domínio puro sobre `getWeek` mais dois componentes na tela Semana.

**Tech Stack:** React 19, TypeScript 5.9, Vite 7, Zod 4, Dexie 4, Vitest 4, Playwright. Sem dependência nova.

**Spec:** [../specs/2026-12-05-carga-cheia-e-painel-de-horas-design.md](../specs/2026-12-05-carga-cheia-e-painel-de-horas-design.md)

## Global Constraints

- Ler `AGENTS.md` e `CONTEXTO_PROJETO.md` antes; invariantes 1, 3, 8, 15, 17, 24, 29, 32 e 33 valem em toda tarefa.
- Troca só quando a maior sequência fica em **6 dias ou menos**.
- Base sem `turnSlots` produz resultado idêntico ao atual, inclusive fingerprints. Esquema continua 2; IndexedDB continua 3.
- Preservar CRLF/LF de cada arquivo. Não rodar Prettier em arquivo CRLF.
- Textos em português do Brasil; contraste AA nos dois temas; cores de `styles/identity.css` (vermelho só domingo/feriado).
- Painel de horas é gerencial: fora do relatório da equipe, de snapshots e de dados de colaborador.
- Comandos rodam em `clara-escalas/`. Branch de trabalho: `feat/carga-cheia-painel-horas`.

## Review Focus

1. Indisponibilidade registrada **depois** da regra, no dia devolvido: a pessoa fica fora nesse dia e as horas caem; nunca é escalada (teste na Tarefa 2).
2. Mudança no tamanho da equipe com a opção ligada: continua ligada e `turnSlots` é recalculado (Tarefa 2).
3. Virada de vigência (regra antiga → nova) que emende mais de 6 dias: o alerta da escala aparece (Tarefa 2).
4. Semana publicada antes da vigência: snapshot e fingerprint intactos (Tarefa 2).
5. Backup com `turnSlots` adulterado (tamanho errado, folga sumida): importação recusada sem substituir a base (Tarefa 1).

---

### Task 1: Núcleo da troca de folga

**Files:**
- Modify: `src/domain/types.ts` (`RestPlan`), `src/domain/restPlan.ts`, `src/data/schema.ts` (`restPlanSchema`)
- Test: `src/tests/keep-load.test.ts` (novo)

**Interfaces:**
- Produces:
  - `RestPlan.turnSlots?: number[]`
  - `interface RestAvoid { unavailableDays: readonly number[]; preferredOffDays: readonly number[] }`
  - `withKeptLoad(plan: RestPlan, avoid?: readonly (RestAvoid | undefined)[]): RestPlan` (índice = posição; plano não híbrido volta sem `turnSlots`)
  - `keptLoadReport(plan: RestPlan, avoid?: readonly (RestAvoid | undefined)[]): { position: number; swapped: boolean; gainedDays: number[]; reason?: "run" | "unavailable" }[]`
  - `weekdayGains(plan: RestPlan, weekIndex: number): number[]` (7 posições: pessoas a mais por dia nessa semana, em relação à folga extra)
  - `RestPlanDraft.keepLoad?: boolean`; `buildRestPlan(draft, count, minimums?, agreed?, priority?, avoid?)`

- [ ] **Step 1: Escrever os testes**

```ts
const week = [0, 1, 2, 3, 4, 5, 6];
const plan = (slots: number[][], extra: Partial<RestPlan> = {}): RestPlan => ({
  openDays: week, workDays: 5, rhythm: "hybrid", everyWeeks: 3,
  weekendDays: [6], slots: slots.map(maskOf), ...extra,
});
const ana = () => plan([[0, 3], [1, 4]]);

it("troca a folga de quinta pelo domingo e mantém segunda", () => {
  const kept = withKeptLoad(ana());
  expect(kept.turnSlots![0]).toBe(maskOf([0, 6]));
  expect(planRestMask(kept, 0, 0)).toBe(maskOf([0, 6]));
  expect(planRestMask(kept, 0, 1)).toBe(maskOf([0, 3]));
  expect(planLongestRun(kept)).toBeLessThanOrEqual(6);
});
it("não devolve dia de indisponibilidade", () => {
  const kept = withKeptLoad(ana(), [{ unavailableDays: [3], preferredOffDays: [] }]);
  expect(kept.turnSlots![0]).toBe(maskOf([3, 6]));
});
it("evita dia de preferência quando há outra troca que cabe", () => {
  const kept = withKeptLoad(ana(), [{ unavailableDays: [], preferredOffDays: [3] }]);
  expect(kept.turnSlots![0]).toBe(maskOf([3, 6]));
});
it("mantém a folga extra quando só sobra dia indisponível", () => {
  const avoid = [{ unavailableDays: [0, 3], preferredOffDays: [] }];
  expect(withKeptLoad(ana(), avoid).turnSlots![0]).toBe(maskOf([0, 3, 6]));
  expect(keptLoadReport(ana(), avoid)[0]).toMatchObject({ swapped: false, reason: "unavailable" });
});
```

E ainda, para todas as combinações de folga fixa em dia útil e `everyWeeks` 2, 3, 4, empresa aberta 7 dias:
- 5×2 `[6]`: todas as posições trocam e `planLongestRun <= 6`;
- 4×3 `[6]` e `[5, 6]`: todas trocam;
- 5×2 `[5, 6]` e 6×1 `[6]`: nenhuma troca, `reason: "run"`, `planRestMask` igual ao plano sem `turnSlots`;
- empresa aberta 6 dias (fechada segunda), 5×2 `[6]`: a máscara da vez sempre inclui a segunda;
- `withKeptLoad` chamado duas vezes devolve o mesmo objeto em valor;
- plano `fixed` e `rotating` voltam sem `turnSlots`;
- `weekdayGains(withKeptLoad(ana()), 0)[3] === 1`, e zeros quando não há `turnSlots`;
- `validateRestPlan` lança para: `turnSlots` com tamanho diferente de `slots`; máscara sem o fim de semana; sem dia fechado; com folga fora de `slot | fim de semana`; com menos folgas que `slot`; em plano não híbrido;
- `validateData` aceita base com `turnSlots` válido (ida e volta por JSON) e lança com os adulterados.

- [ ] **Step 2:** `npx vitest run src/tests/keep-load.test.ts` — Expected: FAIL (`withKeptLoad` não existe).

- [ ] **Step 3: Implementar.** Para cada posição: combinações de `weekendDays.length` folgas de dia útil a devolver; máscara candidata = `(slot & ~devolvidas) | fimDeSemana`; sequência medida no ciclo `[vez, normal × (everyWeeks − 1)]` repetido. Filtrar `<= 6`; filtrar quem devolve dia indisponível; ordenar por (qtde de dias preferidos devolvidos, maior sequência, máscara com folga mais cedo). Sem candidata: `slot | fimDeSemana`; `reason` é `"run"` se nenhuma passou no primeiro filtro, senão `"unavailable"`. `planRestMask` usa `turnSlots?.[posição]` na vez. `validateRestPlan` preserva o campo no retorno. `buildRestPlan` aplica `withKeptLoad` quando `draft.keepLoad`.

- [ ] **Step 4:** `npx vitest run` — Expected: PASS, inclusive os 447 testes anteriores.

- [ ] **Step 5:** `git add src/domain/types.ts src/domain/restPlan.ts src/data/schema.ts src/tests/keep-load.test.ts && git commit -m "feat: swap weekday rest on hybrid weekend turn"`

### Task 2: Cadastro, regras e equipe montam o campo

**Files:**
- Modify: `src/domain/profileInsights.ts`, `src/domain/setup.ts`, `src/features/rules/rulesDraft.ts`, `src/domain/mutations.ts` (`changeTeam`, trecho que redistribui `restPlan`), `src/components/restChoice.ts`
- Test: `src/tests/keep-load.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `restAvoidAt(data: AppData, monday: string, positions: Record<string, number>): (RestAvoid | undefined)[]` em `profileInsights.ts` (mesma escolha de versão de `unavailableAt`, incluindo `preferredOffDays`)
  - `SetupRestInput.keepLoad?: boolean`
  - `RestChoice.keepLoad: boolean`; `DEFAULT_REST_CHOICE.keepLoad === true`
  - `RulesDraft.rest.keepLoad`; `draftFromVersion` devolve `Boolean(plan.turnSlots)`
  - `planForDraft(draft, positions, avoid?)`

- [ ] **Step 1: Testes**

```ts
it("5 pessoas, 5×2, domingo a cada 3 semanas: 40 h em todas as semanas", () => {
  const data = team("5X2", 5, { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6], workDays: 5, keepLoad: true });
  for (let w = 0; w < 6; w++)
    expect(Object.values(getWeek(data, addDays(start, w * 7)).minutes)).toEqual(Array(5).fill(2400));
});
```

(`team` e `start` como em `rest-plan.test.ts`.) E:
- mesma equipe sem `keepLoad`: semana `start` tem exatamente 2 pessoas com 1920 min;
- `sundayRun` (`planSundayRun`) igual com e sem a opção;
- `changeTeam` para 6 pessoas: `restPlan.turnSlots.length === 6`;
- indisponibilidade com vigência posterior no dia devolvido: a pessoa não está em `working` nesse dia e fica com 1920 min;
- ativar por `changeModel` numa data futura: semana publicada anterior mantém `fingerprint` e snapshot;
- virada de vigência montada para emendar 7 ou mais dias: `getWeek` da primeira semana nova traz o alerta de dias consecutivos;
- `draftFromVersion` + `ruleChangeFor` sem mudanças preserva `turnSlots`; ligar só `keepLoad` gera mudança de regra (`sameRestChoice` considera o campo no híbrido).

- [ ] **Step 2:** `npx vitest run src/tests/keep-load.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implementar.** `setupRestPlan` passa `keepLoad` nos dois caminhos (com e sem `input.rest.slots`). `planForDraft` recebe `avoid` calculado na segunda-feira de vigência. `changeTeam` nunca copia `turnSlots` antigo: recalcula com `withKeptLoad` e as posições novas quando o plano anterior tinha o campo.

- [ ] **Step 4:** `npx vitest run` — Expected: PASS.

- [ ] **Step 5:** `git commit -am "feat: build keep-load plans in setup, rules and team changes"`

### Task 3: Conselho, capacidade e sugestões contam o dia devolvido

**Files:**
- Modify: `src/domain/coverageAdvisor.ts` (`CoverageRestRule`, `ruleDraft`, `bestWeeks`, `moreDaysStrategy` e demais usos de `turnFor`), `src/domain/coveragePlan.ts` (`restRule`), `src/domain/capacity.ts`, `src/domain/profileFit.ts` (rebalanceamento e `planWithNewPerson`)
- Test: `src/tests/keep-load.test.ts`, `src/tests/coverage.test.ts`, `src/tests/validation.test.ts`

**Interfaces:**
- Consumes: `withKeptLoad`, `weekdayGains`, `restAvoidAt`.
- Produces: `CoverageRestRule.keepLoad?: boolean`

- [ ] **Step 1: Testes**
- com a opção ligada, aplicar cada estratégia de cobertura pela ação real (mesmo molde do invariante 29 em `coverage.test.ts`): o `covers` prometido bate com `getWeek` em todas as semanas do ciclo;
- varredura cartão × conselho (molde de `validation.test.ts`) repetida com `keepLoad`: nunca discordam;
- `moreDaysStrategy` e hora extra: minutos da semana da vez iguais aos de `getWeek` depois de aplicar;
- sugestão de folgas e contratação simulada: plano resultante passa em `validateRestPlan` e mantém `turnSlots`.

- [ ] **Step 2:** `npx vitest run src/tests/keep-load.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implementar.** `coveragePlan` envia `keepLoad: Boolean(rulePlan.turnSlots)`. Onde a conta supõe "folga fixa + fim de semana", montar o plano hipotético e usar a máscara da vez (`planRestMask` / `weekdayGains`) por semana, inclusive nas horas por pessoa. Todo lugar em `profileFit` que altera `slots` chama `withKeptLoad` de novo antes de validar. Com a opção desligada, nenhum número muda.

- [ ] **Step 4:** `npx vitest run` — Expected: PASS.

- [ ] **Step 5:** `git commit -am "feat: coverage advice and suggestions honor keep-load"`

### Task 4: Chave, prévia e aviso

**Files:**
- Modify: `src/components/RestPlanEditor.tsx`, `src/features/rules/RulesEditor.tsx`, `src/features/onboarding/OnboardingWizard.tsx`, `src/features/WeekView.tsx`
- Create: `src/features/rules/KeepLoadPreview.tsx`, `src/features/KeepLoadNotice.tsx`
- Test: `e2e/keep-load.spec.ts` (novo)

**Interfaces:**
- Consumes: `keptLoadReport`, `RestChoice.keepLoad`.

- [ ] **Step 1: E2E** em 1440×900 e 360×800:
- cadastro 5×2 híbrido: chave **Manter carga cheia** marcada;
- base existente híbrida (fixture em `e2e/fixtures.ts`): aviso "N pessoas ficam com um dia a menos em algumas semanas" → **Ver como ficaria** → prévia → escolher segunda → confirmar; semana anterior inalterada;
- 6×1 híbrido: texto "passaria de 6 dias seguidos";
- dispensar o aviso e recarregar: continua oculto.

- [ ] **Step 2:** `npx playwright test e2e/keep-load.spec.ts` — Expected: FAIL.

- [ ] **Step 3: Implementar.** Chave só no ritmo híbrido, com o texto "Na semana do fim de semana livre, a pessoa troca uma folga em vez de ganhar mais uma." Prévia por pessoa: dia que passa a trabalhar, horas antes → depois, cobertura por dia; para quem não troca: nome, horas que faltam, "passaria de 6 dias seguidos" ou "só sobraria um dia em que a pessoa não pode"; no 5×2 com fim de semana inteiro, sugerir "revezar só o domingo". Aviso dispensável guardado no navegador, como os primeiros passos.

- [ ] **Step 4:** `npm run lint && npx playwright test e2e/keep-load.spec.ts` — Expected: PASS.

- [ ] **Step 5:** `git add -A src e2e && git commit -m "feat: keep-load toggle, preview and notice"`

### Task 5: Contas do painel de horas

**Files:**
- Create: `src/domain/hoursPanel.ts`
- Test: `src/tests/hours-panel.test.ts`

**Interfaces:**
- Produces:

```ts
export type ShortReason = "extra-rest" | "absence" | "holiday" | "short-shift";
export interface PersonHours {
  id: string; name: string; minutes: number; limitMinutes: number | null;
  unusedMinutes: number; excessMinutes: number; reasons: ShortReason[];
}
export interface HoursSummary {
  scheduledMinutes: number;        // todas as pessoas
  comparableMinutes: number;       // só quem tem carga
  contractedMinutes: number | null; // null: ninguém tem carga
  unusedMinutes: number; excessMinutes: number;
  withoutLimit: number; people: PersonHours[];
}
export function weekHoursSummary(week: Week): HoursSummary;
export function monthMondays(month: string): string[]; // "2026-12"
export interface MonthHours {
  weeks: { monday: string; projection: boolean; summary: HoursSummary }[];
  total: HoursSummary; // sem as semanas de projeção
}
export function monthHoursSummary(data: AppData, month: string): MonthHours;
```

- [ ] **Step 1: Testes**
- `monthMondays("2026-12")` → `["2026-12-07","2026-12-14","2026-12-21","2026-12-28"]`;
- equipe de 5 × 40 h, híbrida sem a opção: semana com 2 pessoas de folga extra → `scheduledMinutes 11040`, `contractedMinutes 12000`, `unusedMinutes 960`, motivo `extra-rest`;
- falta e feriado fechado: máximo não diminui; motivos `absence` e `holiday`;
- 5 dias de 7h20: motivo `short-shift`;
- uma pessoa acima e outra abaixo: `excess` e `unused` não se compensam;
- uma pessoa sem carga: fora de `contracted`, `comparable` e `unused`; `withoutLimit 1`; ninguém com carga → `contractedMinutes null`;
- mês com entrada de pessoa no meio: ausente das semanas anteriores e fora do máximo delas;
- semana anterior ao início: `projection true`, fora de `total`;
- semana publicada: mesmos minutos de `getWeek`.

- [ ] **Step 2:** `npx vitest run src/tests/hours-panel.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implementar.** Carga de `week.weeklyLimits`; semanas por `getWeek(data, monday, index)` com um único `engineIndex(data)`.

- [ ] **Step 4:** `npx vitest run` — Expected: PASS.

- [ ] **Step 5:** `git add src/domain/hoursPanel.ts src/tests/hours-panel.test.ts && git commit -m "feat: weekly and monthly contracted hours summary"`

### Task 6: Painel Semana / Mês na tela inicial

**Files:**
- Create: `src/features/hours/HoursPanel.tsx`, `src/features/hours/MonthTable.tsx`, `src/features/hours/hours.css`
- Modify: `src/features/WeekView.tsx`
- Test: `e2e/hours-panel.spec.ts`

**Interfaces:**
- Consumes: Task 5.

- [ ] **Step 1: E2E** nos três níveis de uso: alternar **Semana** / **Mês**; barra "Horas escaladas Xh de Yh contratadas"; "sem uso" com nomes; no mês, tocar numa semana volta à visão Semana nela; setas trocam o mês; em 360 px a página não rola na horizontal e o nome fica fixo na tabela; relatório da equipe não contém "contratadas"; contraste AA nos dois temas.

- [ ] **Step 2:** `npx playwright test e2e/hours-panel.spec.ts` — Expected: FAIL.

- [ ] **Step 3: Implementar.** Barra no topo da tela Semana; modo Mês troca o quadro pela tabela pessoa × semana com total; "—" para quem não está na equipe; marca "projeção" antes do início; "N pessoas sem carga semanal" com atalho para Equipe; sem ninguém com carga, só as escaladas. Mês calculado apenas quando aberto. Bloco "Horas de cada pessoa" permanece.

- [ ] **Step 4:** `npm run lint && npm run test:e2e` — Expected: PASS.

- [ ] **Step 5:** `git add -A src e2e && git commit -m "feat: week and month hours panel on home screen"`

### Task 7: Verificação final e documentos

**Files:**
- Modify: `README.md`, `VALIDACAO.md`, `CONTEXTO_PROJETO.md` (seções 4, 5, 7, 9, 10, 12, 13), `package.json` (versão 2.7.0) e o rótulo de versão da interface

- [ ] **Step 1:** `npm run lint && npm run test && npm run build` — Expected: tudo PASS; incluir `performance.test.ts` (O01–O03).
- [ ] **Step 2:** E2E em produção: `$env:CLARA_E2E_PREVIEW='1'; $env:CLARA_E2E_PORT='4180'; npm run test:e2e` — Expected: PASS.
- [ ] **Step 3:** Invariante 20: os scripts de equivalência de `artifacts/` não vêm neste pacote. Registrar isso em `VALIDACAO.md` e citar o teste "base sem `turnSlots` idêntica" como evidência substituta.
- [ ] **Step 4:** Atualizar os documentos só com o que foi executado.
- [ ] **Step 5:** `git commit -am "docs: record keep-load and hours panel (2.7.0)" && git push -u origin feat/carga-cheia-painel-horas`
