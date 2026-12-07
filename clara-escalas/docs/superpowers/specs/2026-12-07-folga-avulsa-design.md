# Folga avulsa — desenho (07/12/2026)

Pedido: “permitir folga avulsa, indicando cobertura e eventual compensação”. O usuário
delegou as decisões ("sem me perguntar").

## Comportamento
Na semana, ao tocar em quem **trabalha** num dia: **Dar folga neste dia**.

- Opcional: **quem cobre** (alguém de folga naquele dia).
- Opcional: **compensar** em um dia de folga da própria pessoa, **na mesma semana**.
- Prévia antes de confirmar: quantas pessoas ficam em cada dia, horas e hora extra de
  cada um, alertas de descanso. Abaixo do mínimo exige justificativa.
- Um registro só: desfazer reverte folga, cobertura e compensação juntas.
- Semana publicada exige revisão. Falta, férias e dia fechado não recebem folga avulsa.

## Dados
Evento `dayoff { date, employeeId, coverId?, compensateDate? }`. No dia calculado,
`dayOff?: string[]` (só quando há), com a pessoa também em `off`. Semanas antigas não mudam.

## Painel
Sem compensação as horas caem e o motivo aparece como “folga avulsa”. O máximo não diminui.

## Decisões
- Compensação só na mesma semana: mantém a carga semanal e evita banco de horas, que o
  CLARA não controla.
- Uma pessoa cobrindo por vez; mais de uma usa “Chamar alguém de folga”.

## Tarefas
1. Testes de domínio. 2. Evento, motor, esquema, desfazer. 3. Tela. 4. Teste de navegador.
5. Documentos, revisão.
