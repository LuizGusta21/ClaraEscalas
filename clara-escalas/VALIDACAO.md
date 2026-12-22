# Validação do CLARA — planejamento, experiência e regressão

## Auditoria profunda Rodada 2 (30 achados) e suíte E2E completa 2.15 — 22/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npm run lint` (`eslint .`) e `npm run build` (`tsc -b && vite build`) aprovados sem erros nem avisos. PWA com 94 entradas (`1.793,01 KiB` de cache); JS de abertura (`index` + `react-vendor` + `data-vendor`): **203,9 KB gzip** |
| Regras, integração e fuzzer | **770 testes aprovados** em **42 arquivos** (25,9 s), incluindo o novo `src/tests/audit-r2-fixes.test.ts` (15 testes cobrindo os 30 achados P0–P2 + fuzzer aleatório de **200 workspaces extremos** verificando interjornada ≥ 11 h, limite semanal, validação de esquema, publicação, revisão e backup) |
| Referência de ouro do motor | `engine-equivalence.test.ts` **10/10** aprovados sem alterações na referência |
| Navegador (build de produção, porta 4183) | **123/123 cenários aprovados** em 2,0 min, sem falhas, sem testes ignorados nem repetições — incluindo os 5 offline de PWA, a correção do PDF A4 em página única (`E06`) e todos os 14 specs E2E legados modernizados para o fluxo 2.15 |

### Principais validações novas desta rodada

- **Interjornada ≥ 11 h garantida no compositor (`composer.ts`):** cenários com `repeat > 1`, sábado curto (`commonDay`) e virada `Dom→Seg` deixam de gerar colisões de turno; validado em testes dedicados e nos 200 workspaces aleatórios.
- **Limites versionados (`ModelVersion.contractWeeklyHours` + `weeklyLimitFor`):** adaptação à EC 141 (42 h / 40 h) e alterações futuras em `Montar escala` ou `updateSettings` preservam semanas anteriores sem gerar hora extra retroativa falsa; mudança de 42 h → 40 h em Dez/2027 deixou de ser tratada como no-op.
- **Cobertura por turno (`turn_coverage`):** promovido a erro bloqueante de publicação até autorização explícita; assinatura de autorização passou a incluir eventos `shift` e `day.turns` quando aplicável.
- **Pausas CLT art. 71 no dimensionamento (`staffing.ts`):** padrão contínuo 24 h passou a priorizar pausas dentro de `[1 h, 6 h]` antes e depois do descanso (5 pessoas ótimas, 100% conformes).
- **PDF A4 em 1 página (`report.css`):** `E06` revalidado no Chrome headless sem relaxar a asserção original (relatório semanal de 6 e 7 dias em 1 página A4).
- **Higiene de IndexedDB (`db.ts`):** poda automática mantendo os 10 últimos `recoveryBackups` e removendo PNGs órfãos sem perder relatórios referenciados por backups retidos.

### O que ficou sem comprovação nesta entrega

- `npm audit`, teste em aparelho físico, leitor de tela e Safari.

## Auditoria profunda e correção integral (35 achados) 2.15 — 22/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npm run lint` (`eslint .`) e `npm run build` (`tsc -b && vite build`) aprovados sem erros nem avisos |
| Regras, integração e fuzzer | **755 testes aprovados** em **41 arquivos** (24,5 s), incluindo o novo `src/tests/audit-215-fixes.test.ts` (22 testes cobrindo P0–P3 + fuzzer determinístico de 60 cenários variados) |
| Referência de ouro do motor | `engine-equivalence.test.ts` **10/10**. 8/9 bases idênticas à 2.14; apenas a base `heavy` passou a emitir o alerta `consecutive_days` na semana seguinte em sequências de 8+ dias consecutivos (correção P1-2), com `src/tests/fixtures/engine-2.11-golden.json` regravado intencionalmente |
| Navegador (build de produção, porta 4182) | **14/14 cenários aprovados** sem repetições: `e2e/v215.spec.ts`, `e2e/law.spec.ts` (L01–L03), `e2e/simplify.spec.ts` (R01–R04, claro/escuro AA, 1440/390 px) e `e2e/organization.spec.ts` (O01–O04, 360 px) |

### O que ficou sem comprovação nesta entrega

- Demais specs E2E legados fora do bloco acima (`onboarding`, `guided-signup`, `coverage`, `evolution`, `experience`, `keep-load`, `patterns`, `sundays`, `team-theme`, `validation`), `npm audit`, teste em aparelho físico e Safari.

## Escala a partir da necessidade do dia e fluxo unificado 2.15 — 21/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npx eslint src`, `npx tsc --noEmit -p tsconfig.app.json` e `npm run build` aprovados sem erros nem avisos |
| Regras e integração | **723 testes aprovados** (39 arquivos anteriores com 706 testes + novo `src/tests/v215.test.ts` com 17 testes) |
| Navegador (Chrome, dev) | Specs principais reexecutados e validados: `law`, `organization`, `planning`, `simplify`, `staffing`, `suggestions`, `teams` e novo `v215.spec.ts` (pendências fora desse conjunto registradas abaixo) |
| Limpeza de código morto | Removidos 8 componentes legados sem uso (`RulesEditor`, `RotationOptions`, `KeepLoadPreview`, `KeepLoadNotice`, `DayScheduleEditor`, `PatternFields`, `RestPlanEditor`, `WeeklyHoursFields`) e seletores CSS obsoletos |
| Build | PWA gerada com 94 entradas (1.733,76 KiB de cache). JS de abertura (`index` + `react-vendor` + `data-vendor`): **201,6 KB gzip** (2.14: 197,8 KB) |

### O que ficou sem comprovação nesta entrega

- A suíte E2E legada completa (incluindo `onboarding`, `guided-signup`, `coverage`, `evolution`, `experience`, `keep-load`, `patterns`, `sundays`, `team-theme` e `validation`) ainda precisa ser atualizada para o novo cadastro de 6 etapas e reexecutada em `dev` e `preview`.
- Capturas visuais novas de `PlanCapacity`, `.sb-cost` e do relatório de posto em 390 px não foram inspecionadas manualmente após os ajustes finais de CSS.
- Desempenho em celular físico não foi medido.

## Auditoria das contas e organização por tarefa 2.14 — 20/12/2026

| Verificação | Resultado |
| --- | --- |
| Partida | Os 588 testes da 2.13. Os 10 achados da auditoria foram confirmados por teste antes da correção |
| Análise estática e compilação | `npm run lint`, `tsc -b` e `npm run build` aprovados (artifacts/v214-final-lint.log, v214-final-tsc.log, v214-final-build.log) |
| Regras e integração | **625 testes aprovados**, 36 arquivos, em 61,5 s (artifacts/v214-final-unit.log) |
| Navegador, desenvolvimento | **117 aprovados e 5 ignorados por desenho, sem falhas nem repetições**, em 8,8 min: os testes offline exigem o service worker do build de produção (artifacts/v214-final-e2e-dev.log) |
| Navegador, build de produção | **122 cenários aprovados, sem falhas nem repetições**, em 7,4 min (artifacts/v214-final-e2e-preview.log) |
| Referência de ouro do motor | Prova em duas etapas, descrita abaixo. Depois de regravada, engine-equivalence.test.ts passa (10 de 10) |
| Build | PWA com 80 recursos e 1.576,57 KiB de cache (2.13: 84 e 1.557,83 KiB). JavaScript da abertura (index, react-vendor e data-vendor, gzip): 197,8 KB (2.13: 194,9 KB). A tela Modelos de escala deixou de ser um pacote; SettingsView passou a 53,2 KB (17,6 KB gzip) |
| Desempenho | Leitura do ciclo inteiro de 120 semanas: cerca de 80 ms no computador de desenvolvimento (sonda fora do projeto). Não foi medido em celular |
| Capturas | Menu, caminho de volta, regras com os dois rodízios, mensagem do relatório e aviso de salvo, nos temas claro e escuro, em 1440 e 360 px (artifacts/v214/telas e artifacts/v214-*.png), conferidas a olho |

### Prova da referência de ouro

A regra da hora extra mudou, e a impressão de referência (src/tests/fixtures/engine-2.11-golden.json) guarda as horas extras. Antes de regravá-la, a prova foi feita em duas etapas (scripts em artifacts/v214/golden-proof/, com LEIA-ME):
1. **Regra antiga:** com a regra de hora extra da 2.13 de volta, o motor atual reproduz a referência original byte a byte. As semanas e as impressões não mudaram.
2. **Regra final:** comparada com a primeira regra da 2.14 em 9 bases × 16 semanas:
   - as bases são personalizada, fixa de 7 dias, 4×3, pesada, híbrida, rodízio 01, 6×1 noturna, rodízio de 6 e a base de exemplo;
   - minutos e horas extras são iguais em todas as pessoas-semana;
   - o adicional nunca fica maior, e nenhuma pessoa-semana muda de preço;
   - o que mudou foi o dia em que cai a hora acima do limite semanal, em 15 pessoas-semana da 6×1 noturna.

A referência foi regravada depois de cada etapa. As cópias de antes ficam em artifacts/v214/golden-proof/.

### Testes novos

- **src/tests/audit-fixes.test.ts** (30 testes), um grupo por achado da auditoria:
  - o plano de hora extra chama primeiro quem cabe nos 5 dias da EC 141 e só grava a chamada além da lei com o “ciente”; antes da EC 141, nada é marcado;
  - ponto facultativo e data da empresa usam o adicional de dia normal; “Abrimos em todas” e “Fechamos em todas” decidem várias datas sem mexer em semana publicada;
  - o divisor acompanha a jornada só quando é o padrão, também na adaptação à lei;
  - a mesma hora extra custa o mesmo, qualquer que seja a folga; os totais não dependem da ordem dos dias (300 semanas sorteadas); o domingo só leva o adicional na chamada ou pela convenção;
  - a chamada conta como hora extra na lei, e o dia de compensação é jornada normal;
  - a hora extra combinada não gera o alerta de contrato toda semana, e o excesso real continua avisando;
  - rotina e horário fixo começam na próxima segunda;
  - o cabeçalho do CSV diz a base do custo;
  - a folga avulsa recusa cobertura ausente e compensação num dia de ausência;
  - itens menores: almoço pelo horário mais comum, mínimo 0 mantido no rodízio, ciclo inteiro (120 semanas, não 12) e benefícios no custo de contratar.
- **src/tests/reorganize.test.ts** (6 testes):
  - o caso da auditoria (3 pessoas em 5×2, mínimo 2, Ana sem segunda e terça): a folga vai para os dias em que Ana não pode, a mesma equipe cobre sem custo, e a ação salva esse plano;
  - só as folgas necessárias mudam;
  - o arranjo é ótimo: nunca falta mais gente que no melhor arranjo possível, com o mínimo de folgas mudadas;
  - no rodízio, quem não pode trabalhar continua ocupando lugar em todas as semanas (leitura conservadora);
  - cada opção com indisponibilidade, aplicada pela ação real, cumpre o que prometeu.
- **src/tests/version.test.ts** (1 teste): a versão da tela (`APP_VERSION`) é a do package.json.
- **e2e/organization.spec.ts:**
  - **O01:** o menu tem os grupos Escala, Análise e Configurar, sem “Modelos de escala”. O endereço `#modelos` abre Horários e regras, com as mudanças agendadas e os dois rodízios.
  - **O02:** de Planejar equipe, “Informar salário…” abre Custos com “Voltar para o planejamento”. Depois de salvar, o aviso também volta, e o salário fica gravado. Pelo menu, a barra não aparece e a página abre na primeira aba, também depois de `#modelos`.
  - **O03:** mensagem e nomes são editados no Relatório da equipe e aparecem na folha e na base. Os campos antigos saíram de Equipe e preferências.
  - **O04:** regra com os rodízios abertos, barra de volta e mensagem, sem rolagem lateral em 360 px.

### Testes ajustados

- **src/tests/engine-equivalence.test.ts:** referência regravada depois da prova acima.
- **src/tests/staffing.test.ts:** o teste de 72 combinações passou a ter 120 s de limite. Sozinho, leva cerca de 8 s, mas passou de 30 s com a suíte inteira em paralelo. O código dele não mudou.
- **e2e/app.spec.ts E11 e E12:** sem a tela Modelos de escala. O E12 simula o rodízio em Equipe e preferências › Horários e regras › Comparar os dois rodízios.
- **e2e/experience.spec.ts X01:** o menu de relatórios virou parte do menu principal.
- **e2e/patterns.spec.ts**, migração para 4×3: entra por `#modelos`, confere o endereço novo e a aba, e escolhe a jornada em Horários e regras. A semana da prévia agora aparece no diálogo de revisão.

### Ocorrências da rodada

1. **Referência de ouro diferente:** a primeira rodada falhou na equivalência do motor. A causa era a hora extra guardada na referência, não as semanas. A prova acima veio antes de regravar.
2. **Vitest pelo Git Bash:** “failed to find the runner”, porque a pasta abre como “c:” minúsculo. Pelo PowerShell, com C maiúsculo, passou.
3. **Pacote da abertura:** `ruleDraft` puxava o conselho inteiro para o primeiro download. A função passou para restPlan.ts, e o conselho a reexporta.
4. **360 px:** os filtros novos de Feriados criaram rolagem lateral (E11 e R01). Passaram a quebrar linha.
5. **L01:** uma falha isolada durante uma edição, causada pela recarga automática do servidor de desenvolvimento. Repetido sem edição, passou.
6. **O03:** a primeira versão do teste procurava o rótulo “Nomes” exato. O rótulo da Clara envolve a lista inteira, com as opções, então o teste passou a procurar dentro do painel. O produto não mudou.
7. **Lint:** 24 erros nas cópias dos scripts de prova guardadas em artifacts/v214/golden-proof/, porque o lint lê artifacts/. Elas viraram .txt.
8. **Conferência visual:** os dois painéis que abrem (rodízios e mensagem) não mostravam a seta, e o ícone do rodízio 02 sumia no tema escuro. Os dois foram corrigidos em v214.css e conferidos de novo nas capturas.
9. **Primeira rodada completa depois da reorganização (desenvolvimento):** 116 aprovados, 5 ignorados por desenho e 1 falha.
   - A falha foi no teste da equipe de 30 pessoas (team-theme). Ele passa por `#modelos` e depois abre `#equipe` esperando “Equipe e unidade”, mas a página abria em Horários e regras.
   - A causa era antiga: a aba escolhida por um link ficava guardada depois de sair da página. Com “Informar salário”, a visita seguinte pelo menu já abria em Custos.
   - Agora, sair da página ou entrar pelo menu volta à primeira aba. O02 passou a conferir os dois caminhos, e o teste da equipe de 30 pessoas passou sem mudança.

### Limites mantidos

- Leituras jurídicas a confirmar com o contador:
  - Súmula 146, com o domingo como dia normal da escala usando o adicional de dia normal;
  - ponto facultativo não é feriado;
  - a hora acima do limite semanal fica no dia de folga trabalhado.
- Sem `npm audit`, teste com pessoas reais, celular físico ou Safari. A revisão foi individual, sem revisor independente.
- CSS órfão das telas apagadas (`.weekly-model-*`, `.current-rhythm`).
- A barra de volta não sobrevive a uma recarga da página.

## Almoço da equipe, equipes claras e sugestões acionáveis 2.13 — 20/12/2026

| Verificação | Resultado |
| --- | --- |
| Linha de base, antes de mudar o código | 561 testes aprovados (artifacts/v213-baseline-unit.log); capturas em artifacts/v213/antes |
| Análise estática e compilação | `npm run lint`, `tsc -b` e `npm run build` aprovados (artifacts/v213-final-lint.log, v213-final-tsc.log, v213-build.log) |
| Regras e integração | **588 testes aprovados**, 33 arquivos (artifacts/v213-final-unit.log) |
| Navegador, build de produção | **118 cenários aprovados, sem falhas nem repetições** (artifacts/v213-final-e2e-preview.log) |
| Navegador, desenvolvimento | 113 aprovados e 5 ignorados por desenho, sem falhas: os testes offline exigem o service worker do build de produção, onde passaram (artifacts/v213-final-e2e-dev.log) |
| Build | PWA com 84 recursos e 1.557,83 KiB de cache (2.12: 80 e 1.535,47 KiB). JavaScript da abertura (index, react-vendor e data-vendor, gzip): 194,9 KB (2.12: 195,3 KB) |
| Desempenho | Recomendações, base de 30 pessoas com 52 semanas (Vitest, 7 execuções): 8,0 ms de mediana, de 6,1 a 11,4 ms, com o índice do motor. Pessoas da tela de almoço: 0,5 ms. Não foi medido em celular. |

### Testes novos

- **src/tests/breaks.test.ts** (13 testes):
  - inícios de 15 em 15 min que cabem;
  - almoço proposto no meio do turno;
  - aviso da CLT, art. 71;
  - dias em que o almoço não cabe (sábado curto);
  - salvar só quem mudou, com um registro de histórico e um arquivo que passa na validação;
  - salvar de novo sem mudança não grava;
  - a hora extra combinada é mantida, e “sem horário fixo” volta ao intervalo do dia;
  - semanas anteriores não mudam;
  - recusa de data que não é segunda;
  - todos almoçando juntos ficam abaixo do mínimo, e o escalonamento da Clara resolve;
  - com a equipe do dia igual ao mínimo, uma pessoa por vez é inevitável, não erro;
  - dia curto por outro motivo não é culpa do almoço.
- **src/tests/recommendations.test.ts** (12 testes):
  - lista determinística, sem alterar os dados;
  - ordem fixa, com os itens grátis antes dos Premium;
  - falta de gente com o dia mais próximo e a ação no dia; dias passados não entram;
  - jornada acima da lei com nomes e horas;
  - descanso entre jornadas;
  - domingos seguidos antes de passar da regra;
  - almoços juntos viram “Escalonar almoços”; depois do escalonamento, o item some;
  - semana enviada sai da lista;
  - hora extra como Premium, com valor em reais ou pedindo o salário;
  - nenhum valor em dinheiro no texto da equipe.
- **src/tests/coverage.test.ts** (+2):
  - com a cobrança ligada, só o Premium libera a Análise avançada, e o Essencial mantém a escala;
  - a ajuda de especialista fica desligada por padrão e só aceita https ou mailto.
- **e2e/simplify.spec.ts:**
  - **R01** (1440 e 390): da sugestão “Escalonar almoços” à tela Almoço e descanso, já visível; escalonar, salvar e conferir a base gravada (vigência, duração, horários diferentes, histórico); a sugestão some; sem rolagem lateral.
  - **R02:** Sugestões com itens gratuitos concretos, a camada Premium identificada, o quadro antigo removido e os botões que levam à Equipe e ao relatório.
  - **R03:** a semana sem os 4 blocos e com o cartão de horas depois dos dias; o seletor de equipes explica quando criar outra.
  - **R04** (claro e escuro): contraste AA (4,5:1 ou mais) na lista de Sugestões, no cabeçalho Premium e na tela de almoço.

### Testes ajustados

- **e2e/schedules.spec.ts J01:** reescrito para o fluxo novo. Horário próprio pelo botão **Horário** na lista de Equipe, gravado como jornada própria, e filtro **Turno** no cartão de horas (28h45 de 40h).
- **e2e/law.spec.ts L02:** o botão “Ajustar horário de Ana” fica na região “Pessoas da equipe”.
- **e2e/coverage.spec.ts** (3 pontos) e **e2e/evolution.spec.ts:**
  - `.week-verdict` no lugar de `.week-status` (coverage e V03);
  - V05 confere a frase única em vez dos 4 blocos;
  - V04 confere a publicação na faixa “A versão 1 está protegida”.
- **e2e/redesign.spec.ts D01:** a frase nova da semana.
- **e2e/hours-panel.spec.ts H02:** a semana continua visível no modo Mês.
- **e2e/experience.spec.ts X02:** a dica de gestão fica em Sugestões e não aparece mais na semana.
- **e2e/teams.spec.ts:** o botão “Criar outra equipe”.
- **e2e/patterns.spec.ts** (semana personalizada) e **e2e/upgrade.spec.ts E22:** desde o ajuste de 19/12, a Análise gerencial abre em Semana. Os testes conferem a semana (24h e 191h) e escolhem o ciclo para conferir 48h e 955h. Eram falhas **anteriores à 2.13**: a rodada completa não tinha sido repetida depois daquele ajuste, e o E22 só roda no build de produção.

### Ocorrências da rodada

1. **Almoço sem solução:** o primeiro teste de escalonamento falhou. Na base de exemplo, a equipe de cada dia é o próprio mínimo, e qualquer almoço deixa 1 pessoa a menos. A tela mandava escalonar algo que não tem solução.
   - O cálculo passou a separar o evitável do inevitável.
   - A primeira versão dessa separação escondia um caso real: todos almoçando juntos num dia sem sobra, sem ninguém na loja. Esse caso entrou nos testes e aparece como problema.
2. **Recomendações:** a primeira versão pedia para enviar a semana no domingo, último dia dela, separava “esta semana” e “próxima semana” e listava 7 feriados no título. Ajustes:
   - a semana atual só até sexta, e a próxima a partir de quinta;
   - um item só para o envio;
   - título curto, com os nomes no detalhe.
3. **Lint:** o React Compiler não conseguia preservar a memoização do mapa do dia no planejador. Virou cálculo direto, que é barato.
4. **Primeira rodada completa em desenvolvimento:** 108 aprovados, 3 falhas e 5 ignorados por desenho.
   - A semana personalizada foi a falha anterior à 2.13 (item acima).
   - Dois testes de equipe e tema procuravam “Rodízio de N semanas”, que só existia no rodapé removido. A duração do rodízio voltou para a linha do rodízio (“Rodízio de 6 semanas: a folga muda toda semana”), sem recriar o bloco.
5. **Primeira rodada completa em produção:** 115 aprovados e 1 falha, o E22, anterior à 2.13. Corrigido o teste, a rodada final no mesmo build passou inteira.
6. **Formatação:** o Prettier reformatou src/features/WeekView.tsx, um arquivo LF que já estava fora do padrão no último commit. Só a formatação mudou.

### Limites mantidos

- Sem teste com pessoas reais, celular físico ou Safari.
- O resumo do pacote Premium e o cartão de ajuda de especialista não aparecem nesta fase. Só a lógica deles foi testada.
- A conferência visual das capturas (artifacts/v213/depois: Semana, Sugestões, Equipe e Relatório, modos Essencial e Completo, 1440 e 390 px) foi feita a olho. Contraste e rolagem lateral têm testes automáticos.
- Na tela estreita, o rótulo “Presentes” do gráfico do dia aparece cortado (“Presen…”), como já acontecia no diálogo da 2.12.

## Nova jornada, horário de cada pessoa e dia hora a hora 2.12 — 19/12/2026

| Verificação | Resultado |
| --- | --- |
| Linha de base, antes de mudar o código | lint aprovado; 518 testes; build com 74 recursos; 109 cenários no build de produção (artifacts/v212-baseline-*.log) |
| Análise estática e compilação | `npm run lint`, `tsc -b` e `npm run build` aprovados |
| Regras e integração | **560 testes aprovados**, 31 arquivos |
| Equivalência do motor | 9 bases com as mesmas semanas, impressões e horas extras da 2.11 (src/tests/engine-equivalence.test.ts, impressões gravadas antes de qualquer mudança) |
| Navegador, build de produção | **112 cenários aprovados, sem falhas nem repetições** |
| Navegador, desenvolvimento | 107 aprovados e 5 ignorados por desenho: os testes offline exigem o service worker do build de produção, onde passaram |
| Build | PWA com 80 recursos e 1.535,47 KiB de cache (2.11: 74 e 1.474,46 KiB). JavaScript da abertura (index, react-vendor e data-vendor, gzip): 195,3 KB (2.11: 192,2 KB) |

### Testes novos

- **src/tests/law-routines.test.ts** (31 testes):
  - datas da EC 141 e frase do cartão;
  - horário de cada pessoa: vigência, encaixe do almoço (também à noite), aplicação sem forçar, recusa em português, resumo, histórico;
  - motor: almoço próprio, hora extra combinada contada como hora extra, rotina por cima da jornada própria, semana publicada que continua válida, salvar configurações sem apagar rotinas, arquivo que recusa rotina de pessoa inexistente;
  - mapa do dia: intervalo sem horário, buraco com todos almoçando e escalonamento às 11 h, 12 h e 13 h, a noite que vem do dia anterior, períodos de Planejar equipe;
  - comparação com almoços descontados e 6º dia que pede confirmação;
  - adaptação: 6×1 → 5×2 com a folga de Ana movida na virada (segunda 11/01, compensada na quarta 13/01) e nenhuma sequência de 7 dias nas duas primeiras semanas; dias de 9 h que viram 8h24; acordo coletivo; escala que já cabe; segunda futura; corte do fim do dia; escolha do começo das folgas.
- **src/tests/engine-equivalence.test.ts** e **fixtures/engine-2.11-golden.json:** impressões do motor 2.11 para 9 bases.
- **e2e/law.spec.ts:**
  - **L01:** padaria em 6×1 com 44 h, modo Essencial. Confere o cartão e a adaptação. Na base gravada: 5×2, limite de 42 h, auditoria, nenhuma sequência de 7 dias e no máximo 5 dias por pessoa nas duas primeiras semanas, e uma folga avulsa para cada linha “Na virada”.
  - **L02:** academia. Confere os turnos prontos, o almoço às 11:00 com 1 h de hora extra, o resumo no painel e o turno gravado com almoço e hora extra.
  - **L03:** mercado. Almoços ao meio-dia viram o buraco “0 de 2”; a sugestão escalona, o dia fica coberto e três horários diferentes são gravados.

### Testes ajustados

- **src/tests/coverage.test.ts:** o caso 5×2 de segunda a sábado foi dividido.
  - Com acordo coletivo, o conselho da 2.11 continua.
  - Sem acordo, não há caminho de 6 dias, as chamadas ficam fora da política e aparece a dica.
  - Antes da EC 141 (novembro de 2026), a mesma equipe recebe o conselho da 2.11.
- **e2e/coverage.spec.ts:**
  - C01 e C02 preenchem 44 h no campo, porque o atalho “44 h” saiu, e conferem o aviso de que passa de 42 h.
  - C02 confere primeiro que, sem acordo, chamar na folga não é a sugestão. Depois marca o acordo em Horários e regras e segue com o plano de hora extra.

### Ocorrências da rodada

1. **Exploração local no navegador** (artifacts/v212/explore.spec.ts, padaria em 6×1 no computador e no celular), sem erro de página ou de console. Achados, ambos corrigidos e cobertos por teste:
   - na virada de 6×1 para 5×2, Ana e Bruno ficavam com 7 ou mais dias seguidos;
   - a tela de adaptação repetia texto.
2. **Primeira rodada completa em desenvolvimento** (109 cenários, antes de e2e/law.spec.ts): 100 aprovados, 4 falhas e 5 offline ignorados.
   - C01 e C02 falharam porque o atalho “44 h” saiu.
   - G01 falhou nas duas larguras: o aviso do 6×1 tinha 12 px, e o formulário exige pelo menos 13 px. Todos os tamanhos novos passaram a 14 px, a regra da 2.10.
   - Corrigido. Na reexecução, coverage, guided-signup e law passaram. L02 falhou uma vez por expectativa errada do teste: “depois da saída” é o padrão e não é gravado.
3. **Primeira rodada completa em produção:** 111 aprovados e 1 falha.
   - Em C02, a caixa do acordo coletivo só mudava depois de terminar de salvar, e o clique parecia não ter efeito.
   - Agora a caixa muda na hora e fica travada até gravar, em Horários e regras e na tela de adaptação.
4. **Segunda rodada em produção:** 112 aprovados, mas no build anterior aos últimos ajustes de texto da tela de adaptação (vírgula e ordem das linhas). Os números da tabela vêm da rodada final, no build final.
5. **Virada sem 7 dias:** a primeira versão só girava a fase do rodízio e deixava Ana com 8 dias. A análise mostrou que o ciclo suave do 5×2 é único: nenhuma fase resolve todos. A solução combina a melhor fase com folga movida na primeira semana.
6. **Textos com data fixa:** frases como “Desde 16/12/2026 … 42 h” ficariam erradas quando o limite virar 40 h. Agora dizem “Pela EC 141/2026”, com o limite da semana. As linhas do tempo completas (42 h e depois 40 h) continuam.
7. **Vitest no PowerShell:** com “c:” minúsculo, carregou módulos duas vezes. Use “C:” maiúsculo.
8. **Desempenho** (base de 30 pessoas com um ano, computador de desenvolvimento, Vitest, mediana):
   - semana: 0,2 ms;
   - leitura da lei: 0,1 ms;
   - adaptação completa: 57 ms (de 54 a 63); nessa base, 7 folgas movidas e ninguém com 7 dias seguidos;
   - mapa do dia: 0,1 ms;
   - almoços escalonados: 1,6 ms.
   - Medição temporária, apagada depois. Não foi medido em celular.

### Limites mantidos

- **Lei:** referências informativas. A notícia do STF não foi verificada (403), e a lei complementar para pequenas empresas segue em aberto.
- **Regras que faltam:** adicional noturno, jornada partida e funções não existem. O mínimo continua por dia.
- **Não testado:** pessoas reais, leitor de tela, aparelho físico e Safari.
- **Revisão** individual (uma IA, sem revisor independente).

## Telas mais simples 2.11 — 10/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npm run lint` e `npm run build` aprovados |
| Regras e integração | 518 testes aprovados |
| Navegador, build de produção | **109 cenários aprovados**, em blocos |

D01 (celular e computador): frase de resumo na Semana, pergunta de Feriados com “Decidir a próxima” abrindo o diálogo, filtro “Próximos 90 dias” ativo, seção recolhida da Análise gerencial abre e fecha, aba “Folgas por semana” e nenhuma rolagem lateral. Testes antigos de Feriados e Agenda atualizados para os novos nomes. Sem teste com pessoas reais, leitor de tela, tema escuro revisado ou aparelho físico.

## Várias equipes e telas legíveis 2.10 — 10/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npm run lint` e `npm run build` aprovados |
| Regras e integração | 518 testes aprovados (inclui isolamento entre equipes e Visão geral) |
| Navegador, build de produção | **107 cenários aprovados**, em blocos |

Validação como dono de padaria: T01 cria o Turno A, adiciona o Turno B pelo cartão da empresa (cadastro com nome já preenchido e botão de voltar), confere as duas equipes na lista e na Visão geral, abre cada uma e vê só as suas pessoas, no celular de 360 px e no computador de 1440 px; T02 desiste da equipe nova e volta. R01 percorre as 10 telas e exige texto de pelo menos 13 px e nenhuma rolagem lateral. A checagem inicial achou centenas de textos de 9 a 12 px. Sem teste com pessoas reais, leitor de tela ou aparelho físico.

## Cadastro guiado e boas-vindas 2.9 — 09/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npm run lint` e `npm run build` aprovados |
| Regras e integração | 512 testes aprovados |
| Navegador, build de produção | **102 cenários aprovados**, em blocos |

Validação própria como leigo (G01 no celular de 360 px e no computador de 1440 px; G02): andamento do passo visível, ordem das perguntas, botão Continuar sempre à vista e com 44 px, **nenhum texto do formulário abaixo de 13 px nos três passos** (a checagem achou e corrigiu textos de 9 a 12 px), sem rolagem lateral, menu de boas-vindas com cada destino, aparece uma só vez, fecha com Escape. Revisão visual por capturas de tela. Sem teste com pessoas reais, leitor de tela ou aparelho físico.

## Folga avulsa, jornada própria e equipes 2.8 — 07/12/2026

| Verificação | Resultado |
| --- | --- |
| Análise estática e compilação | `npm run lint` e `npm run build` aprovados |
| Regras e integração | **512 testes aprovados**, 28 arquivos |
| Navegador, build de produção | **99 cenários aprovados**, em blocos |

Revisão independente: nenhum achado crítico; três importantes corrigidos (folga avulsa podia ser cancelada por uma chamada sugerida; compensação sobrevivia a uma folga que deixou de valer; análise e agenda ignoravam a jornada própria nos valores mostrados). Projeções de capacidade e sugestões ainda usam o horário da unidade. Sem teste em aparelho físico ou Safari, sem validação trabalhista.

## Carga cheia e painel de horas 2.7 — 05 a 07/12/2026

Windows, Node.js 24.14.1, npm 11.11.0. Registros locais fora do Git.

| Verificação | Resultado |
| --- | --- |
| Análise estática | `npm run lint` sem erros |
| Regras e integração | **494 testes aprovados**, 26 arquivos (`keep-load.test.ts` e `hours-panel.test.ts` são novos) |
| Compilação e PWA | `npm run build` aprovado; 70 recursos, 1.435,02 KiB de cache previsto |
| Navegador, build de produção | **95 cenários aprovados**, em blocos |
| Navegador, servidor de desenvolvimento | bateria completa **não executada** (interrompida por falta de memória no 5º de 95); só os arquivos novos |

**Testes presos à data (corrigidos).** E15–E18 e E22, em `upgrade.spec.ts`, dependiam de “hoje” ser novembro de 2026 e falhavam também sem a mudança; o relógio do navegador agora é fixado em 18/11/2026.

**Revisão independente da branch.** Nenhum achado crítico; dois importantes corrigidos com teste (total do mês misturava semanas sem carga cadastrada; o cartão de capacidade podia contar mais gente que a equipe) e quatro menores de texto e teste. `npm audit fix` zerou os alertas.

**Invariante 20.** Os scripts de equivalência de `artifacts/` não vêm neste pacote. Evidência substituta: sem `turnSlots`, o plano de folgas segue o cálculo anterior (testes antigos inalterados no resultado) e a semana publicada permanece idêntica depois de ativar a opção.

Não houve teste em aparelho físico nem Safari, nem validação trabalhista.

## Validação ampla e refinamentos 2.6 — 30/11 a 01/12/2026

Pedido do usuário: uma validação “ultra complexa”, com todos os cenários e possibilidades, clicando em tudo como uma equipe de teste completa, para verificar coerência, funcionalidades e erros; entender cada problema, escolher a melhor solução e já aplicá-la. Versão local 2.6.0 (interface “CLARA 2.6”). Validada no Windows com Node.js 24.15, Playwright 1.65.1 e Chrome 158. O build em dist/ foi atualizado. Não houve publicação externa, commit nem envio de mensagens; os testes usam contextos isolados do navegador, nunca a base pessoal do usuário.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npx eslint .` e `npx tsc -b` sem erros nem avisos | `artifacts/v26-lint.log` |
| Regras e integração | **447 testes aprovados**, 24 arquivos; 11 novos em `validation.test.ts` | `artifacts/v26-unit.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 70 recursos e 1.418,27 KiB de cache previsto (2.5: 68 e 1.407,52 KiB). JavaScript da abertura (index + react-vendor + data-vendor, gzip): 186,1 KB (2.5: 184,4 KB); o conselho de cobertura continua sob demanda (coverageAdvisor 8,0 KB e coveragePlan 2,0 KB comprimidos) | `artifacts/v26-build.log` |
| Navegador, build de produção | **82 cenários aprovados**, nenhum ignorado, inclusive os 5 offline e os 8 novos (Q01–Q08) | `artifacts/v26-e2e-preview.log` |
| Navegador, desenvolvimento | 77 aprovados; os 5 offline só rodam no build de produção | `artifacts/v26-e2e-dev.log` |
| Equipe de teste exploratória | No build entregue, 140 telas por passada (14 bases × 10 telas), clicando em cada controle e em cada janela, no computador (claro e escuro) e no celular de 360 px (claro; o escuro, na abertura das telas): nenhum erro de página ou do console, nenhum texto “NaN/undefined/Infinity/null”, nenhuma rolagem lateral, nenhuma janela presa e nenhum clique falho | `artifacts/v26/explore/` |
| Contraste (WCAG AA) | Telas e janelas, claro e escuro, 1440 e 360 px. No build entregue: nenhuma ocorrência no tema escuro; no claro, só a marca “clara.” do rodapé (1,97:1, logotipo, isento no critério 1.4.3 da WCAG). Antes das correções: 880 ocorrências no claro e 193 no escuro | `artifacts/v26/explore/` |
| Cadastros pela interface | 18 de 18 até a escala pronta: 2 a 30 pessoas, todos os regimes, mínimo de 1 até a equipe inteira e “Ainda não sei”, sexta a domingo e celular de 360 px; sem erro nem rolagem lateral, com a situação, as opções e o cartão da semana conferidos em cada um | `artifacts/v26/explore/` |
| Coerência semana × conselho | 7.392 combinações (8 tamanhos de equipe, 5 regimes, 5 conjuntos de dias abertos, 3 jeitos de folgar, voltas de 2 a 4 semanas, fim de semana de 1 ou 2 dias, 4 mínimos, 3 situações de indisponibilidade): o “+N pessoas” do cartão é sempre o “Contratar N” do conselho; em 3.249 a conta simples dava outro número; em 21 nenhum tamanho de equipe resolve e contratar nunca promete cobrir | `src/tests/validation.test.ts` |
| Equivalência do motor | 28.789 conferências; 0 diferenças. A única mudança na saída do motor é a concordância “1 pessoa em serviço”; a cópia de referência (`artifacts/perf-v22/engine-reference.ts`) recebeu a mesma mudança | `artifacts/v26-equivalence-engine.log` |
| Equivalência da validação | 626 bases; 0 diferenças (o esquema não mudou) | `artifacts/v26-equivalence-schema.log` |
| Domínio na base pesada | 30 pessoas, um ano, lado a lado com a 2.5 no mesmo momento: semana 0,25 ms (2.5: 0,26), validação 28,2 ms (29,5), diagnóstico da semana 2,6 ms (2,1). Com a máquina ocupada, todas as medidas subiram juntas, nas duas versões. Medido antes das últimas correções de texto, data e cor, que não tocam as contas medidas | `artifacts/v26-bench-domain.log` |
| Dependências | `npm audit`: nenhuma vulnerabilidade conhecida; nenhuma dependência nova | `artifacts/v26-audit.log` |
| Livro fora do app | Nenhum PDF nem trecho do livro em dist/ (busca por título, autor e extensão), no build entregue | Busca em 01/12/2026 |

### Como a equipe de teste trabalhou

Ferramentas locais em `artifacts/v26/explore` (fora do Git e das suítes oficiais), sempre em contextos isolados do navegador:

- **14 bases** que cobrem os extremos: a demonstração; rodízio 02 com 5 pessoas e mínimo 3; rodízio 01 com 2 pessoas e “Ainda não sei”; 2 pessoas em 6×1 com domingo aberto, folga híbrida e salário; 2 pessoas em 5×2 de segunda a sábado; 8 pessoas em 4×3 com perfil de movimento; personalizado de 3 dias (sexta a domingo); madrugada (22:00–06:00); 30 pessoas em 6×1, mínimo 20, folgas que giram a cada 2 semanas e perfil; 10 pessoas que precisam estar todas juntas (segunda a sexta); um só dia aberto (domingo); 5 pessoas com folga fixa, faltas e semana publicada; 12 pessoas em turnos de 12 h; 3 pessoas no nível Guiado.
- Em cada base, as **10 telas** (Semana, Sugestões, Planejar equipe, Agenda e ciclo, Modelos, Ajustes e histórico, Feriados, Equipe, Análise gerencial, Relatório), em 1440 × 900 e 360 × 800: um clique em cada controle visível (até 60 por tela) e em cada controle das janelas que abrem, registrando erro de página, erro no console, texto “NaN/undefined/Infinity/null”, rolagem lateral e janela que não fecha.
- **Contraste**: razão de contraste de cada texto visível contra o fundo efetivo, em todas as telas das 14 bases e, na passada final, também dentro de cada janela aberta pelos cliques; temas claro e escuro, em 1440 e 360 px (AA: 4,5:1; 3:1 para texto grande).
- **18 cadastros pela interface**: 2 a 30 pessoas; mínimo de 1 até a equipe inteira e “Ainda não sei”; 5×2, 4×3, 6×1, rodízios e personalizado; segunda a sexta, segunda a sábado, sete dias e sexta a domingo; com e sem salário; um no celular de 360 px. Para cada um, a situação, as opções e o cartão da semana.
- **Jornadas** de ponta a ponta, digitação nos campos numéricos, rolagem das telas longas e a imagem do relatório no tema escuro.
- **Varredura de coerência** no domínio (tabela acima).

### Erros encontrados e corrigidos

1. **A tela travava antes do início da escala.** Em empresa aberta no domingo, voltar para a semana anterior ao início derrubava a página (“Cannot read properties of null (reading 'employees')”, no quadro do domingo). Agora o quadro aceita a semana sem escala, e a semana avisa: “A escala começa em … Esta semana vem antes do início: é só uma projeção do rodízio, para consulta”, com “Ir para a primeira semana”.
2. **O cartão da semana e a sugestão discordavam.** Com a folga híbrida (sugerida quando o domingo abre), 15 pessoas em 6×1 e mínimo 13, o cartão dizia “Precisa de +1 pessoa” e a sugestão logo abaixo “Contratar 5 pessoas”. O diagnóstico fazia a conta simples e ignorava o domingo livre que gira e quem não pode trabalhar em algum dia. Agora segue a mesma regra do conselho e explica com denominador: “Na semana do domingo livre, o domingo fica com 10 de 13.”
3. **Promessa impossível.** Quando nenhum tamanho de equipe resolve com aqueles dias de trabalho e aquele jeito de folgar, o conselho prometia, por exemplo, “Contratar 48 pessoas” cobrindo tudo. Agora contratar aparece como “não cobre tudo”, com o cuidado “mude os dias de trabalho ou o jeito de folgar em Horários e regras”, e o cartão diz que falta gente em algum dia mesmo contratando.
4. **Trocar o regime rebaixava o mínimo pedido.** Em Horários e regras, Modelos de escala e ao abrir o domingo, a troca de regime recalculava os mínimos pela equipe: 5 pessoas que precisam estar juntas viravam 3 ao passar de 5×2 para 4×3, e a falta sumia da tela. Mudar a equipe nos rodízios 01/02 fazia o mesmo. Agora os mínimos informados ficam; o dia que abre recebe o mínimo de costume; o dia que fecha fica com 0; nada passa do tamanho da equipe.
5. **Apagar o mínimo para digitar outro.** O campo gravava 1 assim que ficava vazio; digitar “4” virava “14” e depois o tamanho da equipe. O novo campo numérico guarda o texto enquanto se digita e só grava números válidos.
6. **Só o último ajuste podia ser desfeito.** Uma falta registrada antes de uma chamada só saía desfazendo a chamada. Agora, tocando em quem faltou (os nomes em “Ausentes” viraram botões), em quem foi chamado ou num horário especial, aparecem “Desfazer a falta”, “Cancelar a chamada extra” e “Voltar ao horário normal”, com prévia e registro no histórico. Trocas usadas por compensações posteriores continuam protegidas.
7. **Férias no dia da folga apareciam duas vezes**, em “Folgam” e em “Ausentes”: na semana, na edição direta, no quadro do domingo, na agenda e no relatório da equipe (imagem e texto do WhatsApp). Agora aparecem uma vez, como ausência.
8. **Semana com falta de gente não podia ser marcada como publicada**, mesmo com a equipe trabalhando assim. O relatório ganhou “Autorizar esta semana com menos gente”, com motivo: a falta continua visível, como exceção autorizada, e o motivo fica só no histórico da gestão.
9. **Tema escuro: os nomes dos dias do relatório ficavam quase invisíveis** (contraste 1,15:1), também na imagem PNG enviada à equipe. A folha do relatório usa sempre tinta escura sobre papel.
10. **Contraste abaixo de AA**: 880 ocorrências no tema claro (avisos âmbar, selos, feriados pendentes, abas, “voltar”, células da análise, textos pequenos e secundários da folha) e 193 no escuro, antes das correções. A passada final, que também mede dentro das janelas, achou e corrigiu o resto: os dias da semana dos feriados (2,20:1 a 9 px) e o título e a linha verde da prévia de desfazer (3,89:1 e 4,43:1); o “·” decorativo da semana ficou `aria-hidden`. No build entregue: nenhuma ocorrência no escuro e, no claro, só a marca do rodapé.
11. **Textos de custo e concordância.** A nota de “Hora extra ou contratar?” dizia “sem encargos” mesmo com encargos informados, e o rótulo dizia “salário-base”; agora diz o que entra (encargos, reflexo, sem adicional noturno). “1 pessoas em serviço”, “1 pessoas a mais” e similares corrigidos. A hora extra planejada dizia “x chamadas por semana” sem dizer que é a soma da equipe e, às vezes, uma média; agora diz.
12. **Acabamento.** O título da etapa 3 do cadastro repetia o subtítulo (“Como as folgas funcionam?”) e passou a “Folgas e cobertura da equipe”; o ícone do ritmo de folgas quebrava a linha no celular; o aviso verde e o botão discreto não tinham estilo próprio; o formulário da exceção transbordava em telas estreitas.
13. **A data pulava para o dia seguinte à noite.** Depois das 21 h, “Respondido em” (Sugestões) e o nome do arquivo de backup mostravam a data de amanhã, porque cortavam o texto do horário em UTC. Agora usam a data local da escala (America/Bahia), a mesma do “hoje” da semana (`civilDateOf` em `dates.ts`). Apareceu na própria rodada, às 22h55 de 30/11, numa captura de falha do navegador.
14. **A prévia de desfazer explicava errado.** Para qualquer ajuste, a janela “Desfazer com segurança” dizia “As trocas e compensações deste ajuste serão revertidas juntas”, mesmo sem troca nenhuma. Agora diz o que acontece em cada caso: a troca e suas compensações; a pessoa volta à escala nos dias da ausência; volta a folgar no dia da chamada; o horário volta ao que era antes.

### Conferido e mantido

- Áreas em branco em capturas de página inteira vêm de `content-visibility` na captura; na tela, os blocos aparecem ao rolar (O03 confere).
- Turno até 24:00 na escala é recusado por desenho (até 16 h por jornada; dia inteiro só no planejamento por horários).
- A chamada extra de quem saiu da equipe não reaparece em semanas novas; a validação de custos considera também quem está só no histórico.

### Testes novos

- `src/tests/validation.test.ts` (11): a varredura de coerência; o denominador do domingo livre; o quadro do domingo antes do início; mínimos mantidos (keptCoverage, usualMinimum e 5×2 → 4×3 com 5 pessoas); desfazer a falta sem desfazer a chamada feita depois; troca usada por outra não é desfeita fora de ordem; mudar a equipe no rodízio 02 mantém o mínimo; férias no dia da folga aparecem uma vez no texto do relatório; autorizar a semana com motivo libera a publicação, a falta continua visível e a mensagem diz “1 pessoa em serviço”; datas de registro no fuso da escala (22h55 de 30/11 continua sendo 30/11).
- `e2e/validation.spec.ts` (8): **Q01** cartão “+5 pessoas” e sugestão “Contratar 5 pessoas” com o domingo livre, inclusive no painel; **Q02** semana anterior ao início sem erro, com aviso e volta; **Q03** desfazer só a falta, tocando em quem faltou, com uma chamada feita depois; **Q04** trocar 5×2 por 4×3 mantém o mínimo 5; **Q05** apagar e digitar o mínimo; **Q06** folha do relatório legível no tema escuro; **Q07** autorizar e publicar uma semana com falta, com o motivo fora da imagem e do snapshot; **Q08** férias no dia da folga aparecem uma vez.

### Testes ajustados

- `e2e/app.spec.ts`, **E09** (offline, só no build de produção): falhou na primeira rodada porque, ao recarregar, o app abre a semana de hoje (30/11), e o teste esperava o rodízio da semana do exemplo (16/11). O teste passou a ir para a semana do exemplo, como o E08 já fazia; o app não mudou.
- `e2e/suggestions.spec.ts`, **S05**: falhou uma vez no build de produção porque ia para a semana antes de o app terminar de salvar as respostas e abrir Sugestões (corrida do teste, não do app); agora espera a página Sugestões. O Prettier também quebrou uma linha longa desse arquivo (só formatação).
- `src/tests/performance.test.ts`, “datas”: limite explícito de 60 s, no lugar do padrão de 5 s. É uma prova de equivalência (cerca de 185 mil comparações), não de tempo; estourou uma vez (5,36 s) enquanto um servidor de desenvolvimento ocioso desta sessão ocupava um núcleo e a varredura nova rodava em paralelo.

### Ocorrências da rodada

1. Um servidor de desenvolvimento da sessão (porta 5181) serviu uma versão antiga de `sundays.ts` depois de uma edição: o observador de arquivos não viu a mudança na pasta do OneDrive. Foi reiniciado com `--force`, e a validação final usou builds de produção novos.
2. O Prettier, rodado em dois arquivos CRLF (`QuickEditDialog.tsx` e `ReportView.tsx`), converteu-os para LF. Os finais de linha foram restaurados e todos os arquivos foram comparados com a cópia da 2.5: nenhum outro final de linha mudou.
3. O mesmo servidor de desenvolvimento, já ocioso, ocupava um núcleo inteiro e deixou as suítes mais lentas; foi encerrado (era da própria sessão). Lado a lado, as suítes pesadas levam o mesmo tempo na 2.5 e na 2.6 (cerca de 38 s): as mudanças não deixaram as contas mais lentas.
4. Ferramentas da equipe de teste: janelas carregadas sob demanda abriam depois do clique (passou a esperar a rede), um título repetido confundia o seletor e uma base com turno até 24:00 foi recusada (trocada por 12 h). Ajustes só nas ferramentas.
5. Revisão final do código, com as suítes já aprovadas: a prévia de desfazer uma ausência do tipo “Outro” dizia “Desfazer outro de …”; passou a usar as mesmas palavras da edição direta (“Desfazer a falta de …”, “as férias”, “o afastamento”, “a ausência”). Depois vieram a data do item 13 e, com o contraste medido também dentro das janelas, o resto do item 10 e o item 14 (a conferência de contraste anterior tinha refeito só três telas e não abria janelas). A cada correção, o build foi refeito e lint, testes, navegador, equipe de teste e provas de equivalência foram repetidos; os números desta seção são da última rodada, no build entregue.
6. No Windows, parar uma tarefa em segundo plano não encerrava os processos filhos (Playwright, navegadores e servidores de prévia) nem o script da cadeia; todos eram desta sessão e foram encerrados pelo número do processo, depois de conferido o comando de cada um.
7. A porta 5173 continuava com o servidor de prévia iniciado por uma sessão anterior (o da 2.5). Ele lê dist/ a cada pedido e passou a entregar o build 2.6 (conferido: o mesmo `sw.js` e o mesmo `index` do build final), então não foi preciso reiniciá-lo. O E09 e o E2E de produção usaram a porta 4173, o de desenvolvimento a 5180 e a equipe de teste a 5184.

### Limites mantidos

- O cartão da semana e o conselho usam a escala regular do ciclo (até 12 semanas), sem faltas, férias ou trocas, com dias inteiros e mínimo por dia, não filas por hora.
- Desfazer um ajuste específico cobre faltas, chamadas e horários; trocas seguem a ordem das compensações. A exceção vale só para dias abaixo do mínimo: feriado pendente e outros erros continuam bloqueando a publicação.
- A marca “clara.” do rodapé fica abaixo de AA (1,97:1), clara de propósito; logotipos são isentos no critério 1.4.3 da WCAG. Não houve auditoria externa de acessibilidade nem roteiro específico só com teclado nesta rodada.
- A equipe de teste é automatizada e local: não substitui usuários reais, aparelho físico nem Safari.

## Cobertura, hora extra e custos 2.5 — 29/11/2026

Versão local 2.5.0: pergunta obrigatória de quantas pessoas precisam trabalhar ao mesmo tempo, conselho de cobertura (hora extra, folguista, mais dias, contratar, menos gente, reorganizar) com custos, cuidados e ações confirmadas, encargos e reflexo opcionais, questionário de sete perguntas com ramos de negócio e preferência de cobertura, selos de pacote liberados no teste. Validada no Windows com Node.js 24.15, Playwright 1.65.1 e Chrome. O build em dist/ foi atualizado. Não houve publicação externa, commit nem envio de mensagens; os testes usam contextos isolados do navegador, nunca a base pessoal do usuário.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npx eslint .` e `npx tsc -b` sem erros nem avisos | `artifacts/v25-lint.log` |
| Regras e integração | **436 testes aprovados**, 23 arquivos; 31 novos: 9 em `exhaustive.test.ts`, 21 em `coverage.test.ts` e 1 em `profile.test.tsx` | `artifacts/v25-unit.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 68 recursos e 1.407,52 KiB de cache previsto (2.4: 63 e 1.346,98 KiB). JavaScript da abertura (index + react-vendor + data-vendor, gzip): 184,4 KB (2.4: 182,0 KB); o conselho de cobertura fica em blocos sob demanda (coverageAdvisor 7,9 KB e coveragePlan 2,0 KB comprimidos) | `artifacts/v25-build.log` |
| Navegador, build de produção | **74 cenários aprovados**, nenhum ignorado, inclusive os 5 offline e os 3 novos (C01–C03) | `artifacts/v25-e2e-preview.log` |
| Navegador, desenvolvimento | 69 aprovados; os 5 offline só rodam no build de produção | `artifacts/v25-e2e-dev.log` |
| Equivalência do motor | 28.789 conferências contra a cópia das funções anteriores; 0 diferenças (engine.ts não mudou) | `artifacts/v25-equivalence-engine.log` |
| Equivalência da validação | 626 bases; 0 diferenças (o esquema só ganhou campos opcionais: `settings.staffingPolicy`, `settings.businessSegment`, `costs.chargesPercent`, `costs.overtimeReflex`) | `artifacts/v25-equivalence-schema.log` |
| Domínio na base pesada | 30 pessoas, um ano: semana 0,28 ms e validação 29,1 ms (2.4: 0,25 e 28,4); conselho de cobertura com falta de gente 8,2 a 8,6 ms; plano de hora extra de 4 semanas 1,0 a 1,5 ms | `artifacts/v25-bench-domain.log`; medição avulsa do conselho nesta rodada |
| Dependências | `npm audit`: nenhuma vulnerabilidade conhecida; nenhuma dependência nova | `artifacts/v25-audit.log` |
| Livro fora do app | Nenhum PDF nem trecho do livro em dist/ (busca por título, autor e extensão) | Busca em 29/11/2026 |
| Interface | Capturas do build de produção em 1440 × 900 e 390 × 844: cadastro com a pergunta nova, etapa de folgas com a situação e as opções, semana, painel com as opções abertas, plano de hora extra antes e depois de confirmar, questionário (negócio e cobertura) | `artifacts/ui-v25/telas`, `artifacts/v25-shots.log` |

### Testes novos

- `src/tests/exhaustive.test.ts` (9), cada conta conferida por outro caminho: **distribuição de folgas** em todas as combinações de dias abertos, equipes e dias de trabalho, com mínimos aleatórios (mais de 50 mil conferências contra a fórmula fechada de Gale–Ryser, folgas exatas por pessoa); ordem das folgas que giram contra força bruta; dias fechados nunca deixam mais de 6 dias seguidos; prioridade dos dias calmos. **Conselho de cobertura** em mais de 2 mil situações (10 tamanhos de equipe, conjuntos de dias abertos, 1 a 6 dias de trabalho, mínimos médios, cheios e aleatórios): nunca diz que dá conta com falta; a conta do texto fecha (pedido − trabalhado + sobra = falta); a situação estrutural bate com a fórmula fechada; todo caminho que diz cobrir cobre (contratar fecha a conta e uma pessoa a menos não fecha; o folguista trabalha em cada dia que falta, até 30 h; mais dias zera a falta); a sugestão é a mais barata entre as que cabem nas escolhas. **Chamadas**: cobertura máxima igual à força bruta em 1.500 sorteios, sempre com uma folga por semana. Aumentar o mínimo nunca diminui a falta; contratar nunca aumenta; mesmo conselho para as mesmas respostas; mesma escolha com e sem salário.
- `src/tests/coverage.test.ts` (21): o **caso relatado** (2 pessoas, 6×1, 7 dias, mínimo 2: não diz que dá conta, hora extra impossível sem tirar a folga da semana, “nenhuma chamada possível”, folguista mais barato que contratar; com o domingo livre a cada 3 semanas, “Faltam 2,7 dias” e a conta 14 − 11,3); 5×2 de segunda a sábado (hora extra cobre e mostra o custo; plano vira chamadas auditáveis); passar para 6×1 com vigência; nunca chamar na única folga; preferência por menos gente; limite de hora extra; encargos e reflexo nos dois lados da conta; textos sem salário; dias calmos do ramo; salário só em custos; ramos completos; esquema; **nada da conta de custos nem das respostas na publicação da equipe**; pacotes liberados; varredura de escalas reais (mais de 2 mil semanas em todos os regimes e ritmos) em que o resumo nunca diz que dá conta com dia abaixo do mínimo. **Cada opção aplicada pela ação real faz o que promete**: reorganizar, mais dias, menos gente e contratar em 3 ritmos × 3 conjuntos de dias abertos × 4 equipes × 3 regimes × 4 mínimos × 3 ramos, com zero dia abaixo do mínimo prometido em 12 semanas; hora extra planejada nunca cria nem antecipa a quebra da regra de domingo; o conselho também não conta com chamada no domingo livre.
- `src/tests/profile.test.tsx` (+1): equipe de 30 sem folguista sugerido.
- `e2e/coverage.spec.ts`: **C01** o caso relatado no cadastro (pergunta obrigatória, “Faltam 2,7 dias…” com a conta, folguista sugerido, cuidado da folga semanal, salário), na semana (linha de sugestão) e no painel (selo Premium liberado, folguista em R$, contratar R$ 1.800,00, hora extra “não cobre tudo” e “nenhuma chamada possível”, cuidados e dicas); encargos do Simples (contratar passa a R$ 2.322,00 e a nota cita encargos e reflexo); relatório da equipe sem salário nem custos. **C02** 5×2 de segunda a sábado: hora extra sugerida, plano de 8 chamadas em 4 semanas, nada gravado antes de confirmar, uma chamada por pessoa por semana, nunca no domingo fechado, painel fecha e a semana fica com 6 de 6 dias cobertos. **C03** questionário: ramo padaria, preferência contratar, 13 h extras com aviso legal, salário; respostas gravadas e seção de cobertura nas Sugestões, sem rolagem lateral em 390 px.

### Testes ajustados

- Treze fluxos de cadastro em oito arquivos (`evolution`, `experience`, `onboarding`, `patterns`, `suggestions`, `sundays`, `team-theme`, `working-hours`) respondem a pergunta nova: “Ainda não sei” mantém os números antigos; V03 e V05 respondem “4 pessoas ao mesmo tempo”. O resumo “Ajustar quantas pessoas precisam trabalhar em cada dia” trocou de nome. Finais de linha preservados (CRLF em `evolution`, `experience` e `team-theme`).
- V03 confere as opções novas no lugar dos cartões “Contratar +1 pessoa” e “Operar com a equipe atual” da 2.1. S01, S05 e S06 seguem as sete perguntas.
- `profile.test.tsx`: dois vereditos passaram de hora extra/contratar para folguista, que sai mais barato nesses casos (24 h: R$ 981,82 contra R$ 1.800; 6 pessoas: R$ 1.238 contra R$ 1.842).

### Ocorrências da rodada

1. A porta 5173 estava com o servidor do build 2.4 iniciado por uma sessão anterior da ferramenta (cadeia npm → cmd → vite, não o `Iniciar CLARA.cmd`). O encerramento foi negado pelo controle automático de permissões e não foi contornado: os testes de desenvolvimento usaram outra porta (`CLARA_E2E_PORT`, nova em `playwright.config.ts`). Na retomada, nada mais escutava em 5173; o build 2.5 foi servido ali no fim.
2. Erro anterior encontrado e corrigido: o planejador de hora extra podia chamar alguém na única folga da semana quando a sequência já tinha 7 dias (o motor avisa o 7º dia uma vez só). Agora compara a maior sequência antes e depois.
3. O título dizia “Faltam 2,7 dias” e o detalhe dava a conta 14 − 12 = 2: na folga híbrida, a semana do domingo livre mantém a folga do dia útil. O detalhe passou a mostrar o trabalhado em média (11,3) e o motivo; a identidade da conta foi incluída nas varreduras.
4. Na folga híbrida (a sugestão do cadastro para quem abre no domingo), reorganizar, menos gente, mais dias e contratar ignoravam esses domingos a mais: “menos gente” deixava de 8 a 24 dias em 84 abaixo do mínimo novo, e “reorganizar” prometia uma cobertura impossível. O conselho passou a usar o mesmo plano que a ação monta (ruleDraft, compartilhado com moreDaysRuleChange, que agora também conta quem não pode trabalhar no dia), e “menos gente” usa a pior semana do ciclo. Teste novo aplica cada opção pela ação real.
5. Chamadas planejadas podiam tirar o domingo livre que a regra pede. O conselho e o planejador real (que também atende “Cobrir com hora extra”) não criam nem antecipam mais a quebra da regra.
6. A semana importava o conselho de forma estática e o JavaScript da abertura foi a 194,9 KB comprimidos; com o cálculo sob demanda, voltou a 184,4 KB.
7. Revisão das capturas: o folguista usava os dias do arranjo reorganizado enquanto a escala real faltava em outros dias (passou a seguir as semanas reais); “Custo: sem custo” numa hora extra que ninguém pode fazer (agora “nenhuma chamada possível”); o painel continuava aberto depois de confirmar as chamadas, ainda mostrando a escala regular com falta (agora fecha e a semana mostra as chamadas); rodapé com “versão 2.4”.
8. Primeira rodada do navegador: 2 falhas de teste (S05 e S06 ainda esperavam cinco perguntas), corrigidas no teste.

### Limites mantidos

- As contas da cobertura usam a escala regular (sem faltas, férias ou trocas pontuais) no ciclo de até 12 semanas; o plano de hora extra cobre 4 semanas por vez.
- O folguista vai até 2 pessoas, 30 h e 6 dias por semana; a Clara não cria a pessoa nem suas folgas sozinha. Contratar supõe as folgas refeitas com a equipe nova, no mesmo jeito de folgar.
- Os ramos são padrões qualitativos, não estatística do setor. Encargos são aproximados (confirme com o contador); o reflexo é estimado em 1/6; sem adicional noturno, banco de horas automático ou regras da convenção. As referências legais são informativas.
- Nas trocas, faltas e chamadas manuais, a regra de domingo continua aparecendo depois de confirmar (a cobertura com hora extra sugerida já a respeita).
- Medições e capturas no computador; sem aparelho físico nem Safari.

## Movimento, sugestões e guia 2.4 — 28/11/2026

Versão local 2.4.0: questionário de movimento, página Sugestões (folgas nos dias cheios, semanas que pedem reforço, hora extra × contratar × temporário, férias), marcas de dia e sugestão única na semana, guia rápido e primeiros passos. Os cálculos de 52 semanas rodam num Web Worker. Validada no Windows com Node.js 24.15, Playwright 1.65.1 e Chrome. O build em dist/ foi atualizado. Não houve publicação externa, commit nem envio de mensagens; os testes usam contextos isolados do navegador, nunca a base pessoal do usuário.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npm run lint` (eslint .) sem erros nem avisos | `artifacts/v24-lint.log` |
| Regras e integração | **405 testes aprovados**, 21 arquivos; 40 novos em `profile.test.tsx` | `artifacts/v24-unit.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 63 recursos e 1.346,98 KiB de cache previsto (2.3: 53 e 1.239,37 KiB), com o worker do cálculo no cache offline. JavaScript da abertura: 182,0 KB comprimidos (2.3: 176,6 KB) | `artifacts/v24-build.log` |
| Navegador, build de produção | **71 cenários aprovados**, nenhum ignorado, inclusive os 5 offline e os 7 novos (S01–S07) | `artifacts/v24-e2e-preview.log` |
| Navegador, desenvolvimento | 66 aprovados; os 5 offline só rodam no build de produção | `artifacts/v24-e2e-dev.log` |
| Equivalência do motor | 28.789 conferências contra a cópia das funções anteriores; 0 diferenças (engine.ts não mudou) | `artifacts/v24-equivalence-engine.log` |
| Equivalência da validação | 626 bases; 0 diferenças (o esquema só ganhou `settings.demandProfile`, opcional) | `artifacts/v24-equivalence-schema.log` |
| Dependências | `npm audit`: nenhuma vulnerabilidade conhecida; nenhuma dependência nova | `artifacts/v24-audit.log` |
| Livro fora do app | Nenhum PDF nem trecho do livro em dist/ (busca por título, autor e extensão) | Busca em 28/11/2026 |
| Interface | Capturas de 1440 × 900 e 390 × 844, claro e escuro: semana com primeiros passos e marcas de dia, guia, as cinco perguntas, sugestões e o caso “temporário” | `artifacts/ui-v24/telas` |

### Testes novos

- `src/tests/profile.test.tsx` (40). **Respostas e tipos de dia:** validação (recusa níveis, tamanhos, pessoas fora de 1–30, calmo > normal, normal > cheio, nota longa, data inválida); respostas iniciais lidas dos mínimos sem inventar falta; épocas do mês, vésperas (dois feriados seguidos geram uma véspera só) e tipo de cada data, com pico limitado; frases do perfil sem dias fechados. **Folgas nos dias cheios**, em 5×2 que gira, 5×2 fixa, 6×1 híbrida, 4×3 e rodízios 01 e 02: a sugestão sempre diminui a falta, mantém as folgas de cada pessoa, os dias fechados e o fim de semana revezado, não passa de 6 dias seguidos, respeita a regra de domingo e só baixa mínimos onde chegam folgas; aplicada em qualquer uma das 8 segundas-feiras oferecidas, preserva publicações e semanas anteriores, não cria alertas novos nas 4 semanas seguintes e a nova regra não pede outra mudança. Perfil igual em todos os dias não muda nada; indisponibilidade respeitada; resultado determinístico; rodízios 01/02 equivalem folga por folga ao rodízio semanal. **Hora extra, contratar ou temporário:** dá conta; hora extra mais barata; sem salário compara pelas horas e não inventa valores; hora extra demais → contratar; sem como cobrir a folga semanal → precisa de gente; falta só em dezembro → temporário (por falta e por custo); falta espalhada → contratar; equipe de 30 sem cenário de contratação; só a hora extra acrescentada entra; sem carga semanal, todo reforço vira hora extra; chamadas passadas não mudam a conta. **Dados e telas:** salvar, validar e atravessar o backup; bases antigas válidas; início depois da última regra; semanas reais com reforço (chamar alguém reduz a falta) e dias passados fora; feriados e vésperas; férias em meses cheios; comparação com registros só com dados suficientes; ordem da sugestão da semana; **o movimento e a anotação nunca aparecem no relatório da equipe (snapshot, texto e folha renderizada)**.
- `e2e/suggestions.spec.ts`: **S01** convite na semana → cinco perguntas (respostas iniciais dos mínimos, chips, épocas, contadores e pico), salvar leva às Sugestões, perfil gravado e marcas calmo/cheio na semana. **S02** aplicar as folgas nos dias cheios a partir da segunda escolhida: regra nova 5×2 com vigência, primeira regra e publicações intactas, cartão de hora extra só para a gestão com o sugerido marcado e relatório da equipe sem o movimento. **S03** dia que pede reforço abre a edição direta para chamar alguém de folga. **S04** guia: seis passos, dúvidas comuns, atalhos para o relatório e para as perguntas. **S05** primeiros passos depois do cadastro: progresso 1/4 → 3/4, convite da semana escondido enquanto aparecem, ocultar e continuar oculto ao recarregar. **S06** 390 px sem rolagem lateral nas sugestões, nas cinco perguntas e no guia (pelo menu). **S07** sem internet, as sugestões calculam a partir do cache (só no build de produção).

### Testes ajustados

Nenhum teste anterior precisou mudar.

### Ocorrências da rodada

1. A porta 5173 estava ocupada pelo servidor do build 2.3 desta mesma sessão. Depois de parar a tarefa, a cadeia npm → cmd → vite (iniciada pela ferramenta, não pelo `Iniciar CLARA.cmd`) continuava ativa e foi encerrada; os testes de desenvolvimento rodaram no código atual.
2. Primeira rodada de `suggestions.spec.ts`: 3 falhas do próprio teste. S01 procurava um dia calmo numa semana de fim de mês, em que a época cheia anula a segunda calma (passou para meados de janeiro). S04 achou dois botões “Dúvidas comuns”: os pontos de navegação do guia passaram a se chamar “Ir para o passo N de 6…” e “Ir para as dúvidas comuns”. S06: no celular o guia fica no menu.
3. Simulações dos cenários antes dos testes mostraram três respostas ruins, corrigidas no app: as respostas iniciais “tudo normal” inventavam falta no sábado do rodízio 02 (agora cada dia começa pelo próprio mínimo); a equipe de 30 com dias descobertos recebia “hora extra sai mais em conta” (agora “só hora extra não basta”); um pico só em dezembro sugeria contratar para o ano todo (agora “reforço temporário em dezembro”).
4. Revisão visual das capturas: o desenho do domingo aberto herdava o hachurado do domingo fechado (classe global `.sunday`); o rodapé das perguntas tinha linha dupla e o botão Salvar ficava fora da tela em 900 px de altura (rodapé fixo); a semana atual listava dias que já passaram como “pedem reforço”; o custo aparecia como R$ 0,00 sem salário informado; plurais com “(s)”; no celular, o resumo do movimento vinha antes das sugestões. Tudo corrigido e recapturado.
5. O motor do cálculo entrou no pacote inicial por um import estático (e pela reexportação no índice do domínio) somado ao carregamento sob demanda. As constantes leves foram para `domain/fitPlan.ts`: pacote inicial de 57,4 para 53,4 KB comprimidos; o motor ficou só no worker e num bloco sob demanda.

### Limites mantidos

- O perfil é percepção do gestor, não medição. A sugestão de folgas é uma busca gulosa com limiar, não otimização global; nas folgas que giram, a indisponibilidade individual não entra no rebalanceamento, porque as posições passam por todas as pessoas.
- A escala semanal não acompanha picos de mês ou de estação: eles são cobertos por chamadas ou temporário. O temporário é estimado como uma pessoa a mais nos meses de pico, com o salário de referência e sem encargos.
- Medições e capturas no computador; sem aparelho físico nem Safari.

## Domingo e identidade 2.3 — 28/11/2026

Versão local 2.3.0: domingo destravado em todos os regimes, regra de domingo livre com sugestão de folgas e acompanhamento por pessoa, e nova identidade visual. Validada no Windows com Node.js 24.15, Playwright 1.65.1 e Chrome. O build em dist/ foi atualizado. Não houve publicação externa, commit nem envio de mensagens; os testes usam contextos isolados do navegador, nunca a base pessoal do usuário.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npm run lint` sem erros nem avisos | `artifacts/v23-lint.log` |
| Regras e integração | **365 testes aprovados**, 20 arquivos; 18 novos em `sundays.test.ts` | `artifacts/v23-unit.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 53 recursos e 1.239,37 KiB de cache previsto (2.2: 51 e 1.159,12 KiB; a diferença é a fonte Archivo) | `artifacts/v23-build.log` |
| Navegador, build de produção | **64 cenários aprovados**, nenhum ignorado, inclusive os 4 offline e os 3 novos de domingo (D01–D03) | `artifacts/v23-e2e-preview.log` |
| Navegador, desenvolvimento | 60 aprovados; os 4 offline só rodam no build de produção | `artifacts/v23-e2e-dev.log` |
| Equivalência do motor | 28.789 conferências contra a cópia das funções anteriores; 0 diferenças (engine.ts não mudou) | `artifacts/v23-equivalence-engine.log` |
| Equivalência da validação | 626 bases; 0 diferenças (o esquema só ganhou `settings.sundayRestWeeks`, opcional) | `artifacts/v23-equivalence-schema.log` |
| Dependências | `npm audit`: nenhuma vulnerabilidade conhecida, com a nova `@fontsource-variable/archivo` | `artifacts/v23-audit.log` |
| Livro fora do app | Nenhum PDF nem trecho do livro em dist/ (busca por título, autor e termos do texto) | Busca em 28/11/2026 |

### Testes novos

- `src/tests/sundays.test.ts` (18): frequência de domingos do plano (domingo fechado, folga fixa sem domingo, híbrida a cada 3 semanas para 3 a 30 pessoas, conferência contra as semanas geradas), sugestão de folgas (6×1 com 7 pessoas sugere fixa + domingo a cada 3 semanas; regra quinzenal; mantém as folgas que giram quando já cumprem; nada a sugerir com domingo fechado; **toda sugestão de 2 a 30 pessoas, com 4, 5 ou 6 dias de trabalho, cumpre a regra do comércio sem passar de 6 dias seguidos**), acompanhamento por pessoa (sequência, último e próximo domingo livre, primeiro estouro; híbrida nunca estoura; férias no domingo interrompem a sequência; regra desligada; domingo fechado), regra salva (aceita 0, 2, 3 e 7, recusa outros valores, bases antigas sem o campo seguem válidas) e análise gerencial (domingos trabalhados e maior sequência; domingo fechado fora da conta).
- `e2e/sundays.spec.ts`: **D01** cadastro com o rodízio padrão: o domingo está liberado; marcá-lo troca para 5×2 com aviso, esconde os rodízios de seg a sáb, chega à etapa de folgas com “sugerido para os domingos” escolhido, mostra a regra do comércio, troca e volta a regra, cabe em 390 px e salva `sundayRestWeeks = 3`. **D02** base existente com rodízio 02: **Abrir aos domingos** leva a Horários e regras, o domingo é marcado, a regra muda para 2 semanas e a nova regra vale só da data escolhida; semanas anteriores continuam com o domingo fechado. **D03** folgas fixas em 6×1 com 7 pessoas: o bloco Domingos diz “alguém nunca folga no domingo · Fora da regra” e oferece a sugestão; a semana 1 avisa quem chega a 3 domingos seguidos em 24/01; a semana 3 mostra o alerta e a pessoa abre a edição direta daquele domingo.

### Testes ajustados

- Os títulos de página mudaram de frases de efeito para nomes diretos; seis buscas por título ou rótulo foram atualizadas (“Agenda e ciclo”, “Ajustes e histórico”, “Planejar equipe”, “Mudanças agora”, “Seu jeito de usar a Clara”).
- `patterns.spec.ts` (5×2, 4×3 e 6×1 com domingo aberto, e semana personalizada): com mínimos iguais, as folgas que giram nunca davam folga no domingo; agora a sugestão vem escolhida. Os testes conferem a sugestão e o aviso “Fora da regra” e escolhem **Folgas que giram** para manter as horas que verificam.
- `evolution.spec.ts` V03 e V04: escolhem explicitamente **Folgas que giram**, que é o ponto de partida desses cenários.
- `team-theme.spec.ts`: o botão de tema no tema claro tem o branco-papel da nova paleta (rgb 255, 254, 250).

### Ocorrências da rodada

1. Antes dos testes, a porta 5173 estava ocupada pelo servidor do build 2.2 da sessão anterior. A cadeia de processos mostrou que ele foi iniciado pela ferramenta, não pelo `Iniciar CLARA.cmd`; a árvore foi encerrada e os testes de desenvolvimento rodaram no código atual.
2. A primeira rodada de desenvolvimento teve 8 falhas (`artifacts/v23-e2e-dev-run1.log`): os 6 testes que esperavam a folga que gira com o domingo aberto (comportamento antigo, ajustado como acima), o branco do botão de tema e dois cliques no cartão de regime bloqueados pelo ícone. O cartão de regime passou a ser inteiro clicável (bom também no toque).
3. O lint recusou o script de ícones em CommonJS em `artifacts/ui-v23/`; virou módulo ES.

### Contraste e cores

As cores dos CSS foram convertidas por script mantendo a luminância relativa de cada cor (a base do cálculo de contraste da WCAG), então cada par texto/fundo mantém o contraste que tinha. Tokens novos em `src/styles/identity.css`: texto secundário #595d56: 6,7:1 sobre as folhas (#fffefa) e 6,1:1 sobre o papel (#f6f3ec); texto branco sobre o verde-pinho #1f5f4f: 7,5:1; vermelho de domingo #b13b2b: 5,9:1 sobre branco e 5,1:1 sobre o fundo rosado do domingo; no tema escuro, texto secundário 8,2:1 e vermelho de domingo 8,1:1. Valores calculados, sem auditoria externa de acessibilidade.

### Limites mantidos

- A regra de domingo é aviso: ainda não aparece nas prévias de troca, falta ou chamada extra.
- Medições e capturas no computador (1440 × 900 e 390 × 844); sem aparelho físico nem Safari.
- Capturas antes/depois em `artifacts/ui-v23/antes` e `depois` (o quadro do domingo e os cartões fora da tela aparecem em branco nas capturas de página inteira por causa do `content-visibility`, como na 2.2).

## Otimização 2.2 — 27/11/2026

Versão local 2.2.0: mesmo comportamento da 2.1, com menos trabalho por tela e por decisão. Validada no Windows com Node.js 24.15, Playwright 1.65.1 e Chrome. O build em dist/ foi atualizado. Não houve publicação externa, commit nem envio de mensagens; os testes usam contextos isolados do navegador, nunca a base pessoal do usuário.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npm run lint` sem erros nem avisos | `artifacts/v22-lint.log` |
| Regras e integração | **347 testes aprovados**, 19 arquivos; 9 novos | `artifacts/v22-unit.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 51 recursos e 1.159,12 KiB de cache previsto (2.1: 49 e 1.237,76 KiB) | `artifacts/v22-build.log` |
| Navegador, build de produção | **61 cenários aprovados**, nenhum ignorado, inclusive os 4 offline e os 3 novos de histórico longo | `artifacts/v22-e2e-preview.log` |
| Navegador, desenvolvimento | 57 aprovados; os 4 offline só rodam no build de produção | `artifacts/v22-e2e-dev.log` |
| Equivalência do motor | 28.789 conferências contra a cópia das funções anteriores; 0 diferenças | `artifacts/v22-equivalence-engine.log` |
| Equivalência da validação | 626 bases (2 válidas, 24 adulterações dirigidas, 600 alterações aleatórias); 0 diferenças | `artifacts/v22-equivalence-schema.log` |
| Dependências | `npm audit`: nenhuma vulnerabilidade conhecida, em produção e em desenvolvimento | `artifacts/v22-audit.log` |
| Livro fora do app | Nenhum PDF nem trecho do livro em dist/, src/ ou public/ | Busca em 27/11/2026 |

### Como o desempenho foi medido

- **Base pesada:** 30 pessoas em 6×1 com folgas que giram, um ano (52 semanas) criado pelas próprias funções do app: 1 troca, 1 ou 2 ausências, 2 ajustes de horário, 1 chamada extra e 1 publicação por semana, com revisão e v2 a cada 5 semanas (274 eventos, 62 publicações, 533 registros, 1,5 MB). Gerador: `src/tests/heavyWorkspace.ts`.
- **Interface:** build de produção sem minificação (para nomear funções no perfil), Chrome sem service worker, tela de 390 × 844, CPU limitada a 4× pelo protocolo de depuração do Chrome. O roteiro abre o app, navega semanas, alterna as visões, chama uma pessoa de folga e salva, abre trocar folga e visita agenda, análise, relatório, equipe, planejamento e histórico. Mede o tempo de resposta (Event Timing), a maior tarefa e o tempo de bloqueio (soma do que passa de 50 ms em cada tarefa longa). Script: `artifacts/perf-v22/prof-ui.mjs`.
- **Domínio:** as mesmas operações no Node, no Intel i5-13450HX. Script: `artifacts/perf-v22/bench.mjs`.
- CPU limitada no computador aproxima, mas não substitui, um celular real.

### Interface: celular simulado (CPU 4×, 390 × 844)

A 2.1 foi medida uma vez; a 2.2 é a mediana de três medições (`artifacts/perf-v22/ui-final-*.json`, comparação em `artifacts/v22-ui-comparison.log`). As duas usaram o mesmo roteiro, os mesmos dados e as mesmas condições: perfilador ligado e espera da abertura feita pelo Playwright, que força cálculos de layout.

| Ação | Resposta (ms) | Maior tarefa (ms) | Bloqueio (ms) |
| --- | --- | --- | --- |
| Próxima semana | 192 → 96 | 149 → 59 | 99 → 9 |
| Próxima semana (de novo) | 144 → 72 | 127 → 0 | 77 → 0 |
| Semana anterior | 144 → 64 | 123 → 0 | 73 → 0 |
| Semana anterior, publicada | 168 → 80 | 144 → 51 | 94 → 1 |
| Hoje | 152 → 80 | 130 → 0 | 80 → 0 |
| Por pessoa | 208 → 160 | 168 → 121 | 118 → 71 |
| Por dia | 88 → 64 | 61 → 0 | 11 → 0 |
| Tocar numa pessoa (edição direta) | 192 → 80 | 101 → 52 | 51 → 2 |
| Prévia de “Chamar para trabalhar” | 128 → 80 | 85 → 0 | 35 → 0 |
| Confirmar e salvar a chamada | 304 → 160 | 286 → 142 | 263 → 94 |
| Abrir “Trocar folga” | 104 → 32 | 76 → 0 | 26 → 0 |
| Agenda | — | 64 → 75 | 14 → 25 |
| Análise gerencial | — | 628 → 180 | 837 → 168 |
| Relatório da equipe | — | 113 → 110 | 63 → 60 |
| Equipe e preferências | — | 0 → 0 | 0 → 0 |
| Planejar equipe | — | 68 → 74 | 25 → 24 |
| Ajustes e histórico | — | 201 → 0 | 247 → 0 |
| Voltar à semana | — | 86 → 0 | 51 → 0 |
| **Roteiro inteiro** | — | — | **2.230 → 452** |
| Abertura até a semana aparecer | 632 → 504 ms | 295 → 242 | 346 → 227 |

As telas da segunda metade abrem por mudança de endereço, não por toque. Para elas, valem a maior tarefa e o bloqueio. Diferenças de até cerca de 10 ms entre execuções são ruído. O quadro “Por pessoa” (30 × 7 células com ícones) continua o ponto mais pesado da semana e não foi redesenhado.

### Domínio: Node, Intel i5-13450HX

Base pesada completa (274 eventos, 62 publicações, 1,5 MB). Medido por `artifacts/perf-v22/bench.mjs` (`artifacts/v22-bench-domain.log`) e `prof-node.mjs`.

| Operação | 2.1 | 2.2 |
| --- | --- | --- |
| Calcular uma semana | 1,21 ms | 0,27 ms |
| Prévia de troca de folga | 9,2 ms | 1,3 ms |
| Prévia de falta | 6,7 ms | 0,5 ms |
| Prévia de horário | 20,3 ms | 2,6 ms |
| Prévia de chamada extra | 10,0 ms | 1,1 ms |
| Uma semana do gerador (todas as prévias e decisões) | 160 ms | 24 ms |
| 12 semanas futuras | 20 ms | 3,0 ms |
| Agenda de 12 semanas | 8,8 ms | 2,5 ms |
| Análise de 12 semanas | 12,1 ms | 4,7 ms |
| Diagnóstico de capacidade | 12,9 ms | 1,9 ms |
| Contratar × hora extra | 6,2 ms | 1,6 ms |
| Validar a base inteira (3 execuções, sem aquecimento) | 39 ms | 28,5 ms |
| Cópia para uma decisão (aquecido) | 5,8 ms (cópia completa) | 1,7 ms (`cloneData`) |

Com o código aquecido, a validação leva cerca de 19 ms. Antes da otimização, o tempo das prévias crescia com o histórico: a de horário passou de 7 ms com 4 semanas para 20 ms com 52. Hoje fica perto de 2 ms.

### Download e cache

| Item | 2.1 | 2.2 |
| --- | --- | --- |
| JavaScript da abertura | 615,1 KB (192,4 KB comprimido) | 555,9 KB (175,0 KB comprimido) |
| Chunk principal | 185,4 KB (58,5 KB) | 139,6 KB (46,3 KB) |
| html-to-image na abertura | sim, pré-carregado | não, só ao gerar o PNG |
| CSS principal | 100,7 KB | 97,5 KB |
| Fontes no cache | 7 arquivos, 218,5 KB | 2 arquivos, 133,3 KB |
| Cache do PWA | 49 recursos, 1.237,76 KiB | 51 recursos, 1.159,12 KiB |

### Equivalência com a versão anterior

- **Motor:** `artifacts/perf-v22/equivalence.mjs` compara o motor otimizado a uma cópia literal das funções anteriores (`engine-reference.ts`): semanas calculadas e publicadas, trocas, pendências de compensação, ausências, publicação mais recente e feriados, com e sem índice compartilhado. Base pesada e cinco variações: revisões abertas, eventos revertidos com feriados fechados/horário especial/projetados, indisponibilidades por vigência, preferências do planejamento antigo e demonstração antiga. **28.789 conferências, 0 diferenças.**
- **Validação:** `artifacts/perf-v22/schema-equivalence.mjs` compara o schema otimizado ao original (`schema-reference.ts`): mesma aceitação ou recusa, mesma primeira mensagem e mesma saída. São 2 bases válidas, 24 adulterações dirigidas (datas, segunda-feira, reversões, snapshots, horários individuais, chamadas, decisões removidas, autorizações, IDs, versões, horários inválidos, troca desequilibrada) e 600 alterações aleatórias: **626 bases, 0 diferenças**.
- Os testes unitários novos repetem essas garantias dentro da suíte: utilitários de data contra a implementação anterior em mais de 37 mil dias, índice compartilhado igual ao cálculo isolado, cópias independentes, prévias desatualizadas recusadas e recusas da validação.

### Testes novos

| Arquivo | Testes | O que verifica |
| --- | --- | --- |
| `src/tests/performance.test.ts` | 9 | Datas, horários e formatos memoizados iguais aos anteriores (inclusive entradas inválidas, que continuam recusadas); índice compartilhado igual ao cálculo isolado; índice de outra base ignorado; cópias devolvidas independentes; prévia recusada quando a base muda ou é alterada no lugar; cópia de decisão com publicações compartilhadas e intactas; recusas da validação com índices |
| `e2e/performance.spec.ts` | 3 | O01: um ano com 30 pessoas abre, navega e salva uma chamada com prévia. O02: histórico com as 60 decisões mais recentes e paginação. O03: no celular, dias fora da tela continuam tocáveis; na impressão, dias e seções da análise aparecem inteiros |

### Ocorrências da rodada

As suítes finais não tiveram falhas. Durante o trabalho:

1. Um teste unitário novo esperava a mensagem errada: ao adulterar um snapshot, a regra de horas e o fingerprint recusam a base antes da regra visada, exatamente como no schema original. O teste passou a remover ou trocar a decisão registrada.
2. O lint acusou os scripts de medição copiados para `artifacts/perf-v22/`, por usarem globais do Node sem declará-las. Elas foram declaradas, sem mudança no app nem na configuração do lint.
3. A prova de equivalência falhou ao rodar de `artifacts/`, porque o caminho com “Área” chegava codificado. Passou a usar `fileURLToPath`.
4. Uma checagem de tipos recusou a pré-carga dos diálogos em navegadores sem `requestIdleCallback`. Foi corrigida antes do build.
5. **Servidor reaproveitado.** O servidor do build iniciado na sessão anterior continuou ativo na porta 5173 depois de encerrado pela ferramenta: o processo do Vite sobreviveu ao terminal. Por isso, as execuções “de desenvolvimento” desta rodada reaproveitaram esse servidor e testaram o build de produção, sem os 4 cenários offline (57 aprovados; log guardado em `artifacts/v22-e2e-reused-5173-build.log`). A árvore de processos, iniciada pelo terminal da ferramenta às 19:26 e não pelo `Iniciar CLARA.cmd`, foi encerrada, e a suíte de desenvolvimento foi repetida com o servidor de desenvolvimento verdadeiro (resultado na tabela).

Parte dos arquivos-fonte usa CRLF e parte usa LF. As edições preservaram o final de linha de cada arquivo.

### Limites mantidos

- Medições sintéticas, sem aparelho físico nem Safari. O ganho depende do aparelho e do tamanho do histórico.
- A validação completa continua a cada salvamento (cerca de 19 ms no desktop, com o código aquecido e um ano de dados): é a proteção da base e não foi reduzida.
- Dexie, Zod e React continuam no download inicial (cerca de 175 KB comprimidos no total). Trocar o Zod pela versão compacta exigiria reescrever o schema e repetir a prova de equivalência.
- Navegadores sem `content-visibility` desenham a página inteira, como na 2.1.

## Evolução 2.1 — 27/11/2026

Versão local 2.1.0: horário por dia da semana, folgas fixas, que giram ou híbridas, edição direta da semana, diagnóstico contratar × hora extra e custos privados. Validada no Windows com Node.js 24.15, Playwright 1.65.1 e Chrome. O build em dist/ foi atualizado. Não houve publicação externa, commit, envio de mensagens nem uso da base pessoal do usuário: os testes usam contextos isolados do navegador.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npm run lint` sem erros nem avisos | `artifacts/v21-lint.log` |
| Regras e integração | **338 testes aprovados**, 18 arquivos; 47 novos | `artifacts/v21-unit.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 49 recursos, 1.237,76 KiB de cache previsto | `artifacts/v21-build.log` |
| Navegador, build de produção | **58 cenários aprovados**, nenhum ignorado, inclusive os 4 offline | `artifacts/v21-e2e-preview.log` |
| Navegador, desenvolvimento | 54 aprovados; os 4 offline só rodam no build de produção | `artifacts/v21-e2e-dev.log` |
| Livro fora do app | Nenhum PDF nem trecho do livro em dist/, src/ ou public/ | Busca em 27/11/2026 |
| Contraste | Texto secundário com 5,9:1 sobre branco e 9,4:1 sobre o fundo escuro; mínimo AA 4,5:1 | Cálculo pelas cores de `src/styles/evolution.css` |

### Testes unitários novos

| Arquivo | Testes | O que verifica |
| --- | --- | --- |
| `src/tests/rest-plan.test.ts` | 23 | Equivalência com o formato antigo (2–30 pessoas, mais de 4.000 conferências); folgas fixas, que giram a cada 1/2/4 semanas e híbridas; mínimos por dia; validação; vigência; acordos ao mudar a equipe; compensação nas folgas que giram; no máximo 6 dias seguidos, com os casos impossíveis documentados (3 pessoas: 7; 6×1 girando toda semana: 7) |
| `src/tests/hours-costs.test.ts` | 15 | Horas líquidas por dia e madrugada; regra com vigência e publicação preservada; hora extra diária antes da semanal e domingo/feriado; custo com e sem salário; diagnóstico “precisa de +X” (mínimo, plano conferido, reserva); contratar × hora extra; cobertura com hora extra; modo rápido com mínimos diferentes |
| `src/tests/adjustments-privacy.test.tsx` | 9 | Horário de um dia e de uma pessoa, inclusive no relatório e no texto; revisão de semana publicada (v2); chamada extra; migração de backup do esquema 1; exportação no esquema 2; **privacidade**: o relatório da equipe e o texto do WhatsApp não contêm salário, “R$”, “salár”, “custo”, “hora extra” nem “divisor” |

Os testes anteriores continuam valendo. Mudaram de propósito duas expectativas: Dexie na versão 3, com cópia de atualização, e dados no esquema 2.

### Cenários de navegador novos ou reescritos

| Cenário | O que comprova |
| --- | --- |
| V01 | Tocar na pessoa, mudar o horário do dia com antes → depois e desfazer |
| V02 | “Faltou alguém”, cobertura com hora extra; custo só na gestão (“5h de hora extra prevista”, “75,00”), nunca no relatório da equipe |
| V03 | Diagnóstico “precisa de +1 pessoa”, cartões contratar × equipe atual, com e sem salário |
| V04 | Folga que gira → fixa + domingo revezado, com vigência, comparação e semana publicada intacta |
| V05 | Semana, ações, comparação e regras em 360/390/430 px sem rolagem horizontal; desktop 1440 px com os quatro blocos na mesma linha |
| V06 | Base IndexedDB da versão anterior abre, guarda cópia “Antes da atualização” e preserva equipe, regras e escala |
| patterns (6) | 5×2/4×3/6×1 com domingo e folgas que giram; 4×3 com folgas fixas; semana personalizada de 3 dias; migração para 4×3 com domingo noturno e vigência |

Também foram atualizados os textos esperados em app, team-theme, upgrade, experience e working-hours (novos nomes: “Trocar folga”, “Faltou alguém”, “Enviar no WhatsApp”, abas de regras).

### Falhas encontradas e correções

1. **V06:** o Chrome pediu `/favicon.ico` ao abrir o SVG usado para criar a base antiga, e o 404 apareceu no console. Era um efeito do teste: o cenário passou a responder esse pedido, sem mudança no app.
2. **working-hours:** em **Horários e regras**, a linha “Segunda a sexta” sumia quando os mínimos dos dias úteis eram diferentes, como Seg 2 · Ter 1. Era um defeito do app: o modo rápido dependia também dos mínimos. Agora depende só de horário e abertura, e mínimos diferentes aparecem resumidos com **Ajustar mínimo por dia**. Há teste unitário novo, e o cenário passou.

Depois das correções, as duas suítes completas foram executadas de novo; os resultados da tabela são dessas execuções finais.

### Limites mantidos

- O custo é estimativa gerencial (salário ÷ divisor × adicional). Não inclui encargos, DSR, adicional noturno, banco de horas nem convenção, e não é certificação trabalhista.
- O diagnóstico de pessoas trabalha com dias inteiros e mínimos por dia; não modela filas por hora nem competências.
- Cada pessoa tem um turno por dia; não há 12×36 nem horário-base permanente diferente por pessoa (só ajustes por data).
- Sem teste em aparelho físico, Safari ou leitor de tela real nesta rodada. Os testes são sintéticos e não equivalem a validação comercial.

## Dimensionamento por horários — 26/11/2026

A versão local agora constrói um plano anônimo de turnos a partir dos horários de funcionamento e confronta lacunas da escala nominal. O build de produção foi atualizado; não houve publicação externa nem alteração da base do usuário.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Regras e integração | **291 testes aprovados**, 15 arquivos; 39 testes novos para horários | `artifacts/staffing-unit.log` |
| Regressão completa no navegador | **52 cenários aprovados**, nenhum ignorado | `artifacts/staffing-e2e-verified.log` |
| Integração final horários→movimento | 12 fluxos de planejamento e dimensionamento revalidados após unificar os dias abertos | `artifacts/staffing-e2e-integration-final.log` |
| Análise estática | Lint aprovado sem erros ou avisos | `artifacts/staffing-lint.log` |
| Compilação e PWA | TypeScript/Vite aprovados; 45 recursos, 1.127,17KiB de cache previsto; worker local de 10,10kB | `artifacts/staffing-build.log` |
| Verificação independente | 72 combinações de horários, postos, dias por pessoa e pausas; cobertura conferida ponto a ponto e limites auditados | `src/tests/staffing.test.ts` |
| Casos adversariais | Madrugada de domingo→segunda, pausa descoberta, descanso semanal real, entradas corrompidas, reserva separada | `src/tests/staffing-adversarial.test.ts` |
| Persistência e compatibilidade | Backup conserva horários/limites, aceita bases anteriores e preserva escala nominal | `src/tests/staffing-integration.test.ts` |
| Escala atual | Lacunas por horário, ausências, feriados, domingo anterior real e ressalva de pausas não posicionadas | `src/tests/staffing-comparison.test.ts` |
| Uso e apresentação | 24h, dois períodos rurais, domingo reduzido, dia fechado, resultado invalidado após edição, CSV anônimo, celular e primeira abertura offline do worker | `e2e/staffing.spec.ts` |
| Revisão visual | 1440×900 e 390×844, tema escuro e tabelas com rolagem interna | `artifacts/staffing-desktop.png`, `artifacts/staffing-mobile-dark.png` |

As primeiras execuções do E2E novo revelaram seletores de teste inadequados para comboboxes e um aviso presente em dois locais. Os seletores foram corrigidos por papel acessível e painel; os fluxos passaram na regressão completa. Depois, a integração entre horários e análise de movimento recebeu dois testes adicionais de domínio e a repetição dos 12 fluxos afetados no build final. Não houve alteração nos critérios para aceitar uma cobertura inválida.

### O que passou a funcionar

- Horários distintos por dia, sete dias abertos, 24h, virada de madrugada, até quatro períodos e quantidades diferentes de pessoas juntas.
- Busca por turnos e sua atribuição a pessoas anônimas, com verificação separada de cobertura, pausas, horas, dias e descanso entre jornadas/semanas.
- Comparação de estratégias que reduz a fragmentação: no exemplo padaria 06h–20h / 2 postos, a primeira montagem de 9 pessoas foi substituída por uma proposta verificada de 6; no exemplo 24h / 2 postos, 13 passaram a 10. São resultados desses exemplos, não percentuais gerais de economia.
- Limite matemático separado de plano viável. Ótimo em quantidade de pessoas é declarado apenas se o plano atinge o limite inferior. Busca sem plano não é tratada como prova de impossibilidade.
- Equipe-base separada da reserva estimada; comparação com o tamanho do cadastro sem presumir que todos tenham a mesma disponibilidade.
- Diagnóstico dos períodos descobertos na escala atual. Ausência de lacunas antes das pausas não é certificação de cobertura real.
- Dias da análise de movimento derivados dos horários quando há estudo de funcionamento, incluindo a continuação da madrugada.
- Execução cancelável fora da interface, cache offline, salvamento de premissas e exportação local do estudo.

### Desempenho medido

Comando: `node artifacts/benchmark-staffing.mjs`. Dez repetições após aquecimento no Intel Core i5-13450HX, Node 24.15; saída em `artifacts/staffing-performance.json`.

| Cenário sintético | Mediana | Máximo observado |
| --- | --- | --- |
| 24h, um posto |26,36ms |38,17ms |
| 24h, dois postos |26,17ms |35,10ms |
|06h–20h, dois postos |13,20ms |17,76ms |
| Dois períodos rurais, dois postos |86,09ms |96,38ms |

Mede CPU neste computador, não aparelhos físicos, renderização ou pior caso. A interface pode cancelar a busca e encerra o worker após 25 segundos sem conclusão. Os testes sintéticos verificam a implementação; não medem precisão comercial ou a demanda de empresas reais.

### Limites mantidos

O plano usa uma semana repetida, grade de 30min, postos intercambiáveis e pessoas com os mesmos limites. Não atribui os turnos gerados a colaboradores reais, não implementa 12×36, competências, folha, jornadas partidas ou garantia de contingência. A escala nominal mantém seu modelo anterior, histórico e publicações. Não há certificação trabalhista nem teste em aparelho físico/Safari nesta rodada. Explicação completa em [Dimensionamento por horários](docs/DIMENSIONAMENTO_HORARIOS.md).


## Evidência anterior — primeira entrega de 26/11/2026

Versão local validada no Windows com Node.js 24.15 e Chrome pelo Playwright. O build em `dist/` contém as novas telas e pode ser aberto pelo iniciador existente. Não houve publicação de site, cobrança, envio de mensagens, instalação de IA remota ou uso de dados reais de clientes nesta rodada.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Análise estática | `npm run lint` aprovado, sem avisos | `artifacts/evolution-lint.log` |
| Regras e persistência | **252 testes aprovados**, 11 arquivos | `artifacts/evolution-unit.log` |
| Compilação e produção | TypeScript e Vite aprovados; PWA com 44 recursos, 1.090,37 KiB de cache previsto | `artifacts/evolution-build.log` |
| Navegador em produção | **46 cenários aprovados**, nenhum ignorado | `artifacts/evolution-e2e-final.log` |
| Planejamento matemático | **12.330 combinações sintéticas**; 17 testes do motor e 40 de integração | `src/tests/planning.test.ts`, `src/tests/planning-integration.test.ts` |
| Três níveis de uso | Cadastro essencial, legado completo, troca reversível, dicas opcionais persistidas | `e2e/experience.spec.ts` |
| Planejamento offline | Primeira abertura da tela após cache, edição, salvamento e recarga sem conexão | Cenário P05 em `e2e/planning.spec.ts` |
| Rascunho protegido | Menu, hash, histórico e tentativa de recarga preservam alterações quando a pessoa decide continuar | Cenário P06 em `e2e/planning.spec.ts` |
| Desktop e celular | Revisão visual dos novos fluxos em 1440 × 900 e 390 × 844; regressão das telas existentes em 360 px | `artifacts/planejamento-continuo-desktop.png`, `artifacts/planejamento-movimento-celular.png`, `artifacts/planejamento-pessoas-celular.png`, `artifacts/experience-mobile.png` |

Nota de 27/11/2026: os arquivos `evolution-lint.log`, `evolution-unit.log` e `evolution-build.log` desta tabela foram sobrescritos por engano na validação da 2.1 e não existem mais localmente; o histórico de versões do OneDrive pode tê-los. Os resultados acima continuam registrados aqui. `evolution-e2e-final.log` está intacto.

A regressão de persistência E08 foi corrigida para voltar explicitamente à semana alterada depois da recarga. O aplicativo abre a semana atual; o teste antigo pressupunha que a data do computador ainda pertencia à semana de 16/11. A execução final acima passou após essa correção, mantendo a comparação integral dos dados salvos.

### O que os novos cenários verificam

- Importação de registros por data brasileira ou ISO, separador de planilha e decimal brasileiro; duplicações, entradas inválidas e excesso de registros são recusados sem alterar a base.
- Média por dia da semana, quantil empírico, dimensionamento por capacidade e avaliação temporal sem usar o dado futuro na própria previsão. Zero é observado; ausência de registro continua desconhecida.
- Aplicação dos mínimos com prévia, preservação da âncora do rodízio, coerência entre dias abertos e limites das horas produtivas. Dias sem dados mantêm os mínimos anteriores.
- Preferência suave separada de indisponibilidade. Mudanças rígidas têm vigência, histórico e migração; restrições futuras não vetam trocas anteriores. Snapshots publicados permanecem protegidos e preferências ficam fora do relatório público.
- Trocas propostas com melhoria de preferências, cobertura preservada, verificação de jornada e descanso na semana e na transição seguinte. O gestor revisa antes de aplicar; a busca não é um otimizador global.
- Estudo de postos contínuos com reserva para ausências, limites de entrada e arredondamento mínimo. Não gera turnos simultâneos nem escala 12×36.
- Ajuda local por regras, sem IA generativa nem envio de informações. Os três níveis de interface não mudam os dados ou suprimem avisos essenciais.

### Medição de custo computacional

Comando reproduzível: `node artifacts/benchmark-planning.mjs`. Resultado em `artifacts/evolution-performance.json`, neste computador com Intel Core i5-13450HX e Node.js 24.15, após uma execução de aquecimento:

| Cálculo sintético | Repetições | Mediana | Maior tempo observado |
| --- | --- | --- | --- |
| Dimensionamento com 3.660 registros | 10 | 5,41 ms | 6,72 ms |
| Avaliação temporal com 3.660 registros | 10 | 71,01 ms | 72,46 ms |
| Busca com 30 pessoas e preferências diferentes, 435 duplas examinadas | 5 | 57,00 ms | 59,53 ms |

Essas medições são de CPU no ambiente descrito. Não medem renderização, interação em aparelho físico, piores históricos de eventos ou latência de rede. O planejamento é carregado em módulo separado; a ajuda local não baixa modelos de IA.

### Limites da evidência

Os testes sintéticos verificam a implementação, não a precisão de previsão em negócios reais. Ainda é necessário coletar dados e avaliar erro, cobertura, tempo poupado e percepção de empresários e colaboradores em pilotos. Os testes mobile emulam tamanho de tela no Chrome; não houve teste em aparelho físico ou Safari/iOS. Não há certificação trabalhista, motor de múltiplos turnos, contas, sincronização ou cobrança. A auditoria de dependências da rodada histórica abaixo não foi repetida nesta entrega.

## Evidência histórica — 21/11/2026

Revisão concluída em **21/11/2026**, no Windows, Node.js 24.15, com Chrome pelo Playwright. As evidências abaixo cobrem a rodada de ampliação das jornadas e a regressão dos fluxos existentes.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| `npm install` | Dependências instaladas; lockfile incluído | `package-lock.json` |
| `npm run lint` | Aprovado, sem erros ou avisos | `artifacts/audit-lint.log` |
| `npm run test` | **195 testes aprovados** em nove arquivos | `artifacts/audit-unit.log` |
| `npm run build` | TypeScript e produção aprovados; PWA gerada | `artifacts/audit-build.log` |
| E2E no build de produção | **37 cenários aprovados**, nenhum ignorado | `artifacts/audit-e2e-final.log` |
| Desktop | 1440 × 900; navegação e ciclo verificados | `artifacts/painel-desktop.png` |
| Celular | 390 × 844 e 360 × 800; todas as telas sem overflow lateral | `artifacts/painel-mobile.png` |
| PNG | Arquivo real de 1080 px, assinatura e dimensões verificadas, revisão visual realizada | `artifacts/relatorio-exportado.png` |
| Impressão | PDF de uma página A4 no cenário de demonstração | `artifacts/relatorio-impressao.pdf` |
| Offline | Recarregar, trocar folgas e persistir sem conexão após cache do build | `artifacts/painel-offline.png` |
| Todas as dependências | `npm audit --json`: **zero vulnerabilidades conhecidas reportadas**, incluindo desenvolvimento | `artifacts/audit-dependencies.json` |
| Agenda ampla | Mês civil, filtros, 1/5/12 semanas por pessoa, expansão, Escape e abrir semana | `artifacts/agenda-mensal.png`, `artifacts/agenda-por-pessoa.png` |
| Gestão | Cobertura, horas base/previstas, folgas por categoria, pendências e snapshots | `src/tests/analytics.test.ts`, `artifacts/analise-gerencial.png` |
| PDF gerencial | Documento isolado; demonstração em três páginas A4 retrato com numeração, revisadas visualmente | `artifacts/relatorio-gerencial.pdf` |
| CSV gerencial | UTF-8, separador brasileiro, números negativos preservados e textos protegidos contra fórmulas | `artifacts/relatorio-gerencial.csv` |
| Carregamento sob demanda | Cadastro e páginas secundárias separados; 42 recursos no cache offline | `artifacts/audit-build.log` |
| Offline das novas telas | Agenda, gestão e relatório público abrem sem conexão após cache, mesmo sem visita anterior a essas telas | E22 em `e2e/upgrade.spec.ts` |
| PNG publicado | Compartilhamento e download byte a byte iguais mesmo após trocar a largura para 360 px | E21 em `e2e/upgrade.spec.ts` |
| Cadastro inicial | De 2 a 30 campos vazios, escolha de modelo/horários/folgas e prévia de um ciclo completo; escolha preservada após recarregar | N01 em `e2e/onboarding.spec.ts`; `artifacts/cadastro-desktop.png`, `artifacts/cadastro-mobile.png`, `artifacts/escala-inicial-mobile.png` |
| Reinício e recuperação | Cancelar não grava; confirmar preserva cópia da unidade anterior, que pode ser restaurada | N02 em `e2e/onboarding.spec.ts` |
| Clientes independentes | Outro contexto de navegador começa vazio; importar backup não sincroniza as bases | N03 em `e2e/onboarding.spec.ts` |
| Demonstração antiga | Apresenta cadastro vazio sem apagar dados antes de confirmar | N04 em `e2e/onboarding.spec.ts` |
| Instalação e persistência | Evento de instalação retido desde a abertura; pedido de armazenamento somente pelo botão, com feedback | N05 em `e2e/onboarding.spec.ts` (APIs simuladas) |

## Funcionalidades verificadas

### Jornadas semanais e otimizações

- 5×2, 4×3, 6×1 e semana personalizada: quantidade de dias, horas líquidas, limites individuais, validação dos dias e operação aos domingos.
- Distribuição de folgas em equipes de 2, 3, 5, 7, 14 e 30 pessoas: quantidade de trabalho/descanso por pessoa e cobertura diária. Dias abertos sem pessoas continuam sinalizados como déficit.
- Troca do conjunto de folgas, conflito com ausência, aceite da pendência, reversão, publicação e restauração de backup. Compensação automática de jornadas fixas não é anunciada como disponível.
- Mudança futura de modelo/dias/horários e tamanho da equipe preservando snapshots e compensações já publicadas. Cadastros legados continuam válidos.
- Turno de domingo que termina na segunda-feira, descanso com semana anterior publicada e sete dias consecutivos após mudança de regra.
- Cadastro móvel nos três modelos, semana personalizada incluindo domingo e relatório gerencial com totais conferidos. Fluxo 4×3 completo com troca, PNG dos sete dias, publicação e recarga.
- Capturas revisadas: `artifacts/modelos-jornadas-claro.png`, `artifacts/modelos-jornadas-escuro.png` e `artifacts/relatorio-4x3.png`.
- Cálculos de sequência, feriados e descanso anterior reutilizados dentro de cada cálculo semanal. Busca de compensação ignora dias sem diferença; prévias obsoletas são rejeitadas antes de repetir a simulação. A suíte final passou sem ampliar os limites de tempo dos testes.

### Fluxos anteriores preservados

- M1 e M2 reproduzem as tabelas canônicas; repetição de ciclos, anos bissextos e viradas de ano.
- 194h e 191h por pessoa em ciclos sem exceções; intervalos descontados corretamente.
- Trocas com antes/depois, preservação de cobertura, busca limitada de compensação e aceite de pendência.
- Ausências, autorização explícita de cobertura menor e solução de ausência + troca em uma confirmação.
- Impossibilidade de colocar pessoas ausentes, de folga ou em unidade fechada em serviço.
- Revisão explícita de semana publicada; snapshots antigos imutáveis; v2 somente com mudança material; comparação de versões.
- Retenção da imagem publicada e de seu horário de geração; notas privadas excluídas de imagem e texto público.
- Mudança futura de modelo/regras preservando publicações; mudanças que invalidam compensações aceitas são bloqueadas ou sinalizadas.
- Feriados anuais com fontes, projeções, decisão operacional, horário especial e remoção registrada.
- IndexedDB, migração, bloqueio de escrita concorrente obsoleta, JSON validado, recuperação automática antes de substituir dados e reversões auditadas.
- React trata nomes como texto; testes cobrem XSS, importação malformada, referências inconsistentes e esquemas inválidos.
- Análise não considera déficit autorizado como cobertura atendida, não inclui dias fora do mês e não certifica equidade de períodos parciais.
- Equilíbrio conferido por categoria de folga (terça, quarta, quinta, sábado), não só pelo total agregado de dias úteis.
- Interface distingue ausência, folga do rodízio e fechamento. As consultas e filtros preservam os dados.
- Cadastro valida nomes distintos, datas, horários e todas as posições do rodízio. Alterar horários/modelo conserva as posições escolhidas. A vigência mínima considera uma configuração que começa no futuro.
- Leitura de um navegador vazio não cria dados de demonstração. Reinício e restauração são transacionais, e revisões impedem sobrescrita por outra aba.
- Aviso de atualização PWA com decisão do gestor; oculto enquanto há gravação em andamento. A instalação e o cache do PWA foram exercitados. A atualização da versão local anterior para esta versão foi verificada manualmente no navegador, mantendo a base existente; não há teste automatizado específico de atualização entre versões.

## Observações técnicas reais

O build registra dois avisos do Rollup sobre comentários de otimização `@__PURE__` dentro do Zod. Os comentários são removidos pelo empacotador; a compilação e a execução passam. Não são erros de código do aplicativo.

A auditoria completa desta rodada retornou **zero vulnerabilidades conhecidas** em todas as categorias, incluindo as ferramentas de desenvolvimento (`artifacts/audit-dependencies.json`). Esse resultado substitui o relatório da rodada anterior e não constitui garantia de ausência de vulnerabilidades desconhecidas.

Os testes mobile usam emulação de tamanho no Chrome. Não foi realizada validação em aparelho físico ou Safari/iOS. O menu nativo de compartilhamento depende do navegador; o download é o fallback implementado. Dados são locais ao endereço/perfil do navegador. Os arquivos de imagem originais não estão embutidos no backup JSON; os snapshots permitem regeneração.

A hospedagem estática está configurada em `.openai/hosting.json`; o aplicativo continua sem servidor de dados, sincronização, autenticação, cobrança ou envio automático pelo WhatsApp. Um link público não verifica pagamento e pode ser repassado. As datas oficiais não substituem confirmação anual/operacional pelo gestor, e cálculos de jornada não certificam conformidade trabalhista.

## Repetir a suíte de produção

```powershell
npm run lint
npm run test
npm run build
$env:CLARA_E2E_PREVIEW = '1'
npm run test:e2e
$env:CLARA_E2E_PREVIEW = $null
```

O modo E2E de produção usa `127.0.0.1:4173` em contextos de navegador isolados. Ele não modifica a base usada pelo gestor em `localhost:5173`.


## Equipe variável e aparência — 18/11/2026

- Testes de domínio percorrem todos os tamanhos de 2 a 30, em ambos os modelos: cobertura, igualdade de folgas, repetição do ciclo, relatório gerencial e publicação/backup.
- Crescimento 5 → 6 e redução 6 → 3 preservam versões anteriores; períodos com mudança de equipe não recebem parecer de ciclo comparável.
- E2E cobre adição/remoção na equipe existente, consulta antes/depois da vigência, cadastro com duas pessoas, troca de folgas, ciclo gerencial e tema persistente em 390 × 844.
- Cores compartilham tokens de superfície, texto, borda e estados. Navegação, campos e avisos têm variantes escuras; relatório compartilhável e impressão usam fundo claro.

- Equipe máxima de 30 pessoas: cadastro, escala, modelos, agenda, análise, relatório com fundo branco e limite de inclusão verificados em navegador. Capturas: `artifacts/analise-tema-escuro.png` e `artifacts/analise-tema-claro.png`.

## Limites por pessoa e virada de dia

- Limite padrão opcional, exceções individuais e edição posterior; valores inválidos rejeitados no cadastro, mutação e backup.
- Horário 22:00–06:00 com 1h de intervalo resulta em 7h líquidas; entrada igual à saída, duração acima de 16h e intervalos inválidos são recusados.
- Descanso calculado com saída no dia seguinte, inclusive sexta/sábado e sábado/segunda; ausência aplicada à data de entrada remove o turno inteiro.
- Publicações guardam os limites vigentes; alterações posteriores não alteram snapshots. Backup preserva turnos noturnos e limites. Revisão com novo limite altera a impressão digital da publicação.
- Relatório e CSV detalham máximo e excesso individual nas semanas completas. Cadastro alerta sobre excessos no ciclo antes de confirmar.
- Fluxo de navegador cobre cadastro noturno de 2 pessoas, limite individual, alerta, relatório, edição dos limites, recarga e mudança futura do horário. Capturas: `artifacts/cadastro-jornada-mobile.png` e `artifacts/limites-relatorio.png`.
- Escalas 12×36, múltiplos turnos simultâneos, conversão de hora noturna e adicionais não são implementados. A interface informa o escopo.

