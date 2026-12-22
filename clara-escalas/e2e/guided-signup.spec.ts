import { test, expect, type Page } from "@playwright/test";
import { signup } from "./fixtures";

// This file needs a browser that has never seen the welcome menu.
test.use({ storageState: { cookies: [], origins: [] } });

const names = ["Lívia", "Rafael", "Marta", "Pedro", "Sofia"];

/** Plain, readable text: nothing visible in the onboarding form is tiny. */
async function noTinyText(page: Page) {
  const tiny = await page.evaluate(() =>
    [...document.querySelectorAll(".setup-content *")]
      .filter(
        (element) =>
          [...element.childNodes].some(
            (node) => node.nodeType === 3 && node.textContent!.trim(),
          ) &&
          parseFloat(getComputedStyle(element).fontSize) < 11.5 &&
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
      page.getByText(/Passo 1 de 6 · cerca de 3 minutos/),
    ).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    const button = next(page);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await noTinyText(page);
    await signup(page, {
      company: "Padaria do Bairro",
      segment: "Padaria ou confeitaria",
      names,
      atOnce: 2,
      startDate: "2027-01-04",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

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
      page.getByRole("heading", { name: /Relatório da equipe|Revise antes de enviar/ }).first(),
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
  await signup(page, {
    company: "Padaria do Bairro",
    segment: "Padaria ou confeitaria",
    names,
    atOnce: 2,
    startDate: "2027-01-04",
  });
  const menu = page.getByRole("dialog", { name: "Sua escala está pronta" });
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: /Passeio de 1 minuto/ }).click();
  await expect(page.getByRole("dialog", { name: "Guia rápido" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
