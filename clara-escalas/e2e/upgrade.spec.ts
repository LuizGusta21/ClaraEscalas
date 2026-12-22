import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { openConfiguredWorkspace } from "./fixtures";

const artifacts = path.resolve("artifacts");
const errors = new WeakMap<Page, string[]>();
async function state(page: Page) {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("state").objectStore("state").get("main");
          get.onsuccess = () => {
            resolve(JSON.stringify(get.result.data));
            db.close();
          };
        };
      }),
  );
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
test.beforeEach(async ({ page }) => {
  const caught: string[] = [];
  errors.set(page, caught);
  page.on("pageerror", (error) => caught.push(error.message));
  // The seeded workspace lives in November 2026; these scenarios assert that month.
  await page.clock.setFixedTime(new Date("2026-11-18T12:00:00-03:00"));
  await openConfiguredWorkspace(page);
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test("E22 · telas carregadas sob demanda também abrem offline", async ({ page, context }) => {
  test.skip(!process.env.CLARA_E2E_PREVIEW, "O cache offline exige o build de produção.");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Escala da semana", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Abrir agenda", exact: true }).click();
  await expect(page.getByRole("gridcell")).toHaveCount(42);
  await page.getByRole("button", { name: "Análise gerencial", exact: true }).click();
  // Since 19/12/2026 the analysis opens on one week (as in E18); the cycle
  // still adds up to 955h, offline too.
  await expect(page.locator(".management-metrics")).toContainText("191h");
  await page.getByRole("button", { name: /^(Ciclo|Período) · \d+ semanas$/ }).click();
  await expect(page.locator(".management-metrics")).toContainText("955h");
  await page.getByRole("button", { name: "Relatório da equipe", exact: true }).click();
  await expect(page.getByTestId("report-sheet")).toContainText("ESCALA DA SEMANA");
});

test("E15 · quadro semanal por pessoa preserva dados e mostra horas líquidas", async ({
  page,
}) => {
  const before = await state(page);
  await page.getByRole("button", { name: "Por pessoa", exact: true }).click();
  await expect(page.locator(".week-matrix tbody tr")).toHaveCount(5);
  await expect(page.locator(".week-matrix tbody tr").first()).toContainText(
    "37h",
  );
  await expect(page.locator(".week-matrix tbody tr").first()).toContainText(
    "Folga",
  );
  await page.screenshot({
    path: path.join(artifacts, "quadro-semanal.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await noOverflow(page);
  expect(await state(page)).toBe(before);
});
test("E16 · mês real, filtro, detalhes e planejamento de 12 semanas", async ({
  page,
}) => {
  const before = await state(page);
  await page.getByRole("button", { name: "Abrir agenda", exact: true }).click();
  await expect(
    page.getByRole("grid", { name: "Agenda de novembro de 2026" }),
  ).toBeVisible();
  await expect(page.getByRole("gridcell")).toHaveCount(42);
  await page.screenshot({
    path: path.join(artifacts, "agenda-mensal.png"),
    fullPage: true,
  });
  await page.getByLabel("Filtrar pessoa na agenda").selectOption("F1");
  await page
    .getByRole("button", {
      name: "17 de novembro: Folga. Ver detalhes",
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Terça-feira, 17/11");
  await expect(
    page.getByRole("dialog").locator(".agenda-detail-people > div"),
  ).toHaveCount(5);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Fechar", exact: true })
    .click();
  await page.getByRole("button", { name: "Próximo período da agenda" }).click();
  await expect(
    page.getByRole("grid", { name: "Agenda de dezembro de 2026" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Próximo período da agenda" }).click();
  await expect(
    page.getByRole("grid", { name: "Agenda de janeiro de 2027" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Por pessoa", exact: true }).click();
  await page.getByLabel("Filtrar pessoa na agenda").selectOption("all");
  await page.getByLabel("Semanas na visão por pessoa").selectOption("12");
  await expect(page.locator(".agenda-timeline tbody tr")).toHaveCount(5);
  await expect(
    page
      .locator(".agenda-timeline tbody tr")
      .first()
      .locator(".agenda-timeline-cell"),
  ).toHaveCount(84);
  await noOverflow(page);
  await page.screenshot({
    path: path.join(artifacts, "agenda-por-pessoa.png"),
    fullPage: true,
  });
  expect(await state(page)).toBe(before);
});
test("E17 · agenda ampliada suporta detalhes, Escape e abertura da semana", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Abrir agenda", exact: true }).click();
  await page.getByRole("button", { name: "Ampliar agenda" }).click();
  await expect(
    page.getByRole("dialog", { name: "Agenda ampliada", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "17 de novembro: 4 em serviço. Ver detalhes",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Terça-feira, 17/11", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Agenda ampliada", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", {
      name: "24 de novembro: 4 em serviço. Ver detalhes",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Abrir esta semana" }).click();
  await expect(page.getByLabel("Ir para data")).toHaveValue("2026-11-23");
});
test("E18 · relatório gerencial explica pendências, filtra mês e exporta CSV", async ({
  page,
}) => {
  const before = await state(page);
  await page
    .getByRole("button", { name: "Análise gerencial", exact: true })
    .click();
  // Weekly hours are the main criterion: the analysis opens on one week.
  await expect(
    page
      .getByLabel("Período da análise gerencial")
      .getByRole("button", { name: "Semana", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".management-coverage-table tbody tr")).toHaveCount(
    1,
  );
  await page
    .getByRole("button", { name: /^(Ciclo|Período) · \d+ semanas$/ })
    .click();
  await expect(page.locator(".management-verdict")).toContainText(
    "A escala precisa de confirmações",
  );
  await expect(page.locator(".management-coverage-table tbody tr")).toHaveCount(
    5,
  );
  await expect(page.locator(".management-metrics")).toContainText("955h");
  await expect(page.locator(".management-metrics")).toContainText(
    "Equilibrado",
  );
  await page.screenshot({
    path: path.join(artifacts, "analise-gerencial.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Mês", exact: true }).click();
  await expect(page.locator(".management-document-head")).toContainText(
    "01 de nov.",
  );
  await expect(page.locator(".management-metrics")).toContainText(
    "Visão parcial",
  );
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Planilha CSV" }).click();
  const download = await downloadPromise;
  const csvPath = path.join(artifacts, "relatorio-gerencial.csv");
  await download.saveAs(csvPath);
  const csv = await readFile(csvPath, "utf8");
  expect(csv).toContain('"Dias abertos";"25"');
  expect(csv).toContain("2026-11-30");
  expect(await state(page)).toBe(before);
  await page.setViewportSize({ width: 360, height: 800 });
  await noOverflow(page);
  await page.screenshot({
    path: path.join(artifacts, "analise-gerencial-mobile.png"),
    fullPage: true,
  });
});
test("E19 · agenda e relatório da equipe acessíveis no celular", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Abrir agenda", exact: true }).click();
  await noOverflow(page);
  await page.screenshot({
    path: path.join(artifacts, "agenda-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Por pessoa", exact: true }).click();
  await noOverflow(page);
  await page.getByRole("button", { name: "Ampliar agenda" }).click();
  expect(
    await page
      .getByRole("dialog")
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await noOverflow(page);
  await page.getByRole("button", { name: "Análise", exact: true }).click();
  await noOverflow(page);
  await page.getByRole("button", { name: /Para a equipe/ }).click();
  await expect(page.getByTestId("report-sheet")).toBeVisible();
  await noOverflow(page);
});
test("E20 · PDF gerencial usa documento isolado, com cinco seções e rodapé", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    window.print = () => {};
  });
  await page
    .getByRole("button", { name: "Análise gerencial", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Imprimir / PDF", exact: true })
    .click();
  await expect(
    page.locator('iframe[title="Impressão do relatório gerencial"]'),
  ).toHaveCount(1);
  const frame = page.frames().find((item) => item !== page.mainFrame())!;
  await expect(frame.locator(".management-section")).toHaveCount(5);
  await expect(frame.locator(".sidebar")).toHaveCount(0);
  const printPage = await context.newPage();
  await printPage.setContent(await frame.content());
  await printPage.evaluate(() => document.fonts.ready);
  const pdf = await printPage.pdf({
    path: path.join(artifacts, "relatorio-gerencial.pdf"),
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.length).toBeGreaterThan(20_000);
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? [])
    .length;
  expect(pages).toBeGreaterThanOrEqual(2);
  expect(pages).toBeLessThanOrEqual(7);
  await printPage.close();
});
test("E21 · compartilhar publicação reutiliza PNG original em outra largura", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Feriados", exact: true }).click();
  await page.getByRole("button", { name: "Todas as datas" }).click();
  await page
    .locator(".holiday-row")
    .filter({ hasText: "Dia da Consciência Negra" })
    .locator(".operation-button")
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Funcionamento da unidade")
    .selectOption("open");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Ver impacto" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar funcionamento" })
    .click();
  await page
    .getByRole("button", { name: "Relatório da equipe", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Marcar como publicada", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const firstPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar imagem PNG", exact: true })
    .click();
  const first = await firstPromise;
  const firstBytes = await readFile((await first.path())!);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() =>
    Object.defineProperty(navigator, "canShare", {
      value: () => false,
      configurable: true,
    }),
  );
  const sharedPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Enviar no WhatsApp", exact: true }).click();
  const shared = await sharedPromise;
  expect(await readFile((await shared.path())!)).toEqual(firstBytes);
});
