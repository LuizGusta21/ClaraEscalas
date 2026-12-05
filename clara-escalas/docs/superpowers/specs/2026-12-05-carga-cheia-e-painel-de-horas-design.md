# Carga cheia no fim de semana revezado e painel de horas

Data: 05/12/2026. Estado: **desenho para aprovação; nada implementado.**

## Intenção

O empresário quer que a equipe trabalhe a carga contratada em favor da empresa. Hoje, na folga fixa + fim de semana revezado, quem está na vez mantém a folga do dia útil e ganha o fim de semana: no 5×2 com domingo revezado a semana cai para 4 dias (32 h com jornada líquida de 8 h). Com 5 pessoas e revezamento de 3 semanas, há semanas com 2 pessoas em 32 h. Ele também quer ver, na tela inicial, a semana e o mês, as horas cobertas e o máximo possível.

## Objetivos

1. Na semana do fim de semana livre, trocar a folga em vez de somar, quando couber sem passar de 6 dias seguidos.
2. Mostrar na tela inicial, em Semana ou Mês, horas escaladas, máximo contratado e quem está abaixo.

## Não objetivos

Folga avulsa; turno e jornada permanentes por pessoa; equipes com regras próprias e filtro por equipe; novo dimensionamento; cadastro guiado e redesenho geral. São os próximos itens da lista, cada um com desenho próprio.

## O que tornaria isto um fracasso

- Semana passada ou publicada mudar sem o gestor.
- Troca que crie 7 ou mais dias seguidos, ou escale alguém em dia de indisponibilidade.
- Cartão, conselho e sugestões contando de um jeito e a escala de outro.
- Número de "máximo" inventado para quem não tem carga cadastrada.
- Prometer 40 h quando a jornada não dá (5 dias de 7h20 são 36h40).

## Restrições

Invariantes de CONTEXTO_PROJETO.md, em especial 1, 3, 8, 15, 17, 24, 29, 32 e 33. Dados antigos são interpretados, não regravados. Salvar CRLF/LF como está em cada arquivo.

## Caminhos considerados

| Caminho | Ganha | Perde |
| --- | --- | --- |
| **1. Opção na regra de folgas, com vigência (escolhido)** | Passado e publicações intactos; reversível por nova regra | Campo novo, esquema, backup e testes |
| 2. Mudar o cálculo para todos | Menos código | Escalas salvas mudam sozinhas; fere o invariante 17 |

Para horas cheias nos casos que não cabem, o escolhido é **manter a folga extra e avisar**. Permitir 10 a 12 dias seguidos com autorização foi descartado.

Para a tela, o escolhido é **A: alternar Semana / Mês**, com barra de horas no topo. Descartados: semana e mês juntos (página longa) e painel só por pessoa (perde a visão do dia).

## Parte 1: Manter carga cheia

### Regra

- Vale só para o ritmo híbrido (`rhythm: "hybrid"`).
- Para cada posição, na semana da vez: o fim de semana do revezamento vira folga e o mesmo número de folgas de dia útil vira trabalho. A quantidade de dias de trabalho fica igual à da semana normal.
- A troca só vale se a maior sequência no ciclo daquela posição ficar em 6 dias ou menos, contando as semanas vizinhas.
- Escolha da folga mantida, em ordem: (a) cabe em 6 dias; (b) nunca passa a trabalhar em dia de indisponibilidade vigente; (c) evita passar a trabalhar em dia de preferência de folga; (d) menor sequência; (e) empate pelo dia mais cedo. Determinístico.
- Se nenhuma escolha atende (a) e (b), a posição mantém o comportamento atual (folga extra).

Conferência feita em 05/12/2026 com script avulso (uma posição, empresa aberta 7 dias, folga fixa, revezamento de 2, 3 e 4 semanas): 5×2 com domingo cabe (máximo 5 na melhor escolha); 4×3 cabe (máximo 4); 5×2 com sábado e domingo não cabe (10); 6×1 não cabe (12). Não substitui os testes.

### Dados

`RestPlan` ganha `turnSlots?: number[]`: máscara completa de folgas de cada posição na semana da vez.

- Ausente: comportamento atual. Presente: opção ligada.
- Posição sem troca possível guarda `slot | fim de semana`.
- Calculado por uma única função quando a regra é montada, e validado em `validateRestPlan` (mesmo tamanho de `slots`; dias fechados e fim de semana incluídos; nunca mais folgas que o comportamento atual).
- `planRestMask` usa `turnSlots[posição]` na vez.
- Todo lugar que remonta um plano (regras, cadastro, troca de equipe, conselho, sugestões de folga) recalcula o campo pela mesma função.
- Esquema Zod e backup aceitam o campo opcional. Bases e publicações antigas não são regravadas e mantêm fingerprints.

### Contas que hoje supõem a folga extra

`capacity.ts`, `coverageAdvisor.ts`, `coveragePlan.ts` e `profileFit.ts` calculam o fim de semana revezado por conta própria. Precisam passar a considerar o dia útil devolvido, por posição. Repetir os testes que prendem o invariante 29 (coverage.test.ts) e 32 (validation.test.ts). A regra de domingo livre não muda: os domingos livres são os mesmos.

### Interface

- Editor de folgas (cadastro, Horários e regras, Modelos): chave **Manter carga cheia**, visível no ritmo híbrido. Texto: "Na semana do fim de semana livre, a pessoa troca uma folga em vez de ganhar mais uma."
- Cadastro novo: ligada por padrão. Regra existente: desligada até o gestor ativar.
- Base existente com híbrida desligada e troca possível: aviso dispensável na semana, "N pessoas ficam com um dia a menos em algumas semanas", com **Ver como ficaria**. Leva à prévia, escolha da segunda-feira e confirmação.
- Prévia: por pessoa, o dia que passa a trabalhar na semana da vez, horas antes → depois e cobertura por dia.
- Quando não cabe: nome das pessoas, horas que faltam, motivo ("passaria de 6 dias seguidos" ou "só sobraria um dia em que a pessoa não pode") e, no 5×2 com fim de semana inteiro, a alternativa "revezar só o domingo".

## Parte 2: Painel de horas na tela inicial

```
[ Semana ] [ Mês ]                      07–13 dez
Horas escaladas   184h de 200h contratadas
████████████████████░░
16h sem uso: Ana 32h, Davi 32h
--------------------------------------------------
Semana: quadro atual (quem trabalha e quem folga)
Mês:    pessoa × semana, com total do mês
```

### Contas

- **Escaladas:** soma das horas líquidas previstas de cada pessoa na semana, como a escala já calcula (com faltas, férias, feriados e ajustes).
- **Máximo:** soma do limite semanal vigente de cada pessoa (individual ou padrão). Sem hora extra. Não diminui por falta ou feriado.
- **Sem uso:** soma, pessoa a pessoa, do que falta para o limite. **Acima do limite** aparece separado; um não compensa o outro.
- Pessoa sem limite cadastrado fica fora do máximo e do "sem uso", com o aviso "N pessoas sem carga semanal" e atalho para Equipe. Se ninguém tiver, mostra só as escaladas.
- Quem está abaixo leva o motivo quando conhecido: folga extra, ausência, feriado ou jornada menor que a carga.

### Mês

- Mês = semanas inteiras cuja segunda-feira cai nele (dezembro de 2026: 07, 14, 21 e 28). A tela mostra o intervalo de datas.
- Colunas por semana; tocar numa semana abre a visão Semana nela. Setas trocam o mês.
- Quem não está na equipe numa semana aparece com "—" e não entra no máximo dela.
- Semanas anteriores ao início da escala são marcadas como projeção e ficam fora dos totais.
- Semanas publicadas e não publicadas usam a mesma fonte que a visão Semana usa para cada uma.
- No celular, a tabela rola dentro da própria área, com o nome fixo.

### Onde aparece

Na tela Semana, nos três níveis de uso. O bloco atual "Horas de cada pessoa" continua. É informação de gestão: não entra no relatório da equipe.

## Testes

- Domínio: cada linha da conferência acima; indisponibilidade e preferência na escolha; dias fechados; determinismo; base sem `turnSlots` idêntica à atual; backup ida e volta.
- Coerência: cartão, conselho, sugestões e escala com a opção ligada.
- Totais: semana e mês com falta, feriado, hora extra, pessoa sem limite e entrada no meio do mês.
- Navegador: ligar a opção com vigência; semana publicada preservada; alternar Semana / Mês em 1440 e 360 de largura; contraste nos dois temas.
- Ao final: atualizar CONTEXTO_PROJETO.md, README.md e VALIDACAO.md.

## Fica a critério de quem implementar

Nomes de funções e componentes, divisão de arquivos, estilo dentro da identidade existente e forma de carregar as semanas do mês sem pesar a tela inicial.

## Decisões minhas, para conferir

1. Folga mantida escolhida respeitando indisponibilidade e preferência.
2. Cadastro novo com a opção ligada; bases existentes desligadas com aviso.
3. Mês por semanas inteiras.
4. Máximo não diminui por falta ou feriado.
5. Pessoa sem carga cadastrada fica fora do máximo.
