import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openConfiguredWorkspace } from "./fixtures";

async function open(page: Page) {
  await openConfiguredWorkspace(page);
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await page
    .getByRole("button", { name: "Planejar equipe", exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: "1. Horários e equipe", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
}
async function generate(page: Page) {
  await page
    .getByRole("button", { name: "Calcular a equipe", exact: true })
    .click();
  await expect(
    page.getByText("Cobertura conferida no estudo", { exact: true }),
  ).toBeVisible({ timeout: 30000 });
}
async function setStepper(page: Page, label: string, target: number) {
  const group = page.getByRole("group", { name: label, exact: true });
  const minus = group.getByRole("button", { name: `${label}: menos` });
  const plus = group.getByRole("button", { name: `${label}: mais` });
  for (let guard = 0; guard < 35; guard++) {
    const current = Number(
      (await group.locator("output > span[aria-hidden='true']").innerText()).trim(),
    );
    if (current === target) return;
    if (current > target) await minus.click();
    else await plus.click();
  }
}
async function station(page: Page) {
  await page.getByRole("button", { name: "Abrir os 7 dias", exact: true }).click();
  await page
    .getByRole("button", { name: "Funcionar 24 horas", exact: true })
    .click();
  await expect(
    page.getByText("Cobertura conferida no estudo", { exact: true }),
  ).toBeVisible({ timeout: 30000 });
  const repeat = page.getByRole("button", {
    name: "Repetir o primeiro horário nos dias abertos",
    exact: true,
  });
  if (await repeat.isVisible()) await repeat.click();
  await setStepper(page, "Pessoas juntas · período 1", 1);
}

test("S06 · domingo reduzido e quarta fechada persistem por dia", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Abrir os 7 dias", exact: true }).click();
  await page
    .getByRole("button", { name: "Abrir Quarta-feira", exact: true })
    .click();
  const customBtn = page.getByRole("button", {
    name: "Personalizar horários por dia",
    exact: true,
  });
  if (await customBtn.isVisible()) await customBtn.click();
  await page
    .locator(".staffing-custom-day summary")
    .filter({ hasText: "Domingo" })
    .click();
  await page
    .getByRole("combobox", { name: "Abre · Dom 1", exact: true })
    .selectOption("08:00");
  await page
    .getByRole("combobox", { name: "Fecha · Dom 1", exact: true })
    .selectOption("12:00");
  await setStepper(page, "Pessoas juntas · Dom 1", 2);
  await generate(page);
  const coverage = page.getByRole("table", { name: "Cobertura dos sete dias" });
  await expect(
    coverage.getByRole("row").filter({
      has: page.getByRole("rowheader", { name: "Qua", exact: true }),
    }),
  ).toContainText("Fechado");
  await expect(
    coverage.getByRole("row").filter({
      has: page.getByRole("rowheader", { name: "Dom", exact: true }),
    }),
  ).toContainText("4h");
  await page.getByRole("tab", { name: "2. Movimento", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Funcionamento: Quarta-feira",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Funcionamento: Domingo", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Funcionamento: Domingo", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Alterar em Horários e equipe", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Revisar e salvar", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar planejamento", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Abrir Quarta-feira", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page
    .locator(".staffing-custom-day summary")
    .filter({ hasText: "Domingo" })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Fecha · Dom 1", exact: true }),
  ).toHaveValue("12:00");
});

test("S01 · posto24h gera turnos verificáveis, compara lacunas e salva sem alterar escala", async ({
  page,
}) => {
  await open(page);
  const base = await page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const req = indexedDB.open("clara-escalas");
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction("state").objectStore("state").get("main");
          get.onsuccess = () => {
            resolve(get.result.data.modelVersions);
            db.close();
          };
        };
      }),
  );
  await station(page);
  await generate(page);
  const result = page.getByRole("region", {
    name: "Resultado do dimensionamento",
    exact: true,
  });
  await expect(result.locator(".staffing-recommendation > strong")).toHaveText(
    "6",
  );
  await expect(result).toContainText(
    "5 no plano de turnos + 1 para a reserva estimada",
  );
  await expect(
    page
      .getByRole("table", { name: "Cobertura dos sete dias" })
      .getByRole("row"),
  ).toHaveCount(8);
  await page
    .getByText("Ver horários que ficam sem cobertura suficiente", {
      exact: true,
    })
    .click();
  const gaps = page.getByRole("region", {
    name: "Lacunas da escala atual",
    exact: true,
  });
  await expect(gaps.getByRole("row").filter({ hasText: "Dom" })).toContainText(
    "00:00–24:00",
  );
  await page
    .getByText("Ver os turnos, as pausas e os dias livres", { exact: true })
    .click();
  const table = page.getByRole("table", {
    name: "Plano semanal de referência",
  });
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table).toContainText("Pausa");
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar estudo em CSV", exact: true })
    .click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe("CLARA-estudo-de-equipe.csv");
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain('"Equipe no plano";"5"');
  expect(csv).not.toContain("Ana");
  await page
    .getByRole("button", { name: "Revisar e salvar", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar planejamento", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Fecha · período 1", exact: true }),
  ).toHaveValue("24:00");
  await generate(page);
  await expect(page.locator(".staffing-recommendation > strong")).toHaveText(
    "6",
  );
  const saved = await page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const req = indexedDB.open("clara-escalas");
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction("state").objectStore("state").get("main");
          get.onsuccess = () => {
            resolve(get.result.data.modelVersions);
            db.close();
          };
        };
      }),
  );
  expect(saved).toEqual(base);
});

test("S02 · novo cenário invalida resultado e sobreposição impede cálculo", async ({
  page,
}) => {
  await open(page);
  const repeat = page.getByRole("button", {
    name: "Repetir o primeiro horário nos dias abertos",
    exact: true,
  });
  if (await repeat.isVisible()) await repeat.click();
  await page
    .getByRole("combobox", { name: "Abre · período 1", exact: true })
    .selectOption("06:00");
  await page
    .getByRole("combobox", { name: "Fecha · período 1", exact: true })
    .selectOption("12:00");
  await page
    .getByRole("button", { name: "Adicionar período", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Abre · período 2", exact: true })
    .selectOption("16:00");
  await page
    .getByRole("combobox", { name: "Fecha · período 2", exact: true })
    .selectOption("20:00");
  await generate(page);
  await page
    .getByRole("combobox", { name: "Abre · período 2", exact: true })
    .selectOption("08:00");
  await expect(
    page.getByRole("region", { name: "Resultado do dimensionamento" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Calcular a equipe", exact: true }),
  ).toBeDisabled();
  await expect(
    page
      .getByRole("tabpanel", { name: "1. Horários e equipe", exact: true })
      .getByText(/Há períodos sobrepostos/),
  ).toBeVisible();
});

test("S03 · operação acima do limite não recebe equipe fictícia", async ({
  page,
}) => {
  await open(page);
  await station(page);
  await setStepper(page, "Pessoas juntas · período 1", 30);
  await page
    .getByRole("button", { name: "Calcular a equipe", exact: true })
    .click();
  await expect(
    page.getByText("Busca sem plano completo", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".staffing-recommendation")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Baixar estudo em CSV" }),
  ).toHaveCount(0);
});

test("S04 · cálculo em worker funciona na primeira abertura offline", async ({
  page,
  context,
}) => {
  test.skip(!process.env.CLARA_E2E_PREVIEW, "Exige service worker de produção");
  await openConfiguredWorkspace(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))))
    await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page
    .getByRole("button", { name: "Planejar equipe", exact: true })
    .click();
  await station(page);
  await generate(page);
  await expect(page.locator(".staffing-recommendation > strong")).toHaveText(
    "6",
  );
});

test("S05 · horários e resultado legíveis no computador e celular", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await station(page);
  await generate(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Usar tema escuro", exact: true })
    .click();
  await page
    .getByText("Ver os turnos, as pausas e os dias livres", { exact: true })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
