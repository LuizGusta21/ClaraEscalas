import { expect, type Page } from "@playwright/test";
import { seedData } from "../src/domain/seed";
import type { AppData } from "../src/domain/types";

/** Existing-account regressions use an explicit test fixture, never product seeds. */
export async function openConfiguredWorkspace(page: Page) {
  const data = seedData();
  data.settings.setupCompletedAt = new Date().toISOString();
  await openWorkspace(page, data);
}

/** Opens the app with the given base already saved in the browser. */
export async function openWorkspace(page: Page, data: AppData) {
  await page.goto("/");
  await expect(page.locator("h1").first()).toBeVisible();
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
    data,
  );
  await page.reload();
}

export async function readState(page: Page): Promise<AppData> {
  return page.evaluate(
    () =>
      new Promise<AppData>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction("state").objectStore("state").get("main");
          read.onsuccess = () => {
            db.close();
            resolve(read.result.data);
          };
          read.onerror = () => {
            db.close();
            reject(read.error);
          };
        };
      }),
  );
}

/** Completes the 6-step CLARA 2.15 onboarding wizard from step 1. */
export async function signup(
  page: Page,
  options: {
    company?: string;
    segment?: string;
    atOnce?: number;
    names?: string[];
    startDate?: string;
  } = {},
) {
  const {
    company = "Padaria Teste",
    segment = "Padaria ou confeitaria",
    atOnce = 2,
    names,
    startDate,
  } = options;
  const next = () => page.getByRole("button", { name: "Continuar", exact: true });
  await expect(page.getByLabel("Nome da unidade")).toBeVisible();
  await page.getByLabel("Nome da unidade").fill(company);
  if (segment) {
    await page.getByRole("radio", { name: segment }).check();
  }
  await next().click();
  // Step 2: opening hours (already filled from segment or starter).
  await expect(
    page.getByRole("heading", { name: "Quando a sua empresa funciona?" }),
  ).toBeVisible();
  await next().click();
  // Step 3: current team & rules.
  await expect(
    page.getByRole("heading", { name: "Quem trabalha com você hoje?" }),
  ).toBeVisible();
  if (names?.length) {
    await expect(page.getByLabel("Nome da pessoa 1")).toBeVisible();
    const plus = page.getByRole("button", { name: "Incluir pessoa" });
    const minus = page.getByRole("button", {
      name: "Pessoas na equipe hoje: menos",
    });
    for (let guard = 0; guard < 30; guard++) {
      const inputs = await page.getByLabel(/^Nome da pessoa \d+$/).count();
      if (inputs === names.length) break;
      if (inputs > names.length) {
        await minus.click();
      } else {
        await plus.click();
      }
      await page.waitForTimeout(80);
    }
    await expect(page.getByLabel(/^Nome da pessoa \d+$/)).toHaveCount(
      names.length,
    );
    for (let i = 0; i < names.length; i++) {
      await page
        .getByLabel(`Nome da pessoa ${i + 1}`, { exact: true })
        .fill(names[i]);
    }
  }
  await next().click();
  // Step 4: movement / how many people at the same time & day division.
  await expect(
    page.getByRole("heading", { name: "Como é o seu movimento?" }),
  ).toBeVisible();
  await page
    .getByRole("radio", {
      name:
        atOnce === 1
          ? "1 pessoa ao mesmo tempo"
          : `${atOnce} pessoas ao mesmo tempo`,
    })
    .check();
  await next().click();
  // Step 5: holidays.
  await expect(
    page.getByRole("heading", { name: "E nos feriados?" }),
  ).toBeVisible();
  await next().click();
  // Step 6: generated schedule.
  await expect(
    page.getByRole("heading", { name: "Aqui está a sua escala." }),
  ).toBeVisible();
  if (startDate) {
    await page.getByRole("radio", { name: "Outra data" }).check();
    await page.getByLabel("Segunda-feira de início").fill(startDate);
  }
  const finish = page.getByRole("button", { name: "Começar minha escala" });
  await expect(finish).toBeEnabled({ timeout: 15000 });
  await finish.click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana" }),
  ).toBeVisible({ timeout: 15000 });
}
