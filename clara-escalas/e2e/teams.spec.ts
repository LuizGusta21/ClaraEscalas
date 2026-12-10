import { test, expect, type Page } from "@playwright/test";

const next = (page: Page) =>
  page.getByRole("button", { name: "Continuar", exact: true });

async function signup(page: Page, company: string, names: string[]) {
  const name = page.getByLabel("Nome da unidade");
  await expect(name).toBeVisible();
  await name.fill(company);
  for (let i = 0; i < 5; i++)
    await page.getByLabel(`Nome da pessoa ${i + 1}`).fill(names[i]);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await next(page).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await next(page).click();
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await expect(page.getByText("Tudo pronto.")).toBeVisible();
}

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
    await signup(page, "Padaria · Turno A", [
      "Lia",
      "Rui",
      "Bia",
      "Teo",
      "Eva",
    ]);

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
      .getByRole("button", { name: /Adicionar outra equipe ou turno/ })
      .click();

    // The new team opens the same simple signup, with a way back.
    await expect(page.getByText("Nova equipe da mesma empresa")).toBeVisible();
    await expect(page.getByLabel("Nome da unidade")).toHaveValue(
      "Padaria · Turno A",
    );
    await signup(page, "Padaria · Turno B", [
      "Ana",
      "Davi",
      "Caio",
      "Lara",
      "Noé",
    ]);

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
    await page.goto("/#equipe");
    await expect(page.getByLabel("Nome · pessoa 1")).toHaveValue("Lia");
    await open();
    await page
      .getByRole("dialog", { name: "Suas equipes" })
      .getByRole("button", { name: /Padaria · Turno B/ })
      .click();
    await page.waitForLoadState();
    await page.goto("/#equipe");
    await expect(page.getByLabel("Nome · pessoa 1")).toHaveValue("Ana");
    expect(errors).toEqual([]);
  });

test("T02 · desistir de criar equipe volta para a anterior", async ({
  page,
}) => {
  await page.goto("/");
  await signup(page, "Loja Centro", ["Lia", "Rui", "Bia", "Teo", "Eva"]);
  await page
    .getByRole("button", { name: /Trocar ou adicionar equipe/ })
    .click();
  await page
    .getByRole("button", { name: /Adicionar outra equipe ou turno/ })
    .click();
  await expect(page.getByText("Nova equipe da mesma empresa")).toBeVisible();
  await page.getByRole("button", { name: /Voltar para Loja Centro/ }).click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana" }),
  ).toBeVisible();
});
