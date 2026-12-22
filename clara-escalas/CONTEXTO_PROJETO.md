# CLARA — contexto completo para continuidade por qualquer IA

**LEIA ESTE ARQUIVO ANTES DE TRABALHAR NO PROJETO.**

**REGRA PERMANENTE: ESTE ARQUIVO DEVE SER ATUALIZADO SEMPRE.** Toda IA ou pessoa que concluir uma etapa deve atualizar este contexto com o que realmente mudou: implementação, decisões, testes, limitações, pendências e continuidade. Se interromper uma tarefa, registre o estado parcial antes de encerrar. Não deixe recursos futuros descritos como prontos nem limitações já resolvidas como atuais.

Última atualização: **22/12/2026** (CLARA 2.15 — auditoria profunda Rodada 2: correção integral de 30 achados + suíte E2E 123/123). Idioma: português do Brasil. Referência do usuário: America/Sao_Paulo. Este documento orienta a manutenção; não é um mecanismo que executa atualizações sozinho.

## 1. Localização e leitura inicial

- Produto: **CLARA — escala da equipe** (antes “Escalas inteligentes”); pacote clara-escalas, versão declarada 2.15.0 (interface: “CLARA 2.15”).
- Raiz do código (conferida em 19/12/2026): C:/Peojetos/ClaraEscalas/clara-escalas. O repositório Git fica uma pasta acima, em C:/Peojetos/ClaraEscalas (remoto origin no GitHub), junto com o iniciador Iniciar CLARA.cmd e o workflow .github/workflows/pages.yml.
- Pasta antiga: C:/Users/biras/OneDrive/Área de Trabalho/APP_Escala_Loterica ainda existe (conferido em 19/12/2026), mas desde a 2.7 o trabalho acontece no repositório acima. Não foi conferido se as duas pastas estão iguais. O livro da seção 3 foi registrado nessa pasta antiga.
- Execute os comandos na raiz do código. O iniciador fica em ../Iniciar CLARA.cmd.
- Em 22/12/2026, toda a evolução 2.12 → 2.15 (incluindo as Rodadas 1 e 2 de auditoria) foi publicada no GitHub (`origin/main` + tag `v2.15.0`), mantendo a estrutura de pastas original e adicionando os workflows `.github/workflows/ci.yml` (verificação automática em PRs) e `.github/workflows/release.yml` (criação automática de GitHub Release em tags `v*`), além do `.github/workflows/pages.yml` para GitHub Pages. Arquivos-fonte misturam finais de linha CRLF e LF (core.autocrlf=true): edite preservando o final de linha de cada arquivo. Não rode o Prettier em arquivo CRLF (ele converte para LF; aconteceu na 2.6 e foi revertido). No Git Bash desta máquina, `sed -i` também converte CRLF em LF, mesmo quando não casa nada (visto na 2.14 e corrigido): edite arquivos CRLF com a ferramenta de edição. Para conferir, compare `tr -cd '\r' < arquivo | wc -c` com `wc -l` (`grep -c $'\r$'` não é confiável aqui) e use `git ls-files --eol`.
- Caminhos relativos deste documento partem da raiz do código.

Leia este contexto, o [README](README.md), a [validação](VALIDACAO.md) e depois os arquivos da área afetada.

| Documento | Finalidade |
| --- | --- |
| [Dimensionamento por horários](docs/DIMENSIONAMENTO_HORARIOS.md) | Sete dias, 24h, planos de turnos, verificação, reserva e limites |
| [Modelos de planejamento](docs/MODELOS_PLANEJAMENTO.md) | Movimento, estatística, preferências, disponibilidade e fórmulas |
| [Evolução e prioridades](docs/EVOLUCAO_E_PRIORIDADES.md) | Matriz de dores, lacunas e critérios de lançamento |
| [Estratégia comercial](docs/ESTRATEGIA_COMERCIAL.md) | Monetização, preço, aquisição, IA e ciência comportamental |
| PromptMestre.txt | Especificação histórica inicial voltada à lotérica; não representa sozinho o escopo atual |

O PromptMestre.txt também existe na pasta externa. Não recrie o projeto porque esse texto antigo manda começar do zero. Instruções atuais do usuário e evidências atuais prevalecem sobre descrições históricas. Se código e documentação divergirem, investigue e registre, sem inventar uma resolução.

## 2. Intenção do usuário e escopo

O projeto começou para uma lotérica em Vitória da Conquista/BA. O usuário ampliou expressamente o foco para **a maioria dos pequenos negócios que precisam organizar trabalho e descanso**, sem mirar grandes corporações com sistemas robustos.

Exemplos: padarias, comércio, alimentação, postos de gasolina, propriedades rurais e pequenas operações industriais. O negócio pode funcionar sete dias ou 24h; isso não significa que cada funcionário trabalhe sem folga.

O usuário quer:

- Produto real, utilizável e comercializável; mudanças funcionais perceptíveis.
- Sugestões de equipe baseadas em dias, horários, pessoas simultâneas, movimento e capacidade.
- Matemática e estatística verificáveis, explorando combinações sem fingir precisão absoluta.
- Preferências como folgar quinta por compromisso familiar, preservando descanso e privacidade.
- App leve, fluido, intuitivo para empresários pouco familiarizados com gestão; três níveis graduais.
- Insights opcionais de liderança, tempo e pessoas.
- Ganhar dinheiro entregando benefício real a empresários e colaboradores.
- Estratégia de venda online, preço acessível e investigação de ajuda por IA com custo sustentável.

Prefere ação e conclusão do trabalho autorizado, com explicações concretas e sem confirmações repetidas para decisões locais reversíveis. Isso não autoriza enviar mensagens, gastar com anúncios, publicar ou contratar serviços sem instrução correspondente. Não presuma ferramentas, contas ou agentes disponíveis em outra sessão.

O usuário considerou as melhorias anteriores pouco profundas. A evolução mais recente transformou o cálculo isolado de horas em **planos anônimos de turnos conferidos, com diagnóstico da escala atual**. Não reduzir novamente essa solução a uma calculadora isolada.

## 3. Referência comportamental

Livro fornecido: ../ENVIESADOS_ Psicologia e Vieses - Rian Dutra.pdf. Em trabalho anterior foram consultadas páginas PDF 90–92, 108–113 e 142–148. Na versão 2.1 (27/11/2026) foram consultadas as páginas 74–84 (cap. 5, tendência a manter o padrão), 108–125 (cap. 7, excesso de escolhas) e 142–146 (padrões obscuros). O livro fica fora do aplicativo: o build de 27/11 foi conferido sem PDF nem texto do livro. Não incorporar o PDF ao bundle nem reproduzir seu conteúdo.

Aplicações na 2.1: padrões úteis e editáveis (folgas que giram toda semana; modo rápido de horários), uma decisão por etapa, ações com nomes do dia a dia, prévia antes → depois, números com denominador (“3 de 7 dias abaixo do mínimo”) e custo rotulado como estimativa. Sem urgência falsa, culpa ou alertas escondidos.

Na 2.3 (28/11/2026) foram consultados o cap. 1 (ancoragem, páginas 22–33), o cap. 2 (aversão à perda, 34–48), o cap. 6 (enquadramento, 90–107) e o cap. 8 (emoções e heurística do afeto, 130–141), a partir de uma extração local de texto feita só para leitura, fora do projeto. Aplicações: a primeira informação de cada tela é o estado real (títulos diretos no lugar de slogans; quadro do domingo com quem trabalha e quando volta a folgar); sugestão de padrão transparente e editável para os domingos, marcada “sugerido para os domingos” e oferecida com um toque, nunca imposta; números de domingo em frequência (“1 domingo livre a cada 3 semanas”), mais concretos que porcentagens; segurança perto das ações (“nada muda antes da data de início”, semanas publicadas preservadas); aparência calma, quente e reconhecível (papel, tinta, vermelho de folhinha), porque decisões complexas e com pressa tendem a seguir a impressão geral da tela. Sem urgência falsa nem frases que culpam quem recusa a sugestão.

Na 2.4 (28/11/2026) foram consultados o cap. 3 (custos de baixa transparência) e o cap. 4 (custo irrecuperável, progresso e pequenas vitórias), da mesma forma, fora do projeto, e retomados os caps. 1, 6 e 7. Aplicações: hora extra chega aos poucos e passa despercebida, então aparece somada no mês, na mesma conta do salário, com o ponto de equilíbrio (“um salário equivale a cerca de 147 h extras”); a comparação olha só para frente (“horas extras já pagas não entram”); primeiros passos com o primeiro item já feito e progresso visível, sem pontos, troféus, sequência ou contagem regressiva; respostas iniciais do questionário ancoradas nos mínimos que o gestor já salvou, nunca em números inventados; uma pergunta por tela e uma sugestão por vez na semana; números com denominador (“259 de 364 dias”, “4 de 5 pessoas”). O caminho sugerido é marcado, mas os outros continuam visíveis, com os mesmos números.

Na 2.5 (29/11/2026) o livro não foi consultado de novo; seguiram as aplicações já registradas: o estado real primeiro (a escala nunca diz que dá conta quando o mínimo informado não é cumprido, e a conta aparece com denominador: “O mínimo pede 14 dias de trabalho por semana; 2 pessoas × 6 dias entregam 12…”); custo somado no mês, em reais ou em parte de um salário, com o ponto de equilíbrio; um caminho sugerido e os outros a um toque, com os mesmos números; cuidados perto das ações e nada gravado sem confirmação; pacotes mostrados como selo “liberado no teste”, sem bloqueio, escassez falsa ou urgência.

Na 2.6 (30/11/2026) o livro não foi consultado de novo. A rodada de validação reforçou as aplicações registradas: o estado real primeiro e com denominador (o cartão da semana e a sugestão passaram a dizer o mesmo número, com o dia mais apertado: “Na semana do domingo livre, o domingo fica com 10 de 13”); nenhuma promessa que a conta não sustenta (contratar não aparece como solução quando nenhum tamanho de equipe resolve); o que o gestor decidiu é preservado (trocar o regime não rebaixa o mínimo informado); desfazer perto do que se quer desfazer; exceção registrada com motivo, sem esconder a falta.

Direção de design: escolhas simples, apresentação gradual, explicações contextuais e dicas opcionais. Evitar falsa escassez, urgência artificial, culpa, competição entre trabalhadores e cobrança que esconda alertas essenciais. Os modos Essencial/Guiado/Completo são níveis de interface, não os planos comerciais futuros.

## 4. O que está implementado

### Aplicação e escala nominal

- SPA React/TypeScript, responsiva, português, temas claro/escuro.
- Uma unidade, equipe nominal de 2 a 30 pessoas por vigência; pessoas removidas podem permanecer no histórico.
- Cadastro inicial sem nomes reais pré-preenchidos; demonstração explícita e fixtures de teste.
- Modelos M1, M2, 5X2, 4X3, 6X1 e CUSTOM.
- M1/M2: rodízios legados de segunda a sábado, com domingo fechado e ciclo adaptado ao tamanho da equipe. Desde a 2.3 o domingo não fica mais travado: abrir o domingo (ou mudar os dias abertos) troca o regime por 5×2, que mantém 5 dias de trabalho por pessoa, com aviso; no cadastro os rodízios só aparecem quando a empresa abre de segunda a sábado.
- Modelos semanais: domingo possível; folgas fixas, que giram (1, 2 ou 4 semanas) ou fixa + fim de semana revezado (2, 3 ou 4 semanas). Ver “CLARA 2.1” abaixo.
- Semana, quadro por pessoa, agenda mensal/ciclo e análise gerencial.
- Trocas, ausências, prévias de impacto, reversões, auditoria e alertas de cobertura/jornada.
- Turnos atravessando meia-noite, horário próprio para cada dia da semana e limites semanais padrão/individuais; limite diário opcional.
- Feriados com decisão de aberto, fechado, horário especial ou pendente de revisão.
- Publicação versionada, snapshot preservado, revisão explícita e retenção da imagem do relatório.
- PNG, impressão/PDF e CSV conforme a tela. Publicar/compartilhar não comprova entrega ou leitura no WhatsApp.
- Backup/importação, cópias locais de recuperação e proteção contra gravação desatualizada.
- PWA e funcionamento offline após cache; páginas secundárias e diálogos sob demanda (diálogos pré-carregados quando o navegador fica ocioso).

### CLARA 2.1 — horários por dia, folgas, edição direta e custos (27/11/2026)

- **Horário por dia** (segunda = 0 … domingo = 6): abertura, entrada, saída, intervalo, mínimo de pessoas e madrugada. Modo rápido “Segunda a sexta / Sábado / Domingo” com **Personalizar horário por dia da semana**. Mínimos diferentes entre dias úteis não bloqueiam o modo rápido: aparecem resumidos, com **Ajustar mínimo por dia**. Componente: DayScheduleEditor.
- **Regimes** 5×2, 4×3, 6×1, M1, M2 e CUSTOM (1–6 dias) com horas líquidas exatas por dia. Regras permanentes valem de uma segunda-feira em diante (Horários e regras; Modelos → Configurar …), preservando semanas anteriores e publicações.
- **Folgas** (RestPlanEditor): fixas, com acordos individuais opcionais; que giram a cada 1, 2 ou 4 semanas (padrão: toda semana); ou híbridas, com folga fixa em dia útil mais domingo, ou sábado e domingo, a cada 2, 3 ou 4 semanas. Determinístico pela âncora/vigência. Transparência: linha de ritmo e próxima virada na Semana, faixa e fins de semana livres em 4/8/12 semanas na Agenda, ritmo na Gestão e no relatório, comparação fixa × que gira em 8 semanas.
- **Edição direta** (QuickEditDialog), por pessoa ou por dia: Trocar folga, Marcar falta ou férias, Mudar horário só da pessoa neste dia, Mudar horário deste dia, Chamar para trabalhar neste dia, Ver horas da semana, Cobrir com hora extra, Cobrir todos os dias com falta, Chamar alguém de folga. Prévia antes → depois; eventos auditáveis e reversíveis (ShiftEvent, ExtraEvent); semana publicada exige revisão, e o novo envio vira “ATUALIZADA · vN”.
- **Semana em 5 segundos**: quatro blocos (gente suficiente?, hoje/primeiro dia, hora extra prevista, equipe avisada?), diagnóstico com **Resolver** e **Comparar contratar × hora extra**, seção “Quem trabalha e quem folga”, botões **Trocar folga** e **Faltou alguém**. Essencial mostra sempre os alertas graves; só recolhe avisos comuns quando passam de 3. Menu Essencial: Semana, Equipe, Relatório; atalhos no celular: Semana, Enviar, Equipe.
- **Contratar × hora extra** (capacity.ts, CapacityPanel): mínimo pela conta, plano conferido com arranjo real, reserva (15% padrão), frase “Precisa de +X pessoa(s)…”; cenários “Contratar +N” e “Operar com a equipe atual” com horas extras por semana/mês e custo quando há salário. Na 2.5 os dois cenários deram lugar às opções de cobertura (seção “CLARA 2.5”); os três números continuam.
- **Horas extras e custos** (overtime.ts; Configurações → Custos e horas extras): por pessoa, semana e mês; limite diário opcional antes do semanal; adicional 50% normal e 100% domingo/feriado editáveis; divisor 220h; salário padrão ou individual. Estimativa gerencial sem adicional noturno nem certificação; desde a 2.5, encargos e reflexo no descanso semanal são opcionais.
- **Privacidade financeira por construção**: salários só em settings.costs; nada em Employee, Week, snapshots, relatório da equipe (PNG, impressão/PDF, texto do WhatsApp). Teste dedicado procura “R$”, “salár”, “custo”, “hora extra”, “divisor” e o valor do salário no relatório e no texto.
- **Relatório da equipe**: versão (v1 / ATUALIZADA · vN), ritmo de folgas, selo “Horário diferente”, domingo/feriado destacados, horário individual “Nome (hh:mm – hh:mm)”.
- **Design**: contraste AA do texto secundário nos dois temas, foco visível, alvos de toque ≥ 44px em telas de toque, transições de 160ms com respeito a prefers-reduced-motion, 360–430px sem rolagem horizontal, blocos em uma linha no desktop de 1440px.
- **Compatibilidade**: dados no esquema 2 (aceita 1), backup 1|2 (grava 2), Dexie versão 3 com cópia “Antes da atualização do app”. weekdayShift/saturdayShift e weeklyPattern antigos são lidos como horários de sete dias e folgas fixas equivalentes, sem regravar publicações nem mudar fingerprints.

### CLARA 2.2 — desempenho com histórico longo (27/11/2026)

Mesmo comportamento da 2.1, com menos trabalho por tela e por decisão. Sem mudança de regras, dados, esquema (2), IndexedDB (versão 3), backups ou fingerprints; não há migração.

- **Utilitários memoizados** (dates.ts, hours.ts, components/format.ts, overtime.formatMoney): datas civis, segundas-feiras, horários e formatos de data e moeda guardam resultados e formatadores. Só entradas válidas entram no cache; as inválidas continuam lançando o mesmo erro. Os caches são limitados e reiniciam ao encher.
- **Índice do motor** (EngineIndex em engine.ts): ausências por pessoa, feriados por data, publicação mais recente por semana, revisões, regra por semana, ajustes por data, trocas por semana e pendência de compensação por troca, montados sob demanda para um estado dos dados. getLiveWeek, getWeek, compensationUnsafe, assignmentsForWeek e isAbsent aceitam um índice opcional; sem ele, criam um por chamada. Leituras em lote (análise, agenda, resumo do ciclo, planejamento, mudança de regras, prévia de modelos) compartilham um índice.
- **Validação com índices** (schema.ts): mesmas regras, na mesma ordem e com as mesmas mensagens; eventos por ID, decisões por data e contextos de autorização lidos uma vez.
- **Origem das prévias** (shared.previewSource e samePreviewSource; campo `source` das prévias, que substituiu `fingerprint`): a mesma base é reconhecida pela referência e por contagens que mudariam numa edição no lugar; uma base diferente é comparada pelo conteúdo, como o fingerprint em JSON fazia.
- **Cópia de decisão** (shared.cloneData): structuredClone de tudo, menos os objetos de publicação, compartilhados por serem imutáveis; a lista é nova.
- **Carregamento:** diálogos sob demanda, pré-carregados na ociosidade; html-to-image só ao gerar o PNG (features/report/download.ts separa o download de arquivos); convite de instalação guardado por components/installation.ts, com a ajuda do aparelho carregada na tela de Equipe; fonte Inter só com latin e latin-ext (styles/fonts.css); leitura da base iniciada antes da primeira renderização (db.preloadSavedData).
- **Renderização** (styles/performance.css): `content-visibility: auto` em dias, horas da equipe, seções da análise e registros do histórico; a impressão mostra tudo. Histórico em páginas de 60, das mais recentes para as mais antigas. A prévia de mudança de modelo calcula cada semana uma vez.

### CLARA 2.3 — domingo e identidade visual (28/11/2026)

Pedido do usuário: resolver a questão do domingo, porque muitas empresas abrem e funcionam no domingo, e deixar a interface menos “com cara de IA”, mais confortável, intuitiva, bonita e polida, com base no livro (ver seção 3).

**Domingo (funcional)**

- Causa encontrada: o regime padrão do cadastro (M2) travava o domingo como fechado e bloqueava a escolha dos dias abertos até a pessoa trocar o regime mais abaixo; o mesmo bloqueio existia em Horários e regras. Além disso, nas folgas que giram com mínimos iguais em todos os dias, a distribuição desempata pelos primeiros dias da semana e quase nunca dá folga no domingo: em 7 dias abertos, alguém podia trabalhar todos os domingos.
- Domingo destravado no cadastro e em Horários e regras (DayScheduleEditor sem bloqueio). Abrir o domingo num rodízio 01/02 passa para 5×2 (ou personalizado, se ficarem menos de 5 dias), com aviso; o regime pode ser trocado em seguida.
- **Regra de domingo livre** (settings.sundayRestWeeks, opcional; ausente = 3): 1 domingo livre a cada 3 semanas (comércio, Lei 10.101/2000, art. 6º), a cada 2 semanas (revezamento quinzenal; CLT, art. 386, para mulheres), a cada 7 semanas (demais atividades, Portaria MTP 671/2021) ou não acompanhar. Regra W = em quaisquer W semanas seguidas há pelo menos um domingo sem trabalho; domingo fechado, falta ou férias contam como domingo sem trabalho. É aviso, não bloqueio, e não certifica CLT/CCT. Escolhida no cadastro (etapa Folgas) e em Equipe → Horários e regras; o modal de Modelos só a mostra.
- **Sugestão de folgas para os domingos** (components/restChoice.ts, recommendRestChoice): com o domingo aberto, mantém as folgas que giram quando já cumprem a regra, sem sequência acima de 6 dias e com os mínimos; senão sugere a primeira opção que cumpre (em geral folga fixa + domingo livre a cada 3 semanas). No cadastro vale até a pessoa escolher outra; em regras existentes só aparece o botão “Usar a sugestão”. Teste: toda sugestão de 2 a 30 pessoas, 4, 5 ou 6 dias, cumpre a regra do comércio sem passar de 6 dias seguidos.
- **Editor de folgas** (RestPlanEditor): bloco “Domingos” com a frequência do jeito escolhido (“1 domingo livre a cada 3 semanas”, “alguém nunca folga no domingo”), dentro/fora da regra, seletor da regra e sugestão; a comparação em 8 semanas mostra a frequência de domingo de cada opção.
- **Semana**: quadro “Domingo, dd de mês” (SundayPanel) com quem trabalha e quem folga, domingos seguidos, próximo domingo livre e aviso quando alguém chega ao limite da regra, nesta semana ou nas próximas 12; tocar na pessoa abre a edição direta do domingo. Domingo fechado mostra “fechado, sem início de turno” e **Abrir aos domingos** (vai para Horários e regras).
- **Análise gerencial**: coluna “Domingos trabalhados” com a maior sequência no período e “fora da regra”; o CSV ganhou “Domingos trabalhados” e “Domingos seguidos (máx.)” no fim (colunas anteriores inalteradas).
- Domínio: domain/sundayRules.ts (regras, frequência do plano: planSundayRun) e domain/sundays.ts (sundayOverview, só leitura, com um EngineIndex por cálculo). O motor (engine.ts) não mudou: semanas, alertas, publicações e fingerprints são os mesmos.

**Identidade visual**

- Conceito “folhinha”: a escala pregada na parede. Papel quente (#f6f3ec), tinta (#1d211f), verde-pinho para o que se faz (#1f5f4f), vermelho de calendário para domingos e feriados (#b13b2b), marca-texto amarelo para “hoje”. Tema escuro “lousa” (#131614). Saiu o violeta genérico.
- Tipografia: Archivo Variable (Omnibus-Type, só eixo de peso, latin + latin-ext) para títulos, datas e números; Inter continua no texto. Dependência nova: @fontsource-variable/archivo.
- Marca: ícone de folhinha com sete dias, um de folga (claro) e o domingo vermelho, no app, no relatório da equipe e nos ícones do PWA (public/icon*.png, icon.svg, apple-touch-icon; cópias da 2.2 em artifacts/ui-v23/icons-2.2/). Saiu o ícone de brilho.
- Cores: as 862 cores dos CSS foram convertidas por script (violeta → pinho; cinzas azulados → cinzas quentes) mantendo a luminância relativa, ou seja, o mesmo contraste; tokens, tipografia, menu, semana, domingo e controles em styles/identity.css (carregado por último). Cadastro e relatório têm regras próprias no fim de onboarding.css e report.css.
- Interface: títulos diretos iguais aos do menu (Agenda e ciclo, Ajustes e histórico, Feriados, Análise gerencial, Modelos de escala, Planejar equipe, Equipe e preferências, Relatório da equipe); sem os slogans e sem rótulos em caixa-alta espaçada; menu lateral claro com letras maiores; resumo da semana em uma faixa única; dias como folhas de calendário com número grande, domingo e feriado em vermelho, dia fechado hachurado e “hoje” marcado; cadastro com uma folhinha ao vivo que mostra empresa, dias abertos, horários e equipe enquanto se preenche (no lugar da ilustração decorativa); cartão de regime inteiro clicável.

### CLARA 2.4 — movimento, sugestões e guia (28/11/2026)

Pedido do usuário: insights simples e rápidos; um tutorial básico, opcional; cálculo e estatística rodando no app para ajustar as escalas com a máxima eficiência; um questionário rápido sobre dias mais fracos e mais movimentados, épocas do mês e do ano, formando o perfil do cliente e da equipe; dizer se vale mais pagar hora extra ou contratar. Tudo simples, fácil, intuitivo e bonito na interface, com os cálculos complexos em segundo plano.

**Perfil de movimento** (settings.demandProfile, opcional; domain/demandProfile.ts)

- weekdays[7], monthParts[3] (dias 1–10, 11–20, 21 ao fim) e months[12] com níveis −1 (mais calmo), 0 (normal) e 1 (mais cheio); holidayEves (véspera de feriado mais cheia); calmPeople ≤ normalPeople ≤ busyPeople (1 a 30); note (até 500 caracteres, privada); updatedAt. Validado por validateDemandProfile no esquema (superRefine) e em updateSettings. Esquema continua 2; bases e backups sem o campo seguem válidos.
- É percepção do gestor, só gerencial: as telas dizem “pelo que você contou” e não misturam o perfil com o movimento registrado em Planejar equipe, que aparece apenas numa comparação (com 7 ou mais registros e todos os dias abertos amostrados: domain/profileRecords.ts).
- Questionário “Como é o seu movimento?” (features/suggestions/ProfileQuestionnaire.tsx): Semana, Mês, Ano, Pessoas e Resumo (na 2.5, Negócio no início e Cobertura antes do Resumo), uma pergunta por tela, figura ao vivo e rodapé fixo. As primeiras respostas (startingProfile) vêm dos mínimos salvos: contagens pelo menor, mediano e maior mínimo dos dias abertos, e cada dia começa no tipo mais cheio cujo número cabe no mínimo daquele dia; assim, não responder nada nunca pede mais gente que as regras. Dica quando há dias ou épocas marcados como calmos (ou cheios) com o mesmo número de um dia normal.

**Análise em segundo plano** (domain/profileFit.ts; features/suggestions/fit.worker.ts e useFitAnalysis.ts)

- Roda num Web Worker de módulo, com resultado guardado por entrada (a semana e a página de sugestões compartilham o cálculo); sem worker, a mesma função carrega sob demanda na página. A entrada (fitInputFor, domain/profileInsights.ts) é pequena e clonável: perfil, regra em vigor a partir da primeira segunda-feira possível para uma mudança, equipe, indisponibilidades recorrentes, preferências, limites, custos e feriados das próximas 52 semanas. Rodízios 01/02 são lidos como o rodízio semanal equivalente (domain/fitPlan.ts, rotationAsPlan).
- Calcula, para cada data das próximas 52 semanas, quantas pessoas o perfil pede e quantas a escala regular põe (sem faltas nem ajustes pontuais); sugere a menor mudança de folgas (seção 5); simula reforços em dia de folga e uma contratação; escolhe o veredito.
- Tempo medido nos testes: 1 a 19 ms por análise no desktop (6 a 30 pessoas). O motor fica fora do pacote inicial (só o worker e um bloco sob demanda o carregam).

**Telas**

- **Sugestões** (features/suggestions/SuggestionsView.tsx; menu logo abaixo de Semana, também no modo Essencial): quatro números do momento (dias com o mínimo nas próximas 4 semanas, hora extra prevista, dias que pedem reforço em 8 semanas, ausências marcadas); sem perfil, convite para responder. Com perfil: **Mais gente nos dias cheios** (rebalanceamento com antes e depois por dia, medidores com denominador, quem muda de folga, mínimo que muda e por quê, escolha entre 8 segundas-feiras e confirmação; vira uma regra com vigência via changeModel; rodízio 01/02 passa a 5×2 que gira toda semana); **Semanas que pedem reforço** (8 semanas, só dias de hoje em diante, contando faltas, férias, feriados, trocas e chamadas; tocar no dia abre a edição direta daquele dia); **Hora extra ou contratar?** (equipe atual × contratar 1 pessoa × temporário só no pico, com o sugerido marcado, ponto de equilíbrio, notas de cansaço, de hora extra estrutural e de carga semanal ausente; “Só para a gestão”); **Férias** (meses calmos, meses cheios e férias marcadas que caem em meses cheios); comparação com os registros de movimento; “Como a Clara calcula”. Ao lado, o resumo do movimento (no celular, depois das sugestões).
- **Semana**: marca por dia (components/DayKind.tsx: calmo tracejado, cheio, pico); uma sugestão por vez (features/WeekInsight.tsx e weekInsightChoice.ts): sem perfil, o convite; depois, o dia desta semana, de hoje em diante, com menos gente do que o movimento pede apesar do mínimo cumprido (“Reforçar este dia” abre a edição direta); senão, o rebalanceamento. Ocultável na sessão. **Primeiros passos** (features/FirstSteps.tsx) nos 21 dias após o cadastro, fora da demonstração: Criar a escala (já feito), Conhecer a Clara, Contar como é o movimento, Enviar a primeira semana; ocultável.
- **Guia rápido** (features/guide/QuickGuide.tsx, em “Como usar a Clara” e nos primeiros passos): seis passos de um minuto com desenho da tela e atalho (semana, tocar para ajustar, enviar, movimento, agenda, dados) e cinco dúvidas comuns. Substituiu a ajuda anterior desse botão.
- Marcas de interface ficam só no navegador, fora dos dados e do backup: clara.guide.seen e clara.firstSteps.hidden (localStorage), clara.insight.hidden (sessionStorage).

### CLARA 2.5 — o mínimo vem do gestor; hora extra, folguista e custos (29/11/2026)

Pedido do usuário: refinar o modelo matemático e estatístico para escalas mais precisas e otimizadas com os dados do cliente; um formulário com perguntas básicas para variáveis extras; testar todas as possibilidades à procura de erros e coisas sem sentido. Caso relatado: “coloquei que precisaria de 2 funcionários, 6 dias na semana, deu o suficiente e praticamente deu folga todos os dias. Isso não é possível. Eu preciso deles trabalhando, mesmo que eu tenha que pagar hora extra.” Mostrar quanto a hora extra custa a mais, cuidados, dicas e se é melhor contratar; recursos de pacotes mais caros, mas tudo liberado na fase de teste; considerar folgas, feriados, estilo e modelo do negócio; complexidade escondida, fácil de mexer.

**Causa do caso relatado.** O cadastro não perguntava quantas pessoas o negócio precisa: sem mínimos digitados, valiam os mínimos sugeridos pela própria equipe (suggestedMinimums), e a tela dizia que a equipe cobria “o mínimo” que ela mesma definia. Com 2 pessoas em 6×1 e 7 dias abertos, cada dia com 1 pessoa “cumpria”.

**Cadastro (OnboardingWizard).** Etapa 1 ganhou a pergunta obrigatória “Quantas pessoas precisam estar trabalhando ao mesmo tempo?” (opções de 1 até min(equipe, 12), “Mais…” acima de 12 e **Ainda não sei**, que mantém o comportamento anterior e diz isso na tela) e o campo opcional “Tipo de negócio”. A resposta vira o mínimo dos dias abertos; a etapa 2 mostra os mínimos por dia (abrir um dia leva a resposta; trocar o regime a mantém). A etapa 3 mostra a situação honesta (título e conta do conselho de cobertura), as opções compactas e “Salário médio por pessoa (opcional)”, gravado só em settings.costs. O detalhe “Ajustar quantas pessoas precisam trabalhar em cada dia” continua disponível.

**Conselho de cobertura** (domain/coverageAdvisor.ts, puro; domain/coveragePlan.ts liga aos dados e às ações; features/capacity/CoverageOptions.tsx e coverage.css). Lê a regra da semana (equipe, dias abertos, mínimos, turnos líquidos, folgas de cada pessoa em cada semana do ciclo até 12, indisponibilidades recorrentes, limites, custos, preferência do gestor, regra de domingo e ritmo das folgas) e devolve: situação (dá conta / reorganizar resolve / faltam X dias de trabalho por semana), pessoas por dia na pior semana, caminhos com custo, cuidados e dicas. Caminhos: **Chamar em dia de folga (hora extra)**, **Passar para 6×1** (ou mais dias), **Contratar um folguista (meio período)**, **Contratar N pessoas**, **Ficar com menos gente em alguns dias** (sempre “não cobre tudo”) e **Reorganizar as folgas**. Um caminho vem marcado como Sugerido; os outros ficam a um toque, com os mesmos números. Matemática na seção 5.

**Ações, sempre com confirmação.** “Planejar a hora extra das próximas 4 semanas” mostra chamadas, horas e custo e só grava em “Confirmar as chamadas” (eventos extra auditáveis e reversíveis; semanas enviadas sem revisão e semanas que a hora extra não cobre por inteiro ficam de fora, com o motivo). “Reorganizar as folgas”, “Mudar para N dias de trabalho” e “Aceitar menos gente nesses dias” pedem a segunda-feira de início e viram regra com vigência (changeModel). “Cadastrar quem entrar” abre Equipe. Depois de confirmar, o painel fecha e a semana mostra o resultado.

**Onde aparece.** Cadastro (etapa 3); Comparar contratar × hora extra (CapacityPanel, no lugar dos cartões da 2.1; os três números continuam); Sugestões (seção “Como ter o mínimo todos os dias”, com ou sem perfil); Semana (linha “Sugestão: … · custo” no diagnóstico, calculada depois de a semana aparecer e carregada sob demanda).

**Custos** (overtime.ts, laborRules.ts; Equipe → Custos e horas extras e questionário). settings.costs ganhou chargesPercent (0–150%, opcional; atalhos: Só o salário, Simples Nacional ≈ 29%, Lucro presumido ou real ≈ 62%, Outro valor) e overtimeReflex (reflexo da hora extra frequente no descanso semanal, ≈ +1/6). Contratar e hora extra usam a mesma conta (employerCost, overtimeFactor, breakEvenHours); a nota do painel diz o que entra.

**Questionário com sete perguntas** (ProfileQuestionnaire): Negócio (15 ramos com padrões comuns de dias, épocas e meses, aplicados como ponto de partida editável; domain/segments.ts), Semana, Mês, Ano, Pessoas, **Cobertura** (quando faltar gente: pagar hora extra, contratar ou ficar com menos gente; hora extra por pessoa por semana, 0–20 h, com aviso acima de 10 h; folguista aceito ou não; salário e encargos) e Resumo. Grava settings.staffingPolicy, settings.businessSegment e, quando informados, os custos.

**Hora extra × contratar (Sugestões, profileFit.ts).** Veredito novo “part-time”: um folguista de meio período nos dias da semana que mais faltam, até 30 h, quando cobre tão bem quanto o caminho escolhido e custa menos; cartão “Folguista de meio período”. Contratação e temporário passaram a usar salário com encargos.

**Pacotes** (domain/plans.ts): Essencial (escala e relatório), Profissional (movimento, ramos, planejamento) e Premium (conselho de cobertura, custos, plano de hora extra, mais dias, folguista). Com TEST_PHASE_ALL_UNLOCKED = true nada é bloqueado; os recursos pagos mostram o selo “Premium · liberado no teste” (ou “Profissional · …”). Não há cobrança, conta ou licença.

**Correções feitas pelos testes desta rodada** (detalhes em VALIDACAO.md): o planejador de hora extra podia tirar a única folga da semana quando a sequência já tinha 7 dias (suggestOvertimeCover agora compara a maior sequência antes e depois); na folga híbrida, o domingo livre mantém a folga do dia útil, e o conselho ignorava essas folgas a mais ao prometer “reorganizar”, “menos gente”, “mais dias” e “contratar” (agora usa o mesmo plano que a ação monta); chamadas planejadas podiam tirar o domingo livre que a regra pede (agora nunca criam nem antecipam a quebra da regra, no conselho e no planejador real, que também atende “Cobrir com hora extra”).

### CLARA 2.6 — validação ampla e refinamentos (30/11 a 01/12/2026)

Pedido do usuário: uma validação “ultra complexa”, com todos os cenários e possibilidades, clicando em tudo como uma equipe de teste completa, para verificar coerência, funcionalidades e erros; entender cada problema, escolher a melhor solução e já aplicá-la.

**Como foi testado.** Equipe de teste automatizada e local (artifacts/v26/explore, fora do Git e das suítes oficiais): 14 bases extremas × 10 telas, clicando em cada controle e em cada janela, em 1440 × 900 e 360 × 800, com auditoria de contraste nos temas claro e escuro; 18 cadastros feitos pela interface; jornadas de ponta a ponta; varredura de 7.392 combinações no domínio. Números, erros e ocorrências em VALIDACAO.md (“Validação ampla e refinamentos 2.6”).

**Correções no domínio**

- sundays.ts: voltar para a semana anterior ao início, em empresa aberta no domingo, derrubava a tela (“Cannot read properties of null (reading 'employees')”); sundayOverview devolve um quadro vazio quando não há semana.
- capacity.ts (diagnoseCapacity) segue a mesma regra do conselho de cobertura: na folga híbrida, folgas fixas só fora do fim de semana e as voltas do fim de semana livre; indisponibilidades recorrentes somadas ao mínimo do dia; conferência do arranjo atual no ciclo (até 12 semanas). Campos novos: tightestDay (dia mais apertado e motivo: “weekend-turn” ou “unavailable”), weekendTurn e noPlanWithin (nenhum tamanho de equipe até max(mínimo pela conta, 60) resolve). Antes, o cartão podia dizer “+1 pessoa” e a sugestão “Contratar 5 pessoas”.
- coverageAdvisor.ts: contratar confere a equipe nova; se ainda falta, não promete cobrir (“Mesmo com N pessoas em k dias por semana, este jeito de folgar deixa dias abaixo do mínimo”, com o cuidado de mudar os dias de trabalho ou o jeito de folgar). Antes prometia, por exemplo, “Contratar 48 pessoas” cobrindo tudo. O texto da hora extra diz que é a soma da equipe e, quando fracionário, uma média.
- rulesDraft.ts: keptCoverage e usualMinimum substituem draftCoverage. Trocar o regime (Horários e regras, Modelos de escala) ou abrir e fechar dias mantém os mínimos informados; o dia que abre recebe o mínimo mais comum; o dia fechado fica com 0; nada passa do tamanho da equipe. mutations.changeTeam, nos rodízios 01/02, também mantém o mínimo.
- mutations.ts: previewUndo(data, eventId?) e undoLast(data, motivo?, eventId?) desfazem um ajuste específico (falta, chamada, horário; trocas e compensações seguem a ordem, como antes); authorizeWeek(data, monday, motivo) autoriza os dias abaixo do mínimo de uma semana, com o mesmo override de authorizeCoverage.
- engine.ts: só a concordância da mensagem de cobertura (“1 pessoa em serviço”); decisões e fingerprints iguais (os fingerprints não incluem mensagens).
- components/format.ts: restingOnly (quem folga, sem quem está ausente no dia), usado na semana, edição direta, quadro do domingo, agenda, relatório da equipe (imagem e texto) e comparação de revisões. Quem está de férias no dia da folga aparece uma vez, como ausente.
- dates.ts: civilDateOf(instante) dá a data civil em America/Bahia de um horário gravado (todayCivil passou a usá-la). “Respondido em” (Sugestões) e o nome do arquivo de backup cortavam o texto ISO, em UTC, e mostravam o dia seguinte depois das 21 h.

**Interface**

- Semana: faixa “A escala começa em … Esta semana vem antes do início: é só uma projeção do rodízio” com “Ir para a primeira semana”; nomes em Ausentes viraram botões (“Nome, ausente: ver ações”); cartão do diagnóstico com o dia mais apertado e denominador; quadro do domingo com “N trabalham · M folgam · K ausente(s)”.
- Edição direta (QuickEditDialog): grupo “Desfazer um ajuste” (Desfazer a falta, as férias, o afastamento ou a ausência; Cancelar a chamada extra; Voltar ao horário normal), desabilitado em semana publicada, sempre pela prévia “Desfazer com segurança”, que diz o que acontece em cada caso (UndoPreview.kind: a troca e suas compensações; a pessoa volta à escala nos dias da ausência; volta a folgar no dia da chamada; o horário volta ao que era antes).
- Relatório da equipe: quando só dias abaixo do mínimo impedem a publicação (sem feriado pendente nem outro erro), “Autorizar esta semana com menos gente”, com motivo de 5 a 300 caracteres que fica só no histórico da gestão; a falta continua visível como exceção autorizada.
- components/NumberInput.tsx: campo numérico que guarda o texto enquanto se digita (apagar não grava 1; acima do máximo mostra o máximo), usado nos mínimos (DayScheduleEditor e cadastro) e nos encargos do questionário.
- CapacityPanel: “Plano conferido” diz o que conta (domingo ou fim de semana livre que gira, quem não pode trabalhar em alguns dias). Sugestões: nota de custo conforme os dados (encargos, reflexo, sem adicional noturno), “salário com encargos de quem entra”, plurais.
- Cadastro: título da etapa 3 “Folgas e cobertura da equipe” (repetia o subtítulo). Contraste AA nos dois temas, nas telas e nas janelas (avisos, selos, feriados pendentes e dias da semana dos feriados, abas, células da análise, título e linha verde das prévias, textos pequenos; styles/identity.css; o “·” decorativo da semana ficou aria-hidden); a folha do relatório é papel com tinta escura também no tema escuro e na imagem PNG (report.css). Rodapé “versão 2.6”.

Sem mudança de esquema (2), IndexedDB (versão 3), backup ou fingerprints; nenhuma dependência nova.

### CLARA 2.7 — carga cheia e painel de horas (05 a 07/12/2026)

Pedido do usuário: o empresário quer a equipe trabalhando a carga contratada e ver semana e mês com horas cobertas e o máximo. Desenho e plano em docs/superpowers/.

- **Manter carga cheia** (`RestPlan.turnSlots`, opcional): na folga híbrida, a semana da vez troca folgas de dia útil pelo fim de semana quando a sequência fica em até 6 dias. `withKeptLoad` é a única função que calcula o campo; todo código que muda `slots` ou a equipe deve chamá-la de novo. Ausente = comportamento anterior. Preferência de folga é lida de settings.planning (sem vigência); indisponibilidade, da versão vigente.
- Telas: chave no editor de folgas, prévia por pessoa (KeepLoadPreview), aviso dispensável na Semana (KeepLoadNotice, marca só no navegador).
- Capacidade, conselho e sugestões montam o mesmo plano hipotético quando a opção está ligada.
- **Painel de horas** (domain/hoursPanel.ts, features/hours): Semana / Mês na tela da semana.

Sem mudança de esquema (2) nem de IndexedDB (3); campo opcional novo no plano de folgas. Nenhuma dependência nova.

### CLARA 2.8 — folga avulsa, jornada própria e equipes (07/12/2026)

O usuário delegou as decisões (“sem me perguntar”) para os itens 2 a 5 da lista de 05/12.

- **Folga avulsa:** evento `dayoff` (data, pessoa, `coverId?`, `compensateDate?`), um registro e um desfazer. No dia calculado, `dayOff` (pessoa também em `off`); cobertura e compensação entram em `extra`.
- **Jornada própria:** `settings.standingShifts` datado e só acrescentado (domain/standingShifts.ts). Precedência: horário avulso da pessoa, horário avulso do dia ou especial de feriado, jornada própria, horário da unidade. `Employee.team` é só um rótulo para filtrar o painel.
- **Antes de contratar:** idleHoursBeforeHiring no cartão de capacidade; não aplica nada.
- Não feito: dias e regime de folga próprios por equipe (exige mudar o motor), dimensionamento por faixa de horário com jornadas individuais, redesenho do cadastro e do visual (precisa da avaliação do usuário).

Esquema 2 e IndexedDB 3 inalterados; campos opcionais novos. Uma versão anterior do app não abre backup que contenha folga avulsa.

### CLARA 2.14 — auditoria das contas: hora extra, feriados, reorganização das folgas e lei (20/12/2026)

Pedido do usuário (20/12/2026), em duas etapas:
1. `/gaia`: auditoria global do domínio, só leitura. O relatório trouxe 10 achados confirmados por teste e itens menores; nada foi editado nessa etapa.
2. “Corrigir tudo”, com estas decisões dele:
   - ponto 1: quem sabe quantos dias e quantas pessoas a empresa consegue é o gestor. A Clara orienta e pede ciência, não proíbe;
   - feriados: a empresa abre o calendário e marca os dias em que fecha ou abre, com uma sugestão pronta de só feriados nacionais (uma propriedade rural quase não para) e autonomia total;
   - o ponto 5 (reorganizar as folgas) é o objetivo principal;
   - “facilidade é a chave do sucesso”.

Correções, ponto a ponto. Os testes estão em src/tests/audit-fixes.test.ts (30) e src/tests/reorganize.test.ts (6).

1. **Plano de hora extra e EC 141** (capacity.ts `suggestOvertimeCover`; coveragePlan.ts `planCoverCalls` e `applyCoverCalls`; coverageAdvisor; CoverageOptions.tsx):
   - quem ainda cabe nos dias da lei (5 com a EC 141, sem acordo) é chamado primeiro, mesmo que custe mais hora extra;
   - chamada além desses dias só entra quando ninguém dentro da lei cobre, e vem marcada (`beyondLaw`, `workDays`);
   - o plano traz `lawWorkDays` e `lawNotes`. Com nota, `applyCoverCalls(data, plan, { acknowledgeLaw: true })` é obrigatório; sem isso, a função lança um erro que cita a EC 141/2026;
   - a caixa mostra quem passa dos dias e pede “Estou ciente e decido manter essas chamadas.”;
   - no fluxo do conselho, a chamada além da lei custa `LAW_CALL` (10⁷) a mais;
   - antes da EC 141 (6 dias permitidos), nada é marcado.
2. **Ponto facultativo e calendário de feriados:**
   - `isOfficialHoliday` (overtime.ts): no custo, só feriado nacional, estadual ou municipal é feriado. Ponto facultativo (`optional`) e data da empresa (`custom`) usam o adicional de dia normal. `holidayDays` (profileInsights) segue a mesma regra;
   - HolidaysView foi reescrita:
     - veredito dos próximos 12 meses (“Faltam N datas para você decidir…”) e os botões **Decidir a próxima**, **Abrimos em todas** e **Fechamos em todas**;
     - a decisão em lote (BulkDecisionDialog) usa caixas de seleção; as datas de semanas enviadas sem revisão ficam desabilitadas;
     - a opção **Calendário** mostra os 12 meses. Tocar num dia edita a data, ou cria uma data da empresa (`companyDate`, fechada e confirmada). A tela tem legenda;
   - `decideHolidays(data, holidays, "open" | "closed")` (mutations.ts) confirma a data, grava validatedBy “Gestor”, remove o horário especial e tira a data das dispensadas. Pula as semanas publicadas sem revisão e grava auditoria;
   - `HOLIDAY_LEVEL_LABELS` (holidays.ts). HolidayDialog pergunta “O que é esta data” e diz quais tipos não são feriado;
   - no cadastro, “Só os feriados nacionais (recomendado)” vem primeiro (já era o padrão), com a dica de que são só sugestões.
3. **O divisor acompanha a jornada** (`updateSettings` com `followingDivisor` de laborLaw):
   - se o divisor salvo é o padrão da jornada antiga (h ÷ 6 × 30) e a mudança não traz outro, ele passa ao da nova jornada (44 → 42 h: 220 → 210);
   - a auditoria registra “O divisor da hora passou de X para Y (H h por semana).”;
   - `applyLawPlan` faz o mesmo. Um divisor escolhido pelo gestor fica como está.
4. **A hora extra não depende do dia da folga** (overtime.ts):
   - `overtimeOf`: o excesso diário e a hora planejada ficam no próprio dia;
   - o excesso semanal é distribuído por categoria, nesta ordem: chamada com adicional (0), chamada normal (1), dia comum normal (2) e dia comum com adicional (3). Dentro da categoria, vai do último dia para o primeiro;
   - os totais não dependem da ordem dos dias (300 semanas sorteadas);
   - `DayHours.called` marca a chamada em dia de folga. O dia de compensação de uma folga avulsa não é chamada (`compensationDays`, `isCalledDay`);
   - `premiumDay(day, called, costs)`: feriado oficial sempre usa o adicional. Domingo só usa quando a pessoa é chamada na folga (Súmula 146 do TST) ou com `costs.everySundayPremium`;
   - `everySundayPremium` é a caixa nova em Equipe e preferências › Custos e horas extras: “A convenção paga o adicional de domingo em todo domingo trabalhado”;
   - `isPremiumDay` continua dizendo onde o adicional pode valer;
   - a mesma regra vale em `weekOvertime` (agora com `events`), no cenário de capacidade, em `weekHours` do conselho e em profileFit. As telas passam `data.events` (HoursPanel, WeekView, PersonRoutineDialog e QuickEditDialog).
5. **Reorganizar as folgas** (o foco pedido):
   - minCostFlow.ts (novo): fluxo de custo mínimo com custo duplo (`cost` e desempate `tie`), usado pelo conselho e pela distribuição de folgas;
   - restPlan.ts, `alignedRows`: quando alguém tem dias a respeitar, um fluxo de custo mínimo coloca todas as folgas de uma vez. A ordem de prioridade é:
     1. menos falta;
     2. folga nos dias em que a pessoa não pode trabalhar;
     3. menos folgas de hoje mudadas;
     4. folgas preferidas;
     5. sobra espalhada, com os dias calmos primeiro;
   - também em restPlan.ts: `checkArrangement` é a conta única do conselho, do diagnóstico e da regra que a ação salva. Há ainda `slotRestDays` e `blockedPerDay`. `ruleDraft` passou para este arquivo, para que o diagnóstico da semana não puxe o conselho para o pacote da abertura;
   - profileInsights.ts: `rulePlanOf`, `currentRestDays` (as folgas de hoje, para mantê-las) e `reorganizeAvoidAt`;
   - coverageAdvisor:
     - guarda (memo) os arranjos já calculados;
     - a opção de reorganizar diz quem muda (`restChanges`: “só a folga de Ana muda (segunda → quarta)”);
   - `diagnoseCapacity` usa `checkArrangement`; `changeTeam` usa `restAvoidAt` e `blockedPerDay`; lawAdaptation ganhou um ajuste de alinhamento na ordem de início (`startOrder`);
   - caso do relatório: 3 pessoas em 5×2, mínimo de 2, e Ana não pode na segunda nem na terça. Agora “reorganizar” cobre sem custo, e Ana folga segunda e terça e trabalha os 5 dias.
6. **A lei lê a chamada como hora extra** (laborLaw.ts, `legalWeekCheck(week, settings, events)` e `calledMinutes`):
   - 48 h com 1 chamada contam como 40 h regulares mais 8 h de chamada;
   - o aviso de 6 dias continua;
   - a frase concorda: “1 de 5 pessoas trabalha mais de 5 dias”.
7. **Hora extra combinada sem alerta toda semana** (engine.ts, `contract_hours`): o alerta compara só a jornada regular, com o texto “45h previstas, fora a hora extra combinada”.
8. **Dias passados não mudam** (standingShifts.ts `requireFutureMonday`; personRoutines.ts):
   - rotina e horário fixo só valem a partir da próxima segunda (“Escolha uma segunda-feira a partir da próxima semana…”);
   - o parâmetro `today` serve para importação e testes;
   - DayMapDialog, PersonRoutineDialog e BreaksPlanner oferecem as próximas 8 segundas, com “Próxima semana” como padrão.
9. **CSV** (analytics.ts, `overtimeCostHeader` e `costBasis`):
   - o cabeçalho diz “sem encargos”, “com encargos de 29%” ou “com reflexo no descanso semanal”;
   - as colunas de folga vão em ordem, de segunda a sexta e depois domingo; sábado tem coluna própria.
10. **Folga avulsa** (adjustments.ts `previewDayOff`): recusa uma cobertura que está ausente no dia e uma compensação num dia de ausência.

Itens menores:
- O almoço sugerido (`suggestLunches`) parte do horário mais comum da pessoa, não do primeiro dia da semana.
- Relatório de gestão: o “Ciclo” é `versionCycleLength`, até 52 semanas. Com folga fixa, aparece “Período · 4 semanas”.
- Rodízios 01 e 02: mudar a equipe mantém o mínimo 0 do gestor. Antes, ele virava o padrão, com pelo menos 1.
- Ciclo inteiro:
  - `fullCycleWeeks` (rotation.ts) vai até `MAX_CYCLE_WEEKS` = 120 semanas;
  - vale no conselho (`coverageCaseFor`), no diagnóstico (`coversNow`), na hora extra estrutural e na simulação de hora extra;
  - antes eram 12 semanas (52 na hora extra estrutural). Com o corte, um rodízio de 30 pessoas girando a cada 4 semanas aparecia com 4,0 dias de trabalho faltando por semana, em vez de 2,8.
- `costs.benefitsPerPerson` (R$ por mês por pessoa, opcional):
  - entra em `employerCost`: contratação, temporário e folguista (proporcional às horas);
  - entra no `salaryShare` e no custo de contratar e do folguista no conselho, e no ponto de equilíbrio (`breakEvenHours(costs, salário)`);
  - a hora extra não muda.
- Concordância: “1 de 5 pessoas” e “Falta 1 dia”.
- O teste de 72 combinações de staffing.test.ts passou a ter 120 s de limite. Ele leva cerca de 8 s sozinho, mas passou de 30 s com a suíte inteira em paralelo; o código dele não mudou.

Dados: esquema 2 e IndexedDB 3 inalterados. São novos os campos opcionais `costs.everySundayPremium` e `costs.benefitsPerPerson` (schema.ts). Uma versão anterior descarta esses campos ao ler, porque o Zod remove chaves desconhecidas (não testado).

Motor: semanas e impressões iguais às da 2.13; só a hora extra mudou. A impressão de referência (src/tests/fixtures/engine-2.11-golden.json) foi regravada duas vezes, cada vez depois de provar isso (VALIDACAO.md, seção 2.14).

#### Organização por tarefa (terceira etapa da 2.14)

Pedido do usuário (20/12/2026): continuar o trabalho e cuidar da usabilidade, evitando redundâncias e deixando juntos os pontos de interesse comum, porque configurações e análises ficavam distantes. Nas palavras dele: “complexidade na estrutura e base do sistema e simplicidade e facilidade na interface e usabilidade para o usuário”. O resto da mensagem era áudio de fundo captado pelo ditado (histórias, propagandas) e não foi tratado como instrução.

Diagnóstico, a partir de um inventário de todas as telas feito fora do projeto:
- a regra tinha duas casas: “Modelos de escala” abria o mesmo editor de “Horários e regras”, e a nota de rodapé mandava para a outra tela;
- o menu misturava tarefas: “Organizar” com 8 itens, “Acompanhar” com 2 e um menu “Relatórios” separado;
- a mensagem para a equipe e o jeito de mostrar os nomes ficavam em Equipe e preferências, longe da imagem que a equipe recebe;
- quem saía de uma análise para informar um salário ou ajustar uma regra não tinha caminho de volta.

Mudanças:
- **Menu por tarefa** (App.tsx, `navigationGroups`), numa navegação só, com grupos `role="group"` rotulados:
  - Escala: Semana, Agenda e ciclo, Ajustes e histórico, Relatório da equipe;
  - Análise: Sugestões, Planejar equipe, Análise gerencial;
  - Configurar: Equipe e preferências, Feriados.
  
  A “Visão geral das equipes” continua à parte, como antes. Os níveis Essencial, Guiado e Completo continuam escondendo itens.
- **A regra tem uma casa só.** ModelsView.tsx e WeeklyModels.tsx foram apagados. Em Equipe e preferências › Horários e regras ficaram:
  - “Mudanças agendadas” (`RuleHistory`), dentro de “Quando começa a valer”;
  - “Comparar os dois rodízios” (src/features/rules/RotationOptions.tsx), fechado por padrão e só nos rodízios 01 e 02. Simular e agendar funcionam como antes;
  - a prévia de “Revisar alterações” passou a mostrar a semana (`WeekMatrix`).
  
  Na mudança, saíram uma frase fixa (“N pessoas: segunda, quarta e sexta”) e um espaço que faltava em “Novo ciclo de”.
- **Endereços antigos** (`PAGE_ALIASES`): `#modelos` e `#regras` abrem Horários e regras, e `#custos` abre Custos e horas extras. O endereço passa a ser `#equipe`.
- **Caminho de volta:**
  - quando uma configuração é aberta a partir de outra tela (por exemplo, “Informar salário…” no Planejar equipe), aparece no topo “← Voltar para o planejamento · O que você salvar aqui já vale lá.”;
  - o aviso de salvo traz o mesmo botão;
  - quem chega pelo menu, pela barra de baixo, pelo topo, pelo “G” ou pelo status local não vê a barra;
  - código: `navigate(target, fromMenu)`, `returnTo` e `RETURN_LABELS`; `SETTINGS_PAGES` são equipe e feriados.
- **A aba não gruda mais:** a aba escolhida por um link (Custos, Horários e regras) vale enquanto Equipe e preferências está aberta. Ao sair da página, ou ao entrar pelo menu, a página volta à primeira aba. Antes, a aba do último link ficava guardada, e a visita seguinte pelo menu abria nela. Esse defeito já existia com “Informar salário”; o endereço `#modelos` o tornou mais comum, e um E2E antigo o revelou.
- **Mensagem e nomes junto do relatório:** os campos saíram de Equipe e preferências e foram para Relatório da equipe, no painel “Mensagem e nomes no relatório”, fechado por padrão.
  - “Salvar mensagem e nomes” grava `publicNote` e `nameStyle` com `updateSettings`. O limite continua em 300 caracteres na tela (500 no domínio).
  - Os dois campos entram na impressão da semana (`fingerprint`), então mudar a mensagem de uma semana publicada pede uma nova versão, como antes.
  - O painel não aparece quando se abre uma versão já enviada da semana (`historical`), só na versão atual.
- **Planejar equipe:** “Ajustar horários, mínimos ou folgas” e o link do rodapé abrem Horários e regras. Antes abriam Modelos de escala.
- **Versão num lugar só:** `APP_VERSION` (src/version.ts) alimenta o rodapé e Equipe e preferências. O rodapé ainda dizia 2.13. src/tests/version.test.ts confere o número com o package.json.
- **Visual:** src/styles/v214.css, importado depois de v213.css, cuida de:
  - o menu, a barra de volta e o botão do aviso;
  - a seta que gira nos dois painéis que abrem (um resumo em flex perde a marca nativa);
  - o fundo do ícone “violeta” no tema escuro, que usava a cor do cartão e sumia (cartão do rodízio, ícones de métrica e do histórico).

Mantidos de propósito:
- o painel de capacidade aparece em Planejar equipe, na Análise gerencial e no detalhe da semana, porque cada tela responde à sua pergunta;
- o almoço aparece por dia, por pessoa e para a equipe.

Testes: e2e/organization.spec.ts (O01 a O04: menu, endereço antigo, caminho de volta, mensagem e 360 px). E11 e E12 (app.spec), X01 (experience.spec) e a migração para 4×3 (patterns.spec) seguiram os caminhos novos.

Não feito:
- CSS órfão das telas apagadas: `.weekly-model-*` em theme.css e `.current-rhythm` em evolution.css. Ficou para uma limpeza com conferência visual.
- **Leitura jurídica a confirmar com o contador:** domingo como dia normal da escala usa o adicional de dia normal; ponto facultativo não é feriado; a hora acima do limite semanal fica no dia de folga trabalhado.
- Benefícios por pessoa são um valor único para todos; não há VT proporcional por dia nem plano por pessoa.
- Ciclos acima de 120 semanas não existem nos planos válidos (30 posições × 4 semanas), então o corte não foi testado.

### CLARA 2.13 — almoço da equipe, equipes mais claras e sugestões que dizem o que fazer (20/12/2026)

Pedido do usuário (20/12/2026): refinamentos cirúrgicos, sem reconstrução, com justificativa para cada mudança. A lista:
- gestão do descanso (almoço) de cada pessoa;
- clareza das equipes;
- fim das redundâncias;
- menos carga mental;
- facilidade de traduzir a operação real;
- sugestões com valor real e uma camada paga complementar, sem prejudicar o núcleo.

Justificativas, problema por problema: [docs/REFINAMENTOS_2.13.md](docs/REFINAMENTOS_2.13.md). Capturas: artifacts/v213/antes e artifacts/v213/depois.

- **Almoço e descanso** (domain/breaks.ts; features/team/BreaksPlanner.tsx, em Equipe › Equipe e unidade, depois da barra “Revisar alterações”):
  - `breakPeople` lê, para cada pessoa que trabalha na semana, o horário mais comum dela.
  - `lunchStarts` dá os inícios de 15 em 15 min que respeitam `lunchFits`.
  - `defaultLunch` propõe o meio do turno.
  - `lunchLawNote` avisa pela CLT, art. 71, e nunca bloqueia.
  - `lunchMisfits` lista os dias em que o almoço não cabe; nesses dias vale o intervalo do dia.
  - `applyLunchDraft` grava de uma vez, a partir de uma segunda: uma linha de `personRoutines` por pessoa que mudou, mantendo a hora extra combinada, com `validateRoutine` e um registro de auditoria `person_routine` (“Almoços a partir de …”). Sem mudança, devolve o mesmo objeto.
  - **Escalonar automaticamente** usa o `suggestLunches` da 2.12.
  - O gráfico do dia é o mesmo do diálogo hora a hora, extraído para features/DayTimeline.tsx.
- **Cobertura do almoço** (`breakCoverage`) separa dois casos:
  - `short`, os momentos evitáveis: mais gente almoçando do que sobra, ou, num dia sem sobra, 2 ou mais juntos;
  - `unavoidable`: a equipe do dia é o próprio mínimo e só 1 pessoa almoça.
  - A tela só manda escalonar no primeiro caso. No segundo, explica que um almoço por vez é o melhor possível. Antes, mandava escalonar o que não tinha solução.
- **Uma lista só de pessoas** em Equipe:
  - cada linha tem o nome, o resumo do horário e o botão **Horário**, que abre o PersonRoutineDialog da 2.12;
  - **apagados** features/team/PersonHoursPanel.tsx (2.12, nunca comitado) e features/team/PersonSchedules.tsx (2.8), com o CSS deles;
  - o rótulo livre `Employee.team` continua no esquema e nos backups, mas não é mais pedido nem mostrado;
  - o filtro do cartão de horas agrupa sozinho pelo turno (`standingShiftOn`) e só aparece com 2 grupos ou mais.
- **Equipes (espaços):**
  - o seletor explica o que cada equipe tem e responde “Quando criar outra equipe?” (só o horário muda → Horário da pessoa; dias, folgas ou mínimo próprios → outra equipe);
  - o botão passou a “Criar outra equipe” (antes “Adicionar outra equipe ou turno”);
  - o cartão do menu diz “Sua equipe” ou “Equipe”;
  - a Equipe tem um aviso curto com o botão **Ver ou criar equipes**.
- **Semana:**
  - saíram os 4 blocos de resumo (`WeekStatus`), o rodapé do rodízio, a legenda repetida e a lista “Horas de cada pessoa” do fim;
  - uma frase (`WeekVerdict`, `.week-verdict`) diz os dias cobertos, onde falta gente, a hora extra prevista e se a semana foi enviada;
  - o HoursPanel fica no fim, com a pessoa clicável (abre a edição do dia);
  - Mês não esconde mais a semana;
  - a dica de liderança (DailyInsight) foi para Sugestões.
- **Sugestões** (domain/recommendations.ts; features/suggestions/SuggestionsView.tsx):
  - `recommendationsFor(data, today)` é pura e determinística. Lê a semana atual e as 3 seguintes e só usa cálculos que já existiam:
    - cobertura (`coverage` não autorizada, só de hoje em diante);
    - `legalWeekCheck`;
    - descanso (`consecutive_days`, `rest_interval`);
    - `sundayOverview`;
    - `breakCoverage.short`;
    - `publicationStatus` (esta semana até sexta; a próxima a partir de quinta; uma revisão pendente vem primeiro);
    - `holiday_pending`;
    - carga semanal ausente, lida dos dados atuais e não da semana publicada;
    - `teamOvertime`.
  - Cada item tem título com nomes, datas e números, um detalhe, uma ação com destino (dia, semana, relatório, feriados, almoço, equipe, salários) e um nível: grátis ou premium.
  - A tela abre com **O que resolver agora**: grátis, 4 itens visíveis e “Ver mais”. Saiu o quadro de 4 números (`sg-glance`).
  - Depois vem **Análise avançada** (selo `featureLabel("advancedSuggestions")`): o custo da hora extra (item premium novo), o conselho de cobertura e as análises do movimento.
- **Camada paga** (domain/plans.ts):
  - novo recurso `advancedSuggestions` no Premium;
  - `canUse(feature, tier, unlocked = TEST_PHASE_ALL_UNLOCKED)`: com o teste desligado, a tela mostra um resumo do pacote (`PremiumLocked`);
  - `EXPERT_HELP` (ajuda de especialista) fica **nulo** até existir canal real. `expertHelpOffer` só aceita https ou mailto; com um contato configurado, aparece um cartão em Sugestões.
- **Outros:**
  - App passa a Sugestões `onOpenReport`, `onOpenHolidays` e `onOpenTeam` (aba "team" ou "breaks");
  - SettingsView aceita `initialTab="breaks"` e rola até Almoço e descanso;
  - estilos em src/styles/v213.css;
  - `.sg-glance` foi removido de suggestions.css.
- Não feito:
  - almoço diferente por dia da semana (a rotina tem um almoço para todos os dias);
  - intervalos além do almoço (cafés de 10 a 15 min);
  - escolher o mínimo só para a hora do almoço;
  - horizonte de recomendações configurável;
  - canal real de ajuda de especialista;
  - cobrança.

Esquema 2 e IndexedDB 3 inalterados; nenhum campo novo nos dados. O motor da escala não mudou (as telas novas só leem).

### CLARA 2.12 — nova jornada (EC 141/2026), horário de cada pessoa e dia hora a hora (19/12/2026)

Pedido do usuário (19/12/2026), em uma mensagem:
- avaliar o app (usabilidade, desempenho, erros, testes coerentes);
- ajudar pequenos negócios a se adaptar à redução da jornada (fim do 6×1);
- sugerir melhorias por segmento;
- ativar o kit GAIA (Nayá);
- implementar o pedido de um empresário: almoço com horário diferente por pessoa, turnos (posto, academia) e, “importantíssimo”, a hora extra já combinada com pessoas vitais;
- depois, simplificar e otimizar os modos Essencial, Guiado e Completo.

Avaliação, fontes da lei, sugestões por segmento e roteiro de piloto: [docs/AVALIACAO_2.12.md](docs/AVALIACAO_2.12.md).

- **Lei** (domain/laborLaw.ts):
  - `EC141` tem dois passos: 16/12/2026 → 42 h e 16/12/2027 → 40 h.
  - `weekLaw` usa o limite que vale no domingo da semana. São 5 dias de trabalho sem acordo e 6 com `settings.laborAgreement.sixDays`.
  - `legalWeekCheck` lê a jornada normal sem a hora extra planejada.
  - `evenDailyMinutes` dá o dia igual: 42 h em 5 dias = 8h24.
  - `divisorFor` dá o divisor: h ÷ 6 × 30.
  - `setLaborAgreement` é o único que muda o acordo (auditoria `labor_agreement`).
  - Fonte lida: Agência Brasil, 16/10/2026. A notícia do STF não foi verificada (403).
- **Horário de cada pessoa** (domain/personRoutines.ts; features/team/PersonRoutineDialog.tsx e PersonHoursPanel.tsx, este substituído na 2.13 pela lista única de Equipe):
  - `settings.personRoutines` é datado e só acrescentado, como a jornada própria. Guarda o almoço (`lunch.start`, `minutes`) e a hora extra combinada (`overtime.minutes` de 1 a 120, `weekdays`, `at` start | end).
  - `applyRoutine` aplica só onde cabe: almoço de 1 h depois da entrada até 1 h antes da saída; hora extra do mesmo lado da que o dia já tem.
  - O turno é a jornada própria da 2.8, com opções prontas: Abertura e Fechamento quando o dia tem 11 h ou mais; Manhã, Tarde e Noite em posto, academia, saúde e indústria; “Como (colega)”.
  - Shift ganhou `breakStart`, `overtimeMinutes` e `overtimeAt` (só "start" é gravado).
  - O motor (`ownShiftOn`, `sameShift`) e a hora extra (`planned`) usam esses campos. O relatório, o texto e a revisão mostram o almoço.
- **Dia hora a hora** (domain/dayMap.ts; features/DayMapDialog.tsx):
  - Faixas de 15 min com quem trabalha, quem almoça e a hora extra.
  - Mostra os buracos abaixo do mínimo do dia (ou dos períodos de Planejar equipe, se o gestor escolher), os almoços ao mesmo tempo, os intervalos sem horário e a noite que vem do dia anterior.
  - `suggestLunches`: busca gulosa determinística, com um almoço fixo por pessoa na semana.
- **Adaptação** (domain/lawAdaptation.ts; features/law/LawCard.tsx e LawAdaptationDialog.tsx):
  - Um cartão aparece na semana quando ela passa da lei.
  - `lawAdaptation`, a partir de uma segunda futura, lê as semanas regulares contra a lei e propõe:
    - 5×2 (`moreDaysRuleChange`);
    - corte do fim do dia só quando alguém sem horário próprio ainda passa do limite;
    - limites do contrato e das pessoas no valor da lei;
    - o conselho de cobertura simulado;
    - fechar um dia calmo e avisos de dias longos.
  - Virada: `startOrder` escolhe a ordem das folgas novas sem passar de 6 dias na troca. O rodízio mantém o ciclo tão suave quanto o original; a folga fixa prefere manter um dia que a pessoa já folgava. Quem ainda passaria de 6 dias ganha folga movida na primeira semana: `dayoff` com `compensateDate`, validado por `previewDayOff` e sem alerta novo.
  - `applyLawPlan` grava a mudança, as folgas movidas e os limites (auditoria `law_adaptation`).
- **Contas com a lei:**
  - O conselho de cobertura recebe `law` (`coverageCaseFor`). Sem acordo, não oferece “mais dias”. Chamadas que criam semana acima do permitido ficam fora da política, com cuidado.
  - `previewExtraDuties` acrescenta `law_work_days`, e aplicar exige confirmar os alertas.
  - O cadastro usa `divisorFor` e marca o 6×1 sob a EC 141. `WeeklyHoursFields` tem o atalho do limite legal e uma nota.
  - A comparação com Planejar equipe desconta almoços com horário.
- **Modos:** cartão, horário de cada pessoa e mapa do dia funcionam nos três modos. As descrições do seletor foram alinhadas aos menus. Essencial: Semana, Sugestões, Equipe e Relatório. Guiado: tudo menos Análise gerencial.
- **Nayá/GAIA:** a skill fica em ~/.claude/skills/naya, com bloco no AGENTS.md e no NAYA.md. Neste projeto, a memória é este contexto. Fichas consultadas: F01, F02, F12, F15, F16, F17. Revisão individual, sem revisor independente.
- Não feito: adicional noturno, jornada partida, funções e competências, mínimo por faixa horária imposto na escala, teto legal automático de hora extra semanal, virada segura em mudança manual de regra fora da adaptação.

Esquema 2 e IndexedDB 3 inalterados. Campos opcionais novos: `settings.personRoutines`, `settings.laborAgreement` e, no Shift, `breakStart`, `overtimeMinutes` e `overtimeAt`.

### CLARA 2.11 — telas mais simples (10/12/2026)

Continuação do plano `docs/superpowers/specs/2026-12-10-ux-por-aba-e-multiplas-equipes-design.md`, sem consulta (autonomia dada pelo usuário). Só interface; sem mudança de dados, motor ou IndexedDB.

- Feriados (`HolidaysView.tsx`): frase-pergunta com a próxima data a decidir e botão direto; filtro padrão “Próximos 90 dias” (os testes antigos clicam “Todas as datas”).
- Agenda: visão “Rodízio” renomeada “Folgas por semana”; subtítulo “Quem folga em cada semana”. Modelos: “Opção 1/2” e frase de apoio. O termo “Rodízio” segue em frases do app e nos testes de cabeçalho de equipe.
- Análise gerencial: seções 2 e 5 têm botão Mostrar/Ocultar detalhes; só a 5 (rastreabilidade) começa recolhida, porque as demais têm conteúdo que os testes e o gestor consultam; a impressão expande tudo (`print()` zera `shut` e o CSS `@media screen` é quem esconde).
- Semana: cartão de horas compacto (CSS).
- Não feito: agenda com marcação só nos dias com problema, lista de Modelos recolhida, Planejar equipe com ações condicionais (“Revisar e salvar” continua sempre visível), tema escuro revisado visualmente.

### CLARA 2.10 — várias equipes e telas mais legíveis (10/12/2026)

Pedido do usuário: ter mais de uma equipe por empresa (turnos A e B de uma padaria) avaliadas separadamente, e refazer o visual para leigos. Plano: `docs/superpowers/specs/2026-12-10-ux-por-aba-e-multiplas-equipes-design.md` (opção C: equipes como espaços isolados + visão geral).

- **Equipe = espaço isolado.** Cada equipe é um registro próprio na tabela `state` do IndexedDB (`main` para a primeira, `ws:<uuid>` para as demais). O motor, o esquema `AppData` (2) e o IndexedDB (versão 3) não mudaram; a base existente é a equipe 1. `src/data/db.ts`: `activeWorkspaceId()` (lida uma vez por aba, para outra aba não desviar o salvamento), `setActiveWorkspace`, `listTeams`, `loadAllTeams`, `MAX_TEAMS = 5`. Trocar de equipe grava a escolha em `localStorage` (`clara.workspace`, `clara.workspace.back`) e recarrega a página. Equipe nova usa o mesmo cadastro (`OnboardingWizard`, prop `newTeam`) e tem botão “Voltar para …”; o nome da equipe anterior vem preenchido (`sessionStorage clara.team.hint`).
- **Visão geral** (`domain/overview.ts`, `features/teams/CompanyOverview.tsx`, página `#geral`, só com 2+ equipes): lê todas as equipes sem escrever, resume cobertura das 4 próximas semanas, hora extra, envio da semana e acha intervalos do dia sem nenhuma equipe (`companyGaps`).
- **Legibilidade**: nenhum `font-size` declarado abaixo de 14 px no CSS do app (exceto a folha do relatório exportado e iniciais dos avatares); regras `max(14px, …)` para texto sem classe. Resumo em uma frase no alto da Semana; Planejar equipe sem jargão (“Mínimo de pessoas”, “Pelo plano atual”; nota de custos recolhida); rótulos da Análise gerencial em frase normal.
- **Limites desta versão**: uma pessoa pertence a uma equipe só (quem trabalha nos dois turnos fica duplicada); feriados e nome da empresa não são herdados entre equipes; backup e restauração valem para a equipe aberta (o arquivo leva o nome dela); “Apagar tudo e recomeçar” também só atinge a equipe aberta. Não redesenhados nesta versão: estrutura de Agenda, Feriados e Modelos (só ganharam o texto maior), o termo “Rodízio” continua.

### CLARA 2.9 — cadastro guiado e boas-vindas (09/12/2026)

Pedido do usuário: cadastro mais guiado, redesenho visual e um modal de acesso à primeira vez, tratando o usuário como leigo. Decisões minhas, sem consulta.

- Assistente (OnboardingWizard): textos simples, progresso visível, ordem das perguntas (opcionais por último, sem esconder campos), letras ≥14 px, ação fixa no rodapé (`.setup-actions` sticky). Rótulos usados nos testes foram mantidos.
- features/guide/WelcomeMenu.tsx: aberto uma vez após o cadastro (marca `clara.welcome.seen` no navegador, fora dos dados e dos backups). O guia de 6 telas (QuickGuide) segue em “Como usar a Clara”.
- playwright.config.ts grava essa marca em todos os testes; só `e2e/guided-signup.spec.ts` (G01, G02) parte de um navegador novo.
- Não feito: redesenho do restante do app (semana, agenda, equipe); teste com pessoas reais.
- Planejado, não implementado (10/12/2026): `docs/superpowers/specs/2026-12-10-ux-por-aba-e-multiplas-equipes-design.md` — revisão de UX por aba (piso de 14 px, alvo de 44 px, Semana, Planejar e Análise a redesenhar) e várias equipes por empresa (recomendado: cada equipe como espaço isolado, mais visão geral; não colocar `teamId` no motor).

### Planejamento: abas atuais

1. **Horários e equipe** — primeira aba e entrada padrão.
2. **Movimento** — volumes observados e estimativa diária.
3. **Pessoas** — preferências, indisponibilidades e sugestões de troca.

Rascunhos são protegidos no menu, hash/histórico e tentativa de recarga. O status não deve indicar tudo salvo quando há alterações pendentes. Registros de movimento digitados precisam ser adicionados ou limpos antes de salvar.

### Horários e equipe

- Sete dias configuráveis; até quatro períodos por dia, postos simultâneos por período e grade de 30 minutos.
- 00:00–24:00 representa dia inteiro; fim anterior ao início representa madrugada seguinte. Sobreposições, inclusive domingo→segunda, são recusadas.
- Exemplos editáveis de padaria, posto e atividade rural são ilustrativos, não estatísticas setoriais.
- Limites comuns de horas semanais, horas líquidas por jornada, dias de início, descanso entre jornadas, pausa e reserva.
- Busca determinística limitada gera jornadas e atribui a pessoas anônimas.
- Verificador separado confere cobertura descontando pausas, horas, dias, sobreposições e descanso na semana circular.
- Uma jornada iniciada por pessoa/dia; de 1 a 6 inícios semanais; ao menos uma janela contínua de 24h livre na semana repetida.
- Equipe-base, reserva estimada e limite matemático separados. Só declara mínimo em pessoas quando o plano atinge o limite inferior demonstrado.
- Busca até 30 pessoas-base. Falha da busca não prova impossibilidade. Quadro com reserva pode superar 30, com aviso.
- Quadro diário, turnos por pessoa, pausas, continuação da madrugada e exportação CSV anônima.
- Worker local cancelável, limite de 25 segundos na interface, sem API nem modelo de IA baixado.
- Editar premissas invalida resultado anterior. Premissas persistem em settings.planning.staffing; o resultado é recalculável. Cache em memória não é banco nem publicação.
- Quando há horários cadastrados, eles definem os dias abertos da análise de movimento e do backtest, incluindo continuação da madrugada.

**Limitação central:** o plano é anônimo, com pessoas de mesma capacidade. Ainda não vincula automaticamente turnos diferentes aos funcionários reais, contratos, competências e preferências. Desde a 2.1, a escala nominal tem horário por dia da semana e ajustes pontuais por dia/pessoa, mas continua com um turno por pessoa por dia e horário-base comum à equipe em cada dia. Salvar o estudo não muda jornadas, nomes ou publicações automaticamente.

### Diagnóstico da escala existente

“E a sua escala atual?” confronta o funcionamento com a semana selecionada, considerando nomes, ausências, feriados, publicações e cauda do domingo anterior quando existe histórico configurado. Conta cada pessoa uma vez por trecho. Mostra períodos descobertos, postos-hora faltantes e pico de déficit.

O calendário nominal guarda duração das pausas, sem posição. A comparação conta presença **antes das pausas**: lacuna é confirmada; zero lacunas não prova cobertura integral. Não converter postos-hora faltantes automaticamente em contratação definitiva.

### Movimento, pessoas e ajuda

- Entrada manual ou por data;quantidade/tabulação; datas ISO/brasileiras, decimal brasileiro, duplicatas recusadas, até 3.660 registros.
- Dia mais movimentado pela média observada; preservar empates e desconhecimento quando faltam dados.
- Quantil empírico editável para capacidade; amostra inicial não significa confiança estatística comprovada.
- Backtest temporal usa somente registros anteriores do mesmo dia da semana; MAE, perda quantílica e cobertura empírica.
- Aplicar mínimos exige prévia e compatibilidade com dias/horas do modelo; preservar âncora do rodízio e mínimos dos dias sem dados.
- Preferência é flexível; indisponibilidade é restrição com vigência. Não exigir motivo familiar ou médico.
- Disponibilidade versionada por data; uma restrição futura não pode alterar uma semana anterior ou impedir uma troca anterior válida.
- Sugestões examinam duplas, até 435 pares para 30 pessoas, e oferecem até três propostas. Melhoram preferências sem reduzir cobertura e verificam limites na semana seguinte. Não são otimização global nem garantia de equidade no ciclo inteiro.
- Ajuda gratuita local por regras, explicitamente sem IA generativa. Dicas de gestão desativáveis.

## 5. Matemática e interpretação

Movimento diário:

pessoas = max(mínimo, ceil(quantil(volume) × minutosPorTarefa / (60 × horasProdutivas × ocupação)))

O quantil é empírico por posição na amostra ordenada (nearest rank). Parâmetros iniciais são hipóteses editáveis. Setor não determina pico automaticamente. Total diário não substitui chegadas por horário, filas ou competências.

Dimensionamento por horários:

- Horas de postos = soma de duração × postos simultâneos.
- Limite inferior = max(pico de postos, ceil(horas de postos / min(horas semanais, horas líquidas por jornada × máximo de dias))).
- Quadro com reserva = ceil(equipe-base / (1 − fração de reserva)).
- Reserva adicional = quadro com reserva − equipe-base. Não é probabilidade de sucesso nem plano de substituição.

O motor compara cinco estratégias de cobertura e jornadas regularmente espaçadas para postos contínuos uniformes. A atribuição tem até 50.000 nós por tentativa. Candidatas variam em duração e até três posições de pausa. A verificação recalcula a validade do plano final.

Exemplos calculados com 40h semanais, até 8h líquidas/jornada, cinco inícios/semana, 11h entre jornadas, pausa de 60min por jornada e reserva de 15%:

| Funcionamento nos sete dias | Postos | Horas de postos | Limite inferior | Pessoas-base encontradas | Com reserva |
| --- | --- | --- | --- | --- | --- |
| 24h/dia | 1 | 168 | 5 | 5 | 6 |
| 24h/dia | 2 | 336 | 9 | 10 | 12 |
| 06h–20h | 2 | 196 | 5 | 6 | 8 |
| 05h–09h e 16h–20h | 2 | 112 | 3 | 7 | 9 |

Somente a primeira linha atingiu o limite inferior. As demais são propostas verificadas, não mínimos globais provados. Pausa em toda jornada e ausência de jornada partida afetam especialmente os cenários rurais. Presença pode exceder horas de postos por sobreposição ou trabalho fora do período aberto; essas horas contam nos limites.

### Folgas, capacidade e horas extras (2.1)

- **Plano de folgas** (RestPlan): openDays, workDays, rhythm (fixed | rotating | hybrid), everyWeeks e slots (máscara de 7 bits de folga por posição). Fixa: slots[p]. Que gira: slots[(p + floor(w / P)) mod n]. Híbrida: slots[p] e, nas semanas em que (w − p) mod G = 0, também o fim de semana escolhido. A folga do dia útil é mantida nessa semana, que tem menos dias de trabalho.
- **Distribuição**: cotas por “nivelamento” a partir dos mínimos de cada dia (restQuotas) e construção gulosa de Ryser com ponteiro cíclico (distributeRest), respeitando acordos individuais. Pelo teorema de Gale–Ryser, o mínimo pela conta é max(pico de mínimos, ceil(Σ mínimos / dias de trabalho)).
- **Sequência de trabalho**: a ordem das posições que giram é escolhida por busca em profundidade para que a virada a→b emende no máximo 6 dias: 6 − última folga(a) + primeira folga(b) ≤ 6. Sem ordem possível, fica a de menor pior caso, e a tela mostra a maior sequência. Caso conhecido: 6×1 girando toda semana pode chegar a 7.
- **Capacidade**: mínimo pela conta (acima), plano conferido (menor equipe, a partir do mínimo pela conta, para a qual distributeRest monta de fato uma semana que cumpre todos os mínimos; não considera acordos individuais) e quadro com reserva ceil(base / (1 − reserva)), reserva padrão 15%. A comparação contratar × hora extra usa o arranjo real no ciclo inteiro (até 120 semanas desde a 2.14; antes, 12): quem entra ocupa as lacunas; a equipe atual cobre com chamadas em dia de folga, mantendo ao menos uma folga por semana.
- **Hora extra**: por pessoa e dia, primeiro o excesso sobre o limite diário opcional; depois, o excesso semanal sobre as horas regulares restantes, sem dupla contagem. Até a 2.13, o excesso semanal seguia a ordem dos dias e todo domingo usava o adicional próprio. A regra atual está em “Hora extra, ciclo inteiro, reorganização e benefícios (2.14)”, no fim desta seção.
- **Custo**: valor da hora = salário ÷ divisor (220h padrão); custo = horas × valor × (1 + adicional), com 50% e 100% padrão. Na 2.5, × (1 + reflexo) × (1 + encargos) quando informados. Mês = semana × 52 / 12. Sem salário, o custo fica nulo e a tela pede o dado, sem inventar valor.

### Movimento e sugestões (2.4)

- **Tipo de dia**: pontos = nível do dia da semana + nível da época do mês + nível do mês (+1 na véspera de feriado, se marcada). ≤ −1 calmo; 0 normal; 1 cheio; ≥ 2 pico. Pessoas: calmPeople, normalPeople, busyPeople e pico = cheio + max(0, cheio − normal). Véspera = dia anterior a um feriado que não é feriado.
- **Encaixe** de um arranjo: para cada data aberta das 52 semanas, pede = pessoas do tipo; trabalham = posições sem folga naquele dia e sem indisponibilidade recorrente. Faltam = Σ max(0, pede − trabalham) (pessoas-dia); dias atendidos = datas com trabalham ≥ pede.
- **Rebalanceamento** (rebalanceSlots): subida pelo maior ganho, uma folga por vez de um dia da semana para outro (na híbrida, os dias do fim de semana revezado não entram). Ganho g(d, s) = datas do dia d que pedem mais de s pessoas, côncavo em s; mover uma folga de d para e ganha g(d, s_d) − g(e, s_e − 1). Só aceita movimento que ganhe mais de 2 pessoas-dia por ano (MOVE_THRESHOLD), que não leve o dia de destino abaixo de min(mínimo salvo, pessoas que o perfil pede para aquele dia da semana), que não tire folga de quem não pode trabalhar no dia (indisponibilidade, nas folgas fixas e híbridas), que mantenha a regra de domingo (ou não piore a frequência atual) e a maior sequência ≤ max(6, a atual). Desempate: quem já mudou custa menos; perder a folga preferida custa mais; ganhar a preferida custa menos; depois dia e posição. Determinístico. O resultado só é sugerido se diminuir as pessoas-dia em falta.
- **Mínimos depois da sugestão**: só descem nos dias que recebem folgas e perdem gente, para max(piso da média nova, min(mínimo atual, o que o perfil pede no dia)); nunca sobem.
- **Reforço por chamada** (simulateCover): para cada data em falta, chama quem está de folga naquele dia, pode trabalhar e mantém ao menos uma folga na semana (quando nenhum dia é fechado), começando por quem tem menos minutos chamados. Hora extra = só o acréscimo (horas com as chamadas − horas sem elas), pelo limite semanal e diário de cada pessoa; sem carga semanal cadastrada, o limite é a própria escala da pessoa naquela semana (todo reforço vira hora extra). Custo com o salário da pessoa, o padrão ou a média dos individuais. Hora extra que a escala já tem antes de chamar alguém (estrutural) é mostrada à parte.
- **Contratar 1 pessoa** (até 29 pessoas): nova posição com folgas nos dias em que uma pessoa a mais ajuda menos; no rodízio, reordena se surgir sequência acima de 6. Custo = salário de referência + horas extras restantes.
- **Ponto de equilíbrio**: divisor ÷ (1 + adicional) horas extras por mês custam um salário (220 ÷ 1,5 ≈ 147 h).
- **Veredito**: falta < 0,05 pessoa-dia/mês → dá conta; sem cobertura ≥ 0,5/mês e contratar reduz (ou não há cenário de contratação) → precisa de mais gente; com salários → o menor custo mensal; sem salários → horas extras comparadas ao ponto de equilíbrio; sem horas → falta informação. **Temporário**: se a falta sem cobertura se concentra em até 3 meses (o resto do ano fica abaixo de 0,5/mês e cada mês escolhido tem ao menos 1), ou se a hora extra passa de um salário em 1 a 3 meses e um temporário nesses meses (salário só neles + horas extras da contratação ali + horas extras da equipe atual no resto do ano) custa menos que os dois caminhos. Com hora extra como veredito, meses acima de um salário aparecem como nota.
- **Semanas reais**: weekNeeds e upcomingNeeds leem as semanas como a equipe as vê (publicações, faltas, férias, feriados, trocas, chamadas); as lacunas contam só de hoje em diante. Férias: meses com nível −1 são bons; férias marcadas que tocam meses com nível 1 aparecem como aviso.

### Cobertura, hora extra e custos (2.5)

- **Entrada** (coverageCaseFor): n pessoas, k dias de trabalho, dias abertos D, mínimo m_d informado pelo gestor, turno líquido de cada dia, folgas de cada pessoa em cada semana do ciclo (o ciclo inteiro, até 120 semanas, desde a 2.14; antes, até 12), indisponibilidades recorrentes, limites semanais, custos, preferência (settings.staffingPolicy), regra de domingo, ritmo das folgas e prioridade dos dias (perfil de movimento; sem perfil, o ramo).
- **Situação atual:** trabalham(d, w) = n − folgas − indisponíveis. Falta = média nas semanas de Σ_d max(0, m_d − trabalham). O texto fecha a conta: falta = pedido − trabalhado + sobra, com pedido = Σ m_d, trabalhado = média de Σ trabalham e sobra = média de Σ max(0, trabalham − m_d); quando o trabalhado fica abaixo de n × k, o texto diz por quê (folgas a mais, como o domingo livre, ou dias em que alguém não pode trabalhar). “Dá conta” só com falta 0 em todas as semanas.
- **Melhor arranjo** (o que a ação montaria; o mesmo ruleDraft decide o ritmo): cotas de folga por nivelamento (restQuotas, ótimas pelo teorema de Gale–Ryser) com quem não pode trabalhar no dia ocupando lugar (m_d + bloqueados_d) e os dias calmos primeiro. Na folga híbrida ainda válida (pelo menos uma folga fixa, com espaço fora do fim de semana), as folgas fixas vão só para os dias fora do fim de semana e, na semana w, as posições p com (w − p) mod G = 0 também folgam no fim de semana: t_w = |{p < n : p ≡ w (mod G)}| pessoas a menos no domingo. Sem falta no melhor arranjo: “reorganizando as folgas, a equipe cobre todos os dias”; com falta: “faltam X dias de trabalho por semana”. Desde a 2.14, quando alguém tem dias a respeitar, o arranjo sai de um fluxo de custo mínimo, e `checkArrangement` é a conta única (ver 2.14 abaixo).
- **Chamadas em dia de folga:** fluxo máximo de custo mínimo (caminhos aumentantes mais curtos, Bellman–Ford), fonte → pessoa → dia → sumidouro, uma rede por semana do ciclo. Capacidade da pessoa = folgas que ela pode trabalhar − 1 (a folga semanal, CLT art. 67; 0 quando há dia fechado ou dia indisponível na semana); custo convexo por chamada = hora extra acrescentada × 4 + ordem; domingo custa mais (1/3 do turno); dia → sumidouro com a falta. Resultado: a maior cobertura e, entre as maiores, a de menor hora extra, espalhada. Reparo: proíbe a última chamada que emenda mais de max(6, sequência atual) dias ou que leva os domingos seguidos trabalhados até a regra (ou além do que a escala já faz); cada rodada proíbe uma chamada nova, então termina. O planejador real (suggestOvertimeCover) segue as mesmas regras na escala ao vivo: só quem está de folga e disponível, sem novo alerta de descanso ou de sequência, sem 7º dia e sem criar ou antecipar a quebra da regra de domingo. Desde a 2.14, com a EC 141 sem acordo, a chamada que leva alguém além dos dias da lei custa `LAW_CALL` (10⁷) a mais no conselho; no planejador real, entra só quando ninguém dentro da lei cobre, vem marcada (`beyondLaw`) e pede ciência.
- **Mais dias de trabalho:** k + 1 … min(6, D), o primeiro que zera a falta no melhor arranjo; hora extra acrescentada por pessoa (na híbrida, média com a semana do domingo livre).
- **Folguista:** até 2 pessoas novas; o nível 1 cobre, em cada semana, os dias com falta ≥ 1, e o nível 2 os dias com falta ≥ 2; cada folguista trabalha menos de 7 dias e até 30 h por semana (CLT, art. 58-A). Primeiro nas semanas reais; se não couber, no melhor arranjo, com aviso. Custo = horas ÷ carga semanal × (salário × (1 + encargos) + benefícios); os benefícios entram desde a 2.14.
- **Contratar:** parte de max(max_d(m_d − (n − bloqueados_d)), ceil((Σ m_d − entregável) ÷ k), 1 se há falta no melhor arranjo) e aumenta até o melhor arranjo zerar a falta (com as voltas do domingo livre). Custo = pessoas × (salário × (1 + encargos) + benefícios). Acima de 30 pessoas, aviso.
- **Menos gente:** mínimo novo = max(1, m_d − pior falta das semanas do melhor arranjo) nos dias com falta; sempre “não cobre tudo”.
- **Regra de domingo nas mudanças:** se o plano que reorganizar, mais dias ou menos gente montaria passar da regra de domingo que a escala atual cumpre (planSundayRun), o caminho ganha um cuidado e sai das escolhas do gestor.
- **Custos:** hora extra = horas × valor da hora × (1 + adicional) × (1 + reflexo ≈ 1/6, se marcado) × (1 + encargos); contratação = salário × (1 + encargos) + benefícios (2.14). Sem salário, tudo em parte de um salário (custo mensal ÷ salário), então a escolha não depende de informar o salário (testado). Nesse caso, os benefícios ficam de fora, porque não há como converter reais em parte de um salário. Ponto de equilíbrio = divisor × (1 + benefícios ÷ (salário × (1 + encargos))) ÷ ((1 + adicional) × (1 + reflexo)) horas extras por mês; sem benefícios, é a fórmula de antes. Mês = 52 ÷ 12 semanas.
- **Sugestão:** entre os caminhos que cobrem tudo e cabem nas escolhas do gestor (limite de hora extra por pessoa, folguista aceito, regra de domingo), o de menor custo em salários; o preferido (hora extra → hora extra ou mais dias; contratar → folguista ou contratar) vence se custar até 15% (+ 0,01 salário) a mais; “menos gente” só como preferência ou quando nada cobre. Reorganizar vem primeiro quando resolve sem quebrar a regra de domingo.
- **Cuidados e dicas:** só hora extra não basta (CLT, art. 67; folga trabalhada sem compensação sai em dobro, TST Súmula 146); mais de 10 h extras por semana por pessoa; hora extra habitual (Súmulas 172 e 291); turno que passaria de 10 h (art. 59); dias sem sobra. Dicas: horas extras que equivalem a um salário, folguista (art. 58-A), banco de horas (art. 59, § 5º), dias calmos primeiro, informar o salário. Referências informativas, sem certificação.
- **Ramos de negócio** (segments.ts): 15 modelos qualitativos (−1/0/+1 por dia da semana, época do mês e mês; véspera de feriado), ponto de partida editável, não estatística do setor. A prioridade dos dias desempata a distribuição de folgas e de faltas: dias calmos primeiro (restQuotas, distributeRest e buildRestPlan aceitam a prioridade; sem ela, o resultado é o de antes).

### Diagnóstico da semana igual ao conselho (2.6)

- **Regra como ela é** (diagnoseCapacity): bloqueados_d = pessoas com indisponibilidade recorrente no dia d; necessidade do plano p_d = m_d + bloqueados_d. Na folga híbrida (fim de semana W, volta a cada G semanas), as folgas fixas só vão para os dias abertos fora de W, e na pior semana da volta ceil(pessoas ÷ G) pessoas a menos trabalham em W.
- **Plano conferido:** a menor equipe P, de max(pico, ceil(Σ m_d ÷ k), 1) até max(esse número, 60), para a qual distributeRest(dias fora de W, folgas, P, p) deixa P − folgas_d − (d ∈ W ? ceil(P ÷ G) : 0) ≥ p_d em todos os dias abertos. Se o arranjo atual já cumpre os mínimos em todas as semanas do ciclo (o ciclo inteiro, até 120 semanas, desde a 2.14; antes, até 12), o plano conferido é a equipe atual. Desde a 2.14, essa conta é `checkArrangement`, a mesma do conselho e da regra que a ação salva. Sem P até o limite: noPlanWithin (contratar não resolve; o texto diz para mudar dias de trabalho ou jeito de folgar). “+N pessoas” = P − n.
- **Melhor possível no dia** = n − cota de folgas − bloqueados − (pessoas na volta desta semana, se d ∈ W). O dia que fica mais curto no pior caso, por causa da volta ou de indisponibilidade, vai para o texto com denominador (tightestDay).
- **Conselho:** contratar confere a equipe nova no melhor arranjo; se ainda falta, “não cobre tudo” (nunca promete). Varredura de 7.392 combinações (validation.test.ts): o “+N” do cartão é sempre o “Contratar N” do conselho; em 3.249 delas a conta simples dava outro número e em 21 nenhum tamanho resolve.

### Nova jornada, virada e dia hora a hora (2.12)

- **Limite da semana:** o que vale no domingo dela. A semana de 14/12/2026 já usa 42 h.
- **Jornada normal:** minutos líquidos sem a hora extra planejada. A hora extra planejada (rotina ou dia) conta como extra.
- **Dia igual:** limite × 60 ÷ dias. 42 h em 5 dias dá 504 min (8h24); com acordo, 6 dias dão 7 h.
- **Divisor mensal:** h ÷ 6 × 30. 44 → 220; 42 → 210; 40 → 200.
- **Virada:**
  - Cauda t(p): dias seguidos de trabalho com que cada posição termina a semana anterior, lida na escala real.
  - Na primeira semana, a folga nova precisa começar até o dia 6 − t(p).
  - A busca testa as fases do ciclo original e depois faz uma busca limitada (20 mil passos). Ela minimiza (pessoas acima de 6 dias) × (n + 1) + (folgas fixas perdidas), com cada transição do ciclo ≤ a pior do original.
  - Folga movida: no 7º dia, compensada na próxima folga da própria pessoa na mesma semana. O conjunto só fica se os alertas das duas primeiras semanas diminuem.
- **Mapa do dia:** a necessidade é o mínimo do dia durante o horário da unidade, ou os períodos de Planejar equipe (inclusive o que passa da meia-noite).
- **Almoços escalonados:** o almoço começa entre 2 h e 6 h depois da entrada e termina pelo menos 1 h antes da saída. Em turno curto, a janela vai de 1 h depois da entrada até esse limite. Custo de cada escolha = juntos × 10000 + faixas abaixo da necessidade × 100 + distância do meio do turno. Desde a 2.14, o turno de referência é o mais comum da pessoa na semana (empate: o primeiro visto).

### Hora extra, ciclo inteiro, reorganização e benefícios (2.14)

- **Hora extra da semana** (`overtimeOf`):
  - diária_d = min(minutos_d, max(excesso sobre o limite diário, hora planejada_d)) e regular_d = minutos_d − diária_d;
  - excesso semanal E = max(0, Σ regular_d − limite semanal). Ele sai dos dias nesta ordem de categoria: chamada na folga com adicional (0), chamada na folga sem adicional (1), dia da escala sem adicional (2) e dia da escala com adicional (3). Na mesma categoria, vai do último dia para o primeiro;
  - os dias de uma categoria têm o mesmo adicional, então os totais (hora extra e parte com adicional) não dependem da ordem dos dias. Há um teste com 300 semanas sorteadas;
  - exemplo: 6 dias de 8 h com limite de 44 h. As 4 h acima ficam no último dia da escala, com o adicional de dia normal, seja qual for o dia da folga. Até a 2.13, quem folgava na segunda pagava essas 4 h com o adicional de domingo, e quem folgava no domingo, com o de dia normal;
  - quem foi chamado num dia de folga tem as horas desse dia como as primeiras extras. Num domingo de folga, elas usam o adicional de domingo (Súmula 146).
- **Adicional** (`premiumDay`):
  - feriado oficial (nacional, estadual ou municipal): sempre;
  - domingo: só na chamada da folga ou com `costs.everySundayPremium`;
  - ponto facultativo e data da empresa: nunca (`isOfficialHoliday`).
  - Chamada = a pessoa está em `day.extra` e o dia não é a compensação de uma folga avulsa (`compensationDays`, `isCalledDay`).
- **Divisor** (`followingDivisor`): divisor(h) = round(h ÷ 6 × 30). Se o divisor salvo é o da jornada antiga e a mudança não traz outro, ele passa ao da nova. Um divisor escolhido pelo gestor fica.
- **Lei da semana** (`legalWeekCheck`): jornada regular = minutos − hora planejada − minutos de chamada (`calledMinutes`). Passa do limite quando a regular passa de limite × 60. O aviso de dias conta todos os dias trabalhados, inclusive a chamada.
- **Ciclo inteiro** (`fullCycleWeeks`) = min(max(1, versionCycleLength), 120). O maior plano válido, 30 posições girando a cada 4 semanas, tem 120 semanas. Ler as 120 semanas levou cerca de 80 ms numa medição local.
- **Reorganizar com dias a respeitar** (`alignedRows`, folga fixa e híbrida). É um fluxo de custo mínimo (minCostFlow.ts) com custo duplo: `cost` e o desempate `tie`.
  - Rede: fonte → pessoa com dias a respeitar (capacidade = folgas da semana) → dia → sumidouro. Quem não tem nada a respeitar divide um nó e recebe as linhas pela construção de Ryser.
  - Folga num dia em que a pessoa não pode trabalhar vai direto ao sumidouro: não ocupa lugar no dia.
  - A k-ésima folga do dia custa 0 enquanto sobra gente acima do mínimo (sobra_d = pessoas que podem trabalhar no dia − mínimo). Depois disso, custa SHORT (2^28) por pessoa em falta.
  - Custo por pessoa e dia:
    - ALIGN (2^19) se a pessoa tem dias indisponíveis e a folga não cai num deles;
    - KEEP (2^10) se ela tem folgas de hoje e esta não é uma delas;
    - PREFERENCE (1) se ela tem folga preferida e esta não é.
  - Desempate (`tie`): nível de ocupação do dia × 2^12 + posição do dia na prioridade (dias calmos e depois os primeiros).
  - Cada camada vale mais que todas as de baixo juntas, e as somas são inteiras exatas.
  - A prioridade resultante é: menos falta; folgas nos dias indisponíveis; menos folgas de hoje mudadas; folgas preferidas; sobra espalhada.
- **Conta única** (`checkArrangement`): monta o plano que a ação salvaria (buildRestPlan) e lê, em cada semana do ciclo do plano, quem trabalha (sem folga e sem indisponibilidade) e quanto falta.
  - No rodízio, todos passam por todas as folgas. Quem não pode trabalhar num dia ocupa lugar nele em todas as semanas (conta conservadora).
  - O conselho, `diagnoseCapacity` e a regra que “Reorganizar” salva usam essa conta.
- **Benefícios** (`employerCost`, `breakEvenHours`): ver “Custos” acima. Não entram na hora extra.

## 6. Arquitetura e arquivos

Stack declarada: React 19, TypeScript 5.9, Vite 7, Dexie 4/IndexedDB, Zod 4, lucide-react, html-to-image, vite-plugin-pwa, Vitest e Playwright. Consulte package-lock.json para versões efetivamente resolvidas; intervalos do package.json não são versões instaladas exatas.

| Área | Arquivos |
| --- | --- |
| Navegação, estado e guarda de rascunho | src/App.tsx |
| Tipos, cadastro, demonstração | src/domain/types.ts, setup.ts, seed.ts |
| Planos de folga, distribuição e ritmo | src/domain/restPlan.ts; leitura de versões em rotation.ts |
| Ajustes pontuais de horário e chamadas extras | src/domain/adjustments.ts |
| Horas extras e custos | src/domain/overtime.ts |
| Diagnóstico de capacidade, contratar × hora extra | src/domain/capacity.ts; src/features/capacity/ |
| Cobertura (2.5): conselho, ponte com os dados, ações e telas | src/domain/coverageAdvisor.ts (puro: assignCalls, adviseCoverage; reexporta ruleDraft, que mora em restPlan.ts desde a 2.14), src/domain/coveragePlan.ts (coverageCaseFor, moreDaysRuleChange, acceptedMinimums, planCoverCalls, applyCoverCalls), src/features/capacity/CoverageOptions.tsx e coverage.css |
| Referências trabalhistas, ramos, pacotes e preferência de cobertura (2.5) | src/domain/laborRules.ts, segments.ts, plans.ts, staffingPolicy.ts |
| Datas civis, horas, rodízios | src/domain/dates.ts, hours.ts, rotation.ts |
| Escala efetiva, disponibilidade, alertas | src/domain/engine.ts |
| Mutações, prévias, compensações, publicação | src/domain/mutations.ts, optimizer.ts, solutions.ts, publication.ts |
| Movimento e preferências | src/domain/planning.ts |
| Importação/preparação e aplicação de mínimos | src/domain/planningInput.ts |
| Dimensionamento e verificador | src/domain/staffing.ts |
| Comparação nominal | src/domain/staffingComparison.ts |
| Validação de dados e backup | src/data/schema.ts |
| Persistência, recuperação, relatórios retidos | src/data/db.ts |
| Planejamento | src/features/planning/PlanningView.tsx |
| Formulário, resultados e CSV | src/features/planning/StaffingPlanner.tsx |
| Worker | src/features/planning/staffing.worker.ts |
| Níveis e dicas | src/components/ExperiencePicker.tsx, DailyInsight.tsx, experience.css |
| Cadastro | src/features/onboarding/ (as telas WeeklyModels.tsx e ModelsView.tsx saíram na 2.14) |
| Horários e folgas (componentes) | src/components/DayScheduleEditor.tsx, schedule.ts, RestPlanEditor.tsx, restChoice.ts |
| Editor de regras com vigência | src/features/rules/RulesEditor.tsx, rulesDraft.ts; RotationOptions.tsx (2.14: mudanças agendadas e comparação dos dois rodízios, dentro de Horários e regras) |
| Edição direta da semana | src/features/QuickEditDialog.tsx, WeekView.tsx, WeekMatrix.tsx |
| Relatórios e análise | src/features/report/, src/features/management/, src/domain/analytics.ts |
| Estilos | src/styles/ (evolution.css concentra a 2.1: contraste, foco, toque, movimento reduzido; fonts.css e performance.css, a 2.2) e CSS junto às funcionalidades |
| Índice do motor, cópias de decisão, origem das prévias | src/domain/engine.ts (EngineIndex), src/domain/shared.ts (cloneData, previewSource, samePreviewSource) |
| Carregamento sob demanda e instalação | src/App.tsx (diálogos e pré-carga), src/components/installation.ts, src/features/report/download.ts, src/data/db.ts (preloadSavedData) |
| Domingos: regra, frequência do plano, acompanhamento por pessoa | src/domain/sundayRules.ts, src/domain/sundays.ts, src/features/SundayPanel.tsx; sugestão em src/components/restChoice.ts |
| Identidade visual 2.3 | src/styles/identity.css, BrandMark em src/components/ui.tsx, fim de onboarding.css e report.css, public/icon*; capturas e scripts em artifacts/ui-v23/ |
| Perfil de movimento e respostas iniciais | src/domain/demandProfile.ts |
| Análise do movimento (worker), constantes leves e ponte com os dados | src/domain/profileFit.ts, src/domain/fitPlan.ts, src/domain/profileInsights.ts, src/domain/profileRecords.ts |
| Sugestões, questionário e cálculo em segundo plano | src/features/suggestions/ (SuggestionsView, ProfileQuestionnaire, ProfileGlance, useFitAnalysis, fit.worker.ts, suggestions.css) |
| Guia, sugestão da semana, primeiros passos e marcas de dia | src/features/guide/, src/features/WeekInsight.tsx, weekInsightChoice.ts, FirstSteps.tsx, src/components/DayKind.tsx, src/styles/insights.css; capturas em artifacts/ui-v24/ |
| Testes | src/tests/ (varreduras da 2.5 em exhaustive.test.ts e coverage.test.ts; da 2.6 em validation.test.ts), e2e/ (2.5: coverage.spec.ts; 2.6: validation.spec.ts), playwright.config.ts (CLARA_E2E_PORT); capturas da 2.5 em artifacts/ui-v25/ |
| Validação ampla (2.6): campo numérico, desfazer específico, exceção de cobertura, equipe de teste exploratória | src/components/NumberInput.tsx; src/domain/mutations.ts (previewUndo/undoLast com eventId, authorizeWeek); src/features/QuickEditDialog.tsx e ReportView.tsx; src/components/format.ts (restingOnly); src/domain/dates.ts (civilDateOf); artifacts/v26/explore/ (local, fora do Git: crawl.spec.ts, workspaces.ts, onboard.spec.ts, journeys.spec.ts, explore.config.ts, summarize.py, digest.py) |
| Histórico longo e desempenho | src/tests/heavyWorkspace.ts (gerador), src/tests/performance.test.ts, e2e/performance.spec.ts; artifacts/perf-v22/ (medição e provas de equivalência, local e fora do Git) |
| Nova jornada (2.12): lei, adaptação, horário de cada pessoa, dia hora a hora | src/domain/laborLaw.ts, lawAdaptation.ts, personRoutines.ts, dayMap.ts; src/features/law/ (LawCard, LawAdaptationDialog), src/features/team/ (PersonRoutineDialog; PersonHoursPanel saiu na 2.13), src/features/DayMapDialog.tsx, src/components/mondays.ts, src/styles/v212.css; testes em src/tests/law-routines.test.ts, engine-equivalence.test.ts (+ fixtures/engine-2.11-golden.json) e e2e/law.spec.ts; avaliação em docs/AVALIACAO_2.12.md; exploração local em artifacts/v212/ |
| Refinamentos (2.13): almoço da equipe, lista única, recomendações, camada paga | src/domain/breaks.ts, recommendations.ts, plans.ts (advancedSuggestions, EXPERT_HELP); src/features/team/BreaksPlanner.tsx, src/features/DayTimeline.tsx, src/features/SettingsView.tsx (lista única), src/features/WeekView.tsx (WeekVerdict), src/features/hours/HoursPanel.tsx (filtro por turno), src/features/suggestions/SuggestionsView.tsx (NowList, Análise avançada), src/features/teams/TeamSwitcher.tsx; src/styles/v213.css; testes em src/tests/breaks.test.ts, recommendations.test.ts, coverage.test.ts (pacotes) e e2e/simplify.spec.ts; justificativas em docs/REFINAMENTOS_2.13.md; capturas locais em artifacts/v213/ |
| Auditoria e organização (2.14): hora extra, feriados, reorganização das folgas, lei, menu por tarefa | src/domain/minCostFlow.ts, restPlan.ts (alignedRows, checkArrangement, ruleDraft), overtime.ts (overtimeOf por categoria, premiumDay, employerCost), laborLaw.ts (legalWeekCheck, followingDivisor), rotation.ts (fullCycleWeeks), mutations.ts (decideHolidays); src/features/HolidaysView.tsx (calendário e decisão em lote), src/features/rules/RotationOptions.tsx, src/App.tsx (navigationGroups, PAGE_ALIASES, caminho de volta), src/version.ts, src/styles/v214.css; testes em src/tests/audit-fixes.test.ts, reorganize.test.ts, version.test.ts e e2e/organization.spec.ts; prova da referência de ouro em artifacts/v214/golden-proof/ (local, fora do Git) |
| Build/cache | vite.config.ts; saída dist/ |

src/components/PatternFields.tsx não é mais importado desde a 2.1 (o editor de folgas o substituiu). Continua versionado; remover só com decisão explícita.

### Persistência e datas

- IndexedDB clara-escalas: tabela state, registro main; também recoveryBackups e reports.
- Versão Dexie 3 (a 2.1 guarda antes uma cópia intacta da base em recoveryBackups, motivo “upgrade”); dados e backups com schemaVersion 2, aceitando 1. São versões distintas.
- AppData reúne pessoas, versões de modelo, eventos, feriados, publicações, revisões, overrides, auditoria e configurações.
- settings.planning inclui observações, preferências, continuous legado opcional e staffing opcional.
- ModelVersion ganhou dayShifts (7 horários) e restPlan, ambos opcionais. Sem eles, os horários vêm de weekdayShift/saturdayShift e as folgas de weeklyPattern, interpretados como plano fixo equivalente. ScheduleDay ganha personShifts/extra apenas quando existem, para não mudar fingerprints de publicações antigas.
- Eventos novos: shift (horário de um dia, da equipe ou de uma pessoa) e extra (chamada em dia de folga). settings.costs guarda salários, divisor e adicionais; settings.dailyHoursLimit é o limite diário opcional.
- settings.sundayRestWeeks (2.3, opcional): 0, 2, 3 ou 7; ausente vale 3. Esquema continua 2; bases e backups sem o campo seguem válidos.
- settings.demandProfile (2.4, opcional): perfil de movimento descrito na seção 4. Esquema continua 2. As marcas clara.guide.seen, clara.firstSteps.hidden (localStorage) e clara.insight.hidden (sessionStorage) são só da interface, por navegador, fora do backup.
- settings.staffingPolicy (whenShort: overtime | hire | fewer; maxWeeklyOvertimeHours de 0 a 20; partTimeOk; updatedAt), settings.businessSegment (um dos 15 ramos de segments.ts) e settings.costs.chargesPercent (0 a 150) e overtimeReflex (2.5, todos opcionais). Esquema continua 2; bases e backups sem os campos seguem válidos. O salário do cadastro vai para settings.costs.defaultMonthlySalary.
- settings.availabilityVersions guarda indisponibilidades por vigência; preservar migração de bases anteriores.
- settings.personRoutines e settings.laborAgreement (2.12, opcionais), e Shift.breakStart, overtimeMinutes e overtimeAt (2.12, opcionais). Esquema continua 2. Sem esses campos, o motor dá as mesmas semanas da 2.11. A marca clara.law141.hidden (localStorage, a segunda em que o cartão foi guardado) é só da interface.
- experienceLevel e showInsights controlam experiência. Novo cadastro começa Essencial; legado conserva Completo.
- Dia da semana no domínio: **0 = segunda, 6 = domingo**. Não confundir com Date.getDay().
- Usar utilitários de datas civis e vigência às segundas; preservar passado.
- Configuração interna atual: America/Bahia; contexto do usuário: America/Sao_Paulo. Não trocar fuso no schema sem avaliar migração.

## 7. Invariantes

1. Publicações preservam decisão e relatório da época; não reescrever snapshots silenciosamente.
2. Prévia/confirmar/gravar devem tratar o mesmo estado; detectar revisão concorrente.
3. Ausente/indisponível na data não pode virar disponível para fechar cobertura.
4. Déficits permanecem visíveis. Não reduzir mínimos ou inventar capacidade para mostrar resultado positivo.
5. Zero observado difere de falta de informação. Não fabricar demanda, estatísticas de mercado ou precisão.
6. Preferência difere de restrição rígida; motivos privados não entram em relatório público.
7. Verificar madrugada e passagem entre semanas; dia sem início não significa dia inteiro livre.
8. Alterar mínimos não reinicia rodízio. Composição/vigência preservam semanas anteriores.
9. Cobertura hipotética com pessoas intercambiáveis não certifica escala nominal real.
10. Busca sem solução não prova inviabilidade; solução válida não é necessariamente ótima.
11. Testes sintéticos não são validação comercial nem certificação trabalhista.
12. Modo simples não esconde conflitos; detalhes avançados não devem dificultar tarefas básicas.
13. Não apagar dados, IndexedDB, backups ou alterações preexistentes como atalho de teste.
14. Salários, valor da hora e custos são gerenciais: ficam só em settings.costs e jamais entram no relatório da equipe (PNG, impressão/PDF, texto do WhatsApp), em snapshots ou em dados de colaborador.
15. Planos de folga evitam mais de 6 dias seguidos de trabalho quando existe alternativa; quando não existe, a sequência aparece como alerta, nunca escondida.
16. Ajustes pontuais são eventos auditáveis e reversíveis. Semana publicada só muda por revisão, que gera nova versão sem apagar a anterior.
17. Dados antigos são interpretados, não regravados: horários de dias úteis/sábado e padrão semanal continuam válidos, e publicações antigas mantêm o fingerprint.
18. Um EngineIndex vale para um único estado dos dados. Crie um por cálculo ou compartilhe-o só em leituras; nunca o reutilize depois de editar a base, porque as mutações editam clones no lugar (push de eventos, marcação de reversões).
19. Publicações e snapshots nunca são editados no lugar: cloneData compartilha esses objetos entre o estado anterior e o novo. O estado da interface também não é editado no lugar; as prévias reconhecem a base pela referência.
20. Otimizações não mudam resultados. Mudança no motor ou na validação deve repetir as provas de equivalência (artifacts/perf-v22/equivalence.mjs e schema-equivalence.mjs) ou equivalentes, além dos testes.
21. A regra de domingo só lê a escala: avisa e sugere, mas não muda semanas, alertas do motor, publicações ou fingerprints, e nunca troca o jeito de folgar de uma regra salva sem o toque do gestor.
22. Cores e fontes partem de styles/identity.css. Ao criar cores, manter o contraste AA do texto e a convenção: vermelho de folhinha só para domingo e feriado; erro tem ícone e texto próprios.
23. O perfil de movimento é percepção do gestor e só gerencial: nunca entra no relatório da equipe, em snapshots ou em dados de colaborador, e não é misturado com o movimento registrado.
24. Sugestões nunca se aplicam sozinhas. A mudança de folgas exige escolher a segunda-feira e confirmar; vira uma regra com vigência (changeModel), com semanas anteriores e publicações preservadas. Só move folgas que tragam ganho claro (mais de 2 pessoas-dia por ano), sem piorar a regra de domingo nem a maior sequência de trabalho.
25. Mínimos só descem nos dias que recebem folgas, nunca abaixo do que o perfil pede para o dia, e nunca sobem por sugestão.
26. Hora extra × contratar olha só para frente (horas já pagas não entram): a análise do movimento simula as próximas 52 semanas, e o cenário de capacidade faz a média do ciclo inteiro (até 120 semanas, desde a 2.14). Sem salário o custo fica “informe o salário”, nunca zero inventado. Dias que já passaram não aparecem como reforço.
27. O mínimo de pessoas vem do gestor (cadastro, regras ou questionário); a equipe nunca o define sozinha. “Ainda não sei” mantém o mínimo que a equipe cobre sem hora extra, e a tela diz isso.
28. O conselho de cobertura só diz que dá conta quando todos os dias abertos têm o mínimo em todas as semanas do ciclo, e o texto fecha a conta (pedido − trabalhado + sobra = falta).
29. Toda opção que promete cobrir é calculada com o mesmo plano que a ação monta (ruleDraft), inclusive o domingo livre da folga híbrida; “menos gente” usa a pior semana do ciclo. Mudar essas contas exige repetir o teste que aplica cada opção pela ação real (coverage.test.ts).
30. Hora extra planejada nunca tira a única folga da semana, nunca cria o 7º dia seguido e nunca cria nem antecipa a quebra da regra de domingo; só grava depois de confirmar, como eventos reversíveis; semanas enviadas sem revisão e semanas que ela não cobre por inteiro ficam de fora.
31. Pacotes são selos enquanto TEST_PHASE_ALL_UNLOCKED = true: nada é bloqueado e nada é cobrado. Preferência de cobertura, ramo, encargos e salário ficam só nas configurações da gestão, fora do relatório da equipe, de snapshots e de dados de colaborador.
32. O cartão da semana (“+N pessoas”, diagnoseCapacity) e o conselho (“Contratar N”) leem a mesma regra: folga híbrida com as voltas do fim de semana, indisponibilidades e o arranjo atual. Quando nenhum tamanho de equipe resolve, nenhum dos dois promete cobrir. Mudar um deles exige repetir a varredura de validation.test.ts.
33. Trocar o regime, abrir ou fechar dias e mudar a equipe nunca rebaixam os mínimos informados pelo gestor (keptCoverage): só o limite do tamanho da equipe e o 0 do dia fechado se aplicam. Também não os sobem: nos rodízios 01 e 02, um mínimo 0 escolhido pelo gestor continua 0 depois de mudar a equipe (2.14).
34. Ausência tem precedência sobre folga só na exibição (restingOnly): quem está ausente no dia da folga aparece uma vez, como ausente. Motor, fingerprints e snapshots não mudam por isso.
35. Desfazer um ajuste específico passa pela mesma prévia e grava a reversão no histórico; trocas usadas por compensações posteriores não são desfeitas fora de ordem. A exceção de cobertura (authorizeWeek) só libera dias abaixo do mínimo, exige motivo e o motivo fica fora da imagem, do texto e do snapshot da equipe; a falta continua visível.
36. A folha do relatório é papel com tinta escura nos dois temas e na imagem. Textos da interface mantêm contraste AA nos dois temas; a única exceção conhecida é a marca “clara.” do rodapé, clara de propósito (logotipos são isentos no critério 1.4.3 da WCAG).
37. Data tirada de um horário gravado (ISO, em UTC), para mostrar ou para nome de arquivo, passa por civilDateOf ou todayCivil (America/Bahia); nunca cortar o texto ISO.
38. “Manter carga cheia” só vale a partir da regra que o gestor salvar: nunca cria o 7º dia seguido dentro do ciclo, nunca devolve dia de indisponibilidade e não muda os domingos livres. Base sem turnSlots calcula como antes.
39. O painel de horas é gerencial: o máximo é a soma das cargas semanais cadastradas (não diminui com falta ou feriado), quem não tem carga fica fora, e nada dele entra no relatório da equipe ou em snapshots.
40. Folga avulsa é um único evento; nunca recai sobre quem já folgava, está ausente ou em dia fechado, e a compensação fica na mesma semana. A cobertura nunca é alguém ausente no dia, a compensação nunca cai num dia de ausência, e o dia de compensação é dia comum, não chamada (2.14).
41. Jornadas próprias nunca são apagadas nem reescritas: voltar ao horário da unidade acrescenta uma linha, para que publicações antigas continuem válidas. Salvar outras preferências não pode removê-las.
43. Equipes são espaços isolados: nada lê ou grava dados de outra equipe, exceto a Visão geral, que só lê. Cada aba salva sempre na equipe com que abriu.
42. As marcas de tela do navegador (`clara.welcome.seen`, `clara.guide.seen`, `clara.firstSteps.hidden`, `clara.keepload.hidden`, `clara.law141.hidden`) nunca entram nos dados salvos nem em backups.
44. A lei da semana (weekLaw) é a do domingo dela, e o motor não muda por causa dela: a lei só avisa, propõe e confere. Limites do contrato e de cada pessoa só mudam com a confirmação do gestor (applyLawPlan com limites). A hora extra conta a partir do limite do gestor.
45. O acordo coletivo (settings.laborAgreement) só muda por setLaborAgreement, com auditoria. updateSettings preserva standingShifts, personRoutines e laborAgreement.
46. O horário de cada pessoa (settings.personRoutines) segue a regra da jornada própria: só acrescenta linhas datadas e nunca reescreve. Almoço e hora extra combinada só entram onde cabem, sem forçar: o almoço de 1 h depois da entrada até 1 h antes da saída; a hora extra de 1 a 120 min, do mesmo lado da que o dia já tem.
47. Para bases sem os campos da 2.12, o motor gera as mesmas semanas e impressões da 2.11. A prova está em src/tests/engine-equivalence.test.ts, com a referência em src/tests/fixtures/engine-2.11-golden.json. Na 2.14 a referência foi regravada só depois de provar que semanas, impressões, minutos e horas extras seguiam iguais aos da 2.13; mudou apenas o preço (quanto leva o adicional de domingo ou feriado) e o dia em que cai o excesso semanal (VALIDACAO.md, seção 2.14). Mudar o motor exige repetir essa prova.
48. A adaptação à lei nunca grava sem confirmação, nunca muda semana publicada e, quando há alternativa, não deixa ninguém com 7 dias seguidos na virada. A folga só é movida dentro da mesma semana, como folga avulsa com compensação validada pela prévia (sem bloqueio e sem alerta novo). Quando não dá, a tela diz quem é e pede uma folga avulsa.
49. Hora extra combinada é hora extra: entra nas horas e nos custos e nunca conta como jornada normal na leitura da lei. O mesmo vale para a chamada em dia de folga (legalWeekCheck desconta calledMinutes), e o alerta de carga do contrato compara só a jornada regular (2.14).
50. O almoço da equipe (applyLunchDraft) segue a regra do horário de cada pessoa: só começa numa segunda, acrescenta uma linha por pessoa que mudou, mantém a hora extra combinada, grava um registro de auditoria e não muda semana publicada. A tela só manda escalonar quando o escalonamento evita o buraco (breakCoverage.short); com a equipe do dia igual ao mínimo e uma pessoa por vez no almoço, diz que é inevitável.
51. As recomendações (recommendationsFor) só leem: não gravam, não sorteiam e não calculam regra nova. Riscos de cobertura, jornada, descanso, domingo e almoço são sempre gratuitos. Só o que põe preço na escala leva o nível premium. Valores em dinheiro nunca entram no relatório da equipe.
52. A ajuda de especialista só aparece com um contato real configurado em EXPERT_HELP (https ou mailto). Nenhuma tela anuncia serviço, preço ou contato que não existe.
53. Hora extra (2.14): o excesso diário e a hora planejada ficam no próprio dia. O excesso semanal vai, nesta ordem, para a chamada com adicional, a chamada normal, o dia comum normal e o dia comum com adicional; dentro de cada grupo, do último dia para o primeiro. Os totais não dependem da ordem dos dias. Feriado oficial sempre leva o adicional de domingo ou feriado. Domingo só leva na chamada em dia de folga ou com everySundayPremium. Ponto facultativo e data da empresa nunca são feriado no custo.
54. Chamada além dos dias da lei (EC 141: 5 dias, sem acordo) só entra quando ninguém dentro da lei cobre, vem marcada e só grava com a ciência do gestor (applyCoverCalls com acknowledgeLaw; sem ela, a função lança erro). A Clara orienta e pede ciência; não proíbe.
55. Rotina e horário fixo de uma pessoa só começam na próxima segunda (requireFutureMonday). Dias passados nunca mudam.
56. A decisão de feriados em lote pula as semanas enviadas sem revisão e grava auditoria. Marcar uma data nunca muda semana enviada.
57. O divisor da hora só acompanha a jornada enquanto for o padrão (h ÷ 6 × 30). Um divisor escolhido pelo gestor fica como está.
58. Conselho, diagnóstico, hora extra estrutural e simulação leem o ciclo inteiro (fullCycleWeeks, até 120 semanas). Um arranjo de folgas tem uma conta só (checkArrangement), a mesma da regra que a ação grava.
59. Benefícios por pessoa entram só no custo de uma pessoa (contratar, temporário, folguista e ponto de equilíbrio), nunca na hora extra. Sem salário, ficam de fora.
60. Cada configuração tem uma casa só. A tela que depende dela leva até lá e oferece a volta. A aba escolhida por um link vale só enquanto a página está aberta; o menu abre a página no começo. O menu segue a tarefa (Escala, Análise, Configurar), e a versão mostrada vem de APP_VERSION, conferida com o package.json por teste.

## 8. Execução e verificações

Windows/PowerShell; Node 22.12+ conforme README. Última validação registrada em 01/12/2026 com Node 24.15, Playwright 1.65.1 e Chrome 158.

Comandos na raiz clara-escalas:

- npm install — quando necessário instalar/resolver dependências.
- npm run dev — desenvolvimento.
- npm run lint — análise estática.
- npm run test — Vitest.
- npm run build — TypeScript, produção e PWA.
- npm run preview — servidor do build.
- npm run test:e2e — Playwright.

Para E2E de produção/offline no PowerShell, defina $env:CLARA_E2E_PREVIEW = '1', execute npm run test:e2e e depois remova a variável com $env:CLARA_E2E_PREVIEW = $null.

O iniciador ../Iniciar CLARA.cmd serve http://localhost:5173/. Ele só cria o build se dist/index.html não existir. Depois de editar código, rode npm run build: abrir o iniciador não recompila automaticamente.

Playwright usa Chrome headless, uma worker, porta 5173 no desenvolvimento ou 4173 na produção; desde a 2.5, CLARA_E2E_PORT escolhe outra porta (por exemplo $env:CLARA_E2E_PORT = '5180') para testar o código em desenvolvimento sem reutilizar um servidor já ativo em 5173. Confira que uma porta reutilizada serve a versão desejada: com o servidor do build em 5173 ativo, o E2E de desenvolvimento reutiliza esse servidor e testa o build, não o código em desenvolvimento. Pare-o antes. Encerrar o terminal ou a tarefa que o iniciou pode deixar o processo node do Vite ativo (aconteceu em 27/11): confira com netstat -ano | findstr :5173 e, só depois de confirmar que o processo é seu e não do Iniciar CLARA.cmd do usuário, encerre a árvore com taskkill /PID <pid> /T /F. Para testes focados: npm run test -- src/tests/staffing.test.ts; npm run test:e2e -- e2e/staffing.spec.ts.

Capturas da interface (2.3): artifacts/ui-v23/shots.spec.ts com shots.config.ts, contra um servidor de desenvolvimento em outra porta (SHOTS_URL, por exemplo 5174) e pasta de saída em SHOTS_OUT; antes/depois em artifacts/ui-v23/antes e depois. Ícones: node artifacts/ui-v23/icons.mjs.

Capturas da 2.4: artifacts/ui-v24/shots.spec.ts com shots.config.ts (SHOTS_URL, padrão 5173; SHOTS_OUT para a pasta; SHOTS_ONLY=desk,mob,temp); saída usada em artifacts/ui-v24/telas.

Capturas da 2.5: artifacts/ui-v25/shots.spec.ts com shots.config.ts (SHOTS_URL, padrão 5173; SHOTS_OUT; SHOTS_ONLY=desk,mob,quest), contra o build de produção; saída em artifacts/ui-v25/telas.

Equipe de teste exploratória da 2.6 (local, fora do Git e das suítes oficiais): npx playwright test -c artifacts/v26/explore/explore.config.ts crawl.spec.ts (ou onboard.spec.ts, journeys.spec.ts), contra um servidor em outra porta. Variáveis: EXPLORE_URL (padrão 127.0.0.1:5181), EXPLORE_OUT, EXPLORE_WIDTH (1440 ou 360), EXPLORE_PAGES, EXPLORE_ONLY, EXPLORE_CLICKS (até 60 por tela), EXPLORE_THEME=dark, EXPLORE_CONTRAST=1 (auditoria WCAG), EXPLORE_WORKERS e ONBOARD_OUT. Resumo: python artifacts/v26/explore/summarize.py <pasta> e digest.py <pasta> (cadastros). Use o build de produção: na 2.6, um servidor de desenvolvimento na pasta do OneDrive serviu um arquivo antigo depois de uma edição. As 14 bases ficam em workspaces.ts; acrescente nelas os casos novos.

Medição e equivalência (locais, em artifacts/perf-v22/, fora do Git): node artifacts/perf-v22/bench.mjs <raiz> <saída.json> 30 52 gera a base pesada e mede o domínio; equivalence.mjs e schema-equivalence.mjs comparam motor e validação com as cópias de referência; prof-ui.mjs mede a interface com CPU limitada, contra um build servido por serve.mjs. Procedimento em VALIDACAO.md.

localhost, 127.0.0.1, portas, perfis e navegadores diferentes têm bases separadas. Teste em contexto isolado não modifica nem valida a base pessoal. Não abrir dist/index.html diretamente como arquivo.

Execute verificações proporcionais às mudanças. Documentação isolada não exige repetir a suíte. Regras, schemas, publicação e worker exigem testes relacionados; offline quando aplicável. Nunca alegue execução que não aconteceu.

Ambiente da 2.12 (19/12/2026): Node 24.15.0, Playwright 1.65.1, Chrome 159. No PowerShell, rode o Vitest a partir de `Set-Location "C:\Peojetos\ClaraEscalas\clara-escalas"`, com C maiúsculo. Com “c:” minúsculo, o Vitest carregou módulos duas vezes e testes falharam sem motivo aparente. Nesta rodada, os E2E usaram CLARA_E2E_PORT 5191 (desenvolvimento) e 4180 (produção), e a exploração usou 5190.

Na 2.14 (20/12/2026), os mesmos cuidados valeram. Mais três:
- O Git Bash abre a pasta como “c:” minúsculo, e o Vitest falha com “failed to find the runner”. Rode o Vitest pelo PowerShell.
- As capturas e sondas ficaram fora do projeto, com servidor próprio na porta 5192. Os E2E usaram 5191 (desenvolvimento) e 4180 (produção).
- O lint (`eslint .`) lê tudo o que não está em dist, node_modules, playwright-report e test-results, inclusive artifacts/. Guarde cópias de scripts em artifacts/ com extensão .txt (como em artifacts/v214/golden-proof/).

## 9. Evidência técnica mais recente

Resultados de **22/12/2026** (CLARA 2.15 — auditoria profunda Rodada 2: 30 achados P0–P2 + modernização integral da suíte E2E), detalhados em [VALIDACAO.md](VALIDACAO.md):

- **Análise estática e compilação:** `npm run lint` (`eslint .`) e `npm run build` (`tsc -b && vite build`) aprovados sem erros nem avisos. PWA com 94 entradas (`1.793,01 KiB` de cache); JS de abertura (`index` + `react-vendor` + `data-vendor`): **203,9 KB gzip**.
- **770 testes unitários/integração aprovados**, **42 arquivos** (em 25,9 s). Inclui `src/tests/audit-215-fixes.test.ts` (22 testes + fuzzer de 60 cenários) e o novo `src/tests/audit-r2-fixes.test.ts` (**15 testes**: regressões para os 30 achados P0–P2 da Rodada 2 + fuzzer aleatório de **200 workspaces extremos** validando interjornada ≥ 11 h, limite semanal, validação de esquema, publicação, revisão e backup).
- **Referência de ouro (`engine-equivalence.test.ts`):** **10/10** aprovados (compatibilidade com esquemas 1/2 e publicações históricas preservada).
- **Navegador (build de produção, porta 4183):** **123/123 cenários aprovados** em 2,0 min, sem falhas, sem testes ignorados nem repetições — incluindo os 5 testes offline de PWA, a correção real do PDF A4 em página única (`E06`) e os 14 specs E2E legados modernizados para o fluxo unificado 2.15.
- **Esquema e compatibilidade:** esquema 2 e IndexedDB 3 preservados; novos campos opcionais (`ModelVersion.contractWeeklyHours`, `AssignmentChange.beforeTurn`/`afterTurn`) e poda segura de backups/relatórios PNG órfãos em `db.ts`.
- **Não executado nesta rodada:** `npm audit`, aparelho físico e Safari.

### 2.15 — Rodada 1 (22/12/2026)

Resultados anteriores de **22/12/2026** (CLARA 2.15 — auditoria profunda Rodada 1, 35 achados):

- **Análise estática e compilação:** `npm run lint` (`eslint .`) e `npm run build` (`tsc -b && vite build`) aprovados sem erros nem avisos.
- **755 testes unitários/integração aprovados**, **41 arquivos** (em 24,5 s). Inclui o novo `src/tests/audit-215-fixes.test.ts` (**22 testes**: regressões para os 35 achados P0–P3 + fuzzer determinístico de **60 cenários variados** validando `validateData`, `liquidMinutes <= 600`, `rest_interval`, `overHours`, cobertura não zerada e publicação válida).
- **Referência de ouro (`engine-equivalence.test.ts`):** 8 de 9 bases idênticas à referência 2.14; na base `heavy`, o ajuste intencional em `engine.ts` (`consecutive >= 7` por semana em vez de `=== 7`) passou a emitir o alerta `consecutive_days` que antes ficava silenciado na semana seguinte após 7+ dias seguidos. A referência `src/tests/fixtures/engine-2.11-golden.json` foi regravada com `CLARA_WRITE_GOLDEN=1` e passa 10/10.
- **Navegador (build de produção, porta 4182):** **14/14 cenários aprovados** sem repetições (`e2e/v215.spec.ts`, `e2e/law.spec.ts`, `e2e/simplify.spec.ts` e `e2e/organization.spec.ts`, incluindo 360/390/1440 px e contraste AA claro/escuro).
- **Esquema e compatibilidade:** esquema 2 e IndexedDB 3 preservados; novos campos opcionais (`ModelVersion.weeklyLimits`, `SwapStep.beforeTurnA`/`beforeTurnB`).
- **Não executado nesta rodada:** suíte E2E legada fora dos 4 specs acima, `npm audit`, aparelho físico e Safari.

### 2.14 (20/12/2026)

Resultados de **20/12/2026** (CLARA 2.14), detalhados em [VALIDACAO.md](VALIDACAO.md), na seção “Auditoria das contas e organização por tarefa 2.14”:

- **Partida:** os 588 testes da 2.13. Os 10 achados da auditoria foram confirmados por teste antes da correção.
- **625 testes unitários/integração aprovados**, 36 arquivos. São novos audit-fixes.test.ts (30), reorganize.test.ts (6) e version.test.ts (1).
- **Referência de ouro:** a prova veio em duas etapas antes de regravar. Com a regra antiga, o motor reproduz a referência original. Com a regra final, minutos e horas extras ficam iguais em 9 bases × 16 semanas. Depois de regravada, engine-equivalence passa (10 de 10).
- **Navegador:**
  - **122 cenários aprovados no build de produção, sem falhas nem repetições**, incluindo e2e/organization.spec.ts (O01 a O04);
  - em desenvolvimento, 117 aprovados e 5 ignorados por desenho (os offline exigem o service worker do build);
  - a primeira rodada completa depois da reorganização teve 1 falha: a aba de Equipe e preferências que grudava. Foi corrigida, e o O02 passou a cobrir o caso.
- **Build:** lint e tsc sem erros; build aprovado. PWA com 80 recursos e 1.576,57 KiB. JavaScript da abertura (gzip): 197,8 KB (2.13: 194,9 KB).
- **Capturas** nos temas claro e escuro, em 1440 e 360 px (artifacts/v214/telas e artifacts/v214-*.png), conferidas a olho.
- **Não feito:** npm audit, teste com pessoas reais, aparelho físico, Safari e revisão por revisor independente (a revisão foi individual). As leituras jurídicas da seção 10 esperam o contador.

Logs: artifacts/v214-final-lint.log, v214-final-tsc.log, v214-final-unit.log, v214-final-build.log, v214-final-e2e-dev.log e v214-final-e2e-preview.log. Rodadas focadas: v214-org-*.log.

### 2.13 (20/12/2026)

Resultados de **20/12/2026** (CLARA 2.13), detalhados em [VALIDACAO.md](VALIDACAO.md), na seção “Almoço da equipe, equipes claras e sugestões acionáveis 2.13”:

- **Linha de base:** 561 testes aprovados antes de mudar o código (artifacts/v213-baseline-unit.log).
- **588 testes unitários/integração aprovados**, 33 arquivos. São novos breaks.test.ts (13) e recommendations.test.ts (12); coverage.test.ts ganhou 2 (pacotes e ajuda de especialista).
- **118 cenários aprovados no build de produção, sem falhas nem repetições.** Inclui e2e/simplify.spec.ts (R01 a R04: almoço da sugestão até a base gravada, Sugestões, semana e seletor de equipes, contraste AA) e os ajustes de J01, L02, D01, H02, X02, V03 a V05, coverage, teams, patterns e E22.
- Em desenvolvimento: 113 aprovados e 5 ignorados por desenho, sem falhas (os testes offline exigem o service worker do build de produção, onde passaram).
- **Falhas anteriores à 2.13:** semana personalizada (patterns) e E22 vinham do ajuste de 19/12, quando a Análise gerencial passou a abrir em Semana. A rodada completa não tinha sido repetida depois dele. Os testes foram atualizados e conferem a semana e o ciclo.
- **Build:** lint e tsc sem erros; build aprovado; PWA com 84 recursos e 1.557,83 KiB. JavaScript da abertura (gzip): 194,9 KB (2.12: 195,3 KB).
- **Desempenho** (Vitest, base de 30 pessoas com 52 semanas): recomendações em 8,0 ms de mediana (de 6,1 a 11,4); pessoas da tela de almoço em 0,5 ms. Não foi medido em celular.
- **Capturas** antes e depois (artifacts/v213/antes e depois: Semana, Sugestões, Equipe e Relatório, 1440 e 390 px), sem erro de página.
- **Não feito:** npm audit, teste com pessoas reais, aparelho físico, Safari e revisão por revisor independente (a revisão foi individual).

Logs: artifacts/v213-final-lint.log, v213-final-tsc.log, v213-final-unit.log, v213-build.log, v213-final-e2e-preview.log e v213-final-e2e-dev.log. Rodadas intermediárias: v213-e2e-dev.log e v213-e2e-preview.log.

### 2.12 (19/12/2026)

Resultados de **19/12/2026** (CLARA 2.12), detalhados em [VALIDACAO.md](VALIDACAO.md), na seção “Nova jornada, horário de cada pessoa e dia hora a hora 2.12”:

- **Linha de base antes das mudanças:** lint aprovado, 518 testes, build com 74 recursos e 109 cenários no build de produção (artifacts/v212-baseline-*.log).
- **560 testes unitários/integração aprovados**, 31 arquivos. São novos law-routines.test.ts (31 testes) e engine-equivalence.test.ts (9 bases, impressões do motor 2.11); coverage.test.ts foi ajustado à lei.
- **112 cenários aprovados, sem falhas nem repetições**, no build de produção. Inclui os 3 novos (L01 a L03 em e2e/law.spec.ts) e C01 e C02 ajustados.
- Em desenvolvimento: 107 aprovados e 5 ignorados por desenho (os testes offline exigem o service worker do build de produção, onde passaram).
- **Build:** lint e tsc sem erros; build aprovado; PWA com 80 recursos e 1.535,47 KiB de cache previsto. JavaScript da abertura (index, react-vendor e data-vendor, gzip): 195,3 KB (2.11: 192,2 KB).
- **Desempenho** (base de 30 pessoas com um ano, Vitest, mediana): semana 0,2 ms; adaptação completa à lei 57 ms; mapa do dia 0,1 ms; almoços escalonados 1,6 ms. Não foi medido em celular.
- **Exploração local** (artifacts/v212/explore.spec.ts, padaria no computador e no celular), sem erros de página ou de console. Ela achou a virada com 7 ou mais dias e texto repetido, e os dois foram corrigidos.
- **Primeira rodada em produção:** 111 aprovados e 1 falha. Em C02, a caixa do acordo coletivo só mudava depois de salvar. Ela passou a mudar na hora, e as rodadas seguintes passaram.
- **Não feito nesta rodada:** npm audit, equipe de teste completa de 14 bases, provas antigas de artifacts/perf-v22 (a equivalência do motor foi feita pelo teste novo), teste com pessoas reais, aparelho físico e Safari.

Logs: artifacts/v212-final-lint.log, v212-final-unit.log, v212-final-build.log, v212-final-e2e-preview.log e v212-final-e2e-dev.log; rodadas intermediárias em artifacts/v212/e2e-dev-*.log; capturas em artifacts/v212/antes e artifacts/v212/depois.

Resultados de **30/11 a 01/12/2026** (CLARA 2.6), detalhados em [VALIDACAO.md](VALIDACAO.md), seção “Validação ampla e refinamentos 2.6”:

- **447 testes unitários/integração aprovados**, 24 arquivos; 11 novos em validation.test.ts (varredura de 7.392 combinações em que o cartão da semana e o conselho de cobertura precisam dizer o mesmo número, e os casos de cada correção).
- **82 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 5 offline e os 8 novos (Q01–Q08 em e2e/validation.spec.ts). No modo desenvolvimento: 77 aprovados e os 5 offline ignorados por desenho.
- Equipe de teste exploratória no build entregue: 140 telas por passada (14 bases × 10 telas), clicando em cada controle e em cada janela, no computador (claro e escuro) e no celular de 360 px (claro; o escuro na abertura das telas), sem nenhum erro de página ou do console, texto “NaN/undefined/Infinity/null”, rolagem lateral, janela presa ou clique falho. Contraste AA em telas e janelas nos dois temas, com a única exceção da marca “clara.” do rodapé no tema claro (antes das correções: 880 ocorrências no claro e 193 no escuro). 18 de 18 cadastros pela interface até a escala pronta.
- Lint e TypeScript sem erros nem avisos; build aprovado; PWA com 70 recursos e 1.418,27 KiB de cache previsto. JavaScript da abertura (index + react-vendor + data-vendor, gzip): 186,1 KB (2.5: 184,4 KB).
- Equivalência repetida no código final: motor 28.789 conferências e validação 626 bases, 0 diferenças. A única mudança na saída do motor é a concordância “1 pessoa em serviço” (conferida em validation.test.ts); a cópia de referência artifacts/perf-v22/engine-reference.ts recebeu a mesma mudança, para que as provas futuras continuem comparando só otimizações. A validação não mudou.
- Domínio na base pesada (30 pessoas, um ano), lado a lado com a 2.5 no mesmo momento: semana 0,25 ms (2.5: 0,26), validação 28,2 ms (29,5), diagnóstico da semana 2,6 ms (2,1; a conferência nova custa cerca de meio milissegundo). Suítes pesadas com o mesmo tempo nas duas versões.
- npm audit: nenhuma vulnerabilidade conhecida. Build conferido sem PDF e sem texto do livro.

Logs: artifacts/v26-lint.log, v26-unit.log, v26-build.log, v26-e2e-dev.log, v26-e2e-preview.log, v26-equivalence-engine.log, v26-equivalence-schema.log, v26-bench-domain.log (máquina ocupada), v26-bench-compare-v25.log e v26-bench-compare-v26.log (lado a lado), v26-audit.log, v26-e2e-e09.log (reexecução do E09 corrigido); equipe de teste em artifacts/v26/explore (run-final-*.log e pastas final-*; rodadas anteriores às correções em out-*, onboard e journeys).

Evidência da 2.5 (29/11/2026), seção “Cobertura, hora extra e custos 2.5” de VALIDACAO.md:

- **436 testes unitários/integração aprovados**, 23 arquivos; 31 novos (varreduras em exhaustive.test.ts; casos, escalas reais e aplicação de cada opção pela ação real em coverage.test.ts; 1 em profile.test.tsx).
- **74 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 5 offline e os 3 novos (C01–C03 em e2e/coverage.spec.ts). No modo desenvolvimento: 69 aprovados e os 5 offline ignorados por desenho.
- Lint e TypeScript sem erros nem avisos; build aprovado; PWA com 68 recursos e 1.407,52 KiB de cache previsto. JavaScript da abertura (index + react-vendor + data-vendor, gzip): 184,4 KB (2.4: 182,0 KB); o conselho de cobertura carrega sob demanda.
- Equivalência repetida: motor 28.789 conferências e validação 626 bases, 0 diferenças (o motor não mudou; a validação só ganhou campos opcionais).
- Domínio na base pesada (30 pessoas, um ano): semana 0,28 ms, validação 29,1 ms; conselho de cobertura com falta de gente 8,2 a 8,6 ms; plano de hora extra de 4 semanas 1,0 a 1,5 ms.
- npm audit: nenhuma vulnerabilidade conhecida. Build conferido sem PDF e sem texto do livro. Capturas do build de produção em artifacts/ui-v25/telas.

Logs: artifacts/v25-lint.log, v25-unit.log, v25-build.log, v25-e2e-dev.log, v25-e2e-preview.log, v25-equivalence-engine.log, v25-equivalence-schema.log, v25-bench-domain.log, v25-audit.log, v25-shots.log; rodadas intermediárias em v25-e2e-first.log, v25-e2e-second.log e v25-e2e-suggestions.log.

Evidência da 2.4 (28/11/2026), seção “Movimento, sugestões e guia 2.4” de VALIDACAO.md:

- **405 testes unitários/integração aprovados**, 21 arquivos; 40 novos em profile.test.tsx (respostas, tipos de dia, rebalanceamento em seis regimes e em 8 segundas-feiras de início, veredito hora extra × contratar × temporário, dados, semanas reais e privacidade do relatório).
- **71 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 5 offline e os 7 novos (S01–S07 em e2e/suggestions.spec.ts). No modo desenvolvimento: 66 aprovados e os 5 offline ignorados por desenho.
- Lint sem erros nem avisos; build aprovado; PWA com 63 recursos e 1.346,98 KiB de cache previsto, com o worker do cálculo. JavaScript da abertura (index + react-vendor + data-vendor, gzip): 182,0 KB; pela mesma soma, a 2.3 tinha 176,6 KB. O motor do cálculo fica fora da abertura.
- Equivalência repetida: motor 28.789 conferências e validação 626 bases, 0 diferenças (o motor não mudou; a validação só ganhou o campo opcional settings.demandProfile).
- npm audit: nenhuma vulnerabilidade conhecida. Build conferido sem PDF e sem texto do livro. Capturas de conferência em artifacts/ui-v24/telas.

Logs: artifacts/v24-lint.log, v24-unit.log, v24-build.log, v24-e2e-dev.log, v24-e2e-preview.log, v24-equivalence-engine.log, v24-equivalence-schema.log, v24-audit.log.

Evidência da 2.3 (28/11/2026), seção “Domingo e identidade 2.3” de VALIDACAO.md:

- **365 testes unitários/integração aprovados**, 20 arquivos; 18 novos em sundays.test.ts.
- **64 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 4 offline e os 3 novos de domingo (D01–D03). No modo desenvolvimento: 60 aprovados e os 4 offline ignorados por desenho.
- Lint sem erros; build aprovado; PWA com 53 recursos e 1.239,37 KiB de cache previsto (2.2: 51 e 1.159,12 KiB; a diferença é a fonte Archivo). JavaScript da abertura: 176,2 KB comprimidos (2.2: 175,0 KB).
- Equivalência repetida: motor 28.789 conferências e validação 626 bases, 0 diferenças (o motor não mudou; a validação só ganhou o campo opcional). Domínio na base pesada igual à 2.2 (semana 0,25 ms, validação 28,4 ms).
- npm audit: nenhuma vulnerabilidade conhecida. Build conferido sem PDF e sem texto do livro.

Logs: artifacts/v23-lint.log, v23-unit.log, v23-build.log, v23-e2e-dev.log, v23-e2e-preview.log, v23-equivalence-engine.log, v23-equivalence-schema.log, v23-audit.log; primeira rodada com falhas em v23-e2e-dev-run1.log.

Evidência da 2.2 (27/11/2026):

- **347 testes unitários/integração aprovados**, 19 arquivos; 9 novos em performance.test.ts.
- **61 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 4 offline e os 3 novos de histórico longo (O01–O03). No modo desenvolvimento: 57 aprovados e os 4 offline ignorados por desenho.
- Lint sem erros nem avisos; build aprovado; PWA com 51 recursos e 1.159,12 KiB de cache previsto (2.1: 49 e 1.237,76 KiB). JavaScript da abertura: 175,0 KB comprimidos (2.1: 192,4 KB).
- Equivalência com as funções anteriores: motor com 28.789 conferências e validação com 626 bases (válidas, adulteradas e aleatórias), sem nenhuma diferença.
- Celular simulado (CPU 4×, 30 pessoas, um ano): bloqueio total do roteiro de 2.230 para 452 ms; próxima semana de 192 para 96 ms; edição direta de 192 para 80 ms; salvar de 304 para 160 ms; maior tarefa da análise gerencial de 628 para 180 ms; histórico sem bloqueio. Domínio no desktop: semana 4,5× mais rápida, prévias 7 a 13× mais rápidas, validação de 39 para 28,5 ms.
- npm audit: nenhuma vulnerabilidade conhecida (produção e desenvolvimento). Build conferido sem PDF e sem texto do livro.

Logs: artifacts/v22-lint.log, v22-unit.log, v22-build.log, v22-e2e-dev.log, v22-e2e-preview.log, v22-equivalence-engine.log, v22-equivalence-schema.log, v22-ui-comparison.log, v22-bench-domain.log, v22-audit.log. Scripts e linha de base em artifacts/perf-v22/.

Evidência da 2.1 (27/11/2026, antes da otimização): 338 testes em 18 arquivos; 58 cenários no build de produção, nenhum ignorado, inclusive os 6 novos (V01–V06); 54 no desenvolvimento; PWA com 49 recursos e 1.237,76 KiB.
- Contraste do texto secundário calculado: 5,9:1 sobre branco e 9,4:1 sobre o fundo escuro, acima de 4,5:1 (AA). Não houve auditoria externa de acessibilidade.
- Larguras 360, 390 e 430 px sem rolagem horizontal e desktop 1440 px (V05), além de capturas de conferência.

Logs: artifacts/v21-lint.log, v21-unit.log, v21-build.log, v21-e2e-dev.log, v21-e2e-preview.log.

Falhas encontradas na rodada final da 2.1 e corrigidas (a 2.2 não teve falhas nas suítes finais; ocorrências de ferramentas e testes estão em VALIDACAO.md):

1. V06: o Chrome pediu /favicon.ico ao abrir o SVG usado para criar a base antiga e registrou um 404. A correção foi no teste, que passou a responder esse pedido; o app não mudou.
2. working-hours: o modo rápido de horários deixava de existir quando os mínimos dos dias úteis eram diferentes. Corrigido no app (mínimos resumidos no modo rápido) e coberto por teste unitário.

**Incidente de evidência:** em 27/11, entre 19:16 e 19:17, as execuções desta rodada sobrescreveram por engano artifacts/evolution-lint.log, evolution-unit.log e evolution-build.log da primeira entrega de 26/11. Os arquivos foram renomeados para v21-*, de modo que os logs antigos não existem mais localmente. Os números deles continuam em VALIDACAO.md, e o histórico de versões do OneDrive pode ter as cópias anteriores. evolution-e2e.log e evolution-e2e-final.log de 26/11 estão intactos.

Evidência anterior (26/11/2026): 291 testes, 52 cenários em produção, PWA com 45 recursos; logs staffing-*.log. Benchmark do dimensionamento: node artifacts/benchmark-staffing.mjs, com medianas de 13–86ms no Intel i5-13450HX, sem promessa para outros aparelhos.

artifacts/, dist/, node_modules/, test-results/ e playwright-report/ são ignorados pelo Git. Um clone pode não conter evidências locais. Se faltarem, reproduza ou declare a ausência; não afirme tê-las consultado. Não houve teste físico/Safari. Auditorias antigas de dependências não equivalem a auditoria atual.

### 2.7 (07/12/2026)

lint aprovado; 494 testes; build aprovado; 95 cenários aprovados no build de produção (em blocos, por falta de memória na máquina). Revisão independente: achados importantes corrigidos. Detalhes em VALIDACAO.md.

## 10. Limitações e recursos futuros

Ainda não entregues:

- **(2.14) Contas, lei e organização:**
  - Leituras jurídicas a confirmar com o contador:
    - domingo como dia normal da escala usa o adicional de dia normal, e só a chamada na folga leva o de domingo (leitura da Súmula 146 do TST);
    - ponto facultativo e data da empresa não são feriado;
    - a hora acima do limite semanal fica no dia de folga trabalhado.
  - Benefícios por pessoa são um valor único para todos, sem vale-transporte por dia nem plano por pessoa.
  - Ciclos acima de 120 semanas não existem nos planos válidos (30 posições × 4 semanas), e o corte não foi testado.
  - O caminho de volta só existe para Equipe e preferências e Feriados abertos a partir de outra tela. Ele fica na memória da página: recarregar perde a barra.
  - Ficou CSS órfão das telas apagadas: `.weekly-model-*` em theme.css e `.current-rhythm` em evolution.css.
- **(2.13) Almoço e recomendações:**
  - Cada pessoa tem um almoço para todos os dias. Não há almoço diferente por dia, cafés de 10 a 15 min nem mínimo próprio para a hora do almoço.
  - A tela de almoço lê o horário mais comum de cada pessoa na semana escolhida. Num dia com outro horário, vale `lunchFits`, e o dia mantém o intervalo de sempre quando o almoço não cabe.
  - As recomendações olham sempre a semana atual e as 3 seguintes, e o custo da hora extra usa os salários informados. Sem salário, mostram horas e pedem o salário.
  - O resumo do pacote Premium (`PremiumLocked`) e o cartão de ajuda de especialista não aparecem nesta fase. O primeiro depende de `TEST_PHASE_ALL_UNLOCKED`, o segundo de um contato real em `EXPERT_HELP`. Só a lógica deles foi testada (coverage.test.ts), sem conferência visual.
- **(2.12) Regras trabalhistas:** a lei é lida como informação, sem certificação. A notícia do STF sobre a transição não foi verificada (403), e a lei complementar para MEI e pequenas empresas pode mudar regras. Não há adicional noturno, hora noturna reduzida, jornada partida nem funções (farmacêutico, caixa). O mínimo continua por dia: o mapa mostra faixas de 15 min, mas a escala não impõe mínimo por faixa.
- **(2.12) Limites da hora extra e da virada:** a hora extra combinada usa os limites do gestor, sem teto legal semanal automático (o teto por dia é de 2 h). Folgas movidas na virada só valem na mesma semana.
- **(2.12) Backups e telas:** backups com campos da 2.12 podem ser recusados ou perder esses campos numa versão anterior (não testado). O painel de horas mostra “horas sem uso” quando o limite vira 42 h e a pessoa trabalha 40 h; é o comportamento de antes.

- (2.8) As projeções de capacidade, conselho e sugestões (hora extra e custo das opções) usam o horário da unidade, não a jornada própria; semana, painel, agenda e análise gerencial usam a jornada. Na semana, o dia de compensação aparece como chamada extra. Mudança de regra ou equipe não avisa sobre folgas avulsas futuras: se a folga deixa de valer, cobertura e compensação deixam junto.

- (2.7) Carga cheia não cabe no 6×1 nem no 5×2 com fim de semana inteiro. A virada entre a regra antiga e a nova ainda pode emendar mais de 6 dias quando a regra muda à mão (Horários e regras); o alerta da escala aparece. Desde a 2.12, “Adaptar a escala” escolhe o começo das folgas e move folgas na primeira semana para evitar isso. Preferências de folga não têm vigência.
- Folga avulsa com compensação, jornada e turno permanentes por pessoa, equipes com regras próprias e filtro por equipe, dimensionamento e cadastro redesenhados: itens 2 a 5 pedidos em 05/12/2026.
- (2.7, menores adiados da revisão) Nenhum aviso quando uma indisponibilidade nova anula a troca já salva; salvar a regra de novo escolhe outro dia. “Mais dias” lê indisponibilidade na semana vista, não na data de início. Imports circulares inofensivos (mutations/profileInsights, HoursPanel/MonthTable).

- Escala nominal automática com horário-base permanente diferente por pessoa, competências, contratos e indisponibilidades conciliados. A 2.1 tem horário por dia para a equipe e ajustes pontuais por pessoa/data.
- Mínimo de pessoas por faixa horária na escala nominal; hoje o mínimo é por dia.
- 12×36, jornadas partidas, dois turnos no mesmo dia e reserva realmente alocada para contingências.
- Otimizador global geral, equidade demonstrada em horizonte longo ou modelo de filas validado.
- Previsão treinada com dados reais de vários negócios.
- Conta/login/backend, nuvem, sincronização, colaboração remota e portal do colaborador.
- Backup remoto recuperável, assinatura, checkout, cobrança e licenciamento no app.
- Integrações automáticas com WhatsApp, ponto, ERP, folha ou IA generativa.
- Adicional noturno, hora noturna reduzida, banco de horas controlado e certificação de CLT/CCT. Desde a 2.5, encargos (um percentual aproximado) e o reflexo da hora extra no descanso semanal (≈ 1/6) entram como opções; não há cálculo por rubrica de folha.
- Na folga híbrida, a semana do domingo livre tem um dia de trabalho a menos. Não há opção de trocar a folga do dia útil pelo domingo, porque isso emendaria até 12 dias no 6×1.
- Domingo (2.3): a regra de domingo livre aparece na semana, no editor de folgas e na análise, mas não nas prévias de troca, falta ou chamada manual; o gestor vê o efeito depois de confirmar. Desde a 2.5, a cobertura com hora extra sugerida (planejador e conselho) não quebra a regra. As folgas que giram não priorizam o domingo na distribuição (desempate pelos primeiros dias); a solução foi sugerir outro jeito de folgar, não mudar o gerador. As regras legais citadas são informativas, sem certificação de CLT/CCT.
- Visual (2.3): a paleta foi convertida em todas as telas, mas a revisão detalhada de layout foi feita na semana, cadastro, relatório, regras, agenda e análise; planejamento, histórico, feriados e diálogos mantêm a estrutura anterior com as novas cores e fontes. Sem teste em aparelho físico nem Safari.
- Movimento e sugestões (2.4): o perfil é a percepção do gestor, não medição, e o app não aprende sozinho com os registros (só compara). A escala semanal não acompanha picos de fim de mês ou de estação: eles viram reforço por chamada, temporário ou nota. O rebalanceamento move uma folga por vez com limiar de ganho (busca gulosa, não otimização global); nas folgas que giram não considera indisponibilidades individuais. A simulação usa a escala regular (sem faltas nem ajustes pontuais) e uma contratação só até 29 pessoas; o temporário é estimado como uma pessoa a mais nos meses de pico. Custos com o salário de referência (desde a 2.5, mais encargos e reflexo quando informados); sem carga semanal cadastrada, todo reforço além da escala conta como hora extra. Marcas da interface (guia visto, primeiros passos ocultos) ficam só no navegador, fora do backup.
- Cobertura (2.5): as contas usam a escala regular (sem faltas, férias ou trocas pontuais) no ciclo inteiro (até 12 semanas antes da 2.14; até 120 desde então); o plano de hora extra cobre 4 semanas por vez. O folguista vai até 2 pessoas, 30 h e 6 dias por semana, e a Clara não cria a pessoa nem suas folgas sozinha (“Cadastrar quem entrar” abre Equipe). Contratar supõe as folgas refeitas com a equipe nova, no mesmo jeito de folgar. Os ramos são padrões qualitativos, não estatística do setor. Encargos aproximados (confirmar com o contador) e reflexo estimado; referências legais informativas, sem certificação. Pacotes ainda não têm cobrança, conta nem licença.
- Validação (2.6): o cartão da semana e o conselho usam a escala regular do ciclo (até 120 semanas desde a 2.14), sem faltas, férias ou trocas, com dias inteiros e mínimo por dia. Desfazer um ajuste específico cobre faltas, chamadas e horários; trocas usadas por compensações seguem a ordem. A exceção de cobertura vale só para dias abaixo do mínimo: feriado pendente e outros erros continuam bloqueando a publicação. A marca “clara.” do rodapé fica abaixo de AA (1,97:1, logotipo). A equipe de teste é automatizada e local: não substitui usuários reais, aparelho físico nem Safari.
- Desempenho (2.2): a validação completa continua a cada salvamento (cerca de 19 ms no desktop, aquecido, com um ano de dados de 30 pessoas). React, Dexie e Zod seguem no download inicial (cerca de 175 KB comprimidos). Navegadores sem `content-visibility` desenham a página inteira, como na 2.1. As medições foram feitas com CPU limitada no computador de desenvolvimento, não em celular físico.

Há atalho online e pacote de site na pasta externa, mas as últimas mudanças foram entregues **localmente**. Não presumir atualização da hospedagem nem publicar sem pedido. Verificar destino e estado quando houver tarefa de implantação.

## 11. Estratégia comercial: hipóteses, não cobrança implementada

Documento comercial anterior propôs, sujeito a teste:

- Núcleo local gratuito como entrada.
- Configuração assistida opcional por R$79, escopo delimitado; não afirmar que já está sendo vendida.
- Futuro plano até 10 pessoas: R$19,90/mês ou R$199/ano por unidade.
- Futuro plano até 30: R$29,90/mês ou R$299/ano por unidade.
- Recorrência após conta, recuperação de dados e benefício contínuo validado.
- Evitar promessa vitalícia ilimitada de suporte/nuvem; medir aquisição, ativação, retenção e custos antes de aumentar gastos.

Preços de concorrentes, canais e custos têm data de pesquisa. Revalidar antes de recomendar nova decisão. Orçamento sugerido, margem hipotética e metas não são resultados alcançados nem autorização de gasto.

**Camada paga das sugestões (2.13, estrutura sem cobrança):**
- Em Sugestões, “O que resolver agora” é sempre gratuito: riscos de cobertura, jornada, descanso, domingo e almoço, e as tarefas de envio, feriados e carga.
- A “Análise avançada” leva o selo Premium (`advancedSuggestions`): custo da hora extra em reais, conselho de cobertura e análises do movimento.
- Desligar `TEST_PHASE_ALL_UNLOCKED` troca o conteúdo por um resumo do pacote. Não há urgência falsa nem contagem para forçar a compra.
- A ajuda de especialista (configuração e orientação, a primeira receita coerente da estratégia) só aparece quando `EXPERT_HELP` tiver um contato real.
- Preço, contrato e canal continuam hipóteses a validar com pilotos.

Ajuda por regras não consome API. Não existe IA generativa gratuita ilimitada integrada. Integração futura exige privacidade, limites de uso, custo sustentável e validação determinística das ações propostas.

## 12. Continuidade

Estado ao encerrar 20/12/2026 (2.14): a auditoria, as correções e a organização por tarefa foram entregues e validadas localmente, como descrito na seção 9.
- Nada foi comitado, publicado ou enviado para fora do computador. Nesta rodada não houve consulta à web.
- Os servidores temporários (5191 e 5192 de desenvolvimento; 4180 da prévia) foram iniciados e encerrados pelo Playwright. O 5173 do Iniciar CLARA.cmd não foi tocado.
- O build de produção 2.14 está em dist/. Para usar, abra ../Iniciar CLARA.cmd. Um navegador que já abriu a 2.13 mostra o aviso de nova versão.
- Não há tarefa parcial.
- Próximos passos sugeridos:
  - confirmar com um contador as leituras jurídicas da seção 10 (Súmula 146, domingo como dia normal, ponto facultativo, dia do excesso semanal);
  - medir com gestores reais se o menu por tarefa e a barra de volta encurtam o caminho (por exemplo, quanto tempo leva para informar o salário a partir de Planejar equipe e voltar);
  - limpar o CSS órfão das telas apagadas, com conferência visual;
  - se pedido: benefícios por pessoa e vale-transporte por dia.

Estado ao encerrar 20/12/2026 (2.13): a versão 2.13 foi entregue e validada localmente, como descrito na seção 9.
- Nada foi comitado, publicado ou enviado para fora do computador. Nesta rodada não houve consulta à web.
- O servidor temporário desta sessão (5195) foi encerrado. O de prévia (4181) foi iniciado e encerrado pelo Playwright. O 5173 do Iniciar CLARA.cmd não foi tocado.
- O build de produção 2.13 está em dist/. Para usar, abra ../Iniciar CLARA.cmd. Um navegador que já abriu a 2.12 mostra o aviso de nova versão.
- Não há tarefa parcial.
- Próximos passos sugeridos para a 2.13:
  - medir com gestores reais se “O que resolver agora” muda decisões (envio da escala, almoços, feriados) e quanto tempo leva para resolver cada item;
  - definir o canal real da ajuda de especialista antes de preencher `EXPERT_HELP`;
  - decidir com dados o momento de desligar `TEST_PHASE_ALL_UNLOCKED`;
  - se pedido: almoço por dia da semana, cafés curtos e mínimo próprio para a hora do almoço.

Estado ao encerrar 19/12/2026: a versão 2.12 foi entregue e validada localmente, como descrito na seção 9.
- Ajuste posterior (19/12/2026, a pedido do usuário): a Análise gerencial abre em **Semana** (horas semanais são o critério principal), mantendo Ciclo, Mês e 12 semanas. `AnalysisRange` ganhou "week" (7 dias, anda de semana em semana). Provas: tsc e lint sem erros, 561 testes (novo caso em analytics.test.ts), E2E upgrade, hours-panel, team-theme, working-hours, app e experience aprovados (E18 ajustado para conferir o padrão Semana). A rodada completa de 112 cenários não foi repetida depois desse ajuste.
- Nada foi comitado, publicado ou enviado para fora do computador. As fontes da lei foram consultadas na web, e o usuário não pediu commit.
- Os servidores temporários desta sessão (5190, 5191 e 4180) foram encerrados.
- O build de produção 2.12 está em dist/. Para usar, abra ../Iniciar CLARA.cmd, que serve dist/.
- Não há tarefa parcial.

Principais lacunas agora:
- A escala nominal já aceita horário-base por pessoa: jornada própria (2.8) mais turno, almoço e hora extra combinada com vigência (2.12).
- Ainda faltam: mínimo por faixa horária imposto na escala; funções e competências; jornada partida e adicional noturno (padaria, restaurante, posto, fazenda); virada segura também na mudança manual de regra.
- Faltam pilotos reais da adaptação à EC 141. Hipótese, medidas e condição para seguir estão em docs/AVALIACAO_2.12.md, seção 6.
- Não converter plano anônimo em escala publicada silenciosamente.

Outras frentes, conforme próximo pedido: pilotos reais medindo o fluxo de 60 segundos, mínimos por faixa horária, cenários de férias, celulares simples, recuperação entre aparelhos e infraestrutura para benefício recorrente pago. São prioridades sugeridas, não autorização automática.

Desempenho, se voltar a ser prioridade: medir em celular físico com a base de artifacts/perf-v22 ou src/tests/heavyWorkspace.ts; avaliar zod/mini, que exige reescrever o schema e repetir schema-equivalence.mjs; evitar revalidar snapshots idênticos a cada salvamento, sem enfraquecer a validação; manter O01–O03 aprovados.

Estado ao encerrar 01/12/2026: versão 2.6 entregue e validada localmente, como descrito na seção 9. O build de produção 2.6 está em http://localhost:5173/, entregue pelo servidor de prévia que uma sessão anterior da ferramenta deixou ativo nessa porta: ele lê dist/ a cada pedido e foi conferido entregando o build final (mesmo sw.js e mesmo index). Ele pode não estar mais ativo em outra sessão: use ../Iniciar CLARA.cmd. Um navegador que já abriu a 2.5 nesse endereço mostra “Uma nova versão da Clara está pronta” com o botão “Atualizar agora”. Os servidores temporários desta sessão (5180, 5181, 4173 e 5184) foram encerrados. Na entrega da 2.6, nada foi comitado, publicado ou enviado para fora do computador; o npm consultou apenas o registro público (audit).

Próximos passos sugeridos depois da 2.6: mostrar a regra de domingo e o custo nas prévias manuais de troca e chamada (pendente desde a 2.5); levar à equipe de teste formulários preenchidos (troca, falta e chamada com valores) e um roteiro só com teclado; testar com gestores reais, em celular físico e no Safari; considerar faltas e férias já marcadas no cartão da semana (hoje ele lê a escala regular do ciclo).

Estado ao encerrar 29/11/2026 (histórico): versão 2.5 entregue e validada localmente. O servidor do build 2.4 que uma sessão anterior da ferramenta deixou em 5173 não pôde ser encerrado nesta rodada (o controle de permissões negou o encerramento) e isso não foi contornado: os testes de desenvolvimento usaram CLARA_E2E_PORT (5174 e 5180). Na retomada, ele já não estava ativo. Ao final, esta sessão iniciou o build de produção 2.5 em http://localhost:5173/ (npm run preview -- --port 5173 --strictPort); ele pode não estar mais ativo em outra sessão: use ../Iniciar CLARA.cmd. Um navegador que já abriu a 2.4 nesse endereço mostra “Uma nova versão da Clara está pronta” com o botão “Atualizar agora”. Na entrega da evolução 2.5, nada foi comitado, publicado ou enviado para fora do computador; o npm consultou apenas o registro público (audit). O empacotamento posterior para o Google Drive está registrado abaixo.

Próximos passos sugeridos para a cobertura (2.5): mostrar a regra de domingo e o custo nas prévias manuais de troca e chamada; levar o folguista sugerido ao cadastro da equipe com dias e folgas já preenchidos; mínimo por faixa horária e por época (fim de mês, dezembro) como regra com vigência; medir em pilotos se o painel muda decisões reais (hora extra paga, contratações).

Próximos passos sugeridos para o movimento: aprender o perfil com os registros de movimento quando houver dados suficientes (hoje só compara); mostrar a regra de domingo e o tipo do dia nas prévias de troca e chamada; permitir mínimo por época (fim de mês, dezembro) como regra com vigência, em vez de só reforço; medir em pilotos se as sugestões mudam decisões reais.

## 13. Protocolo obrigatório de atualização

**Atualize sempre, na mesma entrega da evolução ou ao interromper o trabalho.**

1. Ao iniciar, leia o contexto, confira os arquivos reais e a instrução mais recente do usuário.
2. Atualize as seções afetadas; não apenas acrescente notas contraditórias no fim.
3. Separe implementado, testado, publicado, hipótese e futuro.
4. Registre data, verificações realmente executadas e evidências. Se não testou, diga; não reutilize números antigos como execução nova.
5. Se interromper, registre arquivos alterados, o que falta, bloqueio real e próximo passo concreto.
6. Atualize data e histórico resumido. Preserve decisões relevantes e retire afirmações superadas.
7. Reconcile README, VALIDACAO e documentos especializados quando repetirem a informação. Manter este contexto central, evitando cópias divergentes.
8. Não incluir tokens, segredos, bases pessoais, justificativas privadas ou dumps extensos de logs.
9. Confira links após mover arquivos; prefira caminhos relativos para transportar o projeto.

### Histórico resumido

| Data | Evolução | Continuidade/evidência |
| --- | --- | --- |
| 22/12/2026 | CLARA 2.15 — auditoria profunda Rodada 2 e correção de 30 achados (5 P0, 16 P1, 9 P2) + modernização E2E: `composer.ts` eliminando violações de interjornada < 11 h em `repeat > 1`, `commonDay`/sábado curto e virada `Dom→Seg` (com `BALANCED.clash = 5e8`, `lastSundayTurn`, bloqueio em `fillGaps` e reparo limitado no modo `draft`); `weeklyLimitFor` + `ModelVersion.contractWeeklyHours` versionando limites contratuais e individuais sem contaminar semanas anteriores (`editorModel`, `lawAdaptation`, `mutations`, `ruleChanges`, `engine`, `analytics`, `capacity`, `coveragePlan`, `recommendations`); `turn_coverage` elevado a `severity: "error"` exigindo autorização explícita e invalidado por eventos `shift` na assinatura de cobertura; `teamPlan` passando `teamMinutes` a `validateBrief` e saneando `everyWeeks` em `rotating`/`hybrid`; `schema.ts` validando chaves de `weeklyLimits`, `dayoff.compensateDate` na mesma semana e paridade de turno em `swap`; `engine.ts` rastreando apenas coberturas `dayoff` ativas (`GrantedDayOffs`) e checando feriados/ausências/minutos em `unsafeIn`; `setup.ts` inicializando `monthlyDivisor` proporcional à carga mesmo sem salário; `staffing.ts` priorizando pausas CLT art. 71 (1 h–6 h) inclusive em operação contínua 24 h; `dayMap.ts` subtraindo intervalos sem sobrepor almoço e hora extra; `optimizer.ts`/`solutions.ts` exibindo troca de turno (`beforeTurn`/`afterTurn`) e priorizando soluções sem alerta; `db.ts` podando backups antigos (> 10) e PNGs órfãos sem apagar blobs referenciados; `report.css` ajustado para caber em 1 página A4 (`E06`); correções de UI em `HolidayDialog`, `HolidaysView`, `OnboardingWizard`, `LawAdaptationDialog`, `AdjustmentDialog`, `PersonRoutineDialog`, `SettingsView`, `HoursPanel`, `WeekView`, `WeekMatrix`, `AgendaPlanner`, `QuickEditDialog`, `ReportSheet`/`reportText`/`RevisionDiff`, `BreaksPlanner` e `ManagementReport`; todos os 14 specs E2E legados atualizados para a 2.15 | `npm run lint`, `npm run build`, **42 arquivos / 770 testes** (novo `src/tests/audit-r2-fixes.test.ts` com 15 testes + fuzzer de 200 workspaces), `engine-equivalence.test.ts` 10/10, **123/123 E2E** em produção (0 falhas, 0 pulados, `E06` A4 1 página aprovado), `dist/` pronto |
| 22/12/2026 | CLARA 2.15 — auditoria profunda e correção de 35 achados (6 P0, 12 P1, 12 P2, 5 P3): validação unificada `validateShift` em `previewShiftChange`/`setStandingShift` + sanitização de rotina no `QuickEditDialog`; `dayShiftsFor` e `schema.ts` corrigidos para publicação quando Turno 0 tem `need=0`; `limitsFor` nunca retorna `longCap=0` + aumento 1-hop em `solveWeek` (ex.: sexta 1h mais longa sob 40h); `rotating` com `everyWeeks >= sundayWeeks` mantém cobertura no domingo + aviso e trava em `PlanResult`; `staggeredEdge` pelo dia mais longo (`R7` sem >10h/dia nem <11h descanso) e trava de 24h/buraco em `validateBrief` e `DayDivision`; teto real de horas em `half-days` (`fitsWeek`/`legalExcess`), sem 3º turno fake nem fatiar sábado <6h; particionamento automático de turnos assimétricos (6h+9h) no `composer`; alertas `consecutive_days >= 7` entre semanas (`engine`, `adjustments`, `optimizer`) e `law_work_days` em `previewDayOff`; `lastRestsBefore` via `getWeek` e `civilDateOf` em `changeStart`; adaptação EC 141 composta respeitando `limits:false`, aparando saída em Dez/2027 (40h) e usando `teamPlan`/`shortageOptions` no lugar de `adviseCoverage`; `setHolidayPolicy` limpando decisões desbloqueadas e chave estável `holidayExceptionKey` para títulos compartilhados; `ModelVersion.weeklyLimits` + `active` preservando semana atual em agendamentos futuros; `neededAt` somando turnos coexistentes em `half-days`; `dayMap`, `moveTurnChange` e `overview.companyGaps` noturnos/24h; `staffingStudy` sem dividir `staggered`/`half-days` nem vazar sábado 24h em domingo fechado; `standingShift` atualizando contagem de turno no `engine`; `applyLunchDraft` com `requireFutureMonday` e alerta `lunchOverHours` em `BreaksPlanner`; `planCost` com delta de folguista existente, `QuickEditDialog` com `afterEvents`, `demandAnswer` monotônico e 1–5 fiel, `optimizer` trocando turnos com mesma folga e `turn_coverage`, `profileFit` alinhando benefícios/temporário/sazonalidade/preferência legal, `recommendations` sem `(4 de 4)` e com `previous` noturno, e polimentos em `ScheduleEditor`/`editorModel`/`SuggestionsView`/`ReportView`/`teamBrief` | `npm run lint`, `npm run build`, **41 arquivos / 755 testes** (novo `src/tests/audit-215-fixes.test.ts` com 22 testes + fuzzer de 60 cenários), `engine-equivalence.test.ts` 10/10 (golden atualizado para `P1-2`), **14/14 E2E** em produção (`v215`, `law`, `simplify`, `organization`), `dist/` pronto |
| 21/11/2026 | Jornadas, agenda, relatórios, equipe e persistência | Seção histórica de VALIDACAO |
| 26/11/2026 | Movimento, preferências, vigências, níveis de uso e estratégia comercial | Documentos de planejamento/comercial e validação anterior |
| 26/11/2026 | Horários, planos anônimos, worker, lacunas reais e dias integrados ao movimento | 291 testes; 52 cenários; revalidação dos 12 afetados |
| 26/11/2026 | Contexto central, manutenção permanente e entradas AGENTS/README | Documentação; testes da aplicação não repetidos nesta tarefa |
| 27/11/2026 | CLARA 2.1: horário por dia, folgas fixas/que giram/híbridas, edição direta, contratar × hora extra, custos privados, Dexie 3/esquema 2 | 338 testes; 58 cenários em produção; logs v21-*.log |
| 27/11/2026 | CLARA 2.2: desempenho com histórico longo (utilitários memoizados, índice do motor, validação com índices, prévias sem serializar a base, cópias que compartilham publicações, carregamento sob demanda, fontes, content-visibility, histórico paginado) | 347 testes; 61 cenários em produção; provas de equivalência; logs v22-*.log |
| 28/11/2026 | CLARA 2.3: domingo destravado, regra de domingo livre, sugestão de folgas, quadro do domingo, análise de domingos; identidade “folhinha” (paleta, Archivo, marca, ícones, títulos diretos, cadastro com folhinha ao vivo) | 365 testes; 64 cenários em produção; equivalência repetida; logs v23-*.log |
| 28/11/2026 | CLARA 2.4: questionário de movimento, página Sugestões (folgas nos dias cheios, semanas que pedem reforço, hora extra × contratar × temporário, férias), cálculo de 52 semanas em Web Worker, marcas de dia e sugestão única na semana, guia rápido e primeiros passos | 405 testes; 71 cenários em produção; equivalência repetida; logs v24-*.log |
| 29/11/2026 | CLARA 2.5: pergunta obrigatória do mínimo; conselho de cobertura (hora extra por fluxo de custo mínimo, folguista, mais dias, contratar, menos gente, reorganizar) com custos, cuidados e ações confirmadas; encargos e reflexo; questionário de sete perguntas com ramos e preferência; pacotes liberados no teste; correções na folga híbrida, na única folga da semana e na regra de domingo | 436 testes; 74 cenários em produção; equivalência repetida; logs v25-*.log |
| 21/12/2026 | CLARA 2.15: escala composta pela necessidade do dia (Montar escala como casa única), Planejar equipe partindo da escala salva (sem repetir perguntas), PlanCapacity com custos por opção e hora extra por turno, Análise gerencial e Agenda/Ciclo com rótulo de regime limpo, Lei (EC 141) recompondo escala composta, Questionário de movimento reduzido (4 passos na composta), aura nos alertas essenciais, Criar outra equipe guiado com TeamStarter e ideias de nome, regra geral anual de feriados (`setHolidayPolicy`), remoção de 8 editores antigos e CSS morto; auditoria adversarial + revisão independente GAIA Crítico e correção completa dos 20 achados (12 iniciais + 8 da revisão independente): `OpeningHours` sem gráfico de barras e sincronizando `split` em dias/horário/almoço; `DayDivision` com padrão horário único, sem turno morto quando todos os dias são comuns e nota em troca noturna; `staggeredPresence` alinhado à CLT art. 71 (20h/25h) e limitado a `LONGEST_NET_DAY` (10h); dia calmo de 1 pessoa em entradas escalonadas coberto o dia todo; cadastro reordenado (`Negócio → Horário → Equipe → Movimento → Feriados → Escala`); almoço individual em `TeamRules` integrado ao `composer` (`personMinutes`), validado em todos os turnos candidatos (`candidateShiftsFor`), preservado em `changeTeam`/`lawAdaptation`/`savedPlanOf` e salvo sem recriar `ModelVersion` (com auditoria e checagem de teto); escala 1–5 persistida sem perdas em `DemandProfile.weekdayScale` (inclusive esparsos 1&5 e `ProfileQuestionnaire`); `surplusOptions` com cálculo de `sparePerWeek` só dos regulares, preservando `half-days` e sem falso reforço; contraste escuro dos níveis 1–2, `HolidayChooser` com `max` de 365 dias e exclusão de dias fechados, ordem/nomenclatura/contagem `own` (`turn: 0` incluso) alinhados em `ScheduleEditor` e `white-space: nowrap` em `horas de até` | `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint src`, 40 arquivos / 733 testes (`v215.test.ts` com 27 testes), E2E `v215` + `teams` + `suggestions` + `law`, QA no Chrome (desktop, tema escuro e 390 px sem overflow), revisão independente GAIA Crítico (contexto limpo) e build `dist/` |
| 20/12/2026 | CLARA 2.14: auditoria global das contas (10 achados) e correções; hora extra por categoria e adicional de domingo pela Súmula 146; ponto facultativo fora do feriado; calendário de feriados com decisão em lote; divisor que acompanha a jornada; reorganização das folgas por fluxo de custo mínimo; chamada além da EC 141 só com ciência; ciclo inteiro até 120 semanas; benefícios no custo de contratar; menu por tarefa, regra numa casa só, caminho de volta e mensagem junto do relatório | 625 testes; 122 cenários aprovados em produção; referência de ouro provada em duas etapas; logs v214-*.log |
| 20/12/2026 | CLARA 2.13: almoço da equipe numa tela (escalonar automaticamente, salvar de uma vez, CLT art. 71, almoço evitável × inevitável), lista única de pessoas em Equipe, orientação de quando criar outra equipe, Semana sem blocos repetidos (uma frase e um cartão de horas), Sugestões com “O que resolver agora” (recomendações concretas e gratuitas) e “Análise avançada” Premium (custo da hora extra), estrutura de ajuda de especialista desligada; justificativas em docs/REFINAMENTOS_2.13.md | 588 testes; 118 cenários aprovados em produção; logs v213-*.log |
| 19/12/2026 | CLARA 2.12: EC 141/2026 (cartão na semana, adaptação com 5×2, corte do dia, limites e virada sem 7 dias), horário de cada pessoa (turno, almoço, hora extra combinada), dia hora a hora com almoços escalonados, conselho e chamadas conforme a lei, divisor pela jornada, modos alinhados; avaliação e sugestões por segmento em docs/AVALIACAO_2.12.md | 560 testes; 112 cenários aprovados em produção; equivalência do motor; logs v212-*.log |
| 10/12/2026 | CLARA 2.11: Feriados com pergunta e janela de 90 dias, Agenda “Folgas por semana”, Gestão com seção recolhida | 518 testes; 109 cenários em produção |
| 10/12/2026 | Publicação: workflow .github/workflows/pages.yml (lint, testes, build com CLARA_BASE=/ClaraEscalas/, deploy); vite.config.ts usa base configurável e manifest relativo | 518 testes; 109 cenários; Pages precisa ser ativado em Settings > Pages > GitHub Actions (repositório privado exige plano pago) |
| 10/12/2026 | CLARA 2.10: várias equipes (espaços isolados), Visão geral, texto mínimo de 14 px | 518 testes; 107 cenários em produção |
| 09/12/2026 | CLARA 2.9: cadastro guiado em linguagem simples e menu de boas-vindas | 512 testes; 102 cenários em produção |
| 07/12/2026 | CLARA 2.8: folga avulsa, jornada própria, equipes, horas sem uso antes de contratar; revisão independente corrigida | 512 testes; 99 cenários em produção |
| 05 a 07/12/2026 | CLARA 2.7: manter carga cheia e painel de horas semana/mês; projeto passou a ter Git com remoto no GitHub | 494 testes; 95 cenários em produção |
| 30/11 a 01/12/2026 | CLARA 2.6: validação ampla como equipe de teste (14 bases × 10 telas em computador e celular, 18 cadastros pela interface, contraste nos dois temas, 7.392 combinações) e correções: semana anterior ao início, cartão da semana igual ao conselho (domingo livre e indisponibilidades), sem promessa impossível de contratar, mínimos mantidos ao trocar regime e equipe, campo numérico, desfazer um ajuste específico, ausência no dia de folga uma vez, “Autorizar esta semana com menos gente”, relatório legível no tema escuro, contraste AA, data local à noite, textos de custo e plurais | 447 testes; 82 cenários em produção; equipe de teste no build final; equivalência repetida; logs v26-*.log |

### Registro de trabalho interrompido

Preencha quando necessário: data; pedido atual; concluído; arquivos alterados; verificações e resultados; pendências; bloqueio real; próxima ação; mudanças externas realizadas. Se não houver tarefa parcial, registre isso explicitamente.

22/12/2026 (2.15 — auditoria Rodada 2, correção integral e publicação `v2.15.0` no GitHub): nenhuma tarefa parcial. Todos os 30 achados da Rodada 2 (5 P0, 16 P1, 9 P2) foram corrigidos, cobertos por `src/tests/audit-r2-fixes.test.ts` (15 testes + fuzzer aleatório de 200 workspaces) e validados em bateria integrada com `npm run lint`, `npm run build` (tanto `/` quanto `CLARA_BASE=/ClaraEscalas/`), **770/770 testes unitários** (42 arquivos) e **123/123 testes E2E** no build de produção (incluindo os 5 offline e `E06` em 1 página A4). Commit e tag anotada `v2.15.0` enviados para `origin/main` (acionando GitHub Pages). Prévia local do build servida em `http://127.0.0.1:4173/`. Pendente apenas itens externos/futuros (`npm audit`, aparelho físico, Safari e regras trabalhistas fora do escopo atual como adicional noturno/12×36).

22/12/2026 (2.15 — auditoria e correção integral): nenhuma tarefa parcial. Os 35 achados (6 P0, 12 P1, 12 P2, 5 P3) foram corrigidos, cobertos por `src/tests/audit-215-fixes.test.ts` (22 testes + fuzzer de 60 cenários) e validados com `npm run lint`, `npm run build`, 755/755 testes unitários e 14/14 E2E no build de produção. Nada comitado ou publicado remotamente. Pendente apenas o já listado para a 2.15 (specs E2E legados fora do bloco principal, `npm audit`, testes em celular físico/Safari e futuras regras de adicional noturno/12×36 se solicitadas).

21/12/2026 (2.15): retomada e conclusão do trabalho interrompido na sessão anterior. Finalizados: Planejar equipe (`StaffingPlanner.tsx`, `PlanningView.tsx`, `staffing.css`), estilos de `PlanCapacity` e `.sb-cost`, `ManagementReport` / `CycleSummary` / `AgendaPlanner` / `QuickGuide` / `responsive.css`, adaptação de `lawAdaptation` / `LawAdaptationDialog` / `LawCard` / `ProfileQuestionnaire` / `SuggestionsView` / `profileFit` / `profileInsights` / `recommendations` / `optimizer` / `PersonRoutineDialog`, `TeamSwitcher` + `teamStarter` + ideias de nome, `setHolidayPolicy` + regra geral e botões rápidos em `HolidaysView`, remoção de 8 componentes legados e CSS obsoleto, novos testes `src/tests/v215.test.ts` e `e2e/v215.spec.ts`, versão `2.15.0` e rebuild de `dist/`. Pendente para rodada futura: atualizar e reexecutar os demais specs E2E antigos que usam o cadastro pré-2.15 (tanto em `dev` quanto em `preview`) e inspecionar visualmente capturas de `PlanCapacity` e do relatório de posto em 390 px.

20/12/2026 (2.14): nenhuma tarefa parcial. Pedidos: auditoria `/gaia` (só leitura), “corrigir tudo” com as decisões do usuário e a organização por tarefa. A rodada foi concluída com lint, tipos, 625 testes, build, E2E em desenvolvimento e em produção, capturas nos dois temas e documentação (este contexto, VALIDACAO e README). Nada comitado ou publicado. A sessão foi resumida duas vezes por limite de contexto e retomada pelo plano registrado.

20/12/2026 (2.13): nenhuma tarefa parcial. A rodada foi concluída com lint, tipos, 588 testes, build, E2E em produção e em desenvolvimento, capturas antes e depois e documentação (este contexto, VALIDACAO, README e docs/REFINAMENTOS_2.13.md). Nada comitado ou publicado. A sessão foi interrompida uma vez por limite de uso e retomada pelo plano registrado aqui.

19/12/2026 (2.12): nenhuma tarefa parcial. Concluídos lint, tipos, 560 testes, build, E2E em produção e em desenvolvimento, equivalência do motor, exploração local e documentação (este contexto, VALIDACAO, README e docs/AVALIACAO_2.12.md). Nada comitado ou publicado.

07/12/2026 (2.7): nenhuma tarefa parcial; 2.7 e 2.8 revisadas e juntadas à main. Dos itens 2 a 5, o que ficou de fora está listado na seção CLARA 2.8.

01/12/2026 (2.6): nenhuma tarefa parcial. A rodada foi concluída com lint, tipos, testes, build, E2E (desenvolvimento e produção), equipe de teste exploratória no build final, provas de equivalência, medição e auditoria registrados na seção 9.

29/11/2026 (2.5): nenhuma tarefa parcial. A evolução 2.5 foi concluída com lint, tipos, testes, build, E2E (desenvolvimento e produção), provas de equivalência, auditoria e capturas registrados na seção 9.

### Entrega leve para análise externa — 29/11/2026

Pedido autorizado: enviar uma cópia leve do código atual para a pasta Google Drive “Clara Cronograma Inteligente” (1qNuDJXaAdPS9Rx18ge1rohIHHMmv1a24), para análise e testes por desenvolvedor. Sem alteração funcional, commit, implantação ou transferência dos dados do navegador.

Pacote: CLARA-2.5.0-desenvolvedor-2026-11-29.zip; inclui src/, public/, e2e/, docs/, configurações, package.json, package-lock.json, README, VALIDACAO, AGENTS, este contexto e guia LEIA-ME-DESENVOLVEDOR.txt. Inclui o iniciador Windows na pasta superior. Exclui node_modules, dist, .git, .openai, artifacts, relatórios, caches, backups pessoais, .env e o livro. As referências históricas a artifacts e ao PromptMestre não acompanham este pacote reduzido; não são necessárias para npm ci, testes atuais ou build.

Verificações desta tarefa: seleção explícita de arquivos e busca de padrões de credenciais; conferência do ZIP e hashes antes do envio. Suítes da aplicação não repetidas, pois somente documentação e empacotamento mudaram. Os resultados anteriores em VALIDACAO são históricos, não nova execução.

Estado do envio: upload concluído em 29/11/2026 para a pasta autorizada. Arquivo Drive: 15df_rRihHZ3C7f-ssYCULEU4fv50xHj3. ZIP: 728.651 bytes, 185 arquivos, integridade SHA-256 de cada entrada conferida contra a cópia preparada; busca de padrões de credenciais sem ocorrências. SHA-256 do ZIP: 2C7D16BA19AB04FCFADA1F51BEDE391B51DAE85F4318A6B786FF204ECE54E2F1. Cópia local em ../entrega-dev-20261129-145646/. O contexto dentro do ZIP registra o estado anterior ao upload; este registro local documenta a conclusão. Arquivos existentes e permissões do Drive preservados. Nenhuma tarefa parcial nesta entrega.