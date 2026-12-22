import { expect, test } from "@playwright/test";
import { readState, signup } from "./fixtures";

test("V215-01 · cadastro completo, Montar escala, Planejar equipe, PlanCapacity, Sugestões, Feriados, Gestão e outra equipe", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await signup(page, {
    company: "Padaria Pão Quente",
    segment: "Padaria ou confeitaria",
    atOnce: 2,
    names: ["Ana", "Bia", "Caio", "Davi", "Eva", "Leo"],
    startDate: "2027-01-04",
  });

  // Week screen: composed status & day chart with turns.
  await expect(page.locator(".wk-status")).toBeVisible();

  // New signups start in Essencial mode: show all tools to reach Planejar equipe & Feriados.
  const moreTools = page.getByRole("button", {
    name: "Mostrar todas as ferramentas",
  });
  if (await moreTools.isVisible()) await moreTools.click();

  // Planejar equipe: starts from saved schedule, shows PlanCapacity and "E se…?".
  const menu = page.getByRole("navigation", { name: "Navegação principal" });
  await menu.getByRole("button", { name: "Planejar equipe", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Sua equipe dá conta?" }),
  ).toBeVisible();
  await expect(page.locator(".pc-bars")).toBeVisible();
  await expect(
    page.getByText("Os horários vieram da sua escala.", { exact: false }),
  ).toBeVisible();

  // Movimento tab on composed schedule does NOT ask business type or weekdays again.
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
  await expect(
    page.getByText("Dias de funcionamento vêm da sua escala:", { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel("Qual é o seu tipo de negócio?")).toHaveCount(0);

  // Sugestões: composed schedule uses 4-step movement questionnaire (no repeated week/people).
  await menu.getByRole("button", { name: "Sugestões", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Sugestões", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Refazer as perguntas/ }).click();
  const qDialog = page.getByRole("dialog", { name: "Como é o seu movimento?" });
  await expect(qDialog).toContainText("Pergunta 1 de 4");
  await qDialog.getByRole("button", { name: "Fechar" }).click();

  // Feriados: standing policy card + inline Abre/Fecha toggle + "Valer todo ano".
  await menu.getByRole("button", { name: "Feriados", exact: true }).click();
  const policyCard = page.getByRole("region", {
    name: "Regra geral dos feriados",
  });
  await expect(policyCard).toBeVisible();
  await policyCard
    .getByRole("group", { name: "Nos feriados oficiais" })
    .getByRole("button", { name: "Abrimos" })
    .click();
  const savedAfterPolicy = await readState(page);
  expect(savedAfterPolicy.settings.holidayPolicy?.mode).toBe("open");

  // Análise gerencial: clean regime label (never raw 5X2) and readable verdict small text.
  await page.goto("/#gestao");
  await expect(
    page.getByRole("heading", { name: "Análise gerencial" }),
  ).toBeVisible();
  await expect(page.locator(".management-document")).not.toContainText("5X2 ·");
  await expect(page.locator(".management-document")).not.toContainText(
    "Horários e regras",
  );

  // Criar outra equipe: "O que você precisa?" cards and second team starts from first team's hours/holidays.
  await page.getByRole("button", { name: /Trocar ou adicionar equipe/ }).click();
  const teamDialog = page.getByRole("dialog", { name: "Suas equipes" });
  await expect(
    teamDialog.getByRole("region", { name: "O que você precisa?" }),
  ).toBeVisible();
  await expect(teamDialog.getByText("Outra loja ou unidade")).toBeVisible();
  await expect(teamDialog.getByText("Setor com escala própria")).toBeVisible();
  await teamDialog.getByRole("button", { name: /Outra loja ou unidade/ }).click();
  await expect(page.getByText("Mais uma equipe, com a própria escala")).toBeVisible();
  await page.getByRole("button", { name: "Loja 2", exact: true }).click();
  await expect(page.getByLabel("Nome da unidade")).toHaveValue(
    "Padaria Pão Quente · Loja 2",
  );
  await page.getByRole("button", { name: /Voltar para Padaria Pão Quente/ }).click();
  await expect(
    page.getByRole("heading", { name: "Análise gerencial" }),
  ).toBeVisible();

  expect(errors).toEqual([]);
});
