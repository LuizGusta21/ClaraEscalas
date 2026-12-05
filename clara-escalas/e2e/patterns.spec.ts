import { test, expect, type Page } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";

/** New account: name, people, regime and start Monday (step 2 stays open). */
async function setup(page: Page, regime: RegExp, count = 2) {
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Equipe flexível");
  await page
    .getByLabel("Quantidade de funcionários")
    .selectOption(String(count));
  for (let i = 1; i <= count; i++)
    await page
      .getByLabel(`Nome da pessoa ${i}`, { exact: true })
      .fill(`Pessoa ${i}`);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("radio", { name: regime }).check();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
}
const openSunday = (page: Page) =>
  page
    .getByRole("group", { name: "Horário · Domingo" })
    .getByRole("checkbox")
    .check();

// Two people, seven open days (Saturday 5h, other days 8h) and rotating rest.
// The distribution is deterministic, so the weekly hours are known in advance.
for (const [regime, hours] of [
  ["5×2", ["37h"]],
  ["4×3", ["29h", "32h"]],
  ["6×1", ["45h"]],
] as const) {
  test(`${regime}: domingo aberto, sete dias, relatório e persistência`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page, new RegExp(`${regime} ·`));
    await openSunday(page);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    // With everyone on the same minimum, rotating rest never lands on Sunday:
    // the Sunday-compliant rhythm comes suggested and selected.
    await expect(
      page.getByRole("radio", { name: /^Folga fixa \+ domingo revezado/ }),
    ).toBeChecked();
    await expect(page.getByRole("group", { name: "Domingos" })).toContainText(
      "Dentro da regra",
    );
    await page.getByRole("radio", { name: /^Folgas que giram/ }).check();
    await expect(page.getByRole("group", { name: "Domingos" })).toContainText(
      "Fora da regra",
    );
    await expect(
      page.getByRole("button", { name: /^Usar a sugestão: Folga fixa/ }),
    ).toBeVisible();
    await expect(page.locator(".setup-slot-list")).not.toContainText(
      "undefined",
    );
    await page.getByRole("button", { name: "Começar minha escala" }).click();
    await page.getByLabel("Ir para data").fill("2027-01-04");
    await expect(page.locator(".day-card")).toHaveCount(7);
    await expect(page.locator(".day-card:not(.closed)")).toHaveCount(7);
    for (const value of hours)
      await expect(page.locator(".team-hours")).toContainText(value);
    await expect(page.locator(".rhythm-line")).toContainText(
      "Folgas que giram toda semana",
    );
    await page.getByRole("button", { name: "Por pessoa", exact: true }).click();
    await expect(page.locator(".week-matrix thead")).toContainText("Dom");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.reload();
    await page.getByLabel("Ir para data").fill("2027-01-04");
    for (const value of hours)
      await expect(page.locator(".team-hours")).toContainText(value);
    await page.goto("/#relatorio");
    await expect(page.getByTestId("report-sheet")).toContainText("Domingo");
    await expect(page.getByTestId("report-sheet")).toContainText(regime);
    await expect(page.getByTestId("report-sheet")).toContainText(
      "Folgas que giram toda semana",
    );
    await expect(page.getByTestId("report-sheet")).not.toContainText(
      "undefined",
    );
    await page.goto("/#gestao");
    await expect(page.getByText("Cíclica semanal", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("4×3 com folgas fixas: troca folgas, publica e exporta os sete dias", async ({
  page,
}) => {
  await setup(page, /4×3 ·/, 7);
  await openSunday(page);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("radio", { name: /^Folgas fixas/ }).check();
  await expect(page.locator(".setup-slot-list")).toContainText("Seg · Ter · Qua");
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByTestId("day-6")).toContainText("4 em serviço");
  await expect(page.locator(".rhythm-line")).toContainText("Folgas fixas");
  await page.getByRole("button", { name: "Trocar folga", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Primeira pessoa", exact: true })
    .selectOption("F1");
  await page
    .getByRole("combobox", { name: "Trocar com", exact: true })
    .selectOption("F2");
  await page.getByRole("button", { name: "Ver impacto", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Seg · Ter · Qua");
  await expect(page.getByRole("dialog")).toContainText("Qui · Sex · Sáb");
  await page
    .getByLabel("Entendo e aceito que a equidade ficará pendente.")
    .check();
  await page
    .getByRole("button", { name: "Confirmar alteração", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#relatorio");
  await expect(page.getByTestId("report-sheet")).toContainText("Domingo");
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar imagem PNG", exact: true })
    .click();
  const file = await downloading;
  await file.saveAs("artifacts/relatorio-4x3.png");
  await page
    .getByRole("button", { name: "Marcar como publicada", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("report-sheet")).toContainText("4×3");
  await expect(page.getByTestId("report-sheet")).toContainText("Folgas fixas");
});

test("semana personalizada: 3 dias por pessoa em loja aberta seg, qua, sex e dom", async ({
  page,
}) => {
  await setup(page, /Semana personalizada/);
  await page
    .getByRole("button", { name: "Personalizar horário por dia da semana" })
    .click();
  for (const day of ["Terça-feira", "Quinta-feira", "Sábado"])
    await page
      .getByRole("group", { name: `Horário · ${day}` })
      .getByRole("checkbox")
      .uncheck();
  await openSunday(page);
  await page.getByLabel("Dias de trabalho por pessoa").selectOption("3");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("radio", { name: /^Folgas que giram/ }).check();
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".day-card:not(.closed)")).toHaveCount(4);
  await expect(page.getByTestId("day-6")).toContainText("2 em serviço");
  await expect(page.locator(".team-hours")).toContainText("24h");
  await page.goto("/#gestao");
  await expect(
    page.getByRole("region", { name: "Distribuição por colaborador" }),
  ).toContainText("Folgas domingo");
  await expect(
    page.getByRole("region", { name: "Distribuição por colaborador" }),
  ).toContainText("48h");
  await page.reload();
  await expect(page.getByText("Cíclica semanal", { exact: true })).toBeVisible();
});

test("migra cadastro existente para 4×3, abre o domingo à noite com vigência e mantém o histórico", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openConfiguredWorkspace(page);
  await page.goto("/#modelos");
  await expect(
    page.getByRole("button", { name: "Configurar 4×3", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/modelos-jornadas-claro.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Configurar 4×3", exact: true })
    .click();
  await page
    .getByLabel("Iniciar a nova jornada em (segunda-feira)")
    .fill("2027-01-04");
  await page
    .getByRole("button", { name: "Ver prévia da jornada", exact: true })
    .click();
  await expect(page.getByRole("dialog").locator(".week-matrix")).toContainText(
    "32h",
  );
  await page
    .getByRole("button", { name: "Confirmar jornada", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByTestId("day-6")).toContainText("Unidade fechada");
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Horários e regras" }).click();
  await openSunday(page);
  await page.getByLabel("Entrada · Domingo", { exact: true }).fill("22:00");
  await page.getByLabel("Saída · Domingo", { exact: true }).fill("06:00");
  await page
    .getByLabel("Aplicar regras a partir de (segunda-feira)", { exact: true })
    .fill("2027-01-11");
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("22:00 – 06:00 (+1 dia)");
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-11");
  await expect(page.getByTestId("day-6")).toContainText(
    "22:00 – 06:00 (+1 dia)",
  );
  await page.getByRole("button", { name: "Usar tema escuro" }).click();
  await page.goto("/#modelos");
  await expect(
    page.getByRole("button", { name: "Configurar 4×3", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/modelos-jornadas-escuro.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByTestId("day-6")).toContainText("Unidade fechada");
  expect(errors).toEqual([]);
});
