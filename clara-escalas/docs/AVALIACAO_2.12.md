# CLARA 2.12: avaliação, nova jornada e sugestões por segmento

Data: 19/12/2026. Para o dono do produto e para quem continuar o desenvolvimento.

Uma IA fez esta revisão sozinha, sem revisor independente. As referências legais são informativas e não substituem contador, advogado ou sindicato. Este texto separa três coisas: **fato** (conferido em código, teste ou fonte), **sugestão** (o que recomendo) e **hipótese** (o que só um piloto pode confirmar).

## 1. Resumo

**A lei.** A Emenda Constitucional 141/2026 acabou com o 6×1 como regra geral.
- Desde 16/12/2026: até 42 h por semana, em 5 dias de trabalho e 2 de descanso.
- A partir de 16/12/2027: até 40 h por semana e 8 h por dia.
- O salário não pode ser reduzido.
- Seis dias de trabalho por semana só com acordo ou convenção coletiva.

**O que a CLARA 2.12 faz agora.** Tudo isto funciona nos três modos (Essencial, Guiado e Completo):

1. **Avisa na semana.** Um cartão diz quem passa do limite da lei e quem trabalha mais de 5 dias.
2. **Adapta em uma tela.** "Adaptar a escala" monta a proposta e mostra antes o que muda. Nada é gravado sem confirmação, e semanas já publicadas não mudam. A proposta:
   - passa a equipe para 5×2;
   - encurta o fim do dia só quando alguém ainda passa do limite (por exemplo, 9 h viram 8h24);
   - baixa o limite semanal para o da lei;
   - escolhe como começar as folgas novas para que ninguém trabalhe 7 dias seguidos na troca;
   - se ainda assim alguém passar de 6 dias seguidos, troca a folga dessa pessoa dentro da primeira semana. Ela continua com 5 dias de trabalho.
3. **Horário de cada pessoa.** Para cada pessoa dá para definir:
   - o turno (com opções de manhã, tarde e noite em postos, academias, saúde e indústria);
   - o horário do almoço;
   - a hora extra combinada ("Ana fica 1 h a mais de segunda a sexta"). Ela entra nas horas, na hora extra e nos custos.
4. **O dia hora a hora.** Um mapa de 15 em 15 minutos mostra quem trabalha, quem almoça e onde falta gente. Um toque escalona os almoços.
5. **As contas seguem a lei.**
   - O divisor do salário-hora fica em 210 com 42 h e em 200 com 40 h.
   - O conselho de cobertura só sugere 6 dias de trabalho com acordo coletivo.
   - Chamar alguém para um 6º dia pede confirmação.

**Prova.**
- Lint e TypeScript sem erros.
- 560 testes unitários aprovados (eram 518).
- 112 cenários de navegador aprovados no build de produção, sem falhas nem repetições (eram 109).
- O motor gera exatamente as mesmas semanas de antes para dados antigos, conferido por impressão digital em 9 bases.
- Os detalhes estão em [VALIDACAO.md](../VALIDACAO.md).

## 2. A lei, com fontes

| Regra | Situação | Fonte |
| --- | --- | --- |
| EC 141/2026 promulgada em 16/10/2026 (Senado aprovou em 14/10, por 75 a 1) | Fato | [Agência Brasil, 16/10/2026](https://agenciabrasil.ebc.com.br/politica/noticia/2026-10/congresso-promulga-emenda-do-fim-da-6x1-escala-5x2-comeca-em-60-dias) (lida) |
| 60 dias depois: 5×2 e 42 h por semana | Fato | Agência Brasil (lida) |
| Até 16/12/2027, as 2 h acima das 40 h são distribuídas na semana: com dias iguais, 8h24 em 5 dias | Fato | Agência Brasil (lida) |
| A partir de 16/12/2027: até 8 h por dia e 40 h por semana, em 5 dias | Fato | Agência Brasil (lida) |
| Sem redução de salário. 6×1 só com acordo ou convenção coletiva, com a folga compensada no mesmo mês | Fato registrado na rodada anterior | Agência Brasil; [Migalhas](https://www.migalhas.com.br/quentes/456956/camara-aprova-fim-da-escala-6x1-e-reduz-jornada-semanal-para-40-horas) (lida; trata do texto da Câmara, de 28/05/2026) |
| Um dos dois descansos preferencialmente no domingo | **Não confirmado** no texto final (consta só no texto da Câmara) | Migalhas |
| STF manteve uma regra de transição (prazo de 180 dias) | **Não verificado**: a página respondeu 403 | [STF](https://noticias.stf.jus.br/postsnoticias/stf-mantem-regra-de-transicao-para-implementacao-da-jornada-5x2/) |
| Regras para MEI e pequenas empresas por lei complementar | **Em aberto** | Citado em coberturas. A CLARA avisa que pode mudar |

Vistas só em resultados de busca, sem leitura completa: [Agência Brasil, 28/05/2026](https://agenciabrasil.ebc.com.br/politica/noticia/2026-05/camara-aprova-em-dois-turnos-pec-pelo-fim-da-escala-6x1), [ES Brasil](https://esbrasil.com.br/escala-6x1-congresso-promulga-fim/), [TNH1](https://www.tnh1.com.br/noticia/nid/congresso-promulga-emenda-do-fim-da-6x1-e-escala-5x2-comeca-em-60-dias/), [CSB](https://csb.org.br/noticias/congresso-promulga-emenda-acaba-escala-6x1), [IS Advogados](https://isadvogados.adv.br/artigos/escala-5x2-pequenas-empresas-e-trabalhadores.html) e [Simix](https://simix.com.br/2026/10/22/fim-escala-6x1-aprovado-senado/). O texto oficial da emenda não foi aberto.

Como a CLARA aplica a lei:
- **O limite de cada semana é o que vale no domingo dela.** A semana de 14/12/2026 já usa 42 h.
- **Hora extra planejada não conta como jornada normal.** Ela é paga à parte, com até 2 h por dia (CLT, art. 59).
- **Os limites do gestor não mudam sozinhos.** A CLARA propõe baixar o limite e só grava com confirmação.

## 3. O que a revisão da 2.11 encontrou

### Usabilidade

1. **O cadastro empurrava para algo que a lei não permite mais.** O atalho de horas era 44 h, e o 6×1 aparecia sem nenhum aviso. Depois de 16/12/2026, quem começasse do zero montaria uma escala fora da lei sem saber.
   - **Corrigido:** o atalho passa a ser o limite legal da semana de início, com uma nota quando o valor passa dele. O cartão do 6×1 avisa que ele exige acordo coletivo.
2. **O almoço não tinha horário.** A conta de pessoas presentes contava quem estava almoçando, então um dia em que todos almoçavam ao meio-dia parecia coberto.
   - **Corrigido:** almoço com horário por pessoa e mapa do dia hora a hora.
   - Almoços com horário são descontados na comparação com Planejar equipe.
   - O mapa avisa quando alguém tem intervalo sem horário.
3. **Não havia onde registrar a hora extra que já acontece toda semana.** Ela só existia como chamada avulsa e ficava invisível nas horas e nos custos.
   - **Corrigido:** hora extra combinada por pessoa, com dias, duração e lado (antes da entrada ou depois da saída).
4. **Turnos de posto e academia exigiam digitar o horário à mão.**
   - **Corrigido:** opções prontas por tipo de negócio e "Como (colega)", para copiar o horário de alguém.
5. **A tela de adaptação repetia a mesma ideia.** Exemplo: "6×1 · seis dias de trabalho · 6 dias de trabalho por pessoa".
   - **Corrigido:** o texto ficou mais curto, e a lista vira "toda a equipe" quando inclui todo mundo.

### Erros

1. **Virada de 6×1 para 5×2 com 7 a 10 dias seguidos de trabalho.** A exploração automática no navegador, com uma padaria fictícia em 6×1, encontrou o problema na versão inicial da 2.12. O rodízio novo começava sem olhar como cada pessoa terminava a semana anterior.
   - **Corrigido:** a CLARA escolhe o começo das folgas e, se ainda for preciso, troca uma folga dentro da primeira semana.
   - Há teste unitário com o caso exato (Ana folga na segunda, 11/01, e trabalha na quarta, 13/01).
   - Há teste de navegador que confere a base gravada.
2. **Chamar para trabalhar no dia de folga criava um 6º dia de trabalho sem aviso.**
   - **Corrigido:** isso agora pede confirmação quando não há acordo coletivo.
3. **O conselho de cobertura recomendava "mais dias de trabalho" (voltar ao 6×1) sem acordo coletivo.**
   - **Corrigido:** a opção só aparece com acordo.
   - A hora extra que cria uma semana de 6 dias fica fora da política e vem com cuidado explícito.
4. **Frases com data fixa errariam depois de 16/12/2027** (versão inicial da 2.12). Exemplo: "Desde 16/12/2026 a jornada é de até 40 h".
   - **Corrigido:** o texto agora cita a emenda, sem data fixa.

### Desempenho (base de teste com 30 pessoas e um ano de histórico)

Medido em 19/12/2026 no computador de desenvolvimento, com Vitest: 7 execuções de cada cálculo (5 da adaptação). Não foi medido em celular.

| Cálculo | Mediana | Quando roda |
| --- | --- | --- |
| Semana (motor) | 0,2 ms | A cada semana aberta; 0,25 ms registrado na 2.6 |
| Leitura da lei na semana | 0,1 ms | A cada semana aberta (cartão da nova jornada) |
| Seis semanas regulares | 1,4 ms | Dentro da adaptação |
| Adaptação completa à lei | 57 ms (de 54 a 63) | Ao abrir a tela de adaptação ou trocar a segunda-feira |
| Mapa do dia | 0,1 ms | Ao abrir "Ver o dia hora a hora" |
| Almoços escalonados da semana | 1,6 ms | Ao tocar "Sugerir almoços escalonados" |

A adaptação completa inclui a proposta, a virada e a leitura da cobertura. Nessa base, ela passou 30 pessoas de 6×1 para 5×2, moveu 7 folgas na virada e não deixou ninguém com 7 dias seguidos.

A busca do começo das folgas é feita por conta, sem montar semanas. Só a conferência final usa a escala real (duas semanas).

A semana em si não ficou mais lenta. O motor só passou a ler o horário de cada pessoa quando ele existe, e a prova de impressão digital confirma a mesma saída para dados antigos.

### Testes

- A 2.11 tinha 518 testes unitários e 109 cenários de navegador. Eles cobriam bem o motor, as publicações e a cobertura, mas nenhum conhecia a lei nova.
- A 2.12 acrescenta:
  - testes da lei e das datas;
  - testes do horário de cada pessoa no motor (inclusive semana publicada e configurações antigas);
  - testes do mapa do dia e dos almoços escalonados;
  - testes da adaptação (6×1 → 5×2, dias de 9 h, acordo coletivo, virada sem 7 dias seguidos, escolha do começo das folgas);
  - a prova de que o motor continua igual;
  - três cenários de navegador (L01 a L03) que conferem o que fica gravado, e não só o que aparece na tela.
- O que os testes **não** provam: que gestores reais entendem a tela sem ajuda, como a tela se comporta em celular físico ou no Safari, e se a lei terá regras novas para pequenas empresas.

## 4. Sugestões por segmento

Os padrões abaixo são **hipóteses qualitativas** de rotina, não estatística do setor. Para cada caso, o caminho na CLARA usa o que já existe.

| Segmento | Rotina típica | Como a nova lei pesa | O que fazer na CLARA |
| --- | --- | --- | --- |
| Padaria | Abre cedo, 7 dias, picos de manhã e no fim da tarde | O 6×1 era a regra; o dia passa de 11 h | Adaptar para 5×2. Dividir o dia em Abertura e Fechamento (opções prontas quando o dia tem 11 h ou mais). Para quem chega antes, usar hora extra combinada "antes da entrada". Escalonar almoços depois do pico da manhã. Nos dias calmos, ver no conselho de cobertura se dá para ficar com menos gente |
| Posto de gasolina | 24 h, 7 dias, turnos fixos | Três turnos com 5×2 exigem mais gente | Turnos prontos (Manhã 06–15, Tarde 13–22, Noite 22–07). Usar o conselho de cobertura para comparar folguista, contratação e hora extra. **A CLARA não calcula adicional noturno** |
| Fazenda e propriedade rural | Trato de animais todo dia, safra com pico | A Constituição (art. 7º) vale para trabalhadores urbanos e rurais. Confirme as regras rurais com o sindicato | Usar o 5×2 com rodízio. Na safra, usar a hora extra planejada para 4 semanas ou um temporário. Para ordenha duas vezes ao dia, usar duas pessoas (Abertura e Fechamento), porque **jornada partida não existe na CLARA** |
| Lotérica | Segunda a sábado, filas no começo do mês e no dia de pagamento | Sábado vira rodízio | Usar 5×2 com folgas que giram e escalonar almoços para nunca deixar o caixa vazio. No mapa do dia, conferir o horário de pico |
| Mercado e mercadinho | 7 dias, picos na sexta, no sábado e no começo do mês | Mais folgas no fim de semana | Escalonar almoços dos caixas. O repositor pode ter turno de abertura. Usar o mínimo por dia mais alto no fim de semana e ver o conselho de cobertura |
| Oficina | Segunda a sábado, sábado mais curto | Sábado vira rodízio ou fecha | Escolher entre fechar o sábado (a CLARA mostra se a equipe cobre o resto) e o rodízio. A hora extra combinada serve para quem sempre fica para terminar serviço |
| Academia | Das 5h30 às 23h, picos de manhã cedo e à noite | Dia muito longo para uma pessoa | Turnos prontos (Manhã, Tarde, Noite) e o mapa do dia para ver os picos. Instrutor em meio período entra com horário próprio |
| Farmácia | Dia longo, 7 dias | A presença do farmacêutico no horário de funcionamento é exigência sanitária. Confirme com o conselho regional | O mapa do dia mostra quem está em cada horário. **A CLARA não distingue função** (farmacêutico ou balconista); a regra é por número de pessoas |
| Restaurante e lanchonete | Picos no almoço e no jantar | Turnos longos passam de 8 h | Equipe almoça antes ou depois do serviço (almoço às 10h30 ou às 15h). **Turno partido não existe**: usar dois turnos ou horário próprio |
| Salão de beleza | Terça a sábado | 5×2 natural (domingo e segunda fechados) | Conferir se o cadastro já está em 5 dias e escalonar almoços no sábado |

**Sugestões transversais**, em ordem de custo para o negócio:
1. Reorganizar folgas e escalonar almoços (custo zero).
2. Fechar um período calmo (em Planejar equipe, nos modos Guiado e Completo, informe o horário menor e veja quantas pessoas ele pede).
3. Hora extra planejada (até 2 h por dia, com custo mostrado no mês).
4. Folguista ou meio período.
5. Contratar.

O conselho de cobertura ("Sua equipe dá conta?") compara reorganizar as folgas, ficar com menos gente nos dias calmos, hora extra, folguista e contratar, com o custo de cada saída para a sua equipe. Primeiro vem a saída recomendada; depois, as que cobrem todos os dias, da mais barata para a mais cara.

## 5. Roteiro de adaptação para o dono do negócio

1. Abra a semana. Se aparecer o cartão "Nova jornada", ele diz quem passa do limite.
2. Se a sua categoria tem acordo ou convenção que permite 6 dias, marque isso na tela de adaptação.
3. Toque em "Adaptar a escala", escolha a segunda-feira e leia o que muda. A proposta mostra, antes de gravar:
   - quantas pessoas ficam por dia;
   - qual dia aperta;
   - qual opção a CLARA sugere.
4. Em Equipe › Horário de cada pessoa, registre almoço, turno e hora extra combinada de quem tem.
5. Nos dias de pico, abra "Ver o dia hora a hora" e, se preciso, "Sugerir almoços escalonados".
6. Publique a semana e acompanhe 4 semanas. Se faltar gente, siga "Sua equipe dá conta?".

## 6. Como medir num piloto

**Hipótese a testar:** com a CLARA 2.12, um pequeno negócio em 6×1 chega a uma escala 5×2 dentro da EC 141 numa única sessão, sem semana com 7 dias seguidos e sem hora extra além da planejada.

Defina antes de começar a condição para seguir em frente (ficha F15, *A Startup Enxuta*). Exemplo: 6 de 8 negócios concluem sem ajuda e mantêm 4 semanas sem alerta legal. Medidas sugeridas:

| Medida | Como medir |
| --- | --- |
| Tempo até a primeira escala adaptada | Do toque em "Adaptar a escala" até "Pronto." |
| Semanas sem alerta legal | Semanas publicadas sem aviso de 7 dias seguidos, de limite ou de 6º dia |
| Hora extra planejada × feita | Planejada na CLARA × registrada no ponto |
| Dias abaixo do mínimo | Contagem na semana publicada |
| Desistência | Quem abriu a adaptação e fechou sem aplicar |
| Disposição a pagar | Pergunta separada. Uso não é o mesmo que disposição a pagar (limite da F15) |

Converse também com quem desistiu (ficha F04). Compare as alternativas pelo mesmo horizonte, explicitando ganhos e perdas (ficha F16): por exemplo, o custo de 4 semanas de hora extra contra o custo de 4 semanas de um folguista.

## 7. Limites conhecidos da 2.12

- **Faltam regras trabalhistas:** adicional noturno, hora noturna reduzida, jornada partida, 12×36 e funções (competências) não existem.
- **O mínimo de pessoas é por dia.** O mapa mostra a cobertura hora a hora, mas a escala não força um mínimo por faixa de horário.
- **A virada só é tratada por "Adaptar a escala".** Uma mudança de regra feita à mão em outro lugar ainda pode emendar mais de 6 dias. A escala mostra o alerta.
- **Troca de folga na virada:** só dentro da mesma semana e quando não cria outro alerta. Se não der, a tela pede uma folga avulsa.
- **Limites da hora extra combinada:** ela usa os limites do gestor; não há teto legal semanal automático. O teto por dia é de 2 h.
- **Lei e STF:** não há certificação de CLT ou CCT. A notícia do STF não foi verificada, e a lei complementar para pequenas empresas pode mudar regras.
