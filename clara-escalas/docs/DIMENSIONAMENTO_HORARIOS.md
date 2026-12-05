# Dimensionamento por dias e horários de funcionamento

Revisão: 27/11/2026.

## A pergunta que o módulo responde

“Minha empresa abre nestes horários e precisa destas pessoas ao mesmo tempo. Que tamanho de equipe permite cobrir a semana, preservando os limites de trabalho e descanso que informei?”

Isso exige duas respostas diferentes: um limite matemático que nenhuma equipe pode ficar abaixo e um plano concreto que demonstre como uma equipe pode cobrir os horários. Dividir o total de horas da empresa pela jornada individual responde apenas à primeira parte. O novo estudo separa essas duas respostas.

O estudo organiza pessoas anônimas, numeradas, em uma semana que se repete. É um plano de dimensionamento: permite avaliar contratação, horários, postos e revezamento antes de vincular pessoas reais. A quantidade de colaboradores cadastrados serve para comparar tamanhos de equipe; não demonstra que essas pessoas tenham as habilidades, contratos ou disponibilidades exigidas pelo plano.

## Dados que o empresário informa

- Dias e períodos de funcionamento, incluindo domingo, operação contínua e períodos que atravessam a meia-noite.
- Quantidade de pessoas necessárias **ao mesmo tempo** em cada período. Duas pessoas durante oito horas representam dezesseis horas de postos.
- Limites individuais de horas por dia e semana, quantidade de dias de trabalho, descanso entre jornadas e intervalo dentro do turno.
- Reserva de capacidade para ausências, férias ou treinamento, como uma hipótese de planejamento separada.

O setor ajuda a escolher um exemplo, mas não determina automaticamente a necessidade. Os exemplos de padaria, posto e propriedade rural são editáveis e ilustrativos; não são médias setoriais pesquisadas. Preparação antes de abrir, limpeza depois de fechar e passagem de serviço devem aparecer como necessidade nos horários correspondentes.

Todos os postos deste estudo são intercambiáveis. Se a operação precisa simultaneamente de um caixa habilitado e de um operador de máquina, “duas pessoas” não substitui a informação sobre cada competência. Essa distinção precisa ser conferida antes da escala nominal.

## Por que a conta de horas sozinha pode falhar

Considere um negócio com um posto, aberto quatorze horas por dia nos sete dias da semana. São `14 × 7 = 98` horas de postos. Para uma hipótese de quarenta horas disponíveis por pessoa, o limite por carga semanal é `ceil(98 / 40) = 3` pessoas.

Isso ainda não prova que três pessoas bastam. Cada uma também tem limite diário, dias de folga, descanso entre saídas e entradas, e intervalos durante os quais deixa de cobrir o posto. O motor precisa organizar os turnos e verificar cada período de atendimento. Um resultado concreto com quatro pessoas pode ser útil mesmo quando o limite por horas é três; a diferença precisa ficar visível, e a busca não pode chamar esse quatro de mínimo absoluto sem uma prova adicional.

Um posto ininterrupto exige `24 × 7 = 168` horas de postos. Dois postos exigem 336. A empresa abrir sete dias não exige que uma pessoa trabalhe sete dias. A capacidade vem do revezamento entre pessoas, não da eliminação de folgas.

Para uma propriedade rural com trabalho das 05h às 08h e das 16h às 19h, um posto em cada período representa 42 horas semanais de postos. Os dois períodos distantes não podem ser tratados como se fossem um turno contínuo de seis horas. A separação pode exigir pessoas diferentes, especialmente quando o descanso impede o retorno no mesmo dia.

## Reserva não é uma escala de contingência

Uma reserva percentual representa capacidade adicional planejada. Não é a porcentagem de confiança de uma previsão e não garante atendimento durante qualquer falta. A equipe-base precisa cobrir a semana normal com intervalos e folgas. A reserva aparece separadamente para evitar contar a mesma pausa ou indisponibilidade duas vezes.

É necessário testar as ausências específicas antes de publicar uma escala real: quais pessoas faltam, em quais datas, em quais funções e quem pode substituí-las. Duas pessoas de reserva sem a habilitação necessária não resolvem a ausência de uma função exclusiva.

## O significado da qualidade do resultado

Um plano verificado demonstra que os turnos produzidos satisfazem as restrições explicitamente representadas no estudo. Não demonstra que sejam a única solução, a solução mais barata, a preferida pela equipe ou o menor tamanho possível em qualquer modelo de turno.

“Não encontrei um plano nesta busca” também não equivale a “nenhuma escala existe”. A distinção entre solução viável, ótimo demonstrado e busca inconclusiva é padrão em otimização por restrições. O OR-Tools apresenta esses estados separadamente; o CLARA não utiliza esse serviço nem depende de uma API para este cálculo. [Google — estados do CP-SAT](https://developers.google.com/optimization/cp/cp_solver).

A programação de funcionários combina cobertura de turnos com restrições individuais e pode ter um espaço combinatório muito grande. Por isso, o tamanho e o alcance da busca precisam ser explícitos, e uma verificação independente do resultado é mais valiosa do que uma pontuação de precisão sem referência. [Google — Employee Scheduling](https://developers.google.com/optimization/scheduling/employee_scheduling).

## Limites trabalhistas e operação real

Os parâmetros de jornada são hipóteses editáveis do estudo. Não são uma recomendação jurídica universal. A legislação distingue descanso entre jornadas, descanso semanal e intervalo intrajornada; também há regras de atividade, contrato e negociação que uma conta geral não representa. O texto oficial da CLT trata desses temas, entre outros, nos arts. 66, 67 e 71. [Planalto — CLT compilada](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452compilado.htm).

Este estudo não calcula adicional noturno, hora noturna reduzida, banco de horas, remuneração, regimes especiais, permissões de funcionamento ou convenções coletivas. Tampouco transforma automaticamente um exemplo em regime 12×36. Conferir os limites configurados faz parte da preparação da escala real.

## Relação com a escala já cadastrada

O plano de dimensionamento e a escala nominal existente têm funções diferentes. O primeiro estuda cobertura por horários com pessoas anônimas; a segunda conserva colaboradores, preferências, indisponibilidades, histórico e publicações. Gerar ou salvar um estudo não deve modificar escalas publicadas nem substituir automaticamente as jornadas atuais.

O resultado pode orientar quantas pessoas contratar, quais horários revisar e que turnos distribuir. A escala nominal com horários diferentes por pessoa, competências e indisponibilidades precisa de integração própria, preservando as datas de vigência e a revisão de impacto.

## Critérios de verificação

Uma sugestão só pode ser apresentada como coberta se a contagem de pessoas trabalhando, descontados os intervalos, alcançar a necessidade em todos os períodos abertos. A verificação deve incluir a passagem do domingo para a segunda e o trecho de madrugada que pertence ao fim do ciclo anterior.

Também devem ser conferidos os limites diários e semanais, a inexistência de sobreposições individuais, os dias de trabalho e o descanso entre jornadas. Uma pessoa sem turno iniciado em um dia ainda pode estar trabalhando na madrugada desse dia; os rótulos de folga não podem esconder essa ocupação.

Os testes sintéticos verificam essas propriedades e recusam entradas incoerentes. Não medem taxa de sucesso em empresas reais. A validação de uso exige pilotos com horários e necessidades reais, comparando tempo de planejamento, períodos descobertos, trabalho excedente e satisfação com o revezamento.

## Implementação desta entrega

O motor usa 336 intervalos de meia hora em uma semana circular. Gera jornadas candidatas de durações variadas e até três posições de intervalo, compara cinco estratégias de cobertura e, para postos contínuos uniformes, testa jornadas regularmente espaçadas ao longo da semana. Uma busca limitada atribui as jornadas às pessoas, com até 50.000 nós por tentativa. Um segundo verificador recalcula cobertura e restrições a partir do plano final.

O limite inferior é o maior entre o pico de postos e o arredondamento para cima das horas exigidas divididas por `min(horas semanais, horas líquidas por jornada × máximo de dias)`. O total de reserva é `ceil(equipe-base / (1 − reserva))`; o adicional aparece separado. Quando o plano-base atinge o limite inferior, o mínimo de pessoas está demonstrado sob essas hipóteses. Nos demais casos, o resultado é uma solução verificada sem prova de mínimo global. A busca considera até 30 pessoas-base; ausência de solução não prova impossibilidade.

A jornada tem no máximo um início por dia civil. O limite diário é líquido por jornada, e não a soma em cada data civil de uma madrugada. Cada jornada gerada contém a pausa escolhida, com trabalho antes e depois; isso pode produzir períodos de presença fora do funcionamento. Esses períodos também contam nas horas de trabalho. Não há jornadas partidas com retorno no mesmo dia. Os nomes, competências e preferências da equipe não entram nesta busca anônima.

### Ligação com a escala real

O bloco **E a sua escala atual?** usa as regras vigentes, feriados, ausências e publicações da semana selecionada, além do domingo anterior quando existe histórico configurado. Compara entradas e saídas com os períodos abertos e conta cada colaborador uma única vez por trecho. Mostra os horários e os postos-hora descobertos. Como o calendário nominal tem apenas a duração das pausas, sem a posição de cada uma, o diagnóstico é anterior aos intervalos: uma lacuna é confirmada, mas zero lacunas não certifica cobertura.

### Exemplos reproduzíveis

Todos usam 40h semanais, 8h líquidas por jornada, até cinco inícios por semana, 11h entre jornadas, 60min de pausa em cada jornada e 15% de reserva. Os valores abaixo foram calculados; não são estimativas de mercado:

| Funcionamento | Postos simultâneos | Horas de postos | Limite inferior | Plano-base encontrado | Quadro com reserva |
| --- | --- | --- | --- | --- | --- |
|24h, sete dias |1 |168 |5 |5 |6 |
|24h, sete dias |2 |336 |9 |10 |12 |
|06h–20h, sete dias |2 |196 |5 |6 |8 |

Apenas a primeira linha atingiu o limite inferior. As outras são propostas verificadas da busca e podem admitir melhorias. A reserva não está alocada nos turnos do plano-base.

A verificação da implementação está em [VALIDACAO.md](../VALIDACAO.md), incluindo testes independentes de cobertura, persistência e navegador. O CSV registra as premissas, os horários abertos e as jornadas anônimas para revisão.

## Escala nominal com horário por dia e diagnóstico de pessoas (2.1, 27/11/2026)

A escala com nomes agora aceita um horário para cada dia da semana (segunda = 0 … domingo = 6), inclusive madrugada. Também aceita ajustes pontuais por data, para a equipe inteira ou para uma pessoa. As horas líquidas descontam o intervalo de cada dia. Isso aproxima a escala real do estudo por horários, mas não transfere automaticamente os turnos anônimos para pessoas: o estudo continua separado.

A semana nominal também responde quantas pessoas faltam para os **mínimos por dia**. São três números separados:

| Número | Cálculo | O que permite afirmar |
| --- | --- | --- |
| Mínimo pela conta | max(maior mínimo diário, ceil(soma dos mínimos ÷ dias de trabalho por pessoa)) | Nenhuma equipe menor cumpre os mínimos. Pelo teorema de Gale–Ryser, uma semana com esse tamanho existe quando cada pessoa trabalha o mesmo número de dias |
| Plano conferido | Menor equipe para a qual a distribuição de folgas monta de fato uma semana que cumpre todos os mínimos | Existe pelo menos um arranjo semanal com essa equipe |
| Com reserva | ceil(plano ÷ (1 − reserva)), reserva padrão de 15% | Margem para férias e faltas; não é plano de substituição |

A comparação **contratar × hora extra** usa o arranjo real de folgas por até 12 semanas. Quem entra ocupa os dias que faltam; a equipe atual cobre com chamadas em dias de folga, mantendo ao menos uma folga por semana por pessoa. Esse diagnóstico trabalha com dias inteiros e mínimos por dia. Não substitui o estudo por períodos deste documento quando o problema é uma faixa horária, como o almoço.
