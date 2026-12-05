# CLARA: cenários, prioridades e critérios de evolução

Revisão: **27/11/2026** (versão 2.1). Público: pequenos negócios que precisam distribuir trabalho e descanso, inicialmente com 2–30 pessoas e uma unidade. A plataforma deve se adaptar à operação; campanhas podem falar com setores diferentes sem exigir produtos separados.

“Atual” descreve capacidades presentes no código; as evidências e o escopo dos testes estão em [Validação](../VALIDACAO.md). “Futuro” identifica trabalho ainda necessário. Testes sintéticos verificam o programa; não demonstram precisão de previsão em empresas reais, conformidade trabalhista ou existência de uma escala viável em qualquer situação.

## Como priorizar

| Prioridade | Significado | Decisão de produto |
| --- | --- | --- |
| P0 | Integridade da escala, dos dados e da interpretação | Corrigir antes de ampliar uso ou prometer o resultado afetado. |
| P1 | Utilidade cotidiana para a maioria dos pequenos negócios | Validar com pilotos variados; reduzir esforço e conflitos repetidos. |
| P2 | Operações que exigem representação mais detalhada | Desenvolver quando a necessidade e a disposição de pagar forem observadas. |
| P3 | Complexidade de redes e grandes operações | Manter fora do foco inicial; não carregar o modo simples com esses campos. |

O novo [dimensionamento por horários](DIMENSIONAMENTO_HORARIOS.md) cobre estudos de 7 dias e 24h com demonstração de cobertura, reserva separada e diagnóstico da escala atual. A escala nominal segue protegida.

Detalhes de fórmulas e limites estão em [Modelos de planejamento](MODELOS_PLANEJAMENTO.md). Preço, aquisição, IA e experimentos comerciais estão em [Estratégia comercial](ESTRATEGIA_COMERCIAL.md). Esta matriz organiza decisões de evolução, sem repetir esses documentos.

## Matriz de situações e dores

| Situação real | Prioridade | Tratamento atual | Lacuna ou próximo passo | Dados necessários |
| --- | --- | --- | --- | --- |
| “Não sei por onde começar” | P1 | Cadastro em três etapas (equipe, horários, folgas), padrões editáveis, três níveis de interface, ações com nomes do dia a dia e edição direta na semana; ajuda local por regras. Desde a 2.4, guia rápido opcional (seis passos e dúvidas comuns) e primeiros passos após o cadastro. | Observar onde a pessoa trava e reduzir perguntas sem ocultar avisos. | Tempo, pedidos de ajuda e tarefas concluídas; sem capturar nomes para medir uso. |
| Equipe pequena e uma pessoa responsável pela escala | P1 | Semana, trocas, ausências, relatórios e backup local. | Simplificar a primeira semana e a rotina de revisão. | Dias abertos, pessoas, jornadas e mínimo operacional. |
| Loja, serviço ou alimentação abre sete dias | P0/P1 | Horário próprio para cada dia; domingo liberado em qualquer regime (2.3); folgas fixas, que giram ou com domingo revezado; regra de domingo livre (2, 3 ou 7 semanas) com sugestão de folgas, quadro do domingo na semana e domingos seguidos na análise; diagnóstico “precisa de +X pessoas”. Estudo por horários gera equipe-base e turnos anônimos verificados. | Mostrar a regra de domingo nas prévias de troca e chamada; vincular turnos individuais aos nomes, contratos e habilidades com revisão explícita. | Abertura por dia, cobertura, descanso de cada pessoa e regra de domingo da categoria. |
| “Quinta é o dia em que preciso ficar com meu filho” | P0/P1 | Preferência de folga separada de indisponibilidade; vigência e histórico da indisponibilidade. | Negociar prioridades e acompanhar concessões no tempo. | Dia e natureza do pedido; motivo íntimo não é necessário. |
| Dois funcionários pedem a mesma folga | P1 | Sugestões consultivas de troca entre duplas, com filtros de segurança. A Agenda mostra fins de semana livres por pessoa em 4–12 semanas. | Acompanhar também pedidos concedidos no tempo; não decidir sempre pelo total da semana. | Pedidos válidos, concessões anteriores e restrições acordadas. |
| Falta ou afastamento de última hora | P0/P1 | “Faltou alguém” remove a pessoa do serviço; o déficit fica visível; cobrir com hora extra ou chamar alguém de folga mostra antes → depois, horas e alertas de descanso. | Simulação explícita de contingências e cadastro de substitutos habilitados. | Datas, capacidade de substituição e mínimo que precisa permanecer. |
| Férias e duas faltas simultâneas | P0/P2 | Ausências e cobertura são representadas. | Avaliar cenários combinados; uma reserva percentual não garante resistência a todas as faltas. | Reserva treinada, períodos e tarefas que podem ser adiadas. |
| Não há gente suficiente, mesmo mudando folgas | P0 | Diagnóstico separa mínimo pela conta, plano conferido e reserva; distingue falta de gente de folgas mal distribuídas; compara contratar × hora extra com custo estimado. Desde a 2.4, sugere a menor mudança de folgas para os dias cheios do movimento informado, com vigência e confirmação. | Incluir alternativas de horário e atendimento na comparação; validar com pilotos se a estimativa ajuda a decidir. | Demanda, capacidade, mínimo e opções reais do gestor. |
| Dúvida sobre o dia mais movimentado | P1 | Comparação das médias observadas por dia da semana; empates e dados ausentes explícitos. Desde a 2.4, o gestor também pode contar o movimento em cinco perguntas (percepção, mantida separada dos registros e comparada a eles quando há dados suficientes). | Coletar períodos comparáveis e medir erro nas semanas seguintes. | Data e volume na mesma unidade, inclusive zeros reais. |
| Fila no almoço apesar de sobra de gente no dia | P0/P2 | Estimativa por volume diário e estudo separado de postos por períodos, com grade de 30min e pausas cobertas no plano anônimo. | Prever demanda por faixa com histórico de chegadas e duração das tarefas. | Chegadas, duração das tarefas, pausas e pessoas por faixa. |
| Lotérica em data de pagamento ou comércio em promoção | P1/P2 | Setor orienta perguntas; não inventa demanda por calendário. Desde a 2.4, o gestor marca épocas do mês e meses mais cheios ou calmos; a Clara usa essas épocas para mostrar semanas que pedem reforço, sugerir temporário no pico e meses para férias, sem prever volumes. | Marcar eventos e separar dias comparáveis antes de criar previsões sazonais. | Histórico local, evento, horário e eventual mudança de processo. |
| Restaurante com caixa, cozinha e entrega | P2 | Total diário fornece estudo inicial de pessoas equivalentes. | Cobertura por função e faixa; uma pessoa não ocupa dois postos simultâneos. | Competências, pedidos por horário e dependências entre tarefas. |
| Funcionário novo precisa de supervisão | P0/P2 | O modelo atual não representa habilitação ou dupla de supervisão. | Habilidades, validade de certificações e presença de supervisor como restrições explícitas. | Quem pode executar cada tarefa e quais exigem acompanhamento. |
| Fazenda de leite com tarefas todos os dias | P1/P2 | Folgas semanais e estudo de horas de postos podem apoiar a análise. | Janelas de ordenha, cuidado contínuo, competências e substituição por tarefa. | Janelas, duração, deslocamento e tarefas que não podem esperar. |
| Posto que precisa funcionar 24 horas | P0/P2 | Calculadora de capacidade contínua fornece um limite inferior de pessoas. | Gerador de múltiplos turnos com cobertura por intervalo; ainda não existe solver integrado. | Postos simultâneos, horários, pausas, passagem de turno e habilidades. |
| Turno noturno atravessa meia-noite | P0 | Horário por dia com saída no dia seguinte, ajuste pontual por pessoa e horas de relógio; alertas entre jornadas. | Turnos individuais e regras específicas de jornada/remuneração, se entrarem no escopo. | Entrada, saída, pausas e limites aplicáveis; não presumir uma regra por setor. |
| Muitas horas ou pouco descanso | P0 | Limites semanal e diário, hora extra por pessoa, descanso entre jornadas e dias consecutivos geram avisos; os planos de folga evitam mais de 6 dias seguidos quando possível. | Regras configuráveis por vigência e validação especializada; aviso não é certificação legal. | Contrato, regras aplicáveis e histórico que atravessa semanas. |
| Troca resolve hoje e prejudica a semana seguinte | P0 | Prévia e preservação de publicações; sugestões de preferência verificam também a semana seguinte. | Justiça em horizonte maior e explicação de compromissos entre alternativas. | Histórico de horas, finais de semana, preferências e mudanças. |
| Feriado ou evento muda funcionamento | P0/P1 | Decisão operacional de abrir, fechar ou usar horário especial é separada da data do feriado. | Coleta contextual da demanda e revisão das fontes quando necessária. | Localidade, decisão da unidade, horário e comparáveis históricos. |
| Cliente usa celular simples ou internet instável | P0/P1 | Aplicativo local e cache offline após carregamento; telas secundárias sob demanda. | Verificar aparelho real, atualização e retomada de formulário com rede ruim. | Modelo de aparelho, armazenamento e ações que falham; não exigir IA remota. |
| Troca de celular ou limpeza do navegador | P0/P1 | Exportação/importação e cópias locais de recuperação. | Backup remoto recuperável, conta e migração entre aparelhos antes de anunciar nuvem. | Teste de restauração e escolha clara de onde guardar a cópia. |
| Dois gestores editam ao mesmo tempo | P0/P2 | Proteção contra gravação desatualizada no armazenamento local. | Colaboração entre aparelhos, permissões, resolução de conflitos e autoria. | Papéis, operações concorrentes e histórico de versões. |
| Colaborador quer sugerir troca pelo próprio celular | P2 | Gestor registra e compartilha; não há portal individual integrado. | Solicitação, aceite, aprovação e atualização da escala com controle de acesso. | Identidade, consentimentos operacionais e responsabilidade pela decisão. |
| “Contrato alguém ou pago hora extra?” | P1 | Horas extras por pessoa, semana e mês; custo estimado com salário opcional, divisor e adicionais editáveis; salários fora do relatório da equipe. Desde a 2.4, as Sugestões simulam 52 semanas pelo movimento informado e comparam equipe atual, uma contratação e temporário no pico, com o ponto de equilíbrio (horas extras que custam um salário). | Encargos, DSR e convenções só com orientação especializada; medir se a comparação muda decisões reais. | Salários (opcionais), limites diário/semanal e adicionais aplicáveis. |
| Operação com várias lojas ou equipes maiores | P3 | Uma unidade e 2–30 pessoas por vigência. | Isolamento por unidade, deslocamentos e permissões; ampliar só com evidência de necessidade. | Unidades, vínculos, tempo de deslocamento e capacidade de suporte. |

## Regras que devem atravessar todas as evoluções

- Indisponibilidade vigente retira a pessoa de escalas recalculadas. Preferência suave pede uma solução melhor; não altera sozinha o serviço. Publicações antigas continuam protegidas até uma revisão explícita.
- A ferramenta nunca deve esconder falta de gente aumentando capacidade fictícia, escalando ausentes ou confundindo “não encontrei uma troca” com prova de impossibilidade geral.
- Respeitar limites e repouso deve aparecer antes de otimizar conveniência. No estado atual, vários avisos exigem decisão do gestor e não bloqueiam toda publicação; não apresentar isso como garantia automática.
- “Dia sem dado” é desconhecido. “Zero” é uma observação real. Tipo de negócio oferece contexto e perguntas, não uma distribuição estatística presumida.
- Preferências, motivos privados e configuração de planejamento ficam fora do relatório da equipe. O relatório pode indicar a indisponibilidade operacional, sem explicar vida familiar ou saúde.
- O modo simples continua mostrando conflitos importantes. Modos guiado e completo acrescentam detalhe; não condicionam direitos, avisos essenciais ou exportação à complexidade escolhida.
- Orientação local deve identificar que usa regras e cálculos. Uma futura IA generativa pode explicar propostas; o motor valida alterações e a pessoa confirma antes de aplicar.
- Dicas de liderança são dispensáveis, breves e oportunas. Celebrar antecedência, conversa e descanso; não incentivar mais tempo de tela ou competição entre colaboradores.
- Domingo é dia de trabalho como os outros quando a empresa abre: nunca travar o domingo por causa do regime. A regra de domingo livre avisa e sugere; não troca folgas salvas sem o gestor nem se apresenta como certificação trabalhista.
- A interface fala o que a tela é e o estado real primeiro (títulos diretos, números com frequência ou denominador), com a identidade “folhinha” de styles/identity.css: vermelho só para domingo e feriado, verde-pinho para ações, contraste AA. Sem slogans, rótulos gritados ou enfeites que não informam.
- A escala precisa continuar rápida depois de meses de uso, inclusive em celulares simples. Desde a 2.2, um ano de histórico com 30 pessoas faz parte dos testes (src/tests/heavyWorkspace.ts, O01–O03). Uma otimização só entra se provar o mesmo resultado (VALIDACAO.md, Otimização 2.2); velocidade não justifica esconder alertas nem pular validação.

## Sequência de entrega sugerida

| Etapa | Entrega prioritária | Evidência para prosseguir |
| --- | --- | --- |
| 1. Consolidar o local | Primeiro uso, preferências, vigências, revisão de mínimos, backup e linguagem clara. | Fluxos completos testados; gestores de setores diferentes conseguem revisar e compartilhar uma semana. |
| 2. Validar utilidade | Pilotos de comércio, alimentação, serviços e atividade rural compatíveis com o modelo atual. | Medições antes/depois, retorno semanal e problemas recorrentes documentados; ouvir também colaboradores. |
| 3. Criar continuidade paga | Conta e recuperação entre aparelhos, cobrança transparente e suporte sustentável. | Recuperação real, cancelamento e isolamento de clientes testados; benefício recorrente observado. |
| 4. Representar operação detalhada | Funções, intervalos de demanda, pausas e horários individuais. | Casos reais com cobertura por faixa e competência, sem dupla contagem de pessoas. |
| 5. Gerar turnos avançados | Otimização restrita, múltiplos turnos e análise de inviabilidade. | Restrições auditáveis, comparação com soluções conhecidas, desempenho em aparelho alvo e validação por operação. |

Estas etapas são dependências de produto, não promessa de datas. Para pequenos negócios com rotina simples, as etapas iniciais já devem entregar valor sem exigir todos os campos das seguintes.

## Critérios de lançamento e de promessa comercial

| Verificação | Critério proposto | O que a evidência permite afirmar |
| --- | --- | --- |
| Regras e integridade | Testes de regressão, datas de vigência, limites e referências válidas; indisponível não trabalha na escala recalculada. | O comportamento implementado passou pelos cenários verificados. |
| Publicação e revisão | Versão anterior permanece intacta; mudança relevante tem prévia e nova versão. | É possível conferir o que foi decidido e compartilhado. |
| Backup e atualização | Exportar, restaurar em ambiente limpo e atualizar sem perder os dados; falha não substitui uma base válida. | Recuperação funciona nos ambientes testados; cópia local não protege contra perda do aparelho. |
| Offline e desempenho | Abrir, editar e exportar após cache em celular de entrada e computador; verificar 30 pessoas e histórico limite. | Funciona offline e com fluidez nas condições medidas; documentar tempos e aparelho. |
| Compreensão | Pelo menos 8 de 10 participantes de um piloto diverso concluem a primeira escala sem intervenção direta e conseguem explicar um alerta. | Sinal inicial de usabilidade, ainda sem generalização estatística. |
| Demanda | Avaliação temporal sem usar o futuro no cálculo; comparação com uma referência simples e registro do erro. | Desempenho observado naquela amostra, sem porcentagem universal de precisão. |
| Equidade | Revisar preferências, finais de semana e carga em período suficiente; não reduzir tudo a uma nota única. | Há evidência das dimensões medidas, sem declarar justiça perfeita. |
| 24×7 e competências | Só anunciar geração completa após representar e testar turnos, pausas, qualificações e passagem de serviço. | Atualmente cabe anunciar sugestão de equipe com turnos anônimos verificados, sem prometer escala industrial nominal completa. |
| Privacidade e venda | Relatório sem dados privados; conta, cobrança e nuvem só constam da oferta quando existirem e forem testadas. | A oferta corresponde ao que é efetivamente entregue. |

O limiar de 8 em 10 é uma meta inicial de produto, não pesquisa populacional nem resultado já alcançado. Falhas P0 encontradas impedem ampliar a promessa afetada até serem corrigidas e verificadas.

## Registro mínimo de aprendizado

Para cada piloto, registrar setor, tamanho da equipe, dias/horários de operação, tarefa tentada, dificuldade, tempo aproximado, solução usada e retorno na semana seguinte. Preferir descrição do problema e contagens; evitar nomes e histórias privadas de colaboradores.

Revisar a matriz quando surgir uma falha recorrente, um novo segmento ou uma mudança material do modelo. Priorizar pela combinação de frequência, impacto sobre pessoas e operação, abrangência e custo de solução. Manter separados “foi implementado”, “foi testado” e “funcionou no uso real”.
