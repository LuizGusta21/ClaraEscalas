import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { openConfiguredWorkspace } from "./fixtures";
import type { AppData } from "../src/domain/types";

const names = ["Lívia", "Rafael", "Marta", "Pedro", "Sofia"];
async function readState(page: Page) {
  return page.evaluate(
    () =>
      new Promise<AppData | null>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("state").objectStore("state").get("main");
          get.onsuccess = () => {
            db.close();
            resolve(get.result?.data ?? null);
          };
          get.onerror = () => {
            db.close();
            reject(get.error);
          };
        };
      }),
  );
}
async function fillTeam(
  page: Page,
  company = "Unidade Central",
  people = names,
) {
  await page.getByLabel("Nome da unidade").fill(company);
  for (let i = 0; i < 5; i++)
    await page.getByLabel(`Nome da pessoa ${i + 1}`).fill(people[i]);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
}
async function finish(page: Page) {
  await page
    .getByRole("button", { name: "Começar minha escala", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
}
async function dataSettings(page: Page) {
  await page
    .getByRole("button", { name: "Preferências do gestor", exact: true })
    .click();
  await page.getByRole("tab", { name: "Dados e backup", exact: true }).click();
}

test("N01 · cadastro vazio no celular, escolha inicial, ciclo e persistência", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByLabel("Nome da unidade")).toHaveValue("");
  await page.screenshot({
    path: path.resolve("artifacts/cadastro-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("textbox", { name: /^Nome da pessoa/ }),
  ).toHaveCount(5);
  expect(await readState(page)).toBeNull();
  await page.screenshot({
    path: path.resolve("artifacts/cadastro-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByText("Informe o nome da unidade.")).toBeVisible();
  await expect(
    page.getByText(/Escolha quantas pessoas precisam trabalhar ao mesmo tempo/),
  ).toBeVisible();
  await fillTeam(page);
  await page
    .getByRole("combobox", { name: "Folga inicial · Terça-feira", exact: true })
    .selectOption("3");
  await page
    .getByRole("button", { name: "Ver como ficam as 5 semanas" })
    .click();
  await expect(page.getByRole("table")).toContainText("Pedro");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.resolve("artifacts/escala-inicial-mobile.png"),
    fullPage: true,
  });
  await finish(page);
  await expect(page.getByTestId("day-1").locator(".rest-area")).toContainText(
    "Pedro",
  );
  const saved = await readState(page);
  expect(saved?.settings.demo).toBe(false);
  expect(saved?.employees.map((person) => person.name)).toEqual(names);
  expect(saved?.modelVersions[0].startingPositions.F4).toBe(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  expect(await readState(page)).toEqual(saved);
  await page.getByLabel("Ir para data").fill("2027-02-08");
  await expect(page.getByTestId("day-1").locator(".rest-area")).toContainText(
    "Pedro",
  );
  expect(errors).toEqual([]);
});

test("N02 · reiniciar só altera na confirmação e permite recuperar a equipe anterior", async ({
  page,
}) => {
  await page.goto("/");
  await fillTeam(page);
  await finish(page);
  const original = await readState(page);
  await dataSettings(page);
  await page.getByRole("button", { name: "Começar nova configuração" }).click();
  await expect(
    page.getByLabel("Nome da pessoa 1", { exact: true }),
  ).toHaveValue("");
  await page.getByLabel("Nome da unidade").fill("Rascunho");
  expect(await readState(page)).toEqual(original);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(await readState(page)).toEqual(original);
  await dataSettings(page);
  await page.getByRole("button", { name: "Começar nova configuração" }).click();
  await fillTeam(
    page,
    "Unidade Nova",
    names.map((name) => `${name} Nova`),
  );
  await finish(page);
  expect((await readState(page))?.settings.companyName).toBe("Unidade Nova");
  await dataSettings(page);
  await page.getByRole("button", { name: "Ver cópias de recuperação" }).click();
  await expect(page.getByRole("dialog")).toContainText("Unidade Central");
  await page.getByRole("button", { name: "Revisar cópia" }).click();
  await page.getByRole("button", { name: "Confirmar restauração" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect((await readState(page))?.employees).toEqual(original?.employees);
  await page.reload();
  await page.goto("/#semana");
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
});

test("N03 · outro cliente começa vazio e importa backup sem sincronizar dispositivos", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await fillTeam(page);
  await finish(page);
  await dataSettings(page);
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar backup", exact: true })
    .click();
  const download = await downloadPromise;
  const contents = await readFile((await download.path())!);
  const original = await readState(page);
  const other = await browser.newContext();
  try {
    const client = await other.newPage();
    await client.goto(page.url().split("#")[0]);
    await expect(client.getByLabel("Nome da unidade")).toHaveValue("");
    expect(await readState(client)).toBeNull();
    await client
      .getByLabel("Selecionar backup inicial")
      .setInputFiles({
        name: "backup.json",
        mimeType: "application/json",
        buffer: contents,
      });
    await expect(client.getByRole("dialog")).toContainText("Unidade Central");
    expect(await readState(client)).toBeNull();
    await client.getByRole("button", { name: "Importar e continuar" }).click();
    await expect(
      client.getByRole("heading", { name: "Escala da semana", exact: true }),
    ).toBeVisible();
    expect((await readState(client))?.employees).toEqual(original?.employees);
    await dataSettings(client);
    await client
      .getByRole("button", { name: "Começar nova configuração" })
      .click();
    await fillTeam(client, "Cliente Independente");
    await finish(client);
    expect(await readState(page)).toEqual(original);
  } finally {
    await other.close();
  }
});

test("N04 · demonstração antiga oferece cadastro vazio sem descartar histórico", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("state", "readwrite");
          const store = tx.objectStore("state");
          const get = store.get("main");
          get.onsuccess = () => {
            delete get.result.data.settings.setupCompletedAt;
            store.put(get.result);
          };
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
  );
  const before = await readState(page);
  await page.reload();
  await expect(
    page.getByLabel("Nome da pessoa 1", { exact: true }),
  ).toHaveValue("");
  expect(await readState(page)).toEqual(before);
  await fillTeam(page);
  await finish(page);
  await expect(page.locator("body")).not.toContainText("Bruno");
  expect((await readState(page))?.publications).toEqual([]);
});

test("N05 · convite de instalação capturado cedo e persistência pedida só pelo botão", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, "persisted", {
      value: () => Promise.resolve(false),
    });
    Object.defineProperty(navigator.storage, "persist", {
      value: () => {
        document.documentElement.dataset.persistenceRequests = String(
          Number(document.documentElement.dataset.persistenceRequests ?? "0") +
            1,
        );
        return Promise.resolve(true);
      },
    });
  });
  await page.goto("/");
  await expect(page.getByLabel("Nome da unidade")).toBeVisible();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: "accepted", platform: "web" }),
    });
    window.dispatchEvent(event);
  });
  await fillTeam(page);
  await finish(page);
  await dataSettings(page);
  await expect(
    page.getByRole("button", { name: "Instalar aplicativo", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.dataset.persistenceRequests,
    ),
  ).toBeUndefined();
  await page
    .getByRole("button", { name: "Proteger armazenamento", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Proteção concedida", exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.dataset.persistenceRequests,
    ),
  ).toBe("1");
  await page
    .getByRole("button", { name: "Instalar aplicativo", exact: true })
    .click();
  await expect(
    page.getByText(
      "Pedido aceito. Conclua a instalação indicada pelo navegador.",
    ),
  ).toBeVisible();
});
