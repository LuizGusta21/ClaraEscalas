import { test, expect } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";

test("X01 · legado conserva o menu completo e níveis são reversíveis", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  const mainMenu = page.getByRole("navigation", {
    name: "Navegação principal",
    exact: true,
  });
  const reports = page.getByRole("navigation", {
    name: "Relatórios",
    exact: true,
  });
  await expect(
    mainMenu.getByRole("button", { name: "Agenda e ciclo", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Modo Completo", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Seu jeito de usar a Clara" });
  await dialog.getByRole("radio", { name: "Essencial", exact: true }).check();
  await page.screenshot({
    path: "artifacts/experience-desktop.png",
    fullPage: true,
  });
  await dialog
    .getByRole("button", { name: "Salvar preferências", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Modo Essencial", exact: true }),
  ).toBeVisible();
  await expect(
    mainMenu.getByRole("button", { name: "Agenda e ciclo", exact: true }),
  ).toHaveCount(0);
  await expect(
    reports.getByRole("button", { name: "Análise gerencial", exact: true }),
  ).toHaveCount(0);
  // Essential keeps the 60-second flow: week, team report and team settings.
  await expect(
    mainMenu.getByRole("button", { name: "Planejar equipe", exact: true }),
  ).toHaveCount(0);
  await expect(
    mainMenu.getByRole("button", { name: "Semana", exact: true }),
  ).toBeVisible();
  await expect(
    reports.getByRole("button", { name: "Relatório da equipe", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Mostrar todas as ferramentas", exact: true })
    .click();
  await expect(
    mainMenu.getByRole("button", { name: "Agenda e ciclo", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Modo Essencial", exact: true }),
  ).toBeVisible();
  await expect(
    mainMenu.getByRole("button", { name: "Agenda e ciclo", exact: true }),
  ).toHaveCount(0);
  await page.goto("/#ciclo");
  await expect(
    mainMenu.getByRole("button", { name: "Agenda e ciclo", exact: true }),
  ).toBeVisible();
  await expect(
    mainMenu.getByRole("button", { name: "Agenda e ciclo", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByRole("button", { name: "Modo Essencial", exact: true })
    .click();
  await dialog.getByRole("radio", { name: "Guiado", exact: true }).check();
  await dialog
    .getByRole("button", { name: "Salvar preferências", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Modo Guiado", exact: true }),
  ).toBeVisible();
  await expect(
    mainMenu.getByRole("button", { name: "Modelos de escala", exact: true }),
  ).toBeVisible();
  await expect(
    mainMenu.getByRole("button", { name: "Planejar equipe", exact: true }),
  ).toBeVisible();
  await expect(
    reports.getByRole("button", { name: "Análise gerencial", exact: true }),
  ).toHaveCount(0);
});

test("X02 · dicas podem ser desligadas, persistem e podem voltar", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  await expect(
    page.getByRole("complementary", { name: "Dica de gestão do dia" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Desativar dicas de gestão", exact: true })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Dica de gestão do dia" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Modo Completo", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Dica de gestão do dia" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Modo Completo", exact: true })
    .click();
  await page
    .getByRole("checkbox", {
      name: "Mostrar dicas curtas de liderança e organização",
    })
    .check();
  await expect(
    page.getByRole("checkbox", {
      name: "Mostrar dicas curtas de liderança e organização",
    }),
  ).toBeChecked();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar preferências", exact: true })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Dica de gestão do dia" }),
  ).toBeVisible();
});

test("X03 · novo cadastro começa essencial e escolha funciona no celular", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("radio", { name: "Essencial", exact: true }),
  ).toBeChecked();
  await page.getByRole("radio", { name: "Guiado", exact: true }).check();
  await page.screenshot({
    path: "artifacts/experience-onboarding-mobile.png",
    fullPage: true,
  });
  await page
    .getByLabel("Nome da unidade", { exact: true })
    .fill("Minha equipe");
  for (let i = 1; i <= 5; i++)
    await page
      .getByLabel(`Nome da pessoa ${i}`, { exact: true })
      .fill(`Pessoa ${i}`);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("button", { name: "Começar minha escala", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Modo Guiado", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Modo Guiado", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Seu jeito de usar a Clara" }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/experience-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
