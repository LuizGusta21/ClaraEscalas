import { expect, type Page } from "@playwright/test";
import { seedData } from "../src/domain/seed";

/** Existing-account regressions use an explicit test fixture, never product seeds. */
export async function openConfiguredWorkspace(page: Page) {
  await page.goto("/");
  await expect(page.getByLabel("Nome da unidade")).toBeVisible();
  const data = seedData();
  data.settings.setupCompletedAt = new Date().toISOString();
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
