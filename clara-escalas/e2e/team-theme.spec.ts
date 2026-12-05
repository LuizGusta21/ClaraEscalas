import { test, expect } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";

test("equipe editável preserva semana anterior e temas persistem no celular", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openConfiguredWorkspace(page);
  await page
    .getByRole("button", { name: "Usar tema escuro", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .getByRole("button", { name: "Preferências do gestor", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Adicionar funcionário", exact: true })
    .click();
  await page.getByLabel("Nome · pessoa 6", { exact: true }).fill("Fernanda");
  await page.getByLabel("Aplicar nova equipe a partir de").fill("2027-01-04");
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("6 pessoas");
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({
    path: "artifacts/equipe-tema-escuro.png",
    fullPage: true,
  });
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(
    page.getByText("Rodízio de 6 semanas", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Preferências do gestor", exact: true })
    .click();
  for (const index of [6, 5, 4])
    await page
      .getByRole("button", { name: `Remover pessoa ${index}`, exact: true })
      .click();
  await page.getByLabel("Aplicar nova equipe a partir de").fill("2027-02-01");
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(
    page.getByText("Rodízio de 6 semanas", { exact: false }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2027-02-01");
  await expect(
    page.getByText("Rodízio de 3 semanas", { exact: false }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Usar tema claro", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/tema-escuro-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Usar tema claro", exact: true })
    .click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});

test("cadastro com duas pessoas, tema e ciclo ajustado", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Usar tema escuro", exact: true })
    .click();
  await page.getByLabel("Quantidade de funcionários").selectOption("2");
  await expect(
    page.getByRole("textbox", { name: /^Nome da pessoa/ }),
  ).toHaveCount(2);
  await page.getByLabel("Nome da unidade").fill("Unidade Compacta");
  await page.getByLabel("Nome da pessoa 1").fill("Joana");
  await page.getByLabel("Nome da pessoa 2").fill("Marcos");
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.screenshot({
    path: "artifacts/cadastro-tema-escuro.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("button", { name: "Ver como ficam as 2 semanas" })
    .click();
  await expect(page.getByRole("table")).toContainText("Marcos");
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Trocar folga", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.goto("/#gestao");
  await expect(
    page.getByRole("button", { name: "Ciclo · 2 semanas", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("equipe de 30 pessoas mantém agenda, relatório e cadastro responsivos nos dois temas", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByLabel("Quantidade de funcionários").selectOption("30");
  await page.getByLabel("Nome da unidade").fill("Unidade Ampliada");
  for (let index = 1; index <= 30; index++)
    await page
      .getByRole("textbox", { name: `Nome da pessoa ${index}`, exact: true })
      .fill(`Colaborador ${index}`);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByRole("combobox")).toHaveCount(30);
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await expect(
    page.getByText("Rodízio de 30 semanas", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Usar tema escuro" }).click();
  for (const route of ["ciclo", "modelos", "gestao", "relatorio"]) {
    await page.goto(`/#${route}`);
    await expect(page.locator("main h1")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await expect(page.locator(".report-sheet")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.goto("/#equipe");
  await expect(
    page.getByRole("button", { name: "Adicionar funcionário" }),
  ).toBeDisabled();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#gestao");
  await expect(
    page.getByRole("button", { name: "Ciclo · 30 semanas", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "artifacts/analise-tema-escuro.png" });
  await page.getByRole("button", { name: "Usar tema claro" }).click();
  await expect(
    page.getByRole("button", { name: "Usar tema escuro" }),
  ).toHaveCSS("background-color", "rgb(255, 254, 250)");
  await page.screenshot({ path: "artifacts/analise-tema-claro.png" });
  expect(errors).toEqual([]);
});
