# CLARA — escala da equipe

**Para continuar o desenvolvimento com qualquer IA:** leia primeiro [CONTEXTO_PROJETO.md](CONTEXTO_PROJETO.md). Esse contexto deve ser atualizado sempre que houver mudanças, decisões, validações ou trabalho interrompido. As orientações de entrada estão em [AGENTS.md](AGENTS.md).

Aplicativo para planejar, ajustar e compartilhar a escala de equipes de 2 a 30 pessoas. Interface em português, jornadas 5×2, 4×3, 6×1 e personalizadas, além de dois modelos de rodízio adaptados ao tamanho da equipe. Cada dia da semana pode ter seu próprio horário; as folgas podem ser fixas, girar entre as pessoas ou combinar folga fixa com domingo revezado. A semana é editada direto na tela, com antes e depois. O cadastro pergunta quantas pessoas precisam trabalhar ao mesmo tempo e, quando a equipe não dá conta, a Clara mostra como ter esse mínimo todos os dias: hora extra (com quanto custa e os cuidados), um folguista de meio período, mais dias de trabalho, contratar ou aceitar menos gente nos dias calmos. Para quem abre aos domingos, acompanha de quanto em quanto tempo cada pessoa tem um domingo livre e avisa antes de alguém passar da regra. Com sete perguntas sobre o negócio e o movimento (ramo, dias, épocas do mês e do ano, pessoas e o que fazer quando faltar gente), sugere onde pôr mais gente, quais semanas pedem reforço e se vale mais hora extra, contratar ou um temporário no pico, com os cálculos feitos no próprio aparelho. Desde a 2.12, a Clara conhece a nova jornada (EC 141/2026): avisa quem passa do limite semanal ou de 5 dias de trabalho, adapta a escala com prévia e guarda, para cada pessoa, turno, horário de almoço e hora extra combinada, com o dia visto hora a hora. Na 2.13, o almoço de toda a equipe se ajusta numa tela só, e Sugestões abre com o que resolver agora, em ordem de urgência. Na 2.14, as contas de hora extra, os feriados e a reorganização das folgas foram auditados e corrigidos, os feriados ganharam um calendário do ano e o menu passou a seguir a tarefa, com cada configuração num lugar só. Na 2.15, a escala passou a nascer da necessidade de cada dia em **Montar escala** (sem repetir perguntas entre cadastro, **Planejar equipe** e **Sugestões**), com turnos integrados na semana, no relatório e nas horas extras, regra geral anual de feriados, adaptação da escala composta à EC 141, destaque em aura para alertas essenciais e fluxo guiado para criar outra equipe reaproveitando horários e feriados. Um guia rápido opcional mostra o essencial em um minuto. Cadastro inicial sem nomes preenchidos. A mesma aplicação pode ser entregue por link: cada navegador mantém sua própria base local.

## Executar

**No Windows:** abra `Iniciar CLARA.cmd` na pasta acima do projeto. O arquivo usa o build de produção e abre `http://localhost:5173/`. Mantenha a janela do servidor aberta durante o uso. Se você editar o código depois, execute `npm run build` para atualizar esse build.

Use sempre o mesmo endereço e navegador para acessar sua base: `localhost`, `127.0.0.1` e portas diferentes têm armazenamentos separados.

Requisitos: Node.js 22.12 ou superior e npm. Na pasta `clara-escalas`:

```powershell
npm install
npm run dev
```

Abra o endereço exibido pelo Vite. O projeto não exige conta, servidor de dados, chave de API ou arquivo `.env`.

```powershell
npm run lint       # análise estática
npm run test       # regras de negócio, feriados, persistência e backup
npm run test:e2e   # fluxos reais de navegador
npm run build      # TypeScript e build de produção em dist/
npm run preview    # servir o build de produção
```

Os testes de navegador usam Playwright. Se o navegador configurado não estiver disponível no computador, instale o Chromium com `npx playwright install chromium` e ajuste o canal do navegador em `playwright.config.ts`, quando necessário. Não abra `dist/index.html` diretamente: use `npm run preview` ou um servidor HTTP estático.

Por padrão, o E2E usa o Google Chrome instalado e inicia um servidor de desenvolvimento na porta 5173. Se essa porta já estiver ocupada por outro servidor, defina `$env:CLARA_E2E_PORT = '5180'` (ou outra porta livre) para testar o código atual. Para verificar o cache offline do build de produção no PowerShell:

```powershell
npm run build
$env:CLARA_E2E_PREVIEW = '1'
npm run test:e2e -- --grep E09
$env:CLARA_E2E_PREVIEW = $null
```

Esse teste usa a porta 4173, espera o service worker, desliga a rede, recarrega o aplicativo, registra uma troca e confirma a persistência. Capturas e arquivos exportados ficam em `artifacts/`; o relatório interativo dos testes fica em `playwright-report/`.

## Configurar e começar

1. Na primeira visita, o cadastro tem três etapas. **Sua equipe:** unidade, tipo de negócio (opcional), quantidade de funcionários, nomes e quantas pessoas precisam estar trabalhando ao mesmo tempo (ou **Ainda não sei**). **Horários:** dias e horários de funcionamento (o domingo pode ser marcado em qualquer regime), regime (5×2, 4×3, 6×1, personalizado ou, quando a empresa abre de segunda a sábado, os rodízios 01/02), limite de horas e a segunda-feira de início. **Folgas:** como as folgas funcionam, a regra de domingo livre, quem ocupa cada posição e, se quiser, quantas pessoas cada dia precisa. Quando falta gente, essa etapa já mostra quanto falta e como cobrir. Ao lado, uma folhinha mostra o que você preenche. Confira a prévia e confirme **Começar minha escala**. Também é possível importar um backup na tela inicial.
2. Navegue pelas semanas e veja **quem trabalha e quem folga**. O topo da semana diz, numa frase, quantos dias têm gente suficiente, onde falta gente, a hora extra prevista e se a equipe já foi avisada; as horas de cada pessoa ficam num cartão no fim da semana. Com o domingo aberto, a semana mostra o quadro do domingo: quem trabalha, quantos domingos seguidos e quando cada pessoa volta a folgar no domingo. Os rodízios 01 e 02 funcionam de segunda a sábado; para abrir aos domingos, use **Abrir aos domingos** na semana.
3. Revise o funcionamento dos feriados. O aplicativo não presume fechamento. Para outras cidades, adicione os feriados locais pela tela **Feriados**.
4. Toque no nome de uma pessoa ou em **Editar** no dia para trocar folga, marcar falta ou férias e mudar horário. Os botões **Trocar folga** e **Faltou alguém** ficam na própria semana. Leia o antes e depois na prévia antes de confirmar.
5. Gere o relatório e confira sua imagem. Baixe o PNG, imprima/salve em PDF, use **Enviar no WhatsApp** ou copie o texto pronto.
6. Depois de enviar à equipe, marque a semana como publicada. A confirmação registra a decisão do gestor; não comprova entrega ou leitura pelo WhatsApp. Se algum dia ficou abaixo do mínimo e a equipe vai trabalhar assim mesmo, registre o motivo em **Autorizar esta semana com menos gente**.

Para recomeçar, abra **Equipe e preferências → Dados e backup → Começar nova configuração**. Os campos voltam vazios. A base atual só é substituída depois da confirmação final; cancelar mantém tudo intacto. Uma cópia anterior fica em **Ver cópias de recuperação**. Exporte também um backup fora do navegador: a recuperação local não protege contra limpeza do armazenamento ou perda do aparelho.

Ao atualizar uma demonstração antiga ainda não configurada, o app apresenta o cadastro inicial sem apagar a base anterior antes da confirmação. A opção de voltar permite consultar a configuração antiga. Cenários de exemplo agora são usados explicitamente apenas nos testes.

## Publicar no GitHub Pages

O fluxo `.github/workflows/pages.yml` (na raiz do repositório, uma pasta acima de clara-escalas) roda a cada envio para `main`: lint, testes, build com `CLARA_BASE=/ClaraEscalas/` e publicação. Endereço: https://luizgusta21.github.io/ClaraEscalas/. Na primeira vez, em Settings > Pages, escolha Source: GitHub Actions. Localmente o build usa a base `/`.

## Versão 2.15: escala composta pela necessidade do dia, EC 141 e auditorias de confiabilidade

Publicada em 22/12/2026 (`v2.15.0`), consolidando a evolução 2.12 → 2.15 e duas rodadas completas de auditoria (65 achados corrigidos, 770 testes unitários/fuzzer e 123/123 testes E2E em produção).

- **Montar escala como casa única:** a escala nasce da necessidade de cada dia (horário de abertura, turnos integrados, equipe, regras individuais, almoço e feriados), sem repetir perguntas entre cadastro, **Planejar equipe** e **Sugestões**.
- **Turnos, interjornada e limites versionados:** compositor garantindo ≥ 11 h entre jornadas (inclusive em viradas de semana, sábado curto e turnos noturnos/24 h), limites contratuais e individuais versionados por vigência (`ModelVersion.contractWeeklyHours` / `weeklyLimitFor`) sem alterar semanas anteriores, e cobertura por turno bloqueando publicação até autorização explícita.
- **EC 141/2026, dimensionamento e custos:** adaptação de escalas compostas e legadas aos limites de 42 h (2026) e 40 h (2027), dimensionamento 24 h priorizando pausas CLT art. 71 (1 h–6 h) e divisor proporcional automático mesmo sem salário cadastrado.
- **Relatórios, impressão e armazenamento:** folha da semana ajustada para caber em 1 página A4 no PDF, histórico de revisões com comparação de turnos/intervalos e poda automática de backups antigos e PNGs órfãos no IndexedDB.

## Versão 2.14: hora extra com o preço certo, feriados no calendário e folgas reorganizadas

Entregue em 20/12/2026, só localmente (nada foi publicado ou comitado). Veio de uma auditoria completa das contas; cada correção virou teste.

- **Hora extra com o preço certo:**
  - a hora acima do limite da semana fica no dia de folga trabalhado; sem folga trabalhada, num dia comum. Antes, a mesma hora podia custar mais só porque a semana terminava num domingo;
  - o adicional de domingo vale quando a pessoa é chamada no domingo de folga. Se a convenção paga todo domingo, marque **A convenção paga o adicional de domingo em todo domingo trabalhado** em Equipe e preferências › Custos e horas extras;
  - ponto facultativo e data da empresa não são feriado: usam o adicional de dia normal. Feriado oficial sempre usa o adicional de domingo ou feriado;
  - quando a jornada do contrato muda (por exemplo, de 44 h para 42 h), o divisor da hora acompanha (220 → 210), se for o padrão. Um divisor escolhido por você não muda;
  - campo novo e opcional **Benefícios por pessoa** (vale-transporte, vale-refeição, plano): entra no custo de contratar;
  - o CSV diz se o custo inclui encargos e reflexo.
- **Feriados do seu jeito:**
  - **Calendário** com os 12 meses: toque num dia para dizer se a unidade abre ou fecha, ou para marcar uma data da empresa;
  - **Abrimos em todas** e **Fechamos em todas** decidem várias datas de uma vez; semanas já enviadas ficam de fora;
  - o cadastro sugere **Só os feriados nacionais**, e você acrescenta o resto. Quem quase nunca fecha, como uma fazenda, resolve o ano em dois toques.
- **Reorganizar as folgas primeiro:** quando trocar folgas de dia resolve, a Clara diz isso, sem custo, e mostra quem muda (por exemplo, “só a folga da Ana muda: segunda → quarta”). Quem não pode trabalhar num dia folga nele primeiro, e as folgas de hoje só mudam quando um mínimo precisa.
- **Nova jornada (EC 141/2026):**
  - o plano de hora extra chama primeiro quem ainda cabe nos 5 dias da semana. Se alguém passar de 5 dias, a caixa mostra quem é e só grava com **Estou ciente e decido manter essas chamadas**: a decisão é sua;
  - a verificação da lei lê a chamada no dia de folga como hora extra, não como jornada normal;
  - a hora extra combinada na rotina não gera mais o alerta “Ajuste os horários” toda semana.
- **Mais segurança:**
  - rotina, horário fixo e almoço começam a partir da próxima segunda; os dias que já passaram não mudam;
  - a folga avulsa recusa como cobertura quem está ausente no dia;
  - mudar a equipe mantém o mínimo 0 que você escolheu;
  - o relatório de gestão usa o ciclo real do rodízio;
  - equipes de 13 pessoas ou mais são analisadas no ciclo inteiro, não só nas primeiras 12 semanas.
- **Cada coisa no seu lugar:**
  - o menu segue a tarefa: **Escala** (Semana, Agenda e ciclo, Ajustes e histórico, Relatório da equipe), **Análise** (Sugestões, Planejar equipe, Análise gerencial) e **Configurar** (Equipe e preferências, Feriados);
  - “Modelos de escala” deixou de ser uma tela à parte. A regra fica só em **Equipe e preferências › Horários e regras**, com as mudanças agendadas e, nos rodízios 01 e 02, **Comparar os dois rodízios** (simular e agendar). Links antigos para Modelos de escala abrem essa aba;
  - quando você sai de uma análise para informar o salário ou ajustar uma regra, aparece **Voltar para…** no topo e no aviso de salvo;
  - a mensagem para a equipe e o jeito de mostrar os nomes ficam no **Relatório da equipe**, ao lado da imagem que a equipe recebe.

## Versão 2.13: almoço da equipe, equipes mais claras e sugestões que dizem o que fazer

Entregue em 20/12/2026, só localmente (nada foi publicado ou comitado). Funciona nos três modos. Justificativa de cada mudança em [docs/REFINAMENTOS_2.13.md](docs/REFINAMENTOS_2.13.md).

- **Almoço e descanso** (Equipe e preferências → Equipe e unidade). Mostra a equipe inteira numa tela:
  - uma linha por pessoa, com o turno, o início do almoço (só horários que cabem) e a duração;
  - **Escalonar automaticamente** espalha os almoços para não faltar gente;
  - o gráfico do dia mostra o efeito antes de salvar;
  - salva tudo de uma vez, a partir de uma segunda;
  - mantém a hora extra combinada; semanas enviadas não mudam;
  - avisa pela CLT, art. 71, sem bloquear;
  - quando a equipe do dia é o próprio mínimo, explica que um almoço por vez é o melhor possível.
- **Uma lista só de pessoas** em Equipe. O botão **Horário** de cada pessoa abre turno, almoço e hora extra combinada. Saíram as listas repetidas “Horário de cada pessoa” e “Equipes e jornadas”. O filtro do cartão de horas agrupa sozinho por turno.
- **Equipes com orientação:** o seletor explica quando criar outra equipe. Se só muda o horário, use o **Horário** da pessoa. Se o grupo tem dias, folgas ou mínimo próprios, crie outra equipe. O botão agora diz **Criar outra equipe**.
- **Semana mais curta:**
  - uma frase diz os dias cobertos, onde falta gente, a hora extra prevista e se a semana foi enviada;
  - um só cartão de horas no fim, onde tocar numa pessoa abre a edição;
  - saíram os quatro blocos de resumo, o rodapé do rodízio e a dica genérica (que foi para Sugestões).
- **Sugestões:**
  - **O que resolver agora**, sempre gratuito: falta de gente, jornada, descanso, domingos, almoços, envio da escala, feriados e carga semanal. Cada item vem com nomes, datas e números, em ordem de urgência, e o botão abre o lugar certo;
  - **Análise avançada** (selo Premium, liberada no teste): custo da hora extra em reais, como ter o mínimo todos os dias e as análises do movimento.

## Versão 2.12: nova jornada, horário de cada pessoa e o dia hora a hora

Entregue em 19/12/2026, só localmente (nada foi publicado ou comitado). Funciona nos três modos.

- **Nova jornada (EC 141/2026).** Desde 16/12/2026 a semana tem até 42 h, em 5 dias de trabalho e 2 de descanso. A partir de 16/12/2027, o limite passa a 40 h e 8 h por dia. Seis dias só com acordo ou convenção coletiva, que o gestor informa em **Equipe e preferências → Horários e regras** ou na tela de adaptação.
  - A semana mostra um cartão quando alguém passa do limite ou trabalha mais de 5 dias.
  - **Adaptar a escala** propõe, a partir de uma segunda futura, tudo isto, com prévia e confirmação:
    - o 5×2 com folgas reorganizadas;
    - saída mais cedo só quando alguém ainda passa do limite (dias de 9 h viram 8h24);
    - o limite de horas no valor da lei;
    - uma virada sem 7 dias seguidos. Se for preciso, a folga de alguém muda de dia na primeira semana, e a pessoa continua com 5 dias de trabalho.
  - Semanas publicadas não mudam.
- **Horário de cada pessoa** (na 2.13: botão **Horário** na lista de Equipe, ou tocando no nome na semana). Para cada pessoa, a partir de uma segunda escolhida:
  - **turno**, com opções prontas de abertura e fechamento e, para posto, academia, saúde e indústria, manhã, tarde e noite;
  - **horário do almoço**;
  - **hora extra combinada**: quanto tempo, em quais dias, antes da entrada ou depois da saída. Ela entra nas horas, na hora extra e nos custos.
  - O relatório mostra o almoço de cada um.
- **O dia hora a hora** (Editar no dia → Ver o dia hora a hora). Faixas de 15 minutos mostram:
  - quem trabalha, quem está no almoço e a hora extra combinada;
  - os momentos com menos gente que o mínimo;
  - os almoços ao mesmo tempo.
  - **Sugerir almoços escalonados** propõe um horário fixo de almoço por pessoa para a semana toda.
- **Contas com a lei.**
  - Os atalhos de horas usam o limite da semana de início.
  - O divisor do salário-hora segue a jornada: 210 com 42 h e 200 com 40 h.
  - O conselho de cobertura só sugere 6 dias de trabalho com acordo.
  - Chamar alguém para um 6º dia pede confirmação.

Avaliação, fontes da lei, sugestões por tipo de negócio e roteiro de piloto em [docs/AVALIACAO_2.12.md](docs/AVALIACAO_2.12.md). Esquema dos dados (2) e IndexedDB (3) inalterados; campos novos são opcionais. Backups com horário de almoço, hora extra combinada ou acordo coletivo são para a 2.12 em diante: uma versão anterior pode recusar o arquivo ou descartar esses campos (não testado).

## Versão 2.11: telas mais simples

Entregue em 10/12/2026.

- **Feriados:** abre com uma pergunta ("Faltam 6 datas para você decidir se a unidade abre ou fecha. A próxima é …") e o botão **Decidir a próxima**. A lista mostra os **próximos 90 dias**; "Todas as datas" e "Para revisar" continuam. O botão de cada data diz "Decidir: abre ou fecha?".
- **Agenda e ciclo:** a visão "Rodízio" passou a se chamar **Folgas por semana**.
- **Modelos de escala:** "MODELO 01/02" virou "Opção 1/2", com uma frase explicando que simular não muda nada.
- **Análise gerencial:** a seção "De onde vêm os números" fica recolhida (botão **Mostrar detalhes**); o relatório impresso leva todas as seções.
- **Semana:** o cartão de horas ficou mais compacto, com a frase de resumo no alto.

## Versão 2.10: várias equipes e telas mais legíveis

Entregue em 10/12/2026.

- **Várias equipes na mesma empresa.** Cada turno (por exemplo, padaria: Turno A e Turno B) é uma equipe com a sua própria escala, folgas, feriados, histórico e relatório. Uma equipe nunca altera a outra. No menu lateral, o cartão da empresa abre **Suas equipes**: trocar, ou **Adicionar outra equipe ou turno** (o mesmo cadastro simples, com um botão para voltar). Até 5 equipes por navegador.
- **Visão geral das equipes** (aparece com 2 ou mais equipes): uma frase sobre cada turno, falta de gente nas próximas 4 semanas, hora extra prevista, se a semana já foi enviada e o horário de cada equipe em cada dia, com destaque para intervalos em que nenhuma equipe trabalha. Só leitura.
- **Texto mínimo de 14 px em todas as telas** (antes havia centenas de trechos de 9 a 12 px), uma frase de resumo no alto da Semana ("Esta semana está completa" / "Atenção: falta gente em…"), linguagem mais simples em Planejar equipe (as contas ficam em "Como esta estimativa é calculada") e na Análise gerencial.
- Novo teste automático `readable-pages` percorre as 10 telas no celular e no computador e falha se houver texto pequeno ou rolagem lateral.

## Versão 2.9: cadastro guiado e boas-vindas

Entregue em 09/12/2026, pensando em quem não é de tecnologia.

- **Cadastro em linguagem simples:** “Passo 1 de 3 · cerca de 1 minuto” com barra de andamento, títulos como “Vamos montar a sua escala” e “Quando você abre?”, e a dica “Na dúvida, escolha 5×2” com a etiqueta **Mais comum**.
- **Perguntas na ordem natural:** nome da empresa, equipe e quantos precisam estar juntos primeiro; feriados, tipo de negócio e quantas opções ver no menu ficam em **Ajustes opcionais**.
- **Mais legível:** textos de pelo menos 14 px no cadastro e botões de 44 px; **Continuar** fica sempre à vista, no celular e no computador.
- **Menu de boas-vindas** (uma vez, logo após o cadastro): “Sua escala está pronta”, com botões grandes para ver a semana, conferir equipe, mandar a escala, contar o movimento e fazer o passeio de 1 minuto. O passeio continua em “Como usar a Clara”.

## Versão 2.8: folga avulsa, jornada própria e equipes

Entregue em 07/12/2026.

- **Dar folga neste dia** (toque na pessoa, na semana): escolha opcional de quem cobre e de um dia de folga dela, na mesma semana, para compensar. Prévia antes; abaixo do mínimo pede justificativa; um único desfazer reverte tudo.
- **Equipes e jornadas** (Equipe e preferências): horário próprio por pessoa ou para uma equipe inteira, a partir de uma segunda-feira; semanas publicadas não mudam. O nome da equipe filtra o painel de horas. Dias e regime de folga continuam os da unidade.
- **Antes de contratar:** o cartão “Sua equipe dá conta?” mostra as horas contratadas que a própria escala deixa sem uso.

## Versão 2.7: carga cheia e painel de horas

Entregue em 07/12/2026.

**Manter carga cheia.** Na folga fixa com fim de semana revezado, quem estava na vez mantinha a folga do dia útil e ainda ganhava o domingo (no 5×2, 32 h em vez de 40 h). Com a chave ligada, a pessoa **troca** uma folga em vez de somar:

- só troca quando ninguém passa de 6 dias seguidos; nunca para um dia em que a pessoa não pode trabalhar, e evita o dia que ela prefere folgar;
- cadastro novo vem ligado; escala já salva só muda se você ativar e escolher a segunda-feira (há um aviso com prévia na Semana);
- cabe no 5×2 com domingo revezado e no 4×3; **não cabe** no 5×2 com sábado e domingo nem no 6×1, e a tela diz o motivo;
- garante os **dias** de trabalho; as horas dependem da jornada (5 dias de 7h20 são 36h40).

**Painel Semana / Mês.** Na tela da semana: horas escaladas × contratadas, quem está abaixo e por quê, e no mês uma tabela pessoa × semana (semanas inteiras que começam no mês). O máximo não diminui com falta ou feriado; quem não tem carga semanal cadastrada fica fora dele. É informação de gestão e não entra no relatório da equipe.

## Versão 2.6: validação ampla e refinamentos

Entregue em 01/12/2026, depois de uma rodada de testes que percorreu todas as telas como uma equipe de QA: 14 bases bem diferentes (2 a 30 pessoas, todos os regimes, domingo aberto, madrugada, um só dia aberto, faltas e semana publicada) em computador e celular, clicando em cada botão e em cada janela, 18 cadastros feitos pela própria interface, auditoria de contraste nos temas claro e escuro e jornadas completas.

**O que ficou mais certo**

- **A semana e a sugestão contam as mesmas pessoas.** Com o domingo livre que gira (o jeito de folgar sugerido quando o domingo abre), o cartão podia dizer “Precisa de +1 pessoa” e, logo abaixo, “Contratar 5 pessoas”. Agora os dois usam a mesma conta e o cartão explica: “Na semana do domingo livre, o domingo fica com 10 de 13”. Quem não pode trabalhar em algum dia também entra na conta.
- **Voltar para antes do início da escala não trava mais o app** (empresas abertas no domingo). A semana mostra: “A escala começa em … Esta semana é só uma projeção” e o atalho para a primeira semana.
- **Trocar o regime não rebaixa o que você pediu.** Em Horários e regras, em Modelos de escala e ao abrir o domingo, os mínimos que você informou continuam; o dia que abre começa com o mínimo de costume. Mudar a equipe nos rodízios 01/02 também mantém o mínimo.
- **Digitar o mínimo funciona como esperado.** Apagar o número para digitar outro não vira mais “1” (e “14”, e o tamanho da equipe).
- **Sem promessa impossível.** Quando nenhum tamanho de equipe resolve com aqueles dias de trabalho e aquele jeito de folgar, a Clara diz isso, em vez de sugerir contratar dezenas de pessoas.
- **A data não pula para amanhã à noite.** Depois das 21 h, “Respondido em” (Sugestões) e o nome do arquivo de backup mostravam a data do dia seguinte.

**Novidades de uso**

- **Desfazer um ajuste específico.** Toque em quem faltou (agora os nomes em “Ausentes” são botões) e use **Desfazer a falta**; em quem foi chamado, **Cancelar a chamada extra**; num horário especial, **Voltar ao horário normal**. Sempre com prévia, que diz o que volta a ser como antes, e registro no histórico, mesmo que haja ajustes feitos depois.
- **Enviar uma semana com menos gente.** Quando falta gente e não há como cobrir ainda, o Relatório da equipe permite registrar o motivo (“contratação em andamento”) e **Autorizar esta semana com menos gente**. A falta continua aparecendo, como exceção autorizada, e o motivo fica só no histórico da gestão.
- **Férias no dia da folga aparecem uma vez**, como ausência, na semana, na edição direta, na agenda e no relatório da equipe (imagem e texto do WhatsApp).

**Leitura e aparência**

- No tema escuro, os nomes dos dias do relatório da equipe (e da imagem enviada) estavam quase invisíveis; agora a folha é sempre papel com tinta escura.
- Textos que ficavam abaixo do contraste mínimo de leitura (avisos, selos, feriados pendentes e os dias da semana dos feriados, abas, células da análise, a prévia de desfazer e a folha do relatório) foram escurecidos; nos dois temas, todas as telas e janelas passam no critério AA, exceto o logotipo do rodapé.
- Concordância corrigida (“1 pessoa em serviço”, “1 pessoa no sábado”), notas de custo que dizem o que entra na conta (encargos e reflexo, quando informados), títulos sem repetição e ajustes finos no celular.

## Versão 2.5: o mínimo que você precisa, hora extra, folguista e custos

Entregue em 29/11/2026.

**A Clara pergunta quantas pessoas você precisa.** No cadastro, depois dos nomes: “Quantas pessoas precisam estar trabalhando ao mesmo tempo?” (num dia normal; sábado, domingo e outros dias podem ser ajustados na etapa seguinte). Se ainda não souber, toque em **Ainda não sei**: a Clara usa o que a equipe consegue cobrir sem hora extra e avisa isso. Assim a escala nunca diz que dá conta quando você precisa de todo mundo trabalhando.

**Como ter o mínimo todos os dias.** Quando falta gente, a Clara mostra quanto falta e por quê (“Faltam 2,7 dias de trabalho por semana… 2 pessoas × 6 dias entregam 12, ou 11,3 em média com as folgas a mais”), quantas pessoas cada dia tem e pede, um caminho sugerido e os outros a um toque:

- **Chamar em dia de folga (hora extra):** quem é chamado, quantas horas extras por semana e por mês e quanto custa. Nunca tira a única folga da semana, nunca emenda o 7º dia seguido e nunca tira o domingo livre que a regra pede; quando isso torna a hora extra impossível, a opção diz “não cobre tudo”.
- **Contratar um folguista (meio período):** uma pessoa de até 30 h por semana nos dias de folga dos outros, com dias, horas e custo.
- **Passar para 6×1** (ou mais dias de trabalho), com as horas extras que isso gera.
- **Contratar** quantas pessoas fecham todos os dias.
- **Ficar com menos gente** nos dias mais calmos, sem custo, sempre marcado como “não cobre tudo”.
- **Reorganizar as folgas**, quando só a distribuição está errada.

Cada caminho mostra o custo em reais (com o salário informado) ou em parte de um salário, e quantos dias ficam com o mínimo. **Cuidados** e **Dicas** explicam o que pesa: hora extra toda semana vira habitual e entra em férias, 13º e FGTS; mais de 2 h extras por dia; dias sem nenhuma sobra; quantas horas extras valem um salário; banco de horas; folguista.

**Nada muda sem confirmar.** **Planejar a hora extra das próximas 4 semanas** mostra as chamadas, as horas e o custo e só grava em **Confirmar as chamadas**; cada chamada aparece na semana e pode ser desfeita. **Reorganizar as folgas**, **Mudar para N dias de trabalho** e **Aceitar menos gente nesses dias** pedem a segunda-feira de início; semanas anteriores e já enviadas ficam como estão.

**Onde aparece.** No cadastro (etapa Folgas), em **Comparar contratar × hora extra**, na linha “Sugestão:” do diagnóstico da semana e em **Sugestões**.

**Encargos.** Em **Custos e horas extras**, escolha os encargos (Só o salário, Simples Nacional ≈ 29%, Lucro presumido ou real ≈ 62% ou outro valor) e, se quiser, some o reflexo da hora extra frequente no descanso semanal (≈ +1/6). Contratar e hora extra usam a mesma conta. São valores aproximados: confirme com o contador.

**Sete perguntas.** O questionário do movimento começa pelo tipo de negócio (lotérica, padaria, mercado, restaurante, farmácia e outros), que já marca os dias e as épocas comuns do ramo para você conferir, e termina com o que fazer quando faltar gente: pagar hora extra, contratar ou ficar com menos gente, o limite de horas extras por pessoa, se um folguista é opção, o salário médio e os encargos. Salário, encargos e respostas ficam só com a gestão.

**Pacotes.** O painel de cobertura, os custos, o plano de hora extra e o folguista são do pacote Premium; tipo de negócio e movimento, do Profissional. Na fase de teste tudo está liberado, com o selo “Premium · liberado no teste”.

## Versão 2.4: movimento, sugestões e guia

Entregue em 28/11/2026.

**Conte como é o seu movimento.** Cinco perguntas rápidas, uma por tela: quais dias da semana são mais cheios ou mais calmos, como é o começo, o meio e o fim do mês, quais meses são mais cheios ou mais calmos e quantas pessoas cada tipo de dia pede. As primeiras respostas já vêm dos mínimos que você salvou; se não souber alguma, é só continuar. As respostas e a anotação opcional ficam só com a gestão, nunca no relatório da equipe.

**Sugestões.** Tela nova, logo abaixo de Semana, com o que a Clara calcula a partir das suas respostas e da escala salva. As contas cobrem as próximas 52 semanas e rodam em segundo plano, sem travar a tela:

- **Mais gente nos dias cheios:** a menor mudança de folgas que põe gente onde o movimento pede, sem custo, com o antes e depois de cada dia, quem muda de folga e a segunda-feira em que começa. Só vale depois de confirmar; semanas anteriores e publicadas não mudam.
- **Semanas que pedem reforço:** nas próximas 8 semanas, os dias (de hoje em diante) com menos gente do que o movimento pede, contando faltas, férias e feriados. Tocar no dia abre a edição direta para chamar alguém de folga.
- **Hora extra ou contratar?** Compara reforçar com a equipe atual, contratar uma pessoa e, quando a falta se concentra em até 3 meses, um temporário só nesse período. Mostra as horas, o custo quando há salário informado, quantas horas extras equivalem a um salário e marca o caminho sugerido. Só para a gestão.
- **Férias:** os meses mais calmos para tirar férias e um aviso quando férias marcadas caem num mês cheio.

**Na semana.** Cada dia mostra se é calmo, cheio ou de pico pelo seu movimento, e aparece uma sugestão por vez, como “Sexta, 15 de janeiro: dia cheio · Reforçar este dia”. Ela pode ser ocultada.

**Guia rápido.** Em **Como usar a Clara**: seis passos de um minuto, cada um com um desenho da tela e um atalho, e as dúvidas mais comuns. Depois do cadastro, a semana mostra **Primeiros passos** opcionais, que podem ser ocultados.

## Versão 2.3: domingo e nova aparência

Entregue em 28/11/2026.

**Domingo.** O domingo deixou de ficar travado. No cadastro e em **Equipe e preferências → Horários e regras**, basta marcar o domingo; se a escala era um rodízio de segunda a sábado, ela passa para 5×2, com aviso, a partir da data escolhida. Semanas anteriores e publicações não mudam.

- **Regra de domingo livre:** 1 domingo livre a cada 3 semanas (regra do comércio, Lei 10.101/2000, art. 6º), a cada 2 semanas (revezamento quinzenal; a CLT, art. 386, prevê esse revezamento para mulheres), a cada 7 semanas (demais atividades, Portaria MTP 671/2021) ou não acompanhar. Confira também a convenção coletiva da sua categoria: a Clara avisa, mas não certifica.
- **Sugestão de folgas:** com o domingo aberto, a Clara marca “sugerido para os domingos” no jeito de folgar que cumpre a regra, em geral folga fixa + domingo livre a cada 3 semanas. No cadastro a sugestão já vem escolhida; em regras salvas, aparece o botão **Usar a sugestão**. Nada muda sem o seu toque.
- **Quadro do domingo** na semana: quem trabalha e quem folga, domingos seguidos, próximo domingo livre e aviso quando alguém chega ao limite. Tocar no nome abre a edição direta daquele domingo.
- **Análise gerencial:** domingos trabalhados e a maior sequência de cada pessoa no período, também no CSV.

**Nova aparência.** A Clara ganhou cara própria, inspirada na escala pregada na parede: papel, tinta, verde-pinho nas ações, domingos e feriados em vermelho como nas folhinhas, e “hoje” marcado como marca-texto. Títulos e números usam a fonte Archivo. Os títulos das telas dizem o que a tela é (Agenda e ciclo, Feriados, Análise gerencial…), sem frases de efeito. O resumo da semana ficou numa faixa só, os dias parecem folhas de calendário, os dias fechados aparecem riscados e o menu lateral é claro, com letras maiores. Novo ícone do app: uma folhinha com a semana, a folga em tom claro e o domingo em vermelho. Tema escuro em tom de lousa.

## Versão 2.2: mais rápida com histórico longo

Entregue em 27/11/2026. As regras, os dados e os relatórios são os mesmos da 2.1: a 2.2 faz o mesmo trabalho em menos tempo, principalmente depois de meses de uso. Tudo continua local e offline.

O que muda no uso:

- Trocar de semana, tocar numa pessoa ou num dia, ver a prévia e salvar respondem mais rápido, mesmo com 30 pessoas e um ano de trocas, faltas, horários, chamadas e publicações.
- **Análise gerencial** e **Ajustes e histórico** abrem sem travar. O histórico mostra primeiro as 60 decisões mais recentes; **Mostrar registros mais antigos** traz as anteriores, 60 por vez.
- A primeira visita baixa menos, e o cache offline ficou menor.

Medição num computador com a CPU do Chrome limitada a 4× (aproximação de um celular intermediário), com 30 pessoas e um ano de histórico. “Sem resposta” é o tempo em que a tela não reage ao toque: a soma do que passa de 50 ms em cada tarefa longa.

| O que você faz | 2.1 | 2.2 |
| --- | --- | --- |
| Ir para a próxima semana (resposta ao toque) | 192 ms | 96 ms |
| Tocar numa pessoa para editar | 192 ms | 80 ms |
| Ver a prévia de **Chamar para trabalhar neste dia** | 128 ms | 80 ms |
| **Confirmar** e salvar | 304 ms | 160 ms |
| Abrir **Trocar folga** | 104 ms | 32 ms |
| Abrir **Análise gerencial** (maior trecho sem resposta) | 628 ms | 180 ms |
| Abrir **Ajustes e histórico** (sem resposta) | 247 ms | 0 ms |
| Abrir o app até a semana aparecer | 632 ms | 504 ms |
| Roteiro inteiro, tempo total sem resposta | 2.230 ms | 452 ms |
| Download para abrir (JavaScript comprimido) | 192 KB | 175 KB |
| Cache offline | 1.238 KiB | 1.159 KiB |

A 2.1 foi medida uma vez; a 2.2 é a mediana de três medições, com o mesmo roteiro, os mesmos dados e as mesmas condições. Os detalhes estão em [VALIDACAO.md](VALIDACAO.md).

Como foi feito, sem mudar resultados:

- Datas, horários e formatos reaproveitam formatadores e resultados. Antes, cada data exibida criava um formatador novo.
- O cálculo da semana monta uma vez, por cálculo, os índices de ausências, feriados, publicações e trocas. Antes, cada pessoa em cada dia percorria todo o histórico, e o calendário de feriados era refeito para cada data.
- A validação ao abrir e ao salvar usa índices e confere as mesmas regras, na mesma ordem, com as mesmas mensagens.
- As prévias não transformam mais a base inteira em texto. Reconhecem a mesma base pela referência; se a base for outra, comparam o conteúdo, como antes.
- As cópias feitas para cada decisão compartilham as publicações, que nunca mudam, em vez de duplicá-las.
- Diálogos, a biblioteca que gera o PNG e a ajuda de instalação carregam sob demanda; os diálogos são pré-carregados quando o navegador fica ocioso. A fonte Inter traz só os alfabetos latinos.
- Blocos fora da tela (dias, horas da equipe, seções da análise, registros do histórico) só são desenhados quando se aproximam. Impressão e PDF desenham tudo.
- A prévia de mudança de modelo calcula cada semana uma vez, e não mais uma vez por pessoa.

Como foi conferido:

- O motor novo foi comparado ao original, guardado como referência, em **28.789 conferências** sobre o histórico pesado e cinco variações: revisões abertas, eventos revertidos com feriados fechados ou com horário especial, indisponibilidades por vigência, preferências do planejamento antigo e a demonstração antiga. Resultados idênticos, byte a byte.
- A validação nova foi comparada à original em **626 bases**: 2 válidas, 24 adulteradas de propósito e 600 alteradas ao acaso. As mesmas aceitações, as mesmas recusas e a mesma primeira mensagem.
- Esquema dos dados (2), IndexedDB (versão 3), backups e fingerprints de publicação não mudaram. Não há migração nesta versão.

## Versão 2.1: horários por dia, folgas, edição direta e custos

Entregue em 27/11/2026. Tudo continua local e offline, sem conta, servidor ou API paga.

### Horário de cada dia da semana

No cadastro e em **Equipe e preferências → Horários e regras**, o modo rápido mostra três linhas: **Segunda a sexta**, **Sábado** e **Domingo**. Cada linha tem entrada, saída, intervalo e, nas regras, o mínimo de pessoas. **Personalizar horário por dia da semana** abre uma linha para cada dia (segunda = dia 0, domingo = dia 6). Se os dias úteis pedirem mínimos diferentes, o modo rápido continua disponível e mostra o resumo, por exemplo “Seg 2 · Ter 1 · Qua 2”, com **Ajustar mínimo por dia**. Saída antes da entrada significa dia seguinte, como 22:00–06:00. As horas líquidas descontam o intervalo, dia a dia, em todos os regimes.

Regras permanentes valem a partir de uma segunda-feira escolhida. Semanas anteriores e semanas já enviadas não mudam.

### Folgas fixas, que giram ou fixa + domingo revezado

A etapa **Folgas** do cadastro e o editor de regras oferecem três formas:

| Forma | Como funciona | Quando usar |
| --- | --- | --- |
| **Folgas que giram** (padrão) | O conjunto de folgas passa para a próxima pessoa a cada 1, 2 ou 4 semanas | Dividir sábados e domingos livres por igual |
| **Folgas fixas** | Cada pessoa folga sempre nos mesmos dias; acordos individuais podem ser escolhidos | Combinados pessoais, como folgar toda quinta |
| **Folga fixa + domingo revezado** | Folga fixa em dia útil e, a cada 2, 3 ou 4 semanas, também o domingo (ou sábado e domingo) | Manter um dia fixo e ainda revezar o fim de semana |

Na semana do domingo livre da forma híbrida, a pessoa mantém a folga do dia útil e ganha o fim de semana. Nessa semana ela trabalha menos dias. A tela lembra que, no comércio, a Lei 10.101/2000 (art. 6º) prevê ao menos um domingo de folga a cada 3 semanas; confira a convenção da categoria.

A comparação **folga fixa × folga que gira** mostra, para as próximas 8 semanas, sábados e domingos livres por pessoa, se a folga muda e a maior sequência de dias de trabalho. Sequências acima de 6 dias aparecem como atenção. A ordem das folgas que giram é escolhida para não passar de 6 dias seguidos quando isso é possível. A exceção conhecida é 6×1 com a folga girando toda semana: a virada pode emendar 7 dias, e o alerta aparece.

O ritmo é determinístico: depende da segunda-feira de referência e da data de vigência, nunca do acaso. Aparece na semana (“Folgas que giram toda semana · próxima virada em …”), na **Agenda e ciclo** (fins de semana livres em 4, 8 ou 12 semanas), na análise gerencial e no relatório da equipe.

### Editar direto na semana

Toque no nome de uma pessoa ou em **Editar** em um dia. As ações aparecem em linguagem do dia a dia:

- **Trocar folga** e **Marcar falta ou férias**.
- **Mudar horário só de [pessoa] neste dia** ou **Mudar horário deste dia** para toda a equipe.
- **Chamar para trabalhar neste dia**, para alguém que estava de folga. A chamada mostra os alertas de descanso e horas e pede confirmação.
- **Ver horas da semana**, com hora extra prevista.
- Em dias com falta de gente: **Cobrir com hora extra**, **Cobrir todos os dias com falta** e **Chamar alguém de folga**.

Toda prévia mostra **antes → depois**, como “3 → 4 em serviço · mínimo 4”, e as horas de cada pessoa afetada. Cada ajuste fica no histórico e pode ser desfeito. Uma semana já enviada só muda depois de **Abrir revisão e continuar**; o novo envio sai como **ATUALIZADA · v2**, sem apagar a v1.

### Precisa contratar ou dá para cobrir com hora extra?

Quando os mínimos não fecham, a semana mostra um diagnóstico, por exemplo “Precisa de +1 pessoa para cumprir os mínimos sem hora extra”. **Comparar contratar × hora extra** abre três números separados:

- **Mínimo pela conta:** o menor tamanho possível pela aritmética das folgas.
- **Plano conferido:** a menor equipe para a qual o app monta, de fato, uma distribuição de folgas que cumpre todos os mínimos.
- **Com reserva para férias e faltas:** acrescenta a reserva informada no planejamento, 15% por padrão.

Na 2.1, os cartões **Contratar +N pessoa(s)** e **Operar com a equipe atual** mostravam equipe, horas extras por semana e por mês (≈ 4,33 semanas), horas extras de cada pessoa e, com salário informado, o custo mensal estimado. A comparação usa o arranjo real de folgas por até 12 semanas; quem entra ocupa os dias que faltam. Desde a 2.5, no lugar desses cartões aparece **Como ter o mínimo todos os dias** (veja a versão 2.5).

### Custos das horas extras e privacidade

Em **Equipe e preferências → Custos e horas extras**, informe, se quiser, um salário-base da equipe e salários individuais. Também é possível ajustar o divisor mensal (220h por padrão), o limite opcional de horas por dia e os adicionais (50% em dia normal e 100% em domingo ou feriado, editáveis). Sem salário, o app mostra as horas e o botão **Informar salário para estimar custo das horas extras**.

A hora extra conta primeiro o que passa do limite diário e depois o que passa do limite semanal, sem contar a mesma hora duas vezes. Valor da hora = salário ÷ divisor; custo = horas × valor da hora × (1 + adicional). O mês usa 52 ÷ 12 semanas. É uma **estimativa gerencial**: desde a 2.5, encargos e o reflexo no descanso semanal podem ser somados como percentuais aproximados; não inclui adicional noturno, ponto ou regras da convenção coletiva.

**Privacidade:** salários, valor da hora e custos ficam apenas nas configurações locais da gestão. Nunca entram no relatório da equipe: PNG, impressão/PDF e texto copiado para o WhatsApp. Aparecem só nas telas da gestão (prévias de ajuste, comparação contratar × hora extra e análise gerencial), na planilha CSV gerencial e no backup JSON. Guarde o backup em local restrito.

## Planejar equipe pelos horários de funcionamento

Abra **Planejar equipe**. A primeira aba agora responde diretamente quantas pessoas a operação precisa:

1. **Horários e equipe:** escolha os dias e horários de abertura, inclusive todos os sete dias, 24 horas, madrugada e até quatro períodos por dia. Informe quantas pessoas precisam estar juntas em cada período e os limites de trabalho, pausas e descanso. **Gerar sugestão de equipe** procura turnos anônimos, verifica a cobertura a cada meia hora e mostra a equipe-base, a reserva e a diferença para o cadastro. Expanda o plano para ver jornadas, pausas, dias livres e baixar o CSV. O bloco **E a sua escala atual?** identifica lacunas de horário na semana selecionada, antes das pausas ainda não posicionadas no calendário nominal.
2. **Movimento:** registre volumes reais por data, manualmente ou colando uma planilha. A comparação usa médias por dia da semana; a estimativa considera percentil e capacidade editáveis. Dias sem dados continuam sem estimativa. Se houver horários cadastrados na primeira aba, eles também definem os dias abertos desta análise, incluindo a madrugada. **Revisar mínimos para a escala** permite avaliar e confirmar uma mudança com vigência, preservando o ciclo de folgas.
3. **Pessoas:** registre preferências de folga separadas de indisponibilidades. Limites rígidos têm vigência e preservam o histórico. Depois de salvar, **Buscar trocas possíveis** examina duplas e oferece sugestões com prévia.

O novo estudo demonstra cobertura para as hipóteses configuradas; não é somente uma divisão de horas. Exemplo reproduzível: um posto aberto 24h nos sete dias, 40h semanais, até 8h líquidas por jornada, cinco inícios por semana, 11h entre jornadas e 60min de pausa em cada jornada resulta em cinco pessoas-base. Com 15% de reserva, a sugestão é seis. São hipóteses editáveis, não um perfil legal ou setorial. Outros exemplos estão em [Dimensionamento por horários](docs/DIMENSIONAMENTO_HORARIOS.md).

O cálculo roda em um worker local, pode ser cancelado e funciona offline após o cache do aplicativo. Alterar uma premissa invalida a sugestão anterior. O plano usa pessoas anônimas com limites iguais; salvar o estudo não troca nomes, jornadas ou publicações da escala existente. A integração de vários horários por pessoa à escala nominal continua sendo uma capacidade separada.

Use **Revisar e salvar** para persistir o estudo neste navegador. Registros digitados precisam ser adicionados antes de salvar. Ao tentar sair com alterações pendentes, o aplicativo permite continuar editando ou descartá-las. Indisponibilidades salvas só afetam a escala recalculada a partir da vigência; uma publicação permanece protegida até abrir revisão.

As fórmulas, a validação temporal e os limites estão em [Modelos de planejamento](docs/MODELOS_PLANEJAMENTO.md). O setor não fornece dados de mercado nem prova qual dia tem maior movimento. Os testes sintéticos verificam o cálculo; a precisão das estimativas depende de histórico real e avaliação fora da amostra.

## Escolher a complexidade e receber ajuda

O cadastro começa no modo **Essencial**. No botão **Modo**, escolha **Essencial**, **Guiado** ou **Completo** e salve a preferência. A escolha é reversível e não apaga dados; **Mostrar todas as ferramentas** permite explorar os recursos. Contas anteriores conservam o modo completo.

As dicas curtas de liderança podem ser desativadas. Em Planejar equipe, a ajuda local e gratuita responde quatro dúvidas usando os dados do estudo e regras determinísticas. Não há IA generativa nem envio de dados para provedores de IA. O [plano comercial](docs/ESTRATEGIA_COMERCIAL.md) documenta preços a testar, aquisição, uso ético de ciência comportamental e opções futuras de IA. A [matriz de prioridades](docs/EVOLUCAO_E_PRIORIDADES.md) separa o que funciona hoje das capacidades ainda necessárias.

## Editar o tamanho da equipe e o tema

Em **Equipe e preferências → Equipe e unidade**, use **Adicionar funcionário** ou o botão **Remover pessoa**. Escolha a segunda-feira de início, revise e confirme. O novo ciclo e a cobertura são recalculados. A mudança deve ser posterior às regras já agendadas; trocas e compensações futuras conflitantes precisam ser revistas antes. Pessoas removidas continuam no histórico, nas publicações e nos backups. Apenas trocar um nome mantém a composição do rodízio.

Nos rodízios 01 e 02, cada ciclo tem tantas semanas quanto pessoas: em cada ciclo completo, todos percorrem as mesmas posições. O modelo 01 reserva aproximadamente 60% das posições para sábado; o modelo 02, 40%, com arredondamento e pelo menos uma pessoa em serviço. As demais folgas alternam entre terça/quinta (01) ou terça/quarta/quinta (02). Equipes pequenas podem ter distribuições iguais nos dois modelos. Com cinco pessoas, a distribuição original permanece exatamente igual.

O botão de **sol/lua**, no cabeçalho e no cadastro, alterna entre **claro e escuro**. A preferência fica neste navegador, é mantida ao recarregar e não altera os dados da escala. Relatórios da equipe e impressões mantêm fundo claro para facilitar o compartilhamento.

## Jornadas 5×2, 4×3, 6×1 e personalizada

No cadastro ou em **Equipe e preferências → Horários e regras** (“Quantos dias cada pessoa trabalha por semana?”), escolha a jornada e os dias de trabalho:

| Jornada | Dias de trabalho | Folgas semanais |
| --- | --- | --- |
| 5×2 | 5 | 2 |
| 4×3 | 4 | 3 |
| 6×1 | 6 | 1 |
| Personalizada | De 1 a 6 | Os demais dias |

Os dias abertos vêm do horário de funcionamento; dias fechados são folga para toda a equipe. As folgas nos dias abertos são distribuídas respeitando o mínimo de pessoas de cada dia e seguem a forma escolhida: fixas, que giram ou fixa + domingo revezado (veja a seção da versão 2.1). Equipes pequenas podem deixar dias descobertos; a prévia mostra os alertas e o diagnóstico de quantas pessoas faltam.

Alterações têm vigência em uma segunda-feira e preservam o histórico anterior. Em **Equipe e preferências → Horários e regras**, ajuste os dias, os horários e o mínimo de pessoas necessário por dia. Os relatórios dessas jornadas incluem domingo.

Uma troca nesses modelos intercambia o conjunto inteiro de folgas das duas pessoas, preservando a quantidade por dia. A compensação automática existe nos rodízios 01 e 02 e, nas folgas que giram, pela troca inversa em uma semana futura. Nas folgas fixas, uma troca exige aceitar explicitamente a pendência de equidade apresentada na prévia.

## Limites semanais e turnos noturnos

No cadastro, na etapa **Horários**, informe o **Máximo de horas por semana**. Os atalhos 30/36/40/44 h apenas preenchem o campo; não são regras legais ou perfis setoriais. Expanda **Alguém tem um limite diferente?** para preencher exceções por pessoa. Campos individuais vazios usam o padrão; sem padrão nem exceção, não há comparação com um limite.

Para editar depois, abra **Equipe e preferências → Equipe e unidade**. As semanas não publicadas passam a usar os novos limites. Publicações preservam os limites da época; publicações antigas sem limite registrado não são avaliadas retroativamente. **Análise gerencial** detalha, para semanas completas, a previsão, o máximo e o excesso por pessoa, também na planilha CSV. Os avisos não reduzem automaticamente os horários ou as folgas e não bloqueiam por si só a publicação.

Saída anterior à entrada significa **dia seguinte**: 22:00–06:00, com 60 minutos de intervalo, corresponde a 7 horas líquidas. Agenda, quadro semanal e relatório indicam **(+1 dia)**. Horas, folgas, feriados e ausências pertencem à data de entrada do turno. Entrada e saída iguais são recusadas; duração máxima por turno de 16 horas (limite técnico, não autorização trabalhista). O descanso entre jornadas considera a virada do dia, dias de folga intermediários e a passagem de sábado para segunda.

Em **Horários e regras**, horários novos são aplicados a partir de uma segunda-feira futura, após as regras já agendadas. A revisão mostra os alertas de horas e descanso da primeira semana afetada. Mudanças que invalidam compensações exigem revisão dos ajustes existentes.

Cada dia da semana pode ter seu horário, e um dia ou uma pessoa pode receber um horário pontual. Cada pessoa tem um turno por dia: não há 12×36, jornada partida nem dois turnos simultâneos. Os totais são horas de relógio; não calculam hora noturna reduzida, adicional noturno ou folha de pagamento. A estimativa de custo de hora extra é separada e opcional. Essas limitações também estão visíveis no cadastro e no relatório. O descanso entre semanas considera também os turnos de domingo e as publicações preservadas; há alerta para sete dias consecutivos de trabalho.

## Entrega aos clientes

O app está preparado para hospedagem estática HTTPS, sem servidor de dados. Pagamento e entrega do link podem ser combinados fora do app. Um link público pode ser repassado e não verifica pagamento; não há autenticação, licenciamento ou bloqueio por cliente nesta versão.

Cada cliente configura sua equipe no próprio navegador. O uso de um link comum não compartilha equipes entre clientes. No mesmo dispositivo e navegador existe uma base ativa por endereço. Outro navegador, modo privado, outro aparelho ou outro endereço têm armazenamento separado. Para transferir a base, exporte e importe o backup.

Em **Dados e backup**, o cliente encontra a opção de instalação quando o navegador oferece suporte, instruções para adicionar à tela inicial e o pedido de armazenamento persistente. A concessão depende do navegador e não substitui backups. A instalação em iOS e Android deve ser verificada no aparelho utilizado.

## Agenda ampla e análise gerencial

Em **Agenda e ciclo**, use **Calendário** para navegar pelos meses reais, **Por pessoa** para comparar 1, 5 ou 12 semanas e **Rodízio** para conferir as folgas em 5 ou 12 semanas. O filtro individual destaca a rotina da pessoa; os indicadores de cobertura continuam sendo da equipe inteira. Clique em qualquer dia para consultar horários, folgas, ausências e alertas, ou abrir a semana para ajustar. **Ampliar agenda** ocupa a tela; Escape fecha os detalhes e depois a visão ampliada. No celular, deslize dentro do calendário ou da tabela, sem mover a página inteira.

A tela da semana também oferece **Por dia** e **Por pessoa**, com horas líquidas e cobertura. Essas visualizações são de consulta: navegar e filtrar não modifica a escala.

Em **Análise gerencial**, escolha um ciclo completo (uma semana por pessoa), um mês civil ou 12 semanas. O relatório apresenta:

- Cobertura diária: pessoas em serviço comparadas ao mínimo. Dias fechados ficam fora do denominador. Uma exceção autorizada continua contando como déficit.
- Horas por colaborador e diferença da base original do rodízio. Feriados, trocas e ausências explicam diferenças; não se trata de ponto ou banco de horas.
- Folgas por dia da semana, incluindo domingo nas jornadas fixas. O parecer de igualdade dos rodízios exige um ciclo completo sob a mesma regra e nenhuma compensação pendente. Jornadas de dias fixos e recortes parciais não recebem esse selo de equilíbrio.
- Referência contratual, se informada, apenas para semanas completas; a comparação não certifica conformidade trabalhista.
- Alertas, compensações e origem de cada semana. Publicações usam o snapshot protegido; revisões usam a prévia atual.

**Planilha CSV** exporta os números para análise, com separador `;`, decimais brasileiros, UTF-8 e neutralização de fórmulas em textos. **Imprimir / PDF** prepara um documento gerencial separado, em A4 retrato, com numeração de páginas e seções. A demonstração de cinco semanas ocupa três páginas; períodos maiores e nomes longos podem ocupar mais.

O **Relatório da equipe** permanece separado e oferece PNG, PDF e resumo público. Baixar ou compartilhar uma publicação reutiliza seu PNG original quando disponível, inclusive em outra largura de tela. Observações particulares de ausências não entram nos relatórios.

As telas secundárias são carregadas sob demanda e permanecem disponíveis offline após o cache inicial do build. Quando uma atualização estiver pronta, um aviso oferece **Atualizar agora** ou **Depois**; salve formulários antes de atualizar. A atualização não apaga as escalas salvas.

### Referências de design

Desde a 2.3, a identidade visual é própria: a “folhinha” (papel, tinta, verde-pinho, vermelho de domingo e feriado, marca-texto para hoje) e a fonte Archivo, com decisões explicadas em [CONTEXTO_PROJETO.md](CONTEXTO_PROJETO.md). Versões anteriores usaram navegação discreta, bordas suaves e hierarquia inspiradas no [redesign do Linear](https://linear.app/now/behind-the-latest-design-refresh), a comparação visual de pessoas e capacidade do [Float](https://www.float.com/product/scheduling) e a alternância entre períodos do [Morgen](https://www.morgen.so/guides/how-to-navigate-your-calendar-in-morgen). A implementação, os componentes e os dados são próprios do CLARA; não foram copiados recursos gráficos desses serviços.

## Rodízios e horas planejadas

| Modelo | Folgas por semana | Pessoas em serviço no sábado | Sábados de folga por pessoa/ciclo | Horas por pessoa/ciclo |
| --- | --- | --- | --- | --- |
| 01 · Mais sábados livres | 1 terça, 1 quinta, 3 sábados | 2 | 3 | 194h |
| 02 · Mais cobertura no sábado | 1 terça, 1 quarta, 1 quinta, 2 sábados | 3 | 2 | 191h |

Os totais consideram cinco semanas completas sem ausências, feriados ou ajustes, com 8h líquidas de segunda a sexta e 5h no sábado. Os horários iniciais são exemplos: 08:00–17:00 com 60 minutos de intervalo e sábado 08:00–13:15 com 15 minutos de intervalo. O aplicativo calcula horas planejadas, não ponto ou remuneração.

Cada colaborador mantém uma posição estável no ciclo. Alterar o nome ou a ordem visual não reinicia o rodízio. Datas são tratadas como datas civis `YYYY-MM-DD`, com exibição brasileira e referência de fuso `America/Bahia`.

## Ajustes, compensação e publicação

- Uma troca altera as folgas de duas pessoas e preserva o total de folgas por dia. A prévia informa o efeito sobre as horas e a cobertura.
- A busca de compensação é determinística e limitada à janela configurada. Uma sugestão futura só é aplicada junto da confirmação; não existe garantia de solução para toda combinação de restrições.
- Sem compensação segura, a equidade permanece pendente e precisa ser aceita explicitamente. Não se apresenta uma pendência como equilíbrio resolvido.
- Uma ausência remove a pessoa do serviço no período. Déficits de cobertura continuam visíveis; não são resolvidos escalando pessoas ausentes ou mudando folgas silenciosamente.
- Na prévia de uma ausência, **Sugerir solução** procura trocas concretas que melhorem a cobertura. Escolher uma opção mostra outra prévia; a ausência e a troca só são gravadas juntas após confirmação. Recuperar cobertura não é tratado como prova de equilíbrio das horas.
- Uma semana publicada mantém seu snapshot. Para editá-la, crie uma revisão. A próxima publicação materialmente diferente recebe uma nova versão, sem substituir a antiga.
- Mudanças de modelo, referência e horários usam uma segunda-feira de vigência. Publicações anteriores permanecem preservadas.
- O histórico registra decisões e reversões. Desfazer uma alteração é uma nova ação auditável.

## Feriados: data e funcionamento são decisões distintas

O catálogo de 2026 se baseia no [calendário oficial da Prefeitura de Vitória da Conquista — Decreto nº 24.007/2025](https://www.pmvc.ba.gov.br/prefeitura-divulga-calendario-de-feriados-e-pontos-facultativos-de-2026/). Inclui também os pontos facultativos de 22 e 23 de junho, publicados no Decreto nº 24.279/2026 e descritos pela [Prefeitura no comunicado de São João](https://www.pmvc.ba.gov.br/confira-o-funcionamento-dos-servicos-municipais-durante-ponto-facultativo-e-feriado-de-sao-joao/).

Como o artigo municipal contém uma lista não exaustiva, 15/11 também tem referência em um [calendário oficial de 2026 que identifica a data nacional](https://www.legislacao.pr.gov.br/legislacao/listarAtosAno.do?action=exibirImpressao&codAto=379324). A Paixão de Cristo conserva a classificação usada no portal municipal, com observação para revisão de sua natureza jurídica e tratamento operacional.

Feriado confirmado significa que a data consta da fonte; não que a lotérica deve fechar. A ação operacional inicial é **Pendente de confirmação**, inclusive para pontos facultativos. O gestor escolhe funcionamento normal, horário especial ou fechamento. Desde a 2.14, a aba **Calendário** mostra o ano inteiro, decide várias datas de uma vez e aceita datas da empresa; ponto facultativo e data da empresa não contam como feriado no custo da hora extra. Anos diferentes de 2026 começam como projeções a validar. Pontes administrativas extraordinárias de 2026 não se repetem automaticamente em outros anos.

Não há consulta automática a órgãos públicos. A página de orientações da CAIXA indicada na especificação não pôde ser validada nesta implementação por redirecionamento do portal; nenhuma regra operacional da rede é inferida dessa página. O gestor deve revisar anualmente as fontes oficiais e as orientações aplicáveis à unidade.

## Dados, modo offline e backup

O IndexedDB deste navegador é a fonte de dados. Não há sincronização entre computadores, perfis de navegador, celulares ou endereços diferentes. Limpar os dados do navegador pode apagar a base. Faça backups regulares e guarde-os fora do navegador.

No build de produção, o service worker armazena o aplicativo depois de uma primeira visita bem-sucedida. Após o cache, o modo local pode operar sem internet. A instalação como PWA depende do suporte do navegador e de contexto seguro (HTTPS ou localhost). O servidor de desenvolvimento não substitui a verificação do cache do build de produção.

O backup JSON tem esquema versionado e inclui equipe, regras, ajustes, feriados, configurações, auditoria e snapshots de publicações. Antes da importação, o arquivo é validado e seu resumo deve ser confirmado. A importação e a nova configuração preservam uma cópia anterior no IndexedDB, dentro da mesma transação. Uma falha de validação não substitui a base atual.

Os PNGs retidos ficam separados no navegador e não estão embutidos no JSON. Após restaurar um backup em outro navegador, a escala pode ser renderizada novamente a partir do snapshot e da data de publicação; para preservar também o arquivo original byte a byte, guarde o PNG baixado junto do backup. A migração da base IndexedDB da versão 1 para a versão 2 acrescenta o armazenamento de imagens sem substituir os registros existentes.

Na versão 2.1, a base IndexedDB passa para a versão 3. Antes de o app novo gravar, uma cópia intacta da base anterior fica em **Ver cópias de recuperação** como “Antes da atualização do app”. Os dados passam a usar o esquema 2: horários por dia, forma das folgas, ajustes pontuais e custos. Bases e backups do esquema 1 continuam aceitos: o horário de dias úteis/sábado vira o horário dos sete dias e o padrão semanal vira folgas fixas equivalentes, sem mudar semanas nem publicações antigas. Novos backups são gravados no esquema 2.

Anotações privadas pertencem aos dados locais e ao backup. Elas não aparecem no relatório público. O arquivo de backup não é criptografado: guarde-o em local de acesso restrito. A ferramenta não coleta telemetria nem envia escalas a terceiros automaticamente.

## Estrutura

```text
src/domain/          datas, rodízios, folgas, horas extras, capacidade e decisões de negócio
src/data/            IndexedDB, esquema de validação e backup
src/features/        telas e fluxos do gestor
src/features/report/ relatório público e exportação da imagem
src/features/capacity/ capacidade e cobertura: quanto falta, opções, custos e ações
src/features/suggestions/ movimento: perguntas, sugestões e cálculo em segundo plano (Web Worker)
src/features/guide/  guia rápido
src/components/      componentes reutilizáveis
src/tests/           testes automatizados de domínio e dados
```

React e TypeScript compõem a interface; Vite gera o build; Dexie cuida do IndexedDB; Zod valida os dados; Lucide fornece os ícones; html-to-image gera o PNG. Fontes e recursos do app são empacotados para o uso offline. Telas secundárias, diálogos e a biblioteca do PNG carregam sob demanda; as fontes Inter (texto) e Archivo (títulos e números) trazem só os alfabetos latinos.

## Limites reais

- O aplicativo trabalha com 2 a 30 colaboradores na equipe por vigência e uma unidade. Não inclui autenticação, nuvem, folha, ponto eletrônico, atendimento ou controle de caixa.
- Publicar significa registrar que o gestor compartilhou a escala. Não há integração automática com WhatsApp ou comprovante de entrega. **Autorizar esta semana com menos gente** vale só para dias abaixo do mínimo: feriado pendente e outros erros continuam impedindo a publicação.
- Desfazer um ajuste específico vale para faltas, chamadas extras e horários; trocas usadas por compensações seguem a ordem em que foram feitas.
- Compartilhamento nativo varia por navegador; quando indisponível, o PNG pode ser baixado. PDF usa a impressão do navegador.
- Feriados futuros e funcionamento da lotérica precisam de revisão humana. O catálogo não é uma certificação jurídica ou uma integração em tempo real.
- Alertas de jornada e os totais planejados não certificam atendimento à CLT, contrato, CCT ou acordos locais. A regra de domingo livre é um aviso: aparece na semana, nas folgas e na análise; a cobertura com hora extra sugerida não a quebra, mas as prévias de troca, falta e chamada manual ainda não a mostram.
- O custo de hora extra é uma estimativa gerencial: salário ÷ divisor × (1 + adicional), com encargos e reflexo no descanso semanal opcionais e aproximados. Desde a 2.14, o adicional de domingo vale no domingo de folga trabalhado (ou em todo domingo, se a convenção pagar) e o ponto facultativo usa o adicional de dia normal: confirme essa leitura com o contador. Não inclui adicional noturno, banco de horas controlado nem outras regras de convenção.
- O movimento informado no questionário é a sua percepção, não uma medição. As sugestões são estimativas para decidir, não garantia de atendimento. A escala semanal não muda de mês para mês: picos de fim de mês ou de uma época do ano são cobertos com reforço (chamada em dia de folga) ou temporário.
- Na comparação hora extra × contratar, o salário é o salário-base, mais os encargos e os benefícios por pessoa quando informados.
- As opções de cobertura usam a escala regular (sem faltas, férias ou trocas pontuais). O folguista sugerido vai até 2 pessoas e 30 h por semana, e a Clara não o cadastra sozinha; o plano de hora extra cobre 4 semanas por vez. Os tipos de negócio marcam padrões comuns como ponto de partida, não estatística do setor. Para quem não tem carga semanal cadastrada, todo reforço além da escala normal conta como hora extra.
- O diagnóstico “precisa de +X pessoas” considera dias inteiros e o mínimo de pessoas por dia, não filas por hora nem competências. A reserva é um percentual, não um plano de substituição.
- A busca limitada de compensação pode não encontrar uma solução existente fora da janela/profundidade. Nesse caso, a pendência permanece explícita.
- Para uma futura sincronização em nuvem, será necessário adicionar autenticação, isolamento de dados, tratamento de conflitos e migração; nada disso é anunciado como ativo.
- Os ganhos de velocidade da 2.2 foram medidos com a CPU do Chrome limitada no computador de desenvolvimento, não em celular físico. Navegadores sem `content-visibility` desenham a página inteira, como antes.

## Validação realizada

Revisão da versão 2.6 em 01/12/2026: **447 testes unitários e de integração e 82 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 8 novos desta rodada; 77 no modo desenvolvimento, em que os 5 offline não rodam. Antes disso, uma equipe de teste automatizada percorreu 14 bases bem diferentes em todas as telas, no computador e no celular, clicando em cada botão e em cada janela; fez 18 cadastros pela interface; mediu o contraste nos dois temas; e conferiu 7.392 combinações em que o cartão da semana e a sugestão precisam dizer o mesmo número. Os problemas encontrados foram corrigidos e viraram testes (veja a versão 2.6 acima). O motor da escala e a validação continuam com resultados idênticos nas bases antigas. Lint sem avisos, build com 70 recursos e 1.418 KiB de cache, `npm audit` sem vulnerabilidades. Detalhes em [VALIDACAO.md](VALIDACAO.md).

Revisão da versão 2.5 em 29/11/2026: **436 testes unitários e de integração e 74 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 3 novos de cobertura; 69 no modo desenvolvimento. As varreduras conferem a distribuição de folgas, o conselho de cobertura em mais de 2 mil situações e cada opção aplicada pela ação real, sem nenhum dia abaixo do mínimo prometido. O motor da escala e a validação continuam com resultados idênticos aos das versões anteriores nas bases antigas. Lint sem avisos, build com 68 recursos e 1.408 KiB de cache, `npm audit` sem vulnerabilidades. Detalhes em [VALIDACAO.md](VALIDACAO.md).

Revisão da versão 2.4 em 28/11/2026: **405 testes unitários e de integração e 71 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 7 novos de movimento, sugestões e guia; 66 no modo desenvolvimento. O motor da escala e a validação continuam com resultados idênticos aos das versões anteriores nas bases antigas. Lint sem avisos, build com 63 recursos e 1.347 KiB de cache, `npm audit` sem vulnerabilidades. Detalhes em [VALIDACAO.md](VALIDACAO.md).

Revisão da versão 2.3 em 28/11/2026: **365 testes unitários e de integração e 64 cenários de navegador aprovados no build de produção**, nenhum ignorado, inclusive os 3 novos de domingo; 60 no modo desenvolvimento. O motor e a validação continuam com resultados idênticos aos da 2.2 nas bases antigas. Lint sem avisos, build com 53 recursos e 1.239 KiB de cache, `npm audit` sem vulnerabilidades. Detalhes em [VALIDACAO.md](VALIDACAO.md).

Revisão da versão 2.2 em 27/11/2026: **347 testes unitários e de integração e 61 cenários de navegador aprovados no build de produção**, nenhum ignorado; 57 no modo desenvolvimento, em que os 4 offline não rodam. Inclui um ano de histórico com 30 pessoas, a comparação do motor e da validação com as versões anteriores (resultados idênticos) e o build com 51 recursos e 1.159 KiB de cache. Lint sem avisos. Detalhes em [VALIDACAO.md](VALIDACAO.md).

Revisão da 2.1, também de 27/11/2026: 338 testes unitários e de integração e 58 cenários de navegador aprovados no build de produção, lint sem avisos e PWA com 49 recursos. Cobriu horário por dia, folgas fixas/que giram/híbridas, edição direta com antes e depois, contratar × hora extra e custo, privacidade financeira do relatório da equipe, migração de bases e backups antigos e telas de 360 a 1440 px.

Revisão de 26/11/2026: **291 testes unitários e de integração e 52 cenários de navegador aprovados**, sem cenários ignorados no build de produção. Inclui os três níveis de uso, movimento, aplicação dos mínimos, preferências, vigência de indisponibilidades, turnos de referência para funcionamento de sete dias, diagnóstico de lacunas da escala atual, proteção de rascunhos, backup, relatórios e funcionamento offline. Lint sem avisos e build aprovado. Os novos fluxos foram conferidos visualmente em 1440 × 900 e 390 × 844; a regressão também cobre as telas existentes em 360 px.

O motor de planejamento passou por **12.330 combinações sintéticas**, que verificam propriedades matemáticas e limites, sem demonstrar precisão comercial. Consulte [VALIDACAO.md](VALIDACAO.md) para evidências, medições de desempenho e limitações. A auditoria de dependências foi refeita em 27/11/2026 (`npm audit`: nenhuma vulnerabilidade conhecida, em produção e em desenvolvimento).
