# Revisão de UX por aba e várias equipes por empresa (planejamento)

Data: 10/12/2026 · Estado: **etapas B e C e a legibilidade entregues na 2.10**; Agenda, Feriados e Modelos só ganharam texto maior · Público: dono de pequeno negócio, pouca familiaridade com tecnologia.

## Parte 1. Análise de cada aba

Método: abri as 10 telas com a base de exemplo, no celular (360 px) e no computador (1440 px), e medi texto abaixo de 13 px, botões com menos de 40 px de altura, quantidade de palavras e rolagem lateral. Nenhuma tela tem rolagem lateral.

Quantos trechos de texto têm menos de 13 px (celular / computador) e quantas palavras a tela mostra:

| Aba | Texto < 13 px | Palavras | Veredito |
| --- | --- | --- | --- |
| Semana | 113 / 109 | 312 | **Redesenhar (alta)** |
| Sugestões | 19 / 19 | 126 | Pequenos ajustes |
| Planejar equipe | 52 / 49 | 553 | **Redesenhar (alta)** |
| Agenda e ciclo | 121 / 121 | 223 | **Redesenhar (média)** |
| Modelos de escala | 21 / 45 | 226 | Ajustes (média) |
| Ajustes e histórico | 7 / 7 | 60 | Quase bom |
| Feriados | 186 / 185 | 283 | Ajustes (média) |
| Equipe e preferências | 45 / 41 | 252 | Ajustes (média) |
| Análise gerencial | 295 / 293 | 861 | **Redesenhar (alta)** |
| Relatório da equipe | 51 / 52 | 245 | Ajustes (baixa) |

### Semana (a tela principal) — redesenhar
- Abre com um painel de "Horas escaladas na semana" (191h) antes da escala. Para o leigo, o que importa é **quem trabalha e quem folga**. Subir a escala e deixar as horas numa faixa recolhida.
- Quatro cartões de status ("Gente suficiente?", "Hoje", "Hora extra prevista", "Equipe avisada?") e um aviso de sugestão competem com a escala. Ficar com **uma frase de estado** ("Tudo certo esta semana" / "Falta gente na quinta") e um botão principal.
- 47 botões abaixo de 40 px no celular (células da grade). Alvo mínimo de 44 px nos dias e nas pessoas.
- Dois botões fortes lado a lado ("Abrir agenda" e "Enviar para a equipe"): manter só "Enviar para a equipe" como principal.

### Planejar equipe — redesenhar
- 553 palavras, jargão ("Mínimo pela conta", "Plano conferido", "Estimativa gerencial… INSS, FGTS… convenção"). Trocar por uma pergunta e uma resposta: "Sua equipe dá conta? Sim: 5 pessoas cobrem os 6 dias." Detalhes e avisos legais em "Ver como calculamos".
- Três abas numeradas (Horários, Movimento, Pessoas) são boas; manter e mostrar o que falta em cada uma.
- "Revisar e salvar" aparece antes de haver algo a revisar; só mostrar com mudança pendente.

### Análise gerencial — redesenhar
- 861 palavras e 295 trechos pequenos. É relatório de gestor; o leigo se perde. Abrir com **três números** (cobertura, horas, equilíbrio) e uma leitura em frase; o resto em seções recolhidas ("Ver detalhes").
- Rótulos em caixa alta com letras espaçadas ("CLARA / RELATÓRIO GERENCIAL", "01 / OPERAÇÃO") em tamanho minúsculo: subir para 14 px e usar frase normal.
- No modo Essencial a aba já fica oculta; manter.

### Agenda e ciclo — redesenhar (média)
- Cada dia do calendário tem texto de 11–12 px ("4 em serviço / 4"). Trocar por um ponto de cor com texto maior só quando há problema, e o nome de quem folga em 14 px.
- Três visões (Calendário, Por pessoa, Rodízio): "Rodízio" é jargão; chamar "Quem folga em cada semana".

### Modelos de escala — ajustes
- Nome dos cartões bom ("5×2: 5 dias de trabalho e 2 de folga"). Reduzir a lista longa abaixo (vários modelos de 5×2) com a recomendação já marcada ("Em uso"), e esconder o resto em "Ver outras opções". Etiquetas "MODELO 01" some.

### Feriados — ajustes
- Lista longa dos 12 meses com 30 itens "Para revisar". Mostrar **próximos 60 dias** primeiro e a ação única "Revisar" por data. Texto das fontes e ponto facultativo em 14 px.

### Equipe e preferências — ajustes
- Já é a tela mais clara. Quatro abas internas (Equipe, Horários e regras, Custos e horas extras, Dados e backup): "Custos e horas extras" e "Dados e backup" são técnicos; deixar para o fim com texto explicando "Só use se precisar".
- Botões "30 h / 36 h…" e "Alguém tem um limite diferente?" a 14 px.

### Sugestões, Ajustes e histórico, Relatório da equipe — pequenos ajustes
- Sugestões: o convite "Como é o movimento do seu negócio?" está bom; falta só o texto dos quatro números a 14 px.
- Ajustes e histórico: os dois botões já são claros; o estado vazio ("Uma história que começa organizada") é amigável. Subir só os rótulos.
- Relatório: já é o resultado final; garantir botão único "Enviar pelo WhatsApp".

### Ações transversais (valem para todas as abas)
1. **Piso de 14 px** para qualquer texto, 16 px nos campos; hoje há centenas de trechos de 9 a 12 px. Resolve-se com uma escala tipográfica global em vez de ajustar tela a tela.
2. **Alvo de toque de 44 px** em células, etiquetas clicáveis e botões pequenos.
3. **Uma ação principal por tela** (regra "primary-action").
4. **Tirar jargão**: rodízio, fingerprint, cobertura mínima, compensação, publicação, snapshot, ciclo. Glossário único no código para manter os mesmos termos em todas as telas.
5. **Resumo em frase** no alto de cada tela ("Tudo certo", "Falta gente na quinta").
6. **Verificação automática**: estender `guided-signup.spec.ts` para um spec `readable-pages.spec.ts` que percorre as 10 telas nos dois tamanhos e falha com texto < 13 px, alvo < 40 px ou rolagem lateral. O teste acima já provou valer: achou textos de 9 px no cadastro.

### Ordem sugerida (versões)
- **2.10 — legibilidade global**: piso de 14 px, alvos de 44 px e o spec de verificação. Risco baixo, ganho alto, não muda comportamento.
- **2.11 — Semana e Planejar equipe**: nova hierarquia (frase de estado, escala primeiro).
- **2.12 — Agenda, Feriados, Modelos**: simplificar listas.
- **2.13 — Análise gerencial**: três números + detalhes recolhidos.

Não refaço as telas Ajustes, Sugestões e Relatório em separado: entram na 2.10.

---

## Parte 2. Várias equipes na mesma empresa

### Situação hoje
`Employee.team` é só um rótulo de tela: filtra o painel de horas e a lista de pessoas (2.8). **Tudo o mais é único por empresa**: um modelo de escala (`modelVersions`), uma cobertura mínima por dia, um calendário de feriados, uma publicação por semana (`publications`, chave `weekMonday`), um relatório. Mais de 40 arquivos leem `modelVersions`. Uma padaria com turno A (5h–13h) e turno B (13h–21h) hoje precisa de **dois cadastros em dois navegadores**, sem visão conjunta.

### O que o pedido exige
1. Equipes de turnos diferentes, cada uma com **seu horário, seu mínimo de pessoas, seu rodízio de folgas**.
2. **Avaliar cada uma separada** (cobertura, horas, hora extra, sugestões).
3. Enviar a escala **de cada equipe** (relatório próprio por turno).
4. Manter as regras já firmadas: publicações imutáveis, dados antigos interpretados e não reescritos, sugestões nunca se aplicam sozinhas.

### Alternativas avaliadas

**A. Dimensão "equipe" dentro do mesmo conjunto de dados** (o que se imagina primeiro).
`ModelVersion`, cobertura, publicações e eventos ganham `teamId`. O motor calcula uma semana por equipe.
- Vantagem: uma base só, visão conjunta natural, uma pessoa pode mudar de equipe.
- Custo: toca o motor e 40+ arquivos; fingerprints e publicações mudam de chave (risco para a regra de imutabilidade); esquema de dados e backup migram; cada tela precisa de "qual equipe?". Estimativa: 4 a 6 versões e a maior superfície de regressão do projeto.

**B. Cada equipe é um "espaço" independente** (recomendada).
Cada equipe é uma base completa, como a de hoje, guardada separadamente no mesmo navegador (`state` com `id` por equipe em vez de só `"main"`). O seletor "Equipe" no alto/lateral (o cartão da unidade já existe na barra lateral) troca de espaço.
- Vantagem: **o motor não muda**; cada equipe tem seu modelo, cobertura, rodízio, feriados, publicações, histórico e relatório, isolados e testados como hoje. Imutabilidade preservada. Estimativa: 1 a 2 versões.
- Custo: feriados e nome da empresa são copiados na criação (podem ser "herdados" de uma equipe-base); pessoa que troca de turno é "movida" (desativa na origem e cria no destino, com o histórico mantido em cada lado); backup e restauração precisam cobrir várias bases.

**C. B + visão geral da empresa** (a minha sugestão final).
Entrega B e acrescenta uma tela **"Visão geral"** só de leitura que junta as equipes: horas por equipe, dias sem cobertura em cada turno, hora extra prevista, e o quadro "quem está trabalhando agora, por turno". Para padaria isso responde "a loja está coberta das 5h às 21h?" sem misturar as escalas.
- Estimativa: B + 1 versão. Nada na visão geral escreve nos dados das equipes.

### Recomendação
**C, entregue em etapas.** A é mais "pura", mas arrisca o núcleo (publicações imutáveis e fingerprints) para ganhar pouco: na prática os turnos A e B quase nunca trocam pessoas por semana, e quando trocam, "mover pessoa" resolve. B isola o risco e já atende "registrar e avaliar cada um separado". A visão geral entrega o valor da A sem tocar o motor.

Outra sugestão, barata e que vale já: o mesmo **horário por turno** dentro de uma equipe (cobertura por faixa de horário) continua como está, e `Employee.team` segue como filtro dentro de um espaço (por exemplo, "balcão" e "cozinha" do mesmo turno). Equipe-espaço é para quem tem **turnos ou regras de folga diferentes**; rótulo é para quem só quer separar a lista.

### Desenho da etapa B (esboço)
- **Dados**: tabela `state` passa a guardar uma linha por equipe (`id` = `main` para a primeira, UUID para as demais) e uma linha `workspaces` com a lista ordenada e a equipe ativa. **Sem mudar o esquema `AppData` (2) nem as bases existentes**: o que existe hoje é a equipe 1. Migração do IndexedDB (versão 4) só cria o índice, com cópia de recuperação antes como na versão 3.
- **Interface**: o cartão da unidade na barra lateral vira seletor ("Padaria — Turno A ▾": trocar, criar, renomear, remover com confirmação). Criar equipe pergunta apenas **nome, horário do turno e quantas pessoas**; copia feriados e modo de experiência. Faixa fixa no alto de cada tela com o nome da equipe, para ninguém editar a equipe errada.
- **Cadastro**: o assistente de 3 passos continua o mesmo; "Adicionar outra equipe" aparece no menu de boas-vindas e no seletor.
- **Backup**: arquivo único com todas as equipes (campo novo `workspaces[]`, leitura de arquivos antigos como "uma equipe"); restaurar uma equipe só.
- **Relatório**: cada equipe gera o seu (nome da equipe no cabeçalho e no arquivo).
- **Testes**: isolamento (editar a equipe A não altera a B), troca de equipe sem perder rascunho, backup de duas equipes, migração de base antiga, e e2e do fluxo de leigo "criar Turno B".

### Desenho da etapa C (visão geral)
Tela "Visão geral" (menu Acompanhar, só aparece com 2+ equipes): um cartão por equipe com o estado em uma frase ("Turno A: tudo certo", "Turno B: falta gente na quinta") e uma linha do tempo do dia com os turnos. Clique leva à equipe. Só leitura, calculada sob demanda (padrão do índice do motor).

### Riscos e decisões a confirmar
1. **Pessoas em duas equipes** (por exemplo, quem cobre os dois turnos aos sábados): B não permite; ficaria duplicada com nomes iguais. Se for comum, A vira necessária. Pergunta ao usuário final antes da 3ª etapa.
2. **Feriados** de cada equipe são independentes depois de copiados; a visão geral avisa quando divergem.
3. **Limite**: até 5 equipes por navegador (desempenho com 30 pessoas × 5 já medido em 452 ms de bloqueio; cada base é carregada só quando ativa).
4. Os dados continuam **só neste navegador**; mais equipes aumentam o valor de um backup automático (já existente) e de um aviso "faça uma cópia".

### Roteiro
| Versão | Entrega |
| --- | --- |
| 2.10 | Legibilidade global + spec de telas (Parte 1) |
| 2.11 | Várias equipes, etapa B: espaços isolados, seletor, backup |
| 2.12 | Visão geral das equipes (C) + Semana e Planejar redesenhadas |
| 2.13 | Agenda, Feriados, Modelos, Análise gerencial |
