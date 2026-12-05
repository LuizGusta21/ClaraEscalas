import { test, expect } from "@playwright/test";

test("cadastro noturno com limites individuais, relatório e ajustes persistem no celular", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Usar tema escuro" }).click();
  await page.getByLabel("Nome da unidade").fill("Operação Noturna");
  await page.getByLabel("Quantidade de funcionários").selectOption("2");
  await page.getByLabel("Nome da pessoa 1", { exact: true }).fill("Ana");
  await page.getByLabel("Nome da pessoa 2", { exact: true }).fill("Bruno");
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  for (const day of ["Segunda a sexta", "Sábado"]) {
    await page.getByLabel(`Entrada · ${day}`, { exact: true }).fill("22:00");
    await page.getByLabel(`Saída · ${day}`, { exact: true }).fill("06:00");
    await page
      .getByLabel(`Intervalo (min) · ${day}`, { exact: true })
      .fill("60");
  }
  await expect(
    page.getByText(
      "Saída no dia seguinte · o turno pertence à data de entrada.",
    ),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "40 h", exact: true }).click();
  await page
    .getByText("Alguém tem um limite diferente?", { exact: true })
    .click();
  await page.getByLabel("Limite semanal · Ana", { exact: true }).fill("30");
  await page.screenshot({
    path: "artifacts/cadastro-jornada-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(
    page.getByText("Algumas semanas ultrapassam o máximo informado."),
  ).toBeVisible();
  await expect(
    page.getByText("Ana: até 35h por semana · limite 30h"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByText(/Excesso de 5h/).first()).toBeVisible();
  await page.goto("/#gestao");
  await page
    .getByRole("button", { name: "Ciclo · 2 semanas", exact: true })
    .click();
  const excesses = page.getByRole("region", {
    name: "Excessos de horas semanais",
  });
  await expect(excesses.getByRole("row")).toHaveCount(3);
  await expect(excesses).toContainText("Ana");
  await expect(excesses).not.toContainText("Bruno");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await excesses.screenshot({ path: "artifacts/limites-relatorio.png" });
  await page.goto("/#relatorio");
  await expect(page.locator(".report-sheet")).toContainText("06:00 (+1 dia)");
  await page.goto("/#equipe");
  await page.getByLabel("Máximo de horas por semana").fill("35");
  await page.getByText(/Alguém tem um limite diferente/).click();
  await page.getByLabel("Limite semanal · Ana", { exact: true }).fill("");
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Máximo de horas por semana")).toHaveValue("35");
  await page.getByRole("tab", { name: "Horários e regras" }).click();
  await page
    .getByLabel("Entrada · Segunda a sexta", { exact: true })
    .fill("21:00");
  await page
    .getByLabel("Saída · Segunda a sexta", { exact: true })
    .fill("05:00");
  await page
    .getByLabel("Aplicar regras a partir de (segunda-feira)", { exact: true })
    .fill("2027-02-01");
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "21:00 – 05:00 (+1 dia)",
  );
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-02-01");
  await expect(
    page.getByText("21:00 – 05:00 (+1 dia)", { exact: false }).first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
