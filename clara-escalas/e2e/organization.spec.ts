import { test, expect, type Page } from "@playwright/test";
import { openConfiguredWorkspace, readState } from "./fixtures";

/**
 * CLARA 2.14 — organização por tarefa: the menu follows what the manager
 * does, each setting has one home, and a setting opened from an analysis
 * offers the way back.
 */
const menu = (page: Page) =>
  page.getByRole("navigation", { name: "Navegação principal", exact: true });
const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test.beforeEach(async ({ page }) => {
  await openConfiguredWorkspace(page);
});

test("O01 · menu por tarefa e a regra num lugar só", async ({ page }) => {
  const group = (name: string) =>
    menu(page).getByRole("group", { name, exact: true });
  await expect(group("Escala").getByRole("button")).toHaveText([
    "Semana",
    "Agenda e ciclo",
    "Ajustes e histórico",
    "Relatório da equipe",
  ]);
  await expect(group("Análise").getByRole("button")).toHaveText([
    "Sugestões",
    "Planejar equipe",
    "Análise gerencial",
  ]);
  await expect(group("Configurar").getByRole("button")).toHaveText([
    "Montar escala",
    "Equipe e preferências",
    "Feriados",
  ]);
  await expect(
    menu(page).getByRole("button", { name: "Modelos de escala" }),
  ).toHaveCount(0);
  // The old address opens Montar escala, the single home of hours, need and rests.
  await page.goto("/#modelos");
  await expect(page).toHaveURL(/#escala$/);
  await expect(
    page.getByRole("heading", { name: "Montar escala" }),
  ).toBeVisible();
});

test("O02 · do planejamento ao salário e de volta com um toque", async ({
  page,
}) => {
  await page.goto("/#planejamento");
  await page
    .getByRole("button", {
      name: "Informar salário para estimar custo das horas extras",
    })
    .first()
    .click();
  await expect(
    page.getByRole("tab", { name: "Custos e horas extras" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".return-bar")).toContainText(
    "Voltar para o planejamento",
  );
  await page.screenshot({ path: "artifacts/v214-caminho-de-volta.png" });
  await page
    .getByLabel("Salário-base padrão da equipe (R$ por mês)")
    .fill("1800");
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  // Right after saving, the confirmation offers the way back too.
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Preferências salvas");
  await toast
    .getByRole("button", { name: "Voltar para o planejamento" })
    .click();
  await expect(page.locator("main h1")).toHaveText("Planejar equipe");
  expect((await readState(page)).settings.costs?.defaultMonthlySalary).toBe(
    1800,
  );
  // Opened from the menu, there is nothing to go back to, and the page
  // starts on its first tab: the tab the salary link chose does not stick.
  await menu(page)
    .getByRole("button", { name: "Equipe e preferências", exact: true })
    .click();
  await expect(page.locator("main h1")).toHaveText("Equipe e preferências");
  await expect(page.locator(".return-bar")).toHaveCount(0);
  await expect(
    page.getByRole("tab", { name: "Equipe e unidade" }),
  ).toHaveAttribute("aria-selected", "true");
  // The same after an old address: leaving the page forgets its tab.
  await page.goto("/#modelos");
  await expect(page).toHaveURL(/#escala$/);
  await page.goto("/#semana");
  await page.goto("/#equipe");
  await expect(
    page.getByRole("tab", { name: "Equipe e unidade" }),
  ).toHaveAttribute("aria-selected", "true");
});

test("O03 · mensagem e nomes ficam junto do relatório da equipe", async ({
  page,
}) => {
  await page.goto("/#relatorio");
  const editor = page.locator(".report-note");
  await editor
    .locator("summary", { hasText: "Mensagem e nomes no relatório" })
    .click();
  await editor.getByLabel("Nomes").selectOption("first");
  await editor
    .getByLabel("Mensagem para a equipe")
    .fill("Reunião rápida na sexta, às 8h.");
  await editor
    .getByRole("button", { name: "Salvar mensagem e nomes", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText(
    "Mensagem e nomes do relatório salvos.",
  );
  await expect(page.getByTestId("report-sheet")).toContainText(
    "Reunião rápida na sexta, às 8h.",
  );
  const saved = await readState(page);
  expect(saved.settings.publicNote).toBe("Reunião rápida na sexta, às 8h.");
  expect(saved.settings.nameStyle).toBe("first");
  // Equipe e preferências no longer repeats these fields.
  await page.goto("/#equipe");
  await expect(page.getByLabel("Mensagem pública no relatório")).toHaveCount(0);
  await expect(page.getByLabel("Nomes no relatório")).toHaveCount(0);
});

test("O04 · regra, volta e mensagem cabem no celular de 360 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#modelos");
  expect(await noSideScroll(page)).toBe(true);
  await page.goto("/#planejamento");
  await page
    .getByRole("button", {
      name: "Informar salário para estimar custo das horas extras",
    })
    .first()
    .click();
  await expect(page.locator(".return-bar")).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: "artifacts/v214-volta-celular.png" });
  await page.goto("/#relatorio");
  await page
    .locator("summary", { hasText: "Mensagem e nomes no relatório" })
    .click();
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({
    path: "artifacts/v214-mensagem-celular.png",
    fullPage: true,
  });
});
