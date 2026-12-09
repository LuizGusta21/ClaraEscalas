import { test, expect, type Page } from "@playwright/test";

// This file needs a browser that has never seen the welcome menu.
test.use({ storageState: { cookies: [], origins: [] } });

const names = ["Lívia", "Rafael", "Marta", "Pedro", "Sofia"];

async function fillStepOne(page: Page) {
  await page.getByLabel("Nome da unidade").fill("Padaria do Bairro");
  for (let i = 0; i < 5; i++)
    await page.getByLabel(`Nome da pessoa ${i + 1}`).fill(names[i]);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
}
/** Plain, readable text: nothing in the form is below 13px. */
async function noTinyText(page: Page) {
  const tiny = await page.evaluate(() =>
    [...document.querySelectorAll(".setup-content *")]
      .filter(
        (element) =>
          [...element.childNodes].some(
            (node) => node.nodeType === 3 && node.textContent!.trim(),
          ) &&
          parseFloat(getComputedStyle(element).fontSize) < 13 &&
          getComputedStyle(element).display !== "none",
      )
      .map((element) => element.textContent!.trim().slice(0, 40)),
  );
  expect(tiny).toEqual([]);
}
const next = (page: Page) =>
  page.getByRole("button", { name: "Continuar", exact: true });

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
])
  test(`G01 · cadastro guiado e menu de boas-vindas (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await page.goto("/");
    // A newcomer sees where they are and how long it takes.
    await expect(
      page.getByText(/Passo 1 de 3 · cerca de 1 minuto/),
    ).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    // The first questions come before the optional ones.
    const order = await page.evaluate(() => {
      const top = (text: string) =>
        [...document.querySelectorAll("label, legend, h2")]
          .find((element) => element.textContent?.includes(text))
          ?.getBoundingClientRect().top ?? -1;
      return [
        top("Nome da unidade"),
        top("Quem faz parte da equipe?"),
        top("Ajustes opcionais"),
      ];
    });
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
    // "Continuar" is reachable without hunting for it.
    const button = next(page);
    await expect(button).toBeInViewport();
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await noTinyText(page);
    await fillStepOne(page);
    await button.click();
    await expect(page.getByText(/Passo 2 de 3/)).toBeVisible();
    await expect(page.getByText(/Mais comum/)).toBeVisible();
    await expect(page.getByText(/Na dúvida, escolha “5×2”/)).toBeVisible();
    await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
    await noTinyText(page);
    await button.click();
    await expect(page.getByText(/Passo 3 de 3/)).toBeVisible();
    await noTinyText(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Começar minha escala" }).click();

    // The welcome menu appears once, with a way to every first destination.
    const menu = page.getByRole("dialog", { name: "Sua escala está pronta" });
    await expect(menu).toBeVisible();
    for (const label of [
      "Ver a minha semana",
      "Conferir equipe e horários",
      "Mandar a escala para a equipe",
      "Contar como é o movimento",
      "Passeio de 1 minuto",
    ])
      await expect(
        menu.getByRole("button", { name: new RegExp(label) }),
      ).toBeVisible();
    await menu
      .getByRole("button", { name: /Mandar a escala para a equipe/ })
      .click();
    await expect(menu).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /Relatório da equipe/ }).first(),
    ).toBeVisible();
    // Not shown again.
    await page.reload();
    await expect(
      page.getByRole("dialog", { name: "Sua escala está pronta" }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test("G02 · menu de boas-vindas fecha com Escape e abre o passeio", async ({
  page,
}) => {
  await page.goto("/");
  await fillStepOne(page);
  await next(page).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await next(page).click();
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  const menu = page.getByRole("dialog", { name: "Sua escala está pronta" });
  await menu.getByRole("button", { name: /Passeio de 1 minuto/ }).click();
  await expect(page.getByRole("dialog", { name: "Guia rápido" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
