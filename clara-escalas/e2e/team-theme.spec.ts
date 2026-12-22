import { test, expect } from "@playwright/test";
import { openConfiguredWorkspace, readState, signup } from "./fixtures";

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
  await page.goto("/#escala");
  await page
    .getByRole("button", { name: /Quem trabalha e a regra de cada um/ })
    .click();
  await page.getByRole("button", { name: "Incluir pessoa" }).click();
  await page.getByLabel("Nome da pessoa 6", { exact: true }).fill("Fernanda");
  await page.getByRole("radio", { name: "Outra data" }).check();
  await page.getByLabel("Aplicar a partir de (segunda-feira)").fill("2027-01-04");
  await expect(
    page.getByRole("button", { name: "Salvar escala", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  await page.getByRole("button", { name: "Salvar escala", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar escala", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const afterAdd = await readState(page);
  expect(Object.keys(afterAdd.modelVersions.at(-1)!.startingPositions)).toHaveLength(6);
  expect(Object.keys(afterAdd.modelVersions[0].startingPositions)).toHaveLength(5);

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
  await signup(page, {
    company: "Unidade Compacta",
    segment: "Clínica, consultório ou laboratório",
    names: ["Joana", "Marcos"],
    atOnce: 1,
    startDate: "2027-01-04",
  });
  await page
    .getByRole("button", { name: "Trocar folga", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.goto("/#gestao");
  await expect(
    page.getByRole("heading", { name: "Análise gerencial" }),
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
  const thirty = Array.from({ length: 30 }, (_, i) => `Colaborador ${i + 1}`);
  await page.goto("/");
  await signup(page, {
    company: "Unidade Ampliada",
    segment: "Clínica, consultório ou laboratório",
    names: thirty,
    atOnce: 5,
    startDate: "2027-01-04",
  });
  const saved = await readState(page);
  expect(saved.employees).toHaveLength(30);
  await page.getByRole("button", { name: "Usar tema escuro" }).click();
  for (const route of ["ciclo", "escala", "gestao", "relatorio"]) {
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
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#gestao");
  await expect(
    page.getByRole("heading", { name: "Análise gerencial" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Usar tema claro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});
