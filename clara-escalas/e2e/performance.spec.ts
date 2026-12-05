import { test, expect, type Page } from "@playwright/test";
import { heavyWorkspace } from "../src/tests/heavyWorkspace";
import type { AppData } from "../src/domain/types";

// One year of real use with 30 people, built with the same domain functions
// the interface calls (swaps, absences, one-off hours, calls, publications).
let heavy: AppData;
test.beforeAll(() => {
  heavy = heavyWorkspace({ people: 30, weeks: 52 });
});

async function openHeavy(page: Page) {
  await page.goto("/");
  await expect(page.getByLabel("Nome da unidade")).toBeVisible();
  await page.evaluate(
    (fixture) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("state", "readwrite");
          tx.objectStore("state").put({ id: "main", data: fixture });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
      }),
    heavy,
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
}
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const caught: string[] = [];
  errors.set(page, caught);
  page.on("pageerror", (error) => caught.push(error.message));
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test("O01 · um ano de histórico com 30 pessoas abre, navega, edita e salva", async ({
  page,
}) => {
  test.slow();
  await openHeavy(page);
  const label = page.locator(".week-label h2");
  for (const button of [
    "Próxima semana",
    "Semana anterior",
    "Semana anterior",
  ]) {
    const before = await label.innerText();
    const started = Date.now();
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(label).not.toHaveText(before);
    // Generous ceiling: only a pathological slowdown fails this check.
    expect(Date.now() - started).toBeLessThan(3000);
  }
  // Next week is not published: call someone on a rest day, preview, confirm.
  await page.getByRole("button", { name: "Hoje", exact: true }).click();
  await page
    .getByRole("button", { name: "Próxima semana", exact: true })
    .click();
  await page.locator(".rest-person").first().click();
  await page
    .getByRole("button", { name: /Chamar para trabalhar neste dia/ })
    .click();
  await expect(page.getByLabel("Antes e depois")).toBeVisible();
  const acknowledge = page.getByText(
    "Entendo os alertas de descanso e horas desta chamada.",
  );
  if (await acknowledge.count()) await acknowledge.click();
  const reason = page.getByLabel("Justificativa para manter cobertura menor");
  if (await reason.count()) await reason.fill("Teste de histórico longo");
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Chamada registrada").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("O02 · histórico paginado: recentes primeiro e mais antigos sob pedido", async ({
  page,
}) => {
  test.slow();
  await openHeavy(page);
  await page.evaluate(() => (location.hash = "ajustes"));
  await expect(
    page.getByRole("heading", { name: "Ajustes e histórico" }),
  ).toBeVisible();
  const total = heavy.audit.length;
  await expect(page.getByText(`${total} registros`)).toBeVisible();
  await expect(page.locator(".audit-list article")).toHaveCount(60);
  await expect(page.locator(".audit-list article").first()).toContainText(
    heavy.audit.at(-1)!.description,
  );
  await page
    .getByRole("button", { name: /Mostrar registros mais antigos/ })
    .click();
  await expect(page.locator(".audit-list article")).toHaveCount(
    Math.min(total, 120),
  );
});

test("O03 · blocos fora da tela continuam acessíveis e são impressos", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openHeavy(page);
  // Sunday is the last card, far below the fold on a phone.
  const sunday = page.getByTestId("day-6");
  await sunday.locator(".person-button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  expect(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector(".day-card")!)
          .contentVisibility,
    ),
  ).toBe("visible");
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => (location.hash = "gestao"));
  await expect(page.locator(".management-metrics")).toBeVisible();
  await expect(page.locator(".management-section").last()).toBeAttached();
  await page.emulateMedia({ media: "print" });
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll(".management-section")].every(
        (section) => getComputedStyle(section).contentVisibility === "visible",
      ),
    ),
  ).toBe(true);
});
