# CLARA — contexto completo para continuidade por qualquer IA

**LEIA ESTE ARQUIVO ANTES DE TRABALHAR NO PROJETO.**

**REGRA PERMANENTE: ESTE ARQUIVO DEVE SER ATUALIZADO SEMPRE.** Toda IA ou pessoa que concluir uma etapa deve atualizar este contexto com o que realmente mudou: implementação, decisões, testes, limitações, pendências e continuidade. Se interromper uma tarefa, registre o estado parcial antes de encerrar. Não deixe recursos futuros descritos como prontos nem limitações já resolvidas como atuais.

Última atualização: **07/12/2026**. Idioma: português do Brasil. Referência do usuário: America/Sao_Paulo. Este documento orienta a manutenção; não é um mecanismo que executa atualizações sozinho.

## 1. Localização e leitura inicial

- Produto: **CLARA — escala da equipe** (antes “Escalas inteligentes”); pacote clara-escalas, versão declarada 2.11.0 (interface: “CLARA 2.11”).
- Pasta externa: C:/Users/biras/OneDrive/Área de Trabalho/APP_Escala_Loterica.
- Raiz do código: C:/Users/biras/OneDrive/Área de Trabalho/APP_Escala_Loterica/clara-escalas.
- Execute os comandos na raiz do código. O iniciador fica em ../Iniciar CLARA.cmd.
- Existe .git na raiz do código. Em 01/12/2026, ao fim da versão 2.6, git status --short listou 147 entradas (75 arquivos novos): alterações de evoluções anteriores e da 2.1 à 2.6, nada comitado. Consulte git status --short; não reverta, limpe, comite ou publique alterações por suposição. Arquivos-fonte misturam finais de linha CRLF e LF (core.autocrlf=true): edite preservando o final de linha de cada arquivo. Não rode o Prettier em arquivo CRLF (ele converte para LF; aconteceu na 2.6 e foi revertido).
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
- **Capacidade**: mínimo pela conta (acima), plano conferido (menor equipe, a partir do mínimo pela conta, para a qual distributeRest monta de fato uma semana que cumpre todos os mínimos; não considera acordos individuais) e quadro com reserva ceil(base / (1 − reserva)), reserva padrão 15%. A comparação contratar × hora extra usa o arranjo real por até 12 semanas: quem entra ocupa as lacunas; a equipe atual cobre com chamadas em dia de folga, mantendo ao menos uma folga por semana.
- **Hora extra**: por pessoa e dia, primeiro o excesso sobre o limite diário opcional; depois, o excesso semanal sobre as horas regulares restantes, em ordem cronológica e sem dupla contagem. Domingo e feriado usam o adicional próprio.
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

- **Entrada** (coverageCaseFor): n pessoas, k dias de trabalho, dias abertos D, mínimo m_d informado pelo gestor, turno líquido de cada dia, folgas de cada pessoa em cada semana do ciclo (até 12), indisponibilidades recorrentes, limites semanais, custos, preferência (settings.staffingPolicy), regra de domingo, ritmo das folgas e prioridade dos dias (perfil de movimento; sem perfil, o ramo).
- **Situação atual:** trabalham(d, w) = n − folgas − indisponíveis. Falta = média nas semanas de Σ_d max(0, m_d − trabalham). O texto fecha a conta: falta = pedido − trabalhado + sobra, com pedido = Σ m_d, trabalhado = média de Σ trabalham e sobra = média de Σ max(0, trabalham − m_d); quando o trabalhado fica abaixo de n × k, o texto diz por quê (folgas a mais, como o domingo livre, ou dias em que alguém não pode trabalhar). “Dá conta” só com falta 0 em todas as semanas.
- **Melhor arranjo** (o que a ação montaria; o mesmo ruleDraft decide o ritmo): cotas de folga por nivelamento (restQuotas, ótimas pelo teorema de Gale–Ryser) com quem não pode trabalhar no dia ocupando lugar (m_d + bloqueados_d) e os dias calmos primeiro. Na folga híbrida ainda válida (pelo menos uma folga fixa, com espaço fora do fim de semana), as folgas fixas vão só para os dias fora do fim de semana e, na semana w, as posições p com (w − p) mod G = 0 também folgam no fim de semana: t_w = |{p < n : p ≡ w (mod G)}| pessoas a menos no domingo. Sem falta no melhor arranjo: “reorganizando as folgas, a equipe cobre todos os dias”; com falta: “faltam X dias de trabalho por semana”.
- **Chamadas em dia de folga:** fluxo máximo de custo mínimo (caminhos aumentantes mais curtos, Bellman–Ford), fonte → pessoa → dia → sumidouro, uma rede por semana do ciclo. Capacidade da pessoa = folgas que ela pode trabalhar − 1 (a folga semanal, CLT art. 67; 0 quando há dia fechado ou dia indisponível na semana); custo convexo por chamada = hora extra acrescentada × 4 + ordem; domingo custa mais (1/3 do turno); dia → sumidouro com a falta. Resultado: a maior cobertura e, entre as maiores, a de menor hora extra, espalhada. Reparo: proíbe a última chamada que emenda mais de max(6, sequência atual) dias ou que leva os domingos seguidos trabalhados até a regra (ou além do que a escala já faz); cada rodada proíbe uma chamada nova, então termina. O planejador real (suggestOvertimeCover) segue as mesmas regras na escala ao vivo: só quem está de folga e disponível, sem novo alerta de descanso ou de sequência, sem 7º dia e sem criar ou antecipar a quebra da regra de domingo.
- **Mais dias de trabalho:** k + 1 … min(6, D), o primeiro que zera a falta no melhor arranjo; hora extra acrescentada por pessoa (na híbrida, média com a semana do domingo livre).
- **Folguista:** até 2 pessoas novas; o nível 1 cobre, em cada semana, os dias com falta ≥ 1, e o nível 2 os dias com falta ≥ 2; cada folguista trabalha menos de 7 dias e até 30 h por semana (CLT, art. 58-A). Primeiro nas semanas reais; se não couber, no melhor arranjo, com aviso. Custo = horas ÷ carga semanal × salário × (1 + encargos).
- **Contratar:** parte de max(max_d(m_d − (n − bloqueados_d)), ceil((Σ m_d − entregável) ÷ k), 1 se há falta no melhor arranjo) e aumenta até o melhor arranjo zerar a falta (com as voltas do domingo livre). Custo = pessoas × salário × (1 + encargos). Acima de 30 pessoas, aviso.
- **Menos gente:** mínimo novo = max(1, m_d − pior falta das semanas do melhor arranjo) nos dias com falta; sempre “não cobre tudo”.
- **Regra de domingo nas mudanças:** se o plano que reorganizar, mais dias ou menos gente montaria passar da regra de domingo que a escala atual cumpre (planSundayRun), o caminho ganha um cuidado e sai das escolhas do gestor.
- **Custos:** hora extra = horas × valor da hora × (1 + adicional) × (1 + reflexo ≈ 1/6, se marcado) × (1 + encargos); contratação = salário × (1 + encargos). Sem salário, tudo em parte de um salário (custo mensal ÷ salário), então a escolha não depende de informar o salário (testado). Ponto de equilíbrio = divisor ÷ ((1 + adicional) × (1 + reflexo)) horas extras por mês. Mês = 52 ÷ 12 semanas.
- **Sugestão:** entre os caminhos que cobrem tudo e cabem nas escolhas do gestor (limite de hora extra por pessoa, folguista aceito, regra de domingo), o de menor custo em salários; o preferido (hora extra → hora extra ou mais dias; contratar → folguista ou contratar) vence se custar até 15% (+ 0,01 salário) a mais; “menos gente” só como preferência ou quando nada cobre. Reorganizar vem primeiro quando resolve sem quebrar a regra de domingo.
- **Cuidados e dicas:** só hora extra não basta (CLT, art. 67; folga trabalhada sem compensação sai em dobro, TST Súmula 146); mais de 10 h extras por semana por pessoa; hora extra habitual (Súmulas 172 e 291); turno que passaria de 10 h (art. 59); dias sem sobra. Dicas: horas extras que equivalem a um salário, folguista (art. 58-A), banco de horas (art. 59, § 5º), dias calmos primeiro, informar o salário. Referências informativas, sem certificação.
- **Ramos de negócio** (segments.ts): 15 modelos qualitativos (−1/0/+1 por dia da semana, época do mês e mês; véspera de feriado), ponto de partida editável, não estatística do setor. A prioridade dos dias desempata a distribuição de folgas e de faltas: dias calmos primeiro (restQuotas, distributeRest e buildRestPlan aceitam a prioridade; sem ela, o resultado é o de antes).

### Diagnóstico da semana igual ao conselho (2.6)

- **Regra como ela é** (diagnoseCapacity): bloqueados_d = pessoas com indisponibilidade recorrente no dia d; necessidade do plano p_d = m_d + bloqueados_d. Na folga híbrida (fim de semana W, volta a cada G semanas), as folgas fixas só vão para os dias abertos fora de W, e na pior semana da volta ceil(pessoas ÷ G) pessoas a menos trabalham em W.
- **Plano conferido:** a menor equipe P, de max(pico, ceil(Σ m_d ÷ k), 1) até max(esse número, 60), para a qual distributeRest(dias fora de W, folgas, P, p) deixa P − folgas_d − (d ∈ W ? ceil(P ÷ G) : 0) ≥ p_d em todos os dias abertos. Se o arranjo atual já cumpre os mínimos em todas as semanas do ciclo (até 12), o plano conferido é a equipe atual. Sem P até o limite: noPlanWithin (contratar não resolve; o texto diz para mudar dias de trabalho ou jeito de folgar). “+N pessoas” = P − n.
- **Melhor possível no dia** = n − cota de folgas − bloqueados − (pessoas na volta desta semana, se d ∈ W). O dia que fica mais curto no pior caso, por causa da volta ou de indisponibilidade, vai para o texto com denominador (tightestDay).
- **Conselho:** contratar confere a equipe nova no melhor arranjo; se ainda falta, “não cobre tudo” (nunca promete). Varredura de 7.392 combinações (validation.test.ts): o “+N” do cartão é sempre o “Contratar N” do conselho; em 3.249 delas a conta simples dava outro número e em 21 nenhum tamanho resolve.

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
| Cobertura (2.5): conselho, ponte com os dados, ações e telas | src/domain/coverageAdvisor.ts (puro: ruleDraft, assignCalls, adviseCoverage), src/domain/coveragePlan.ts (coverageCaseFor, moreDaysRuleChange, acceptedMinimums, planCoverCalls, applyCoverCalls), src/features/capacity/CoverageOptions.tsx e coverage.css |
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
| Cadastro e modelos | src/features/onboarding/, WeeklyModels.tsx, ModelsView.tsx |
| Horários e folgas (componentes) | src/components/DayScheduleEditor.tsx, schedule.ts, RestPlanEditor.tsx, restChoice.ts |
| Editor de regras com vigência | src/features/rules/RulesEditor.tsx, rulesDraft.ts |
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
26. Hora extra × contratar olha só para as próximas 52 semanas; sem salário o custo fica “informe o salário”, nunca zero inventado. Dias que já passaram não aparecem como reforço.
27. O mínimo de pessoas vem do gestor (cadastro, regras ou questionário); a equipe nunca o define sozinha. “Ainda não sei” mantém o mínimo que a equipe cobre sem hora extra, e a tela diz isso.
28. O conselho de cobertura só diz que dá conta quando todos os dias abertos têm o mínimo em todas as semanas do ciclo, e o texto fecha a conta (pedido − trabalhado + sobra = falta).
29. Toda opção que promete cobrir é calculada com o mesmo plano que a ação monta (ruleDraft), inclusive o domingo livre da folga híbrida; “menos gente” usa a pior semana do ciclo. Mudar essas contas exige repetir o teste que aplica cada opção pela ação real (coverage.test.ts).
30. Hora extra planejada nunca tira a única folga da semana, nunca cria o 7º dia seguido e nunca cria nem antecipa a quebra da regra de domingo; só grava depois de confirmar, como eventos reversíveis; semanas enviadas sem revisão e semanas que ela não cobre por inteiro ficam de fora.
31. Pacotes são selos enquanto TEST_PHASE_ALL_UNLOCKED = true: nada é bloqueado e nada é cobrado. Preferência de cobertura, ramo, encargos e salário ficam só nas configurações da gestão, fora do relatório da equipe, de snapshots e de dados de colaborador.
32. O cartão da semana (“+N pessoas”, diagnoseCapacity) e o conselho (“Contratar N”) leem a mesma regra: folga híbrida com as voltas do fim de semana, indisponibilidades e o arranjo atual. Quando nenhum tamanho de equipe resolve, nenhum dos dois promete cobrir. Mudar um deles exige repetir a varredura de validation.test.ts.
33. Trocar o regime, abrir ou fechar dias e mudar a equipe nunca rebaixam os mínimos informados pelo gestor (keptCoverage): só o limite do tamanho da equipe e o 0 do dia fechado se aplicam.
34. Ausência tem precedência sobre folga só na exibição (restingOnly): quem está ausente no dia da folga aparece uma vez, como ausente. Motor, fingerprints e snapshots não mudam por isso.
35. Desfazer um ajuste específico passa pela mesma prévia e grava a reversão no histórico; trocas usadas por compensações posteriores não são desfeitas fora de ordem. A exceção de cobertura (authorizeWeek) só libera dias abaixo do mínimo, exige motivo e o motivo fica fora da imagem, do texto e do snapshot da equipe; a falta continua visível.
36. A folha do relatório é papel com tinta escura nos dois temas e na imagem. Textos da interface mantêm contraste AA nos dois temas; a única exceção conhecida é a marca “clara.” do rodapé, clara de propósito (logotipos são isentos no critério 1.4.3 da WCAG).
37. Data tirada de um horário gravado (ISO, em UTC), para mostrar ou para nome de arquivo, passa por civilDateOf ou todayCivil (America/Bahia); nunca cortar o texto ISO.
38. “Manter carga cheia” só vale a partir da regra que o gestor salvar: nunca cria o 7º dia seguido dentro do ciclo, nunca devolve dia de indisponibilidade e não muda os domingos livres. Base sem turnSlots calcula como antes.
39. O painel de horas é gerencial: o máximo é a soma das cargas semanais cadastradas (não diminui com falta ou feriado), quem não tem carga fica fora, e nada dele entra no relatório da equipe ou em snapshots.
40. Folga avulsa é um único evento; nunca recai sobre quem já folgava, está ausente ou em dia fechado, e a compensação fica na mesma semana.
41. Jornadas próprias nunca são apagadas nem reescritas: voltar ao horário da unidade acrescenta uma linha, para que publicações antigas continuem válidas. Salvar outras preferências não pode removê-las.
43. Equipes são espaços isolados: nada lê ou grava dados de outra equipe, exceto a Visão geral, que só lê. Cada aba salva sempre na equipe com que abriu.
42. As marcas de tela do navegador (`clara.welcome.seen`, `clara.guide.seen`, `clara.firstSteps.hidden`, `clara.keepload.hidden`) nunca entram nos dados salvos nem em backups.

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

## 9. Evidência técnica mais recente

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

- (2.8) As projeções de capacidade, conselho e sugestões (hora extra e custo das opções) usam o horário da unidade, não a jornada própria; semana, painel, agenda e análise gerencial usam a jornada. Na semana, o dia de compensação aparece como chamada extra. Mudança de regra ou equipe não avisa sobre folgas avulsas futuras: se a folga deixa de valer, cobertura e compensação deixam junto.

- (2.7) Carga cheia não cabe no 6×1 nem no 5×2 com fim de semana inteiro. A virada entre a regra antiga e a nova ainda pode emendar mais de 6 dias; o alerta da escala aparece. Preferências de folga não têm vigência.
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
- Cobertura (2.5): as contas usam a escala regular (sem faltas, férias ou trocas pontuais) no ciclo de até 12 semanas; o plano de hora extra cobre 4 semanas por vez. O folguista vai até 2 pessoas, 30 h e 6 dias por semana, e a Clara não cria a pessoa nem suas folgas sozinha (“Cadastrar quem entrar” abre Equipe). Contratar supõe as folgas refeitas com a equipe nova, no mesmo jeito de folgar. Os ramos são padrões qualitativos, não estatística do setor. Encargos aproximados (confirmar com o contador) e reflexo estimado; referências legais informativas, sem certificação. Pacotes ainda não têm cobrança, conta nem licença.
- Validação (2.6): o cartão da semana e o conselho usam a escala regular do ciclo (até 12 semanas), sem faltas, férias ou trocas, com dias inteiros e mínimo por dia. Desfazer um ajuste específico cobre faltas, chamadas e horários; trocas usadas por compensações seguem a ordem. A exceção de cobertura vale só para dias abaixo do mínimo: feriado pendente e outros erros continuam bloqueando a publicação. A marca “clara.” do rodapé fica abaixo de AA (1,97:1, logotipo). A equipe de teste é automatizada e local: não substitui usuários reais, aparelho físico nem Safari.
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

Ajuda por regras não consome API. Não existe IA generativa gratuita ilimitada integrada. Integração futura exige privacidade, limites de uso, custo sustentável e validação determinística das ações propostas.

## 12. Continuidade

Principal lacuna: **levar turnos diferentes às pessoas reais de forma permanente**, como horário-base por pessoa com vigência, preservando publicação, restrições e auditoria. A 2.1 já resolve horário por dia da semana e exceções pontuais por pessoa/data, com base em eventos. Antes de criar horário permanente por pessoa, mapear Week, ScheduleDay.personShifts, relatórios, horas extras, snapshots, migrações e compensações. Não converter plano anônimo em escala publicada silenciosamente.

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
| 21/11/2026 | Jornadas, agenda, relatórios, equipe e persistência | Seção histórica de VALIDACAO |
| 26/11/2026 | Movimento, preferências, vigências, níveis de uso e estratégia comercial | Documentos de planejamento/comercial e validação anterior |
| 26/11/2026 | Horários, planos anônimos, worker, lacunas reais e dias integrados ao movimento | 291 testes; 52 cenários; revalidação dos 12 afetados |
| 26/11/2026 | Contexto central, manutenção permanente e entradas AGENTS/README | Documentação; testes da aplicação não repetidos nesta tarefa |
| 27/11/2026 | CLARA 2.1: horário por dia, folgas fixas/que giram/híbridas, edição direta, contratar × hora extra, custos privados, Dexie 3/esquema 2 | 338 testes; 58 cenários em produção; logs v21-*.log |
| 27/11/2026 | CLARA 2.2: desempenho com histórico longo (utilitários memoizados, índice do motor, validação com índices, prévias sem serializar a base, cópias que compartilham publicações, carregamento sob demanda, fontes, content-visibility, histórico paginado) | 347 testes; 61 cenários em produção; provas de equivalência; logs v22-*.log |
| 28/11/2026 | CLARA 2.3: domingo destravado, regra de domingo livre, sugestão de folgas, quadro do domingo, análise de domingos; identidade “folhinha” (paleta, Archivo, marca, ícones, títulos diretos, cadastro com folhinha ao vivo) | 365 testes; 64 cenários em produção; equivalência repetida; logs v23-*.log |
| 28/11/2026 | CLARA 2.4: questionário de movimento, página Sugestões (folgas nos dias cheios, semanas que pedem reforço, hora extra × contratar × temporário, férias), cálculo de 52 semanas em Web Worker, marcas de dia e sugestão única na semana, guia rápido e primeiros passos | 405 testes; 71 cenários em produção; equivalência repetida; logs v24-*.log |
| 29/11/2026 | CLARA 2.5: pergunta obrigatória do mínimo; conselho de cobertura (hora extra por fluxo de custo mínimo, folguista, mais dias, contratar, menos gente, reorganizar) com custos, cuidados e ações confirmadas; encargos e reflexo; questionário de sete perguntas com ramos e preferência; pacotes liberados no teste; correções na folga híbrida, na única folga da semana e na regra de domingo | 436 testes; 74 cenários em produção; equivalência repetida; logs v25-*.log |
| 10/12/2026 | CLARA 2.11: Feriados com pergunta e janela de 90 dias, Agenda “Folgas por semana”, Gestão com seção recolhida | 518 testes; 109 cenários em produção |
| 10/12/2026 | Publicação: workflow .github/workflows/pages.yml (lint, testes, build com CLARA_BASE=/ClaraEscalas/, deploy); vite.config.ts usa base configurável e manifest relativo | 518 testes; 109 cenários; Pages precisa ser ativado em Settings > Pages > GitHub Actions (repositório privado exige plano pago) |
| 10/12/2026 | CLARA 2.10: várias equipes (espaços isolados), Visão geral, texto mínimo de 14 px | 518 testes; 107 cenários em produção |
| 09/12/2026 | CLARA 2.9: cadastro guiado em linguagem simples e menu de boas-vindas | 512 testes; 102 cenários em produção |
| 07/12/2026 | CLARA 2.8: folga avulsa, jornada própria, equipes, horas sem uso antes de contratar; revisão independente corrigida | 512 testes; 99 cenários em produção |
| 05 a 07/12/2026 | CLARA 2.7: manter carga cheia e painel de horas semana/mês; projeto passou a ter Git com remoto no GitHub | 494 testes; 95 cenários em produção |
| 30/11 a 01/12/2026 | CLARA 2.6: validação ampla como equipe de teste (14 bases × 10 telas em computador e celular, 18 cadastros pela interface, contraste nos dois temas, 7.392 combinações) e correções: semana anterior ao início, cartão da semana igual ao conselho (domingo livre e indisponibilidades), sem promessa impossível de contratar, mínimos mantidos ao trocar regime e equipe, campo numérico, desfazer um ajuste específico, ausência no dia de folga uma vez, “Autorizar esta semana com menos gente”, relatório legível no tema escuro, contraste AA, data local à noite, textos de custo e plurais | 447 testes; 82 cenários em produção; equipe de teste no build final; equivalência repetida; logs v26-*.log |

### Registro de trabalho interrompido

Preencha quando necessário: data; pedido atual; concluído; arquivos alterados; verificações e resultados; pendências; bloqueio real; próxima ação; mudanças externas realizadas. Se não houver tarefa parcial, registre isso explicitamente.

07/12/2026 (2.7): nenhuma tarefa parcial; 2.7 e 2.8 revisadas e juntadas à main. Dos itens 2 a 5, o que ficou de fora está listado na seção CLARA 2.8.

01/12/2026 (2.6): nenhuma tarefa parcial. A rodada foi concluída com lint, tipos, testes, build, E2E (desenvolvimento e produção), equipe de teste exploratória no build final, provas de equivalência, medição e auditoria registrados na seção 9.

29/11/2026 (2.5): nenhuma tarefa parcial. A evolução 2.5 foi concluída com lint, tipos, testes, build, E2E (desenvolvimento e produção), provas de equivalência, auditoria e capturas registrados na seção 9.

### Entrega leve para análise externa — 29/11/2026

Pedido autorizado: enviar uma cópia leve do código atual para a pasta Google Drive “Clara Cronograma Inteligente” (1qNuDJXaAdPS9Rx18ge1rohIHHMmv1a24), para análise e testes por desenvolvedor. Sem alteração funcional, commit, implantação ou transferência dos dados do navegador.

Pacote: CLARA-2.5.0-desenvolvedor-2026-11-29.zip; inclui src/, public/, e2e/, docs/, configurações, package.json, package-lock.json, README, VALIDACAO, AGENTS, este contexto e guia LEIA-ME-DESENVOLVEDOR.txt. Inclui o iniciador Windows na pasta superior. Exclui node_modules, dist, .git, .openai, artifacts, relatórios, caches, backups pessoais, .env e o livro. As referências históricas a artifacts e ao PromptMestre não acompanham este pacote reduzido; não são necessárias para npm ci, testes atuais ou build.

Verificações desta tarefa: seleção explícita de arquivos e busca de padrões de credenciais; conferência do ZIP e hashes antes do envio. Suítes da aplicação não repetidas, pois somente documentação e empacotamento mudaram. Os resultados anteriores em VALIDACAO são históricos, não nova execução.

Estado do envio: upload concluído em 29/11/2026 para a pasta autorizada. Arquivo Drive: 15df_rRihHZ3C7f-ssYCULEU4fv50xHj3. ZIP: 728.651 bytes, 185 arquivos, integridade SHA-256 de cada entrada conferida contra a cópia preparada; busca de padrões de credenciais sem ocorrências. SHA-256 do ZIP: 2C7D16BA19AB04FCFADA1F51BEDE391B51DAE85F4318A6B786FF204ECE54E2F1. Cópia local em ../entrega-dev-20261129-145646/. O contexto dentro do ZIP registra o estado anterior ao upload; este registro local documenta a conclusão. Arquivos existentes e permissões do Drive preservados. Nenhuma tarefa parcial nesta entrega.