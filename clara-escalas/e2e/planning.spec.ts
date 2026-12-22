import { test, expect, type Page } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";

async function openPlanning(page: Page) {
  await openConfiguredWorkspace(page);
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await page
    .getByRole("button", { name: "Planejar equipe", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Planejar equipe",
    }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
}
async function savePlanning(page: Page) {
  await page
    .getByRole("button", { name: "Revisar e salvar", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Confira antes de salvar" });
  await dialog
    .getByRole("button", { name: "Confirmar planejamento", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
}

test("P06 · rascunho protegido no menu, no histórico e ao recarregar", async ({
  page,
}) => {
  await openPlanning(page);
  await page
    .getByText("Colar vários dias de uma planilha", { exact: true })
    .click();
  const input = page.getByRole("textbox", {
    name: "Registros de movimento",
    exact: true,
  });
  await input.fill("16/11/2026;120");
  await expect(
    page.getByText("Alterações não salvas", { exact: true }),
  ).toBeVisible();
  const menu = page.getByRole("navigation", {
    name: "Navegação principal",
    exact: true,
  });
  await menu.getByRole("button", { name: "Semana", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Seu planejamento ainda não foi salvo",
  });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Continuar editando", exact: true })
    .click();
  await expect(input).toHaveValue("16/11/2026;120");
  await page.evaluate(() => {
    location.hash = "equipe";
  });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/#planejamento$/);
  await dialog
    .getByRole("button", { name: "Continuar editando", exact: true })
    .click();
  await page.goBack();
  // The restored hash may revisit the same planning route; another history step
  // reaches the previous week route and must still preserve the draft.
  if ((await dialog.count()) === 0) await page.goBack();
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Continuar editando", exact: true })
    .click();
  const unloading = page.waitForEvent("dialog");
  await page.evaluate(() => {
    window.setTimeout(() => window.location.reload(), 0);
  });
  const browserDialog = await unloading;
  expect(browserDialog.type()).toBe("beforeunload");
  await browserDialog.dismiss();
  await expect(input).toHaveValue("16/11/2026;120");
  await menu.getByRole("button", { name: "Semana", exact: true }).click();
  await dialog
    .getByRole("button", { name: "Descartar e sair", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await menu
    .getByRole("button", { name: "Planejar equipe", exact: true })
    .click();
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
  await page
    .getByText("Colar vários dias de uma planilha", { exact: true })
    .click();
  await expect(input).toHaveValue("");
});
test("P01 · movimento real, duplicação recusada e mínimos aplicados após prévia", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openPlanning(page);
  await expect(
    page.getByText("Ainda não sabemos qual dia tem mais movimento.", {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByText("Colar vários dias de uma planilha", { exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Registros de movimento", exact: true })
    .fill("16/11/2026;120\n17/11/2026;200\n23/11/2026;180");
  await page
    .getByRole("button", { name: "Adicionar registros", exact: true })
    .click();
  await expect(
    page.getByText("Maior média entre os dias informados: Terça-feira.", {
      exact: true,
    }),
  ).toBeVisible();
  const table = page.getByRole("table", {
    name: "Estimativa diária de pessoas por volume de trabalho",
  });
  await expect(
    table.getByRole("row").filter({
      has: page.getByRole("rowheader", { name: "Seg", exact: true }),
    }),
  ).toContainText("150");
  await page
    .getByRole("textbox", { name: "Registros de movimento", exact: true })
    .fill("16/11/2026;999");
  await page
    .getByRole("button", { name: "Adicionar registros", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("já tem um registro");
  await page
    .getByRole("textbox", { name: "Registros de movimento", exact: true })
    .fill("");
  await savePlanning(page);
  await page.reload();
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Ver 3 registros", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Revisar mínimos para a escala", exact: true })
    .click();
  await page
    .getByLabel("Início dos novos mínimos", { exact: true })
    .fill("2027-01-04");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Ver impacto", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Revisar os novos mínimos" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirmar planejamento", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(
    page.getByRole("button", { name: /Segunda-feira.*de 3 pessoas/ }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("P02 · preferência sugere troca com prévia, sem alteração automática", async ({
  page,
}) => {
  await openPlanning(page);
  await page.getByRole("tab", { name: "3. Pessoas", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Ana prefere folgar: Quinta-feira",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Buscar trocas possíveis", exact: true }),
  ).toBeDisabled();
  await savePlanning(page);
  await page.getByRole("tab", { name: "3. Pessoas", exact: true }).click();
  await page
    .getByRole("button", { name: "Buscar trocas possíveis", exact: true })
    .click();
  await expect(page.getByText("Ana ↔ Carla", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Conferir troca", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Primeira pessoa")).toHaveValue("F1");
  await expect(dialog.getByLabel("Trocar com")).toHaveValue("F3");
  await dialog
    .getByRole("button", { name: "Ver impacto", exact: true })
    .click();
  await expect(
    dialog.getByText("Mudanças agora", { exact: false }),
  ).toBeVisible();
  const pending = dialog.getByLabel(
    "Entendo e aceito que a equidade ficará pendente.",
  );
  if (await pending.isVisible()) await pending.check();
  await dialog
    .getByRole("button", { name: "Confirmar alteração", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("1 de 1", { exact: true })).toBeVisible();
});

test("P03 · limite de disponibilidade preserva passado e mostra déficit futuro", async ({
  page,
}) => {
  await openPlanning(page);
  await page.getByRole("tab", { name: "3. Pessoas", exact: true }).click();
  const ana = page
    .locator(".planning-person")
    .filter({ has: page.getByRole("heading", { name: "Ana", exact: true }) });
  await ana
    .getByText("Tem algum dia em que não pode trabalhar?", { exact: true })
    .click();
  await ana
    .getByRole("button", {
      name: "Ana não pode trabalhar: Segunda-feira",
      exact: true,
    })
    .click();
  await page
    .getByLabel("Aplicar mudanças de disponibilidade a partir de", {
      exact: true,
    })
    .fill("2026-11-23");
  await page
    .getByRole("button", { name: "Revisar e salvar", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("dias abaixo do mínimo");
  await page
    .getByRole("button", { name: "Confirmar planejamento", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(
    page.getByTestId("day-0").locator(".day-people .person-list").first(),
  ).toContainText("Ana");
  await page.getByLabel("Ir para data").fill("2026-11-23");
  await expect(
    page.getByTestId("day-0").locator(".day-people .person-list").first(),
  ).not.toContainText("Ana");
  await expect(page.getByTestId("day-0")).toContainText("Ana");
});

test("P04 · ajuda local e todas as etapas cabem no celular", async ({
  page,
}) => {
  await openPlanning(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Usar tema escuro", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Como abrir nos sete dias?", exact: true })
    .click();
  await expect(page.locator(".planning-answer")).toContainText(
    "não significa cada pessoa trabalhar sete dias",
  );
  for (const tab of ["1. Horários e equipe", "2. Movimento", "3. Pessoas"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

test("P05 · planejamento abre pela primeira vez offline e persiste registros", async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.CLARA_E2E_PREVIEW,
    "O cache offline exige o build de produção.",
  );
  await openConfiguredWorkspace(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))))
    await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page
    .getByRole("button", { name: "Planejar equipe", exact: true })
    .click();
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
  await page
    .getByLabel("Data do movimento", { exact: true })
    .fill("2026-11-16");
  await page
    .getByLabel("Quantidade de atendimentos ou tarefas", { exact: true })
    .fill("80");
  await page
    .getByRole("button", { name: "Adicionar dia", exact: true })
    .click();
  await savePlanning(page);
  await page.reload();
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Ver 1 registros", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Maior média entre os dias informados: Segunda-feira.", {
      exact: true,
    }),
  ).toBeVisible();
});
