import { test, expect, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { AppData } from "../src/domain/types";
import { openConfiguredWorkspace } from "./fixtures";

const artifacts = path.resolve("artifacts");

const browserErrors = new WeakMap<Page, string[]>();

async function readState(page: Page): Promise<AppData> {
  return page.evaluate(
    () =>
      new Promise<AppData>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const read = db
            .transaction("state", "readonly")
            .objectStore("state")
            .get("main");
          read.onerror = () => {
            db.close();
            reject(read.error);
          };
          read.onsuccess = () => {
            db.close();
            resolve(read.result.data);
          };
        };
      }),
  );
}

async function go(page: Page, label: string) {
  await page.getByRole("button", { name: label, exact: true }).click();
}

async function swapAnaDiego(page: Page) {
  await page
    .getByRole("button", { name: "Trocar folga", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Primeira pessoa").selectOption("F1");
  await dialog.getByLabel("Trocar com").selectOption("F4");
  await dialog
    .getByLabel("Motivo da troca (opcional)")
    .fill("Compromisso pessoal de demonstração");
  await dialog.getByRole("button", { name: "Ver impacto" }).click();
  await expect(
    dialog.getByText("Mudanças agora", { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByText("Ana", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Diego", { exact: true })).toBeVisible();
  const pending = dialog.getByLabel(
    "Entendo e aceito que a equidade ficará pendente.",
  );
  if (await pending.isVisible()) await pending.check();
  await dialog
    .getByRole("button", { name: "Confirmar alteração", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
}

async function reviewNovemberHoliday(page: Page) {
  await go(page, "Feriados");
  await page.getByRole("button", { name: "Todas as datas" }).click();
  const row = page
    .locator(".holiday-row")
    .filter({ hasText: "Dia da Consciência Negra" });
  await row.locator(".operation-button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Funcionamento da unidade").selectOption("open");
  await dialog.getByRole("button", { name: "Ver impacto" }).click();
  await dialog.getByRole("button", { name: "Confirmar funcionamento" }).click();
  await expect(dialog).not.toBeVisible();
  await go(page, "Semana");
}

test.beforeAll(async () => {
  await mkdir(artifacts, { recursive: true });
});

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await openConfiguredWorkspace(page);
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-5")).toContainText("21");
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page) ?? [], "Erros de runtime/console").toEqual([]);
});

test("E01 · desktop, navegação semanal, ciclo e ausência de erros no console", async ({
  page,
}) => {
  await expect(page.getByTestId("day-1")).toContainText("Ana");
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Diego",
  );
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Elisa",
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(artifacts, "painel-desktop.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Próxima semana", exact: true })
    .click();
  await expect(page.getByLabel("Ir para data")).toHaveValue("2026-11-23");
  await page
    .getByRole("button", { name: "Semana anterior", exact: true })
    .click();
  await expect(page.getByLabel("Ir para data")).toHaveValue("2026-11-16");
  await go(page, "Agenda e ciclo");
  await expect(
    page.getByRole("heading", { name: "Agenda e ciclo" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Folgas por semana", exact: true }).click();
  await expect(page.locator(".cycle-table tbody tr")).toHaveCount(5);
  await expect(page.locator(".cycle-table tbody tr").first()).toContainText(
    "Diego, Elisa",
  );
  await page.getByRole("button", { name: "12 semanas", exact: true }).click();
  await expect(page.locator(".cycle-table tbody tr")).toHaveCount(12);
});

test("E02 · celular 390×844 sem overflow lateral e seis dias operacionais", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  for (let index = 0; index < 6; index++)
    await expect(page.getByTestId(`day-${index}`)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(artifacts, "painel-mobile.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Próxima semana", exact: true })
    .click();
  await expect(page.getByLabel("Ir para data")).toHaveValue("2026-11-23");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("E03 · troca mostra prévia, conserva cobertura e registra auditoria", async ({
  page,
}) => {
  const before = await readState(page);
  await swapAnaDiego(page);
  await expect(page.getByTestId("day-1").locator(".rest-area")).toContainText(
    "Diego",
  );
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Ana",
  );
  await expect(page.getByTestId("day-5").locator(".day-people")).toContainText(
    "Trabalham 3",
  );
  await expect(page.getByTestId("day-5").locator("footer")).toHaveCount(0);
  const after = await readState(page);
  expect(before.events).toHaveLength(0);
  expect(after.events.filter((event) => event.kind === "swap")).toHaveLength(1);
  await go(page, "Ajustes e histórico");
  await expect(page.locator(".audit-list")).toContainText("Ana");
  await expect(page.locator(".audit-list")).toContainText("Diego");
});

test("E04 · ausência exige autorização de déficit e mantém notas fora do relatório", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Faltou alguém", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Quem vai faltar").selectOption("F2");
  await dialog.getByLabel("Primeiro dia").fill("2026-11-17");
  await dialog.getByLabel("Último dia").fill("2026-11-17");
  await dialog
    .getByLabel("Observação privada (opcional)")
    .fill("NOTA PRIVADA — NÃO COMPARTILHAR");
  await dialog.getByRole("button", { name: "Ver impacto" }).click();
  await expect(
    dialog.getByRole("button", { name: "Confirmar alteração" }),
  ).toBeDisabled();
  await expect(dialog).toContainText("mínimo");
  await dialog
    .getByLabel("Justificativa para autorizar cobertura menor")
    .fill("Gestor acompanhará a operação com equipe reduzida.");
  await dialog.getByRole("button", { name: "Confirmar alteração" }).click();
  await expect(dialog).not.toBeVisible();
  const tuesday = page.getByTestId("day-1");
  await expect(tuesday.locator(".unavailable")).toContainText("Bruno");
  await expect(
    tuesday.locator(".day-people .person-list").first(),
  ).not.toContainText("Bruno");
  await expect(tuesday.locator("footer")).toContainText("3 de 4 pessoas");
  await expect(tuesday.locator("footer")).toContainText("Chamar alguém");
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  await expect(page.getByTestId("report-sheet")).toContainText("INDISPONÍVEL");
  await expect(page.getByTestId("report-sheet")).not.toContainText(
    "NOTA PRIVADA",
  );
});

test("E05 · publicação v1 imutável, revisão explícita e publicação v2", async ({
  page,
}) => {
  await reviewNovemberHoliday(page);
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Marcar como publicada", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect
    .poll(async () => (await readState(page)).publications.length)
    .toBe(1);
  const first = (await readState(page)).publications[0];
  expect(first.version).toBe(1);
  await go(page, "Semana");
  await expect(page.locator(".publication-strip")).toContainText("protegida");
  await page
    .getByRole("button", { name: "Criar revisão", exact: true })
    .click();
  const revisionDialog = page.getByRole("dialog");
  await revisionDialog
    .getByRole("button", { name: "Criar revisão", exact: true })
    .click();
  await expect(revisionDialog).not.toBeVisible();
  await swapAnaDiego(page);
  expect((await readState(page)).publications[0]).toEqual(first);
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  await expect(page.getByTestId("report-sheet")).toContainText(
    "ESCALA ATUALIZADA",
  );
  await page
    .getByRole("button", { name: "Publicar revisão", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect
    .poll(async () => (await readState(page)).publications.length)
    .toBe(2);
  const published = (await readState(page)).publications;
  expect(published[0]).toEqual(first);
  expect(published[1].version).toBe(2);
  expect(published[1].snapshot.assignments.F1).toBe(5);
  expect(published[0].snapshot.assignments.F1).toBe(1);
});

test("E06 · PNG real de 1080 px, conteúdo público e captura da prévia", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  const report = page.getByTestId("report-sheet");
  await expect(report).toContainText("ESCALA DA SEMANA");
  await expect(report).toContainText("16/11");
  await expect(report).toContainText("21/11");
  await expect(report).toContainText("08:00 – 13:15");
  await page.evaluate(() => document.fonts.ready);
  await report.screenshot({
    path: path.join(artifacts, "relatorio-previa.png"),
  });
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar imagem PNG", exact: true })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(
    "clara_escala_2026-11-16_modelo-M2_v01.png",
  );
  const file = path.join(artifacts, "relatorio-exportado.png");
  await download.saveAs(file);
  const png = await readFile(file);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBeGreaterThan(1200);
  expect(png.length).toBeGreaterThan(20_000);
  const pdf = await page.pdf({
    path: path.join(artifacts, "relatorio-impressao.pdf"),
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.length).toBeGreaterThan(10_000);
  expect(
    (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length,
    "O relatório deve caber em uma página A4, sem páginas vazias",
  ).toBe(1);
});

test("E07 · backup válido restaura; JSON inválido não altera a base", async ({
  page,
}) => {
  await go(page, "Equipe e preferências");
  await page.getByRole("tab", { name: "Dados e backup", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar backup", exact: true })
    .click();
  const download = await downloadPromise;
  const backupPath = path.join(artifacts, "backup-demonstracao.json");
  await download.saveAs(backupPath);
  const backup = await readFile(backupPath);
  const initial = await readState(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"schemaVersion":999}'),
  });
  await expect(page.locator(".notice.red")).toBeVisible();
  expect(await readState(page)).toEqual(initial);
  await go(page, "Semana");
  await swapAnaDiego(page);
  expect((await readState(page)).events.length).toBeGreaterThan(0);
  await go(page, "Equipe e preferências");
  await page.getByRole("tab", { name: "Dados e backup", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: backup,
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("5");
  await dialog
    .getByRole("button", { name: "Confirmar restauração", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const restored = await readState(page);
  expect(restored.employees).toEqual(initial.employees);
  expect(restored.events).toEqual(initial.events);
  expect(restored.holidays).toEqual(initial.holidays);
  expect(restored.audit.some((event) => event.type === "restore")).toBe(true);
});

test("E08 · alteração persiste após recarregar a página", async ({ page }) => {
  await swapAnaDiego(page);
  const saved = await readState(page);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  // Reload opens the current week; inspect the week changed by this fixture.
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-1").locator(".rest-area")).toContainText(
    "Diego",
  );
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Ana",
  );
  expect(await readState(page)).toEqual(saved);
});

test("E09 · build de produção recarrega e salva alterações sem internet", async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.CLARA_E2E_PREVIEW,
    "Execute após build com CLARA_E2E_PREVIEW=1 para verificar o service worker de produção.",
  );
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
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".offline-banner")).toContainText(
    "Você está offline",
  );
  // Reload opens the current week (it depends on today's date); work on the
  // week of this fixture, as E08 does, so the rotation is always the same.
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-5")).toContainText("21");
  await swapAnaDiego(page);
  const saved = await readState(page);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-1").locator(".rest-area")).toContainText(
    "Diego",
  );
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Ana",
  );
  expect(await readState(page)).toEqual(saved);
  await page.screenshot({
    path: path.join(artifacts, "painel-offline.png"),
    fullPage: true,
  });
});

test("E10 · solução de ausência recupera cobertura com aprovação explícita", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Faltou alguém", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Quem vai faltar").selectOption("F2");
  await dialog
    .getByRole("button", { name: "Ver impacto", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Sugerir solução", exact: true })
    .click();
  await expect(dialog.locator(".suggestion-list")).toContainText("Ana");
  await dialog
    .getByRole("button", { name: "Ver esta solução", exact: true })
    .first()
    .click();
  await expect(dialog).toContainText("Ausência e troca serão salvas juntas");
  await expect(
    dialog.getByRole("button", { name: "Confirmar alteração", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Entendo e aceito que a equidade ficará pendente.")
    .check();
  await dialog
    .getByRole("button", { name: "Confirmar alteração", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByTestId("day-1").locator(".day-people")).toContainText(
    "Trabalham 4",
  );
  await expect(page.getByTestId("day-1").locator("footer")).toHaveCount(0);
  await expect(page.getByTestId("day-1").locator(".unavailable")).toContainText(
    "Bruno",
  );
  const data = await readState(page);
  expect(data.overrides).toHaveLength(0);
  expect(data.events.filter((e) => e.kind === "absence")).toHaveLength(1);
  expect(data.events.filter((e) => e.kind === "swap")).toHaveLength(1);
});

test("E11 · todas as telas e relatório cabem no celular de 360 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const label of [
    "Agenda e ciclo",
    "Ajustes e histórico",
    "Feriados",
    "Equipe e preferências",
    "Semana",
  ]) {
    await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
    await page
      .getByRole("navigation", { name: "Navegação principal" })
      .getByRole("button", { name: label, exact: true })
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      label,
    ).toBe(true);
  }
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  await expect(page.getByTestId("report-sheet")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(artifacts, "relatorio-mobile.png"),
    fullPage: true,
  });
});

test("E12 · simulação não altera dados e mudança agendada preserva semana anterior", async ({
  page,
}) => {
  const before = await readState(page);
  // 2.15: Montar escala simulates every change live before saving.
  await go(page, "Montar escala");
  await expect(
    page.getByRole("heading", { name: "Montar escala", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Quem trabalha e a regra de cada um/ }).click();
  await page.getByRole("button", { name: "Ajustar a regra de toda a equipe" }).click();
  await page
    .getByRole("radio", { name: "4 dias de trabalho por semana" })
    .check();
  // Live preview updates without writing to IndexedDB before confirmation.
  await expect(
    page.getByRole("button", { name: "Salvar escala", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  expect(await readState(page)).toEqual(before);
  await page.getByRole("radio", { name: "Outra data" }).check();
  const effective = "2027-01-04";
  await page.getByLabel("Aplicar a partir de (segunda-feira)").fill(effective);
  await page.getByRole("button", { name: "Salvar escala", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Confirmar escala", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const after = await readState(page);
  expect(after.modelVersions).toHaveLength(2);
  expect(after.modelVersions[0]).toMatchObject(before.modelVersions[0]);
  expect(after.modelVersions[0].contractWeeklyHours).toBeNull();
  await go(page, "Semana");
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-5").locator(".day-people")).toContainText(
    "Trabalham 3",
  );
  await page.getByLabel("Ir para data").fill(effective);
  await expect(page.getByTestId("day-5")).toBeVisible();
});

test("E13 · data vazia não derruba formulário e horário especial usa defaults", async ({
  page,
}) => {
  await go(page, "Feriados");
  await page.getByRole("button", { name: "Todas as datas" }).click();
  await page
    .locator(".holiday-row")
    .filter({ hasText: "Dia da Consciência Negra" })
    .locator(".operation-button")
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Data", { exact: true }).fill("");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Ver impacto", exact: true })
    .click();
  await expect(dialog.locator(".notice.red")).toBeVisible();
  await dialog.getByLabel("Data", { exact: true }).fill("2026-11-20");
  await dialog
    .getByLabel("Funcionamento da unidade")
    .selectOption("special_hours");
  await dialog
    .getByRole("button", { name: "Ver impacto", exact: true })
    .click();
  await expect(dialog).toContainText("08:00 às 13:15");
  await dialog
    .getByRole("button", { name: "Confirmar funcionamento", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await go(page, "Semana");
  await expect(page.getByTestId("day-4")).toContainText("08:00 – 13:15");
});

test("E14 · desfazer mostra prévia, restaura rodízio e conserva trilha", async ({
  page,
}) => {
  await swapAnaDiego(page);
  await go(page, "Ajustes e histórico");
  await page
    .getByRole("button", { name: "Desfazer último ajuste", exact: false })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Semanas envolvidas");
  await dialog
    .getByRole("button", { name: "Confirmar reversão", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const data = await readState(page);
  expect(data.events.some((e) => e.kind === "reversal")).toBe(true);
  expect(
    data.events.some((e) => e.kind === "swap" && Boolean(e.reversedBy)),
  ).toBe(true);
  await go(page, "Semana");
  await expect(page.getByTestId("day-1").locator(".rest-area")).toContainText(
    "Ana",
  );
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Diego",
  );
});
