import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { openConfiguredWorkspace } from "./fixtures";
import { seedData } from "../src/domain/seed";
import type { AppData } from "../src/domain/types";

const artifacts = path.resolve("artifacts");
const errors = new WeakMap<Page, string[]>();

async function readState(page: Page): Promise<AppData> {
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
async function noOverflow(page: Page, label: string) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    label,
  ).toBe(true);
}
async function confirmSettings(page: Page) {
  await page.getByRole("button", { name: "Revisar alterações", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
/** New account through the three onboarding steps. */
async function onboard(
  page: Page,
  options: {
    names: string[];
    regime: RegExp;
    sunday?: boolean;
    /** Rest rhythm chosen on step 3 instead of the suggestion for Sundays. */
    rest?: RegExp;
    weeklyHours?: string;
    minimum?: string;
  },
) {
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Mercadinho Bom Preço");
  await page
    .getByLabel("Quantidade de funcionários")
    .selectOption(String(options.names.length));
  for (const [index, name] of options.names.entries())
    await page.getByLabel(`Nome da pessoa ${index + 1}`, { exact: true }).fill(name);
  // A minimum for every day answers the need question on the first step;
  // without one, "Ainda não sei" keeps the team's own coverage.
  await page
    .getByRole("radio", {
      name: options.minimum
        ? `${options.minimum} ${options.minimum === "1" ? "pessoa" : "pessoas"} ao mesmo tempo`
        : "Ainda não sei",
    })
    .check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("radio", { name: options.regime }).check();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  if (options.sunday)
    await page
      .getByRole("group", { name: "Horário · Domingo" })
      .getByRole("checkbox")
      .check();
  if (options.weeklyHours)
    await page
      .getByRole("button", { name: `${options.weeklyHours} h`, exact: true })
      .click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  if (options.rest) await page.getByRole("radio", { name: options.rest }).check();
  if (options.minimum) {
    await page.getByText("Ajustar quantas pessoas precisam trabalhar em cada dia").click();
    for (const day of [
      "Segunda-feira",
      "Terça-feira",
      "Quarta-feira",
      "Quinta-feira",
      "Sexta-feira",
      "Sábado",
      "Domingo",
    ])
      await page.getByLabel(`Mínimo · ${day}`, { exact: true }).fill(options.minimum);
  }
  await page.getByRole("button", { name: "Começar minha escala", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2027-01-04");
}

test.beforeAll(async () => {
  await mkdir(artifacts, { recursive: true });
});
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") list.push(message.text());
  });
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page) ?? [], "Erros de runtime/console").toEqual([]);
});

test("V01 · edição direta: tocar na pessoa, mudar o horário do dia com antes e depois", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await page
    .getByTestId("day-0")
    .getByRole("button", { name: /^Ana.*ver ações$/ })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Ana · segunda-feira, 16/11");
  await expect(dialog).toContainText("37h na semana");
  await dialog
    .getByRole("button", { name: /Mudar horário só de Ana neste dia/ })
    .click();
  await dialog.getByLabel("Nova saída").fill("12:00");
  await dialog.getByLabel("Intervalo (min)").fill("0");
  await dialog.getByRole("button", { name: "Ver como fica" }).click();
  await expect(dialog.locator(".before-after")).toContainText("08:00 – 17:00");
  await expect(dialog.locator(".before-after")).toContainText("08:00 – 12:00");
  await expect(dialog.locator(".before-after")).toContainText("37h → 33h");
  await page.screenshot({ path: path.join(artifacts, "edicao-direta-previa.png") });
  await dialog.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("day-0")).toContainText("08:00 – 12:00");
  const saved = await readState(page);
  expect(saved.events.at(-1)).toMatchObject({
    kind: "shift",
    employeeId: "F1",
    date: "2026-11-16",
  });
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  await expect(page.getByTestId("report-sheet")).toContainText(
    "Ana (08:00 – 12:00)",
  );
  // Undo stays available and audited.
  await page.goto("/#ajustes");
  await page.getByRole("button", { name: /Desfazer último ajuste/ }).click();
  await expect(page.getByRole("dialog")).toContainText("mudança de horário");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar reversão", exact: true })
    .click();
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-0")).not.toContainText("08:00 – 12:00");
});

test("V02 · faltou alguém e cobertura com hora extra: custo só na gestão, nunca no relatório", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  await page.getByRole("button", { name: "Preferências do gestor", exact: true }).click();
  await page.getByLabel("Máximo de horas por semana").fill("40");
  await confirmSettings(page);
  await page.getByRole("tab", { name: "Custos e horas extras" }).click();
  await page.getByLabel("Salário-base padrão da equipe (R$ por mês)").fill("2200");
  await confirmSettings(page);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await page
    .getByTestId("day-1")
    .getByRole("button", { name: /^Bruno.*ver ações$/ })
    .click();
  await page.getByRole("button", { name: /Marcar falta ou férias/ }).click();
  const absence = page.getByRole("dialog");
  await expect(absence.getByLabel("Quem vai faltar")).toHaveValue("F2");
  await expect(absence.getByLabel("Primeiro dia")).toHaveValue("2026-11-17");
  await absence.getByRole("button", { name: "Ver impacto", exact: true }).click();
  await absence
    .getByLabel("Justificativa para autorizar cobertura menor")
    .fill("Gestor vai cobrir com hora extra.");
  await absence.getByRole("button", { name: "Confirmar alteração" }).click();
  await expect(absence).toHaveCount(0);
  await expect(page.getByTestId("day-1")).toContainText("3 em serviço · mínimo de 4");
  await page
    .getByTestId("day-1")
    .getByRole("button", { name: "Atenção · resolver", exact: true })
    .click();
  const cover = page.getByRole("dialog");
  await cover.getByRole("button", { name: /Cobrir com hora extra/ }).click();
  await expect(cover.locator(".before-after")).toContainText("chamada extra");
  await expect(cover.locator(".before-after")).toContainText("3 → 4");
  await expect(cover.locator(".before-after")).toContainText("R$");
  await cover
    .getByLabel("Entendo os alertas de descanso e horas desta chamada.")
    .check();
  await cover.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(cover).toHaveCount(0);
  await expect(page.getByTestId("day-1")).toContainText("4 em serviço · mínimo de 4");
  await expect(page.getByTestId("day-1")).toContainText("chamada extra");
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  const report = page.getByTestId("report-sheet");
  await expect(report).toContainText("Ana");
  for (const forbidden of ["R$", "hora extra", "salário", "custo", "2.200", "2200"])
    await expect(report).not.toContainText(forbidden);
  await page.goto("/#gestao");
  const section = page.getByRole("region", { name: "Horas extras e custo" });
  await expect(section).toContainText("5h de hora extra prevista");
  await expect(section).toContainText("75,00");
  await page.screenshot({
    path: path.join(artifacts, "gestao-horas-extras.png"),
    fullPage: true,
  });
});

test("V03 · precisa de +1 pessoa: contratar × hora extra, com e sem salário", async ({
  page,
}) => {
  await onboard(page, {
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa"],
    regime: /5×2 ·/,
    sunday: true,
    rest: /^Folgas que giram/,
    weeklyHours: "40",
    minimum: "4",
  });
  await expect(page.locator(".diagnosis-card")).toContainText(
    "Precisa de +1 pessoa para cumprir os mínimos sem hora extra",
  );
  await expect(page.locator(".week-status")).toContainText("4 de 7 dias cobertos");
  await page
    .getByRole("button", { name: "Comparar contratar × hora extra", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Mínimo pela conta");
  await expect(dialog).toContainText("Plano conferido");
  await expect(dialog).toContainText("Com reserva para férias e faltas");
  // The ways to reach the minimum: one suggested, the others one tap away.
  const options = dialog.getByRole("region", { name: "Como cobrir a falta de gente" });
  await expect(options).toContainText("Como ter o mínimo todos os dias");
  await expect(
    options
      .getByRole("list", { name: "Pessoas por dia: na escala e no mínimo" })
      .getByRole("listitem"),
  ).toHaveCount(7);
  await expect(options.getByRole("article", { name: /^Sugerido: / })).toHaveCount(1);
  await options.getByRole("button", { name: /^Ver as outras/ }).click();
  // Without a salary, costs read as shares of a salary.
  await expect(options.getByRole("article", { name: /Contratar 1 pessoa$/ })).toContainText(
    "≈ 1 salário por mês",
  );
  const calls = options.getByRole("article", {
    name: /Chamar em dia de folga \(hora extra\)$/,
  });
  await expect(calls).toContainText("por mês");
  await expect(calls).not.toContainText("sem custo");
  await expect(options).toContainText("Informar o salário para ver em reais");
  await dialog
    .getByRole("button", { name: "Informar salário para estimar custo das horas extras" })
    .first()
    .click();
  await page.getByLabel("Salário-base padrão da equipe (R$ por mês)").fill("2000");
  await confirmSettings(page);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await page
    .getByRole("button", { name: "Comparar contratar × hora extra", exact: true })
    .click();
  const reopened = page
    .getByRole("dialog")
    .getByRole("region", { name: "Como cobrir a falta de gente" });
  await reopened.getByRole("button", { name: /^Ver as outras/ }).click();
  await expect(reopened.getByRole("article", { name: /Contratar 1 pessoa$/ })).toContainText(
    "2.000,00",
  );
  await page.screenshot({ path: path.join(artifacts, "contratar-x-hora-extra.png") });
});

test("V04 · folga cíclica para híbrida com vigência, comparativo e semana publicada intacta", async ({
  page,
}) => {
  await onboard(page, {
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio"],
    regime: /6×1 ·/,
    sunday: true,
    rest: /^Folgas que giram/,
  });
  await expect(page.locator(".rhythm-line")).toContainText(
    "Folgas que giram toda semana",
  );
  await page.goto("/#relatorio");
  await page.getByRole("button", { name: "Marcar como publicada", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const published = (await readState(page)).publications[0];
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Horários e regras" }).click();
  const compare = page.getByRole("region", {
    name: "Comparação entre folga fixa e folga que gira",
  });
  await expect(compare).toContainText("Maior sequência de trabalho");
  await expect(compare.getByRole("row", { name: /Giram toda semana/ })).toContainText(
    "atenção",
  );
  await page.getByRole("radio", { name: /^Folga fixa \+ domingo revezado/ }).check();
  await page.getByLabel("Com que frequência").selectOption("2");
  await expect(
    compare.getByRole("row", { name: /Fixa \+ revezamento a cada 2 semanas/ }),
  ).toContainText("6 dias");
  await page
    .getByLabel("Aplicar regras a partir de (segunda-feira)", { exact: true })
    .fill("2027-01-11");
  await page.getByRole("button", { name: "Revisar alterações", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Folga fixa + domingo livre a cada 15 dias",
  );
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await readState(page)).publications[0]).toEqual(published);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".rhythm-line")).toContainText(
    "Folgas que giram toda semana",
  );
  await expect(page.locator(".week-status")).toContainText("Enviada · v1");
  await page.getByLabel("Ir para data").fill("2027-01-11");
  await expect(page.locator(".rhythm-line")).toContainText(
    "Folga fixa + domingo livre a cada 15 dias",
  );
  await expect(page.getByTestId("day-6").locator(".rest-area .person")).toHaveCount(3);
  await page.goto("/#ciclo");
  await page.getByRole("button", { name: "Rodízio", exact: true }).click();
  await expect(page.locator(".rhythm-banner")).toBeVisible();
  await expect(page.locator(".equity-panel")).toContainText("domingos livres");
  await page.screenshot({
    path: path.join(artifacts, "agenda-folgas-domingo.png"),
    fullPage: true,
  });
});

test("V05 · semana, ações, comparativo e regras cabem de 360 a 430 px e usam bem o desktop", async ({
  page,
}) => {
  await onboard(page, {
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa"],
    regime: /5×2 ·/,
    sunday: true,
    weeklyHours: "40",
    minimum: "4",
  });
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 860 });
    await noOverflow(page, `semana ${width}`);
    await page
      .getByTestId("day-0")
      .getByRole("button", { name: /ver ações$/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      `ações ${width}`,
    ).toBe(true);
    const target = dialog.getByRole("button", { name: /Trocar folga/ });
    const box = await target.boundingBox();
    expect(box!.height, "área de toque").toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Comparar contratar × hora extra", exact: true })
      .click();
    expect(
      await page
        .getByRole("dialog")
        .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      `comparativo ${width}`,
    ).toBe(true);
    await page.keyboard.press("Escape");
  }
  await page.screenshot({
    path: path.join(artifacts, "semana-430.png"),
    fullPage: true,
  });
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Horários e regras" }).click();
  await noOverflow(page, "regras 430");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  // Desktop: the four summary tiles share one row.
  const tiles = page.locator(".week-status > *");
  await expect(tiles).toHaveCount(4);
  const tops = await tiles.evaluateAll((items) =>
    items.map((item) => Math.round(item.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  await page.screenshot({
    path: path.join(artifacts, "semana-desktop-1440.png"),
    fullPage: true,
  });
});

test("V06 · base local da versão anterior abre, guarda cópia antes de atualizar e preserva dados", async ({
  page,
}) => {
  // A static file of the same origin: no app code runs while the old base is
  // created. A bare SVG has no <link rel="icon">, so Chrome asks for
  // /favicon.ico; answer it here so the console stays clean.
  await page.route("**/favicon.ico", (route) =>
    route.fulfill({ status: 204, body: "" }),
  );
  await page.goto("/icon.svg");
  const legacy = { ...seedData(), schemaVersion: 1 as const };
  legacy.settings.setupCompletedAt = "2026-11-16T11:00:00.000Z";
  legacy.settings.companyName = "Base da versão 2.0";
  await page.evaluate(
    (data) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas", 20);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore("state", { keyPath: "id" });
          db.createObjectStore("recoveryBackups", { keyPath: "id" }).createIndex(
            "createdAt",
            "createdAt",
          );
          db.createObjectStore("reports", { keyPath: "publicationId" }).createIndex(
            "createdAt",
            "createdAt",
          );
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("state", "readwrite");
          tx.objectStore("state").put({ id: "main", data });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    legacy,
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText("Diego");
  const state = await readState(page);
  expect(state.modelVersions).toEqual(legacy.modelVersions);
  expect(state.employees).toEqual(legacy.employees);
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Dados e backup", exact: true }).click();
  await page.getByRole("button", { name: "Ver cópias de recuperação" }).click();
  await expect(page.getByRole("dialog")).toContainText("Base da versão 2.0");
  await expect(page.getByRole("dialog")).toContainText("Antes da atualização");
});
