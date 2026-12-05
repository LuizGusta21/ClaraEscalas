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
