# Planejamento matemático do CLARA

Revisão: 29/11/2026. Implementação: `src/domain/planning.ts` e `src/domain/planningInput.ts` (seção 8: `restPlan.ts`, `overtime.ts`, `capacity.ts`; seção 10: `coverageAdvisor.ts`, `coveragePlan.ts`); verificação reproduzível: `npm run test -- --run src/tests/planning.test.ts src/tests/planning-integration.test.ts`.

## O que foi implementado e medido

O planejamento usa dados informados pelo negócio, aritmética de capacidade e uma busca determinística de trocas. Não há modelo treinado com dados de clientes, banco estatístico setorial, certificação trabalhista ou demonstração de precisão comercial. Os parâmetros iniciais são hipóteses editáveis. Selecionar o setor não inventa movimento de segunda, sábado, datas de pagamento ou feriados.

Foram executados 17 testes do motor de planejamento e 40 de integração, incluindo **12.330 combinações sintéticas**: 10.080 de dimensionamento diário e 2.250 de operação contínua. Essas combinações verificam propriedades matemáticas e limites do programa; não equivalem a 12.330 empresas, a dados de mercado nem a uma taxa de acerto de previsão. Um caso identificou arredondamento indevido de ponto flutuante junto a um número inteiro; o cálculo foi corrigido com tolerância de quatro unidades relativas da precisão de máquina.

| Família | Variações executadas | Evidência verificada |
| --- | --- | --- |
| Demanda diária | 7 dias × 6 volumes × 5 durações × 4 capacidades × 4 ocupações × 3 percentis = 10.080 | Capacidade suficiente para a carga escolhida, arredondamento mínimo, demanda maior não reduz equipe |
| Postos contínuos | 10 quantidades × 3 durações diárias × 3 dias/semana × 5 cargas semanais × 5 reservas = 2.250 | Conservação de horas e quantidade nunca inferior aos postos simultâneos |
| Dados incompletos | Ausência de histórico, datas duplicadas, entradas inválidas, dias fechados, empates | Sem preenchimento fictício e sem confundir soma com média |
| Preferências e segurança | Troca concreta, indisponibilidade, ausência, limite individual, publicação, determinismo | Ganho de preferências sem aplicação automática e sem alteração da base |
| Avaliação temporal | Entrada fora de ordem e mudança abrupta de volume | O dado previsto nunca entra no treinamento da própria previsão |

## 1. Qual dia tem mais movimento?

Cada registro contém data civil e volume observado na mesma unidade: atendimentos, pedidos, tarefas ou outra unidade comparável. Há no máximo um registro por data; duplicações precisam ser corrigidas antes de calcular. Zero significa volume realmente observado igual a zero; dia sem registro é desconhecido.

Os registros são agrupados por dia da semana. A comparação usa a **média por ocorrência**, e não a soma, para que uma segunda-feira com oito registros não ganhe artificialmente de um sábado com dois. Todos os empates são preservados. Dias configurados como fechados ficam fora da indicação de maior movimento.

O resultado significa “maior média nos registros informados entre os dias comparáveis”. Se faltar um dia aberto, não é possível afirmar qual é o mais movimentado da semana inteira. A comparação também exige observar períodos semelhantes: duração de funcionamento, unidade de volume, campanhas e época do ano.

Há três estados de quantidade de dados: nenhum registro; amostra inicial de 1 a 7; histórico observado a partir de 8. **O limiar de oito é uma orientação de coleta**, não um intervalo de confiança, nem prova de representatividade. A interface não deve converter esses estados em uma porcentagem de certeza.

## 2. Quantas pessoas são necessárias por dia?

Para cada dia da semana, ordenam-se os volumes anteriores. O quantil empírico é o elemento de posição `ceil(q × n)`, limitado ao primeiro elemento quando necessário. Esta definição, chamada inversa da distribuição empírica, é explicitada para não depender de diferenças entre bibliotecas. O NIST descreve percentis e alerta que existem diferentes convenções de estimação; pequenas amostras exigem cuidado na interpretação. [NIST — Percentiles](https://itl.nist.gov/div898/handbook/prc/section2/prc262.htm).

Definições:

- `Q`: volume no percentil escolhido, por exemplo o percentil 80 dos registros;
- `t`: minutos médios por atendimento ou tarefa;
- `h`: horas produtivas por pessoa nesse dia, já descontadas pausas e outras atividades;
- `u`: fração dessa capacidade que se pretende ocupar;
- `m`: mínimo operacional de pessoas definido pelo gestor.

O cálculo é `pessoas = max(m, ceil(Q × t / (60 × h × u)))`.

Exemplo didático: 240 atendimentos, quatro minutos por atendimento, sete horas produtivas e utilização de 80% resultam em `ceil(960 / 336) = 3` pessoas equivalentes para o período. Isso não demonstra que três pessoas atendem qualquer pico de fila. Se os atendimentos ocorrerem juntos na primeira hora, o total diário não descreve a necessidade real daquele intervalo.

O percentil escolhido expressa uma política de planejamento sobre o histórico. Percentil 80 não significa “80% de chance de não haver fila”, nem “80% de confiança na escala”. Duração variável, faltas, mistura de tarefas, necessidade de dois profissionais ao mesmo tempo e gargalos de equipamentos exigem informações adicionais.

A utilização de 80% é um valor inicial editável, não uma taxa comprovadamente ideal do setor. A capacidade produtiva deve descontar pausas uma única vez; a folga de utilização pode cobrir variabilidade e atividades imprevistas, mas não deve repetir descontos já feitos nas horas produtivas.

Dias abertos sem histórico recebem necessidade desconhecida (`null`). Dias fechados recebem zero. Uma recomendação acima de 30 pessoas não é truncada para esconder a necessidade: excede a capacidade da equipe que o aplicativo atual gerencia.

A aplicação dos mínimos à escala é uma operação separada, com prévia e vigência. Dias sem histórico mantêm o mínimo anterior. O estudo precisa usar os mesmos dias abertos da escala vigente, e as horas produtivas não podem exceder a jornada líquida desses dias. A alteração conserva a âncora do rodízio: mudar a cobertura não reinicia a sequência de folgas. Valores acima da capacidade configurável são recusados, com explicação, sem reduzir silenciosamente a recomendação.

## 3. Validar antes de dizer que o modelo prevê bem

`backtestDemand` implementa uma avaliação temporal com janela crescente. Para cada registro, só usa os registros anteriores do mesmo dia da semana; começa a avaliar depois de quatro observações anteriores. Ordenar a entrada não muda o resultado.

As métricas são:

- **MAE:** média do erro absoluto da média histórica como previsão de volume. Expressa o erro na unidade original, por exemplo atendimentos.
- **Perda quantílica:** avalia o quantil escolhido. Para erro `e = observado − previsto`, a perda é `q × e` se `e ≥ 0`, e `(q − 1) × e` caso contrário.
- **Cobertura observada:** fração dos registros de teste que ficaram abaixo ou iguais ao quantil previsto. É uma frequência histórica, não uma promessa futura.

Na falta de registros suficientes, as métricas são desconhecidas. Uma base com somente cinco segundas-feiras gera apenas um erro de avaliação; ainda é evidência muito fraca. A validação futura precisa separar períodos de treinamento, escolha de parâmetros e avaliação final. Ajustar `q` repetidamente para melhorar o mesmo período e depois apresentar aquele período como teste independente gera otimismo indevido.

Próximo estágio: registrar volume em blocos de 30 ou 60 minutos; medir duração das tarefas; separar funcionamento normal, feriado e campanha; comparar previsões simples com modelos sazonais por validação temporal. Escolher a complexidade apenas se melhorar erro e decisão operacional fora da amostra. Uma empresa com poucos registros se beneficia mais de boa coleta do que de muitos parâmetros.

## 4. Abrir os sete dias não significa cada pessoa trabalhar sete dias

As jornadas semanais já permitem distribuir folgas entre pessoas e operar aos domingos. Isso é diferente de operar 24 horas ou combinar três turnos. O planejador contém também um estudo de capacidade contínua.

Para `p` postos simultâneos, `H` horas por dia, `D` dias por semana, `W` horas contratadas por pessoa e fração `r` de horas indisponíveis:

`horas de postos = p × H × D`

`horas disponíveis por pessoa = W × (1 − r)`

`pessoas mínimas = max(p, ceil(p × H × D / (W × (1 − r))))`

Um posto 24 horas, sete dias, exige 168 horas semanais. Dividir por 44 horas resulta em 3,82 equivalentes integrais, arredondados para pelo menos quatro pessoas. Com 20% de horas indisponíveis, a conta passa a pelo menos cinco. Esse exemplo não presume que 44 horas seja a regra aplicável ao setor ou contrato e não prova que exista uma escala individual viável com quatro ou cinco pessoas.

O limite inferior conserva horas, mas ainda não distribui turnos. A escala real deve satisfazer simultaneidade, descanso entre jornadas, folga semanal, pausas cobertas, habilidades, restrições individuais, férias e normas aplicáveis. Sobreposição para passagem de turno aumenta a demanda por horas; não está contida automaticamente na conta. Uma reserva não garante sobrevivência a qualquer combinação de faltas.

A calculadora por horas acima foi substituída, na interface, pelo [dimensionamento por horários](DIMENSIONAMENTO_HORARIOS.md). O novo motor constrói turnos anônimos e verifica pausas, cobertura e descanso de uma semana repetida. Desde a 2.1, a escala nominal tem horário por dia da semana e ajustes pontuais por pessoa e data, mas ainda não gera horários-base diferentes por colaborador nem implementa 12×36; o estudo não declara atendimento completo a uma fábrica ou fazenda.

## 5. Preferência de folga e indisponibilidade são coisas diferentes

“Prefiro folgar às quintas” é uma preferência. “Não posso trabalhar às quintas” é uma indisponibilidade. Não é necessário guardar motivo familiar ou de saúde para representar essa necessidade. O planejamento usa IDs, dias da semana e as duas categorias; os motivos sensíveis ficam fora dos dados.

As indisponibilidades persistidas têm versões com início em uma segunda-feira. O motor e a busca de trocas consultam a versão aplicável à data, inclusive quando há uma mudança futura: uma indisponibilidade futura não impede uma troca anterior. O histórico das versões é preservado, e publicações continuam protegidas. Em chamadas isoladas ao motor sem planejamento persistido, os dias indisponíveis do cenário hipotético valem imediatamente para o estudo.

`evaluatePreferences` conta pedidos atendidos por folga efetiva ou fechamento. Uma falta, afastamento ou férias não é contada como preferência de folga concedida. Pessoas fora da equipe daquela semana não entram na métrica.

`suggestPreferenceSwaps` examina todas as duplas da equipe naquela semana: no máximo `30 × 29 / 2 = 435` duplas. Cada candidata troca o conjunto de folgas das duas pessoas e preserva o conjunto total de posições. A busca só retorna trocas que aumentem o total de preferências atendidas. Entre resultados com o mesmo ganho, prefere menor alteração de horas; os demais empates têm ordem determinística por ID.

Antes de retornar uma sugestão, verifica:

1. A semana atual e a seguinte não estão protegidas por publicação sem revisão.
2. Não há troca incompatível com a regra vigente.
3. A mudança não coloca uma pessoa em um dia indisponível nem atravessa feriado afetado ainda sem confirmação.
4. A quantidade de pessoas trabalhando não diminui em nenhum dia.
5. As duas pessoas afetadas não apresentam excesso semanal, descanso insuficiente ou sete dias consecutivos na semana alterada ou na seguinte.
6. A avaliação final realmente aumenta as preferências atendidas.

No máximo três sugestões são exibidas. A busca é completa **dentro da vizinhança de uma troca de dupla e dos filtros descritos**. Não é otimização global de todas as escalas possíveis. Uma solução pode exigir três pessoas, outro modelo, outra jornada ou contratação; não encontrar uma dupla não prova inviabilidade geral.

O resultado é consultivo. A aplicação passa pela prévia e confirmação existentes. Uma compensação futura precisa de revisão separada, inclusive das preferências. Melhorar o total de pedidos atendidos nesta semana não demonstra justiça ao longo de um ciclo e não elimina pendências de equidade.

## 6. Caminho para otimização de turnos e competências

Uma evolução com múltiplos turnos deve usar variável binária `x[pessoa,dia,turno,função]` e impor restrições explícitas: competências, indisponibilidades, não sobreposição, carga, descanso, cobertura e regras de vigência. A documentação do OR-Tools demonstra programação de funcionários e atendimento de preferências com CP-SAT; a documentação de workforce scheduling separa restrições obrigatórias de preferências. Isso fundamenta uma arquitetura possível, mas o CLARA não integra esses serviços nesta versão. [Google — Employee Scheduling](https://developers.google.com/optimization/scheduling/employee_scheduling), [Google — Workforce Scheduling](https://developers.google.com/optimization/service/scheduling/workforce_scheduling).

Uma ordem de decisão adequada para esse estágio é: satisfazer restrições realmente obrigatórias; relatar insuficiência de cobertura se o problema for inviável; otimizar preferências e distribuição justa de folgas; reduzir mudanças de última hora e custo. Nenhum peso de preferência pode comprar uma violação de indisponibilidade ou ocultar excesso de jornada. Se for preciso flexibilizar uma regra operacional, registrar a decisão e seu impacto.

Para não premiar sempre as mesmas pessoas, avaliar justiça em janelas de 4 a 12 semanas, considerando pedidos concedidos, finais de semana, turnos indesejados e carga contratual de cada pessoa. Medir separadamente essas dimensões; um único “score de felicidade” pode esconder prejuízos. Desde a 2.1, a Agenda mostra sábados e domingos livres por pessoa em 4, 8 ou 12 semanas; pedidos concedidos e turnos indesejados ainda não entram nessa visão.

## 7. Dores que exigem dados diferentes

| Situação | Informação necessária | Tratamento atual ou próximo passo |
| --- | --- | --- |
| Lotérica/comércio com picos | Atendimentos por horário, duração, campanhas e datas especiais | Volume diário dá primeiro estudo; coletar intervalos antes de prometer fila menor |
| Alimentação | Pedidos por horário, preparação, atendimento, entregas e limpeza | Separar funções e horas de abertura/fechamento; volume de pedidos sozinho é insuficiente |
| Fazenda leiteira | Janelas de ordenha, cuidado contínuo, competências e substituição | Estudo por postos; geração de turnos permanece evolução necessária |
| Indústria contínua | Postos por turno, habilitações, passagem de serviço e pausas | Dimensionamento por horas é limite inferior; solver por turno ainda necessário |
| Equipe pequena | Mínimo simultâneo, folgas e limites individuais | Mostrar o conflito; uma escala diferente não cria horas de trabalho disponíveis |
| Preferência familiar | Dia preferido e se há impedimento real | Preferência separada de indisponibilidade; sem guardar motivo íntimo |
| Férias e faltas simultâneas | Datas, reserva treinada e possibilidade de remanejamento | Ausências e cobertura explícitas; simular contingência antes da publicação |
| Novato ou função especializada | Habilidades e necessidade de supervisão | Não presumir que todos substituem todos; é limite do modelo atual |
| Evento ou sazonalidade | Marcação de evento e comparáveis históricos | Não misturar silenciosamente com dias normais; coleta e segmentação futuras |
| Expansão e novas unidades | Equipe por unidade, deslocamento e permissões | Aplicação atual gerencia uma unidade local; não anunciar sincronização existente |

## 8. Folgas, horas extras e custo (2.1)

Implementação: `src/domain/restPlan.ts`, `src/domain/overtime.ts` e `src/domain/capacity.ts`; testes em `src/tests/rest-plan.test.ts` e `src/tests/hours-costs.test.ts`.

**Plano de folgas.** Cada posição `p` tem uma máscara de 7 bits com seus dias de folga (segunda = bit 0). Para a semana `w`, contada a partir da segunda-feira de referência:

- folga fixa: `slots[p]`;
- folga que gira a cada `P` semanas (1, 2 ou 4): `slots[(p + floor(w / P)) mod n]`;
- folga fixa + fim de semana revezado a cada `G` semanas (2, 3 ou 4): `slots[p]`, acrescida do domingo (ou sábado e domingo) quando `(w − p) mod G = 0`.

Na forma híbrida, a folga do dia útil continua na semana do domingo livre. Trocar uma pela outra emendaria até 12 dias seguidos no 6×1; manter as duas limita a sequência a 6 dias, com um dia de trabalho a menos naquela semana.

**Distribuição pelos mínimos.** Com `n` pessoas, `k` dias de trabalho e mínimos `m_d`, as folgas por dia são cotas niveladas (mais folgas onde o mínimo é menor). A construção gulosa de Ryser monta as linhas de cada pessoa. Pelo teorema de Gale–Ryser, se `Σ m_d ≤ n × k` e `max m_d ≤ n`, existe uma semana que cumpre todos os mínimos; daí o “mínimo pela conta” `max(max m_d, ceil(Σ m_d / k))`. Acordos individuais (folga fixa combinada) entram como linhas já decididas.

**Sequência de trabalho.** Na virada de uma posição com folgas `a` para outra com folgas `b`, a sequência é `6 − última folga(a) + primeira folga(b)` dias. Uma busca em profundidade escolhe a ordem das posições para manter esse valor ≤ 6. Quando nenhuma ordem consegue, como no 6×1 girando toda semana, fica a de menor pior caso, e o alerta de sete dias aparece.

**Hora extra.** Para cada pessoa e semana, cada dia conta primeiro o excesso sobre o limite diário opcional. Depois, as horas regulares restantes são somadas em ordem cronológica; o que passar do limite semanal é hora extra, sem contar a mesma hora duas vezes. Horas de domingo e feriado usam o adicional próprio.

**Custo.** `valor da hora = salário mensal ÷ divisor` (220 por padrão). `custo = horas × valor da hora × (1 + adicional)`, com 50% em dia normal e 100% em domingo/feriado por padrão, ambos editáveis. Mês = semana × 52 ÷ 12 (≈ 4,33). Sem salário informado, o custo fica em aberto. O resultado é uma estimativa gerencial: não inclui adicional noturno nem regras de convenção; desde a 2.5, encargos e reflexo são opcionais (seção 10). Os salários ficam apenas nas configurações locais e nunca entram no relatório da equipe.

## 9. Movimento informado e sugestões (2.4)

Implementação: `src/domain/demandProfile.ts`, `src/domain/profileFit.ts` (executado num Web Worker) e `src/domain/profileInsights.ts`; testes em `src/tests/profile.test.tsx`.

**Movimento informado não é movimento registrado.** As seções 1 a 3 tratam de volumes observados. O questionário da 2.4 guarda a percepção do gestor: níveis −1, 0 ou +1 para cada dia da semana, para o começo (1–10), meio (11–20) e fim (21 ao último dia) do mês e para cada mês, a véspera de feriado e quantas pessoas um dia calmo, normal e cheio pedem. As telas dizem “pelo que você contou” e não misturam as duas fontes; os registros só aparecem numa comparação quando há pelo menos 7, com todos os dias abertos amostrados.

**Tipo de cada data.** Pontos = dia da semana + época do mês + mês (+1 na véspera de feriado). ≤ −1 calmo, 0 normal, 1 cheio, ≥ 2 pico. O pico pede `cheio + max(0, cheio − normal)` pessoas.

**Folgas nos dias cheios.** Para as próximas 52 semanas, `g(d, s)` conta as datas do dia da semana `d` que pedem mais de `s` pessoas. Mover uma folga do dia `d` para o dia `e` atende `g(d, s_d) − g(e, s_e − 1)` pessoas-dia a mais. A busca move uma folga por vez, sempre a de maior ganho, e para quando nenhum movimento passa de 2 pessoas-dia por ano. Restrições: o dia de destino não fica abaixo de `min(mínimo salvo, o que o perfil pede para ele)`; quem não pode trabalhar num dia não perde a folga dele; a regra de domingo e a maior sequência de trabalho não pioram; na folga híbrida, o fim de semana revezado não se move. Como `g` é côncavo em `s`, sem restrições ativas essa busca chega à melhor distribuição das folgas entre os dias da semana; com restrições, é uma boa solução, não um ótimo provado.

**Reforço, contratação e temporário.** O que o arranjo não cobre é simulado com chamadas em dia de folga (sempre deixando uma folga na semana, quando nenhum dia é fechado), contando só a hora extra acrescentada. Uma contratação é simulada com mais uma posição. Um salário equivale a `divisor ÷ (1 + adicional)` horas extras por mês (220 ÷ 1,5 ≈ 147 h). Quando a falta descoberta ou a hora extra acima de um salário se concentra em até 3 meses, a Clara compara também um temporário nesses meses. Tudo é estimativa de planejamento, sem certificação; desde a 2.5, com encargos e reflexo quando informados e com um folguista de meio período como caminho a mais.

## 10. Cobertura, hora extra e custos (2.5)

Implementação: `src/domain/coverageAdvisor.ts` (puro) e `src/domain/coveragePlan.ts` (dados e ações), com `laborRules.ts`, `segments.ts`, `plans.ts` e `staffingPolicy.ts`; testes em `src/tests/exhaustive.test.ts` e `src/tests/coverage.test.ts`.

**O mínimo vem do gestor.** O cadastro pergunta quantas pessoas precisam trabalhar ao mesmo tempo. Antes, sem mínimos digitados, valia o que a própria equipe cobria, e a tela podia dizer “dá conta” com 2 pessoas em 6×1 abertas 7 dias, uma por dia. “Ainda não sei” mantém esse comportamento, dito na tela.

**Situação atual.** Para cada semana do ciclo (até 12), `trabalham(d) = n − folgas(d) − indisponíveis(d)`. Falta = média de `Σ_d max(0, m_d − trabalham(d))`. O texto fecha a conta: `falta = Σ m_d − trabalhado + sobra`, com `sobra = Σ max(0, trabalham − m_d)`. Na folga híbrida, a semana do domingo livre mantém a folga do dia útil, então o trabalhado médio fica abaixo de `n × k` (2 pessoas em 6×1 com domingo livre a cada 3 semanas: 11,3 em vez de 12; falta 2,7).

**Melhor arranjo.** É o plano que a mudança de regra montaria, decidido pela mesma função (`ruleDraft`): cotas niveladas de folga (`restQuotas`, ótimas por Gale–Ryser), dias calmos primeiro, quem não pode trabalhar no dia ocupando lugar. Na híbrida válida, as folgas fixas ficam fora do fim de semana e, na semana `w`, as posições `p` com `(w − p) mod G = 0` folgam também no fim de semana: `t_w = |{p < n : p ≡ w (mod G)}|` pessoas a menos no domingo. Sem falta no melhor arranjo, reorganizar resolve; com falta, ela é estrutural.

**Chamadas em dia de folga.** Fluxo máximo de custo mínimo por semana (caminhos aumentantes mais curtos com Bellman–Ford): fonte → pessoa (capacidade = folgas que pode trabalhar − 1, a folga semanal; custo convexo pela hora extra acrescentada) → dia → sumidouro (capacidade = falta). Encontra a maior cobertura possível e, entre as maiores, a de menor hora extra. Um reparo iterativo proíbe chamadas que emendariam mais de max(6, sequência atual) dias ou que levariam os domingos seguidos trabalhados até a regra; cada rodada proíbe uma chamada nova, então termina. Conferido contra força bruta em 1.500 sorteios.

**Outros caminhos.** Mais dias: o menor `k' > k` (até 6) cujo melhor arranjo não falta. Folguista: até 2 pessoas, cada uma nos dias com falta do seu nível, menos de 7 dias e até 30 h por semana. Contratar: a partir de `max(max_d(m_d − (n − bloqueados_d)), ceil((Σ m_d − entregável) ÷ k), 1)`, aumentando até o melhor arranjo zerar a falta. Menos gente: `max(1, m_d − pior falta do ciclo)` nos dias com falta. Cada caminho que promete cobrir é conferido nos testes aplicando a ação real (regra nova com vigência; para contratar, uma escala montada com a equipe maior) e contando os dias abaixo do mínimo em 12 semanas: zero em 3 ritmos × 3 conjuntos de dias abertos × 4 equipes × 3 regimes × 4 mínimos × 3 ramos.

**Custos.** Hora extra = horas × (salário ÷ divisor) × (1 + adicional) × (1 + reflexo ≈ 1/6, se marcado) × (1 + encargos); contratação = salário × (1 + encargos). Sem salário, os custos ficam em parte de um salário, e a escolha é a mesma com ou sem salário. Ponto de equilíbrio = divisor ÷ ((1 + adicional) × (1 + reflexo)) horas extras por mês. A sugestão é o caminho mais barato que cobre tudo dentro das escolhas do gestor (limite de horas extras por pessoa, folguista aceito, regra de domingo); o preferido dele vence se custar até 15% a mais.

**Ramos de negócio.** Quinze modelos qualitativos (níveis −1, 0 ou +1 por dia da semana, época do mês e mês, véspera de feriado) servem de ponto de partida editável no questionário e, sem perfil salvo, de prioridade para pôr folgas e faltas nos dias mais calmos. Não são estatística do setor nem previsão.

## Critério de evolução

O objetivo é diminuir tempo para preparar a escala, conflitos descobertos depois de publicar, horas acima dos limites e mudanças de última hora, sem sacrificar folgas ou cobertura. Validar com negócios piloto, medindo antes e depois e ouvindo empresários e colaboradores. Uma melhoria técnica só deve virar promessa comercial depois de apresentar resultado observável e reproduzível.
