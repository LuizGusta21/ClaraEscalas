import { test, expect } from "@playwright/test";
import { signup } from "./fixtures";

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
])
  test(`T01 · turnos A e B: criar, trocar, comparar (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await page.goto("/");
    await signup(page, {
      company: "Padaria · Turno A",
      segment: "Padaria ou confeitaria",
      atOnce: 2,
      names: ["Lia", "Rui", "Bia", "Teo", "Eva"],
      startDate: "2027-01-04",
    });

    // One team: no overview yet, and the way to add a shift is named plainly.
    await expect(
      page.getByRole("button", { name: "Visão geral das equipes" }),
    ).toHaveCount(0);
    const open = async () => {
      if (viewport.width < 800)
        await page.getByRole("button", { name: "Abrir menu" }).click();
      await page
        .getByRole("button", { name: /Trocar ou adicionar equipe/ })
        .click();
    };
    await open();
    const dialog = page.getByRole("dialog", { name: "Suas equipes" });
    await expect(dialog.getByText("Você está aqui")).toBeVisible();
    await dialog
      .getByRole("button", { name: /Criar outra equipe/ })
      .click();

    // The new team opens the same simple signup, with a way back.
    await expect(
      page.getByText("Mais uma equipe, com a própria escala"),
    ).toBeVisible();
    await expect(page.getByLabel("Nome da unidade")).toHaveValue(
      "Padaria · Turno A",
    );
    await signup(page, {
      company: "Padaria · Turno B",
      segment: "",
      atOnce: 2,
      names: ["Ana", "Davi", "Caio", "Lara", "Noé"],
      startDate: "2027-01-04",
    });

    // Both teams exist; the active one is named on the top bar.
    await expect(
      page.getByRole("button", { name: /Padaria · Turno B/ }).first(),
    ).toBeVisible();
    await open();
    const both = page.getByRole("dialog", { name: "Suas equipes" });
    await expect(both.getByText("Padaria · Turno A")).toBeVisible();
    await expect(both.getByText("Padaria · Turno B")).toBeVisible();
    await both
      .getByRole("button", { name: /Ver todas as equipes juntas/ })
      .click();
    await expect(
      page.getByRole("heading", { name: "Visão geral das equipes" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Padaria · Turno A" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Padaria · Turno B" }),
    ).toBeVisible();
    await expect(
      page.getByText(/Horário de cada equipe na semana/),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

    // Opening team A from the overview shows A's own people, not B's.
    await page
      .getByRole("button", { name: /Abrir esta equipe/ })
      .first()
      .click();
    await page.waitForLoadState();
    await page.goto("/#semana");
    await expect(page.locator(".main-content")).toContainText("Lia");
    await open();
    await page
      .getByRole("dialog", { name: "Suas equipes" })
      .getByRole("button", { name: /Padaria · Turno B/ })
      .click();
    await page.waitForLoadState();
    await page.goto("/#semana");
    await expect(page.locator(".main-content")).toContainText("Ana");
    expect(errors).toEqual([]);
  });

test("T02 · desistir de criar equipe volta para a anterior", async ({
  page,
}) => {
  await page.goto("/");
  await signup(page, {
    company: "Loja Centro",
    segment: "Loja ou varejo",
    atOnce: 2,
    names: ["Lia", "Rui", "Bia", "Teo", "Eva"],
    startDate: "2027-01-04",
  });
  await page
    .getByRole("button", { name: /Trocar ou adicionar equipe/ })
    .click();
  await page
    .getByRole("button", { name: /Criar outra equipe/ })
    .click();
  await expect(
    page.getByText("Mais uma equipe, com a própria escala"),
  ).toBeVisible();
  await page.getByRole("button", { name: /Voltar para Loja Centro/ }).click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana" }),
  ).toBeVisible();
});
