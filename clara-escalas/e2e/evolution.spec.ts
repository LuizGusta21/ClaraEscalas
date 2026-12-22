import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { openConfiguredWorkspace, openWorkspace, readState } from "./fixtures";
import { seedData } from "../src/domain/seed";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";

const artifacts = path.resolve("artifacts");
const errors = new WeakMap<Page, string[]>();
const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };

async function noOverflow(page: Page, label: string) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    label,
  ).toBe(true);
}
async function confirmSettings(page: Page) {
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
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
  await dialog.getByRole("button", { name: "Ver como fica", exact: true }).click();
  await expect(dialog.locator(".before-after")).toContainText("08:00 – 17:00");
  await expect(dialog.locator(".before-after")).toContainText("08:00 – 12:00");
  await expect(dialog.locator(".before-after")).toContainText("37h → 33h");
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
  const data = seedData();
  data.settings.setupCompletedAt = new Date().toISOString();
  data.settings.contractWeeklyHours = 40;
  await openWorkspace(page, data);
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Custos e horas extras" }).click();
  await page
    .getByLabel("Salário-base padrão da equipe (R$ por mês)")
    .fill("2200");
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
  await absence
    .getByRole("button", { name: "Ver impacto", exact: true })
    .click();
  await absence
    .getByLabel("Justificativa para autorizar cobertura menor")
    .fill("Gestor vai cobrir com hora extra.");
  await absence.getByRole("button", { name: "Confirmar alteração" }).click();
  await expect(absence).toHaveCount(0);
  await expect(page.getByTestId("day-1").locator("footer")).toContainText(
    "3 de 4 pessoas",
  );
  await page
    .getByTestId("day-1")
    .getByRole("button", { name: /Chamar alguém/ })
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
  await expect(page.getByTestId("day-1").locator("footer")).toHaveCount(0);
  await expect(page.getByTestId("day-1")).toContainText("chamada extra");
  await page
    .getByRole("button", { name: "Enviar para a equipe", exact: true })
    .click();
  const report = page.getByTestId("report-sheet");
  await expect(report).toContainText("Ana");
  for (const forbidden of [
    "R$",
    "hora extra",
    "salário",
    "custo",
    "2.200",
    "2200",
  ])
    await expect(report).not.toContainText(forbidden);
  await page.goto("/#gestao");
  const section = page.getByRole("region", { name: "Horas extras e custo" });
  await expect(section).toContainText("5h de hora extra prevista");
  await expect(section).toContainText("75,00");
});

test("V03 · precisa de +1 pessoa: contratar × hora extra, com e sem salário", async ({
  page,
}) => {
  const data = createWorkspace({
    companyName: "Mercadinho Bom Preço",
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa"],
    slotEmployees: [0, 1, 2, 3, 4],
    mode: "5X2",
    startDate: "2027-01-04",
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    coverage: [4, 4, 4, 4, 4, 4, 4],
    rest: { rhythm: "rotating", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
    experienceLevel: "complete",
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  data.settings.setupCompletedAt = new Date().toISOString();
  await openWorkspace(page, data);
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".wk-status")).toContainText("Falta gente");
  await page.goto("/#planejamento");
  const capacity = page.getByRole("region", { name: "Sua equipe dá conta?" });
  await expect(capacity).toContainText(/salário|Contratar/);
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Custos e horas extras" }).click();
  await page
    .getByLabel("Salário-base padrão da equipe (R$ por mês)")
    .fill("2000");
  await confirmSettings(page);
  await page.goto("/#planejamento");
  const afterSalary = page.getByRole("region", { name: "Sua equipe dá conta?" });
  await expect(afterSalary).toContainText("1.200,00");
  await afterSalary.getByRole("button", { name: /Ver as outras \d+ opções/ }).click();
  await expect(afterSalary).toContainText("2.000,00");
});

test("V04 · folga cíclica para híbrida com vigência e semana publicada intacta", async ({
  page,
}) => {
  const data = createWorkspace({
    companyName: "Mercadinho Bom Preço",
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio"],
    slotEmployees: [0, 1, 2, 3, 4, 5],
    mode: "5X2",
    startDate: "2027-01-04",
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    coverage: [3, 3, 3, 3, 3, 3, 3],
    rest: { rhythm: "rotating", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
    experienceLevel: "complete",
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  data.settings.setupCompletedAt = new Date().toISOString();
  await openWorkspace(page, data);
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await page.goto("/#relatorio");
  await page
    .getByRole("button", { name: "Marcar como publicada", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const published = (await readState(page)).publications[0];

  await page.goto("/#escala");
  await page
    .getByRole("button", {
      name: /Como as folgas mudam de uma semana para a outra/,
    })
    .click();
  await page
    .getByRole("radio", { name: /Fixas, com fim de semana em rodízio/i })
    .check();
  await page.getByRole("radio", { name: "Outra data" }).check();
  await page.getByLabel("Aplicar a partir de (segunda-feira)").fill("2027-01-11");
  await expect(
    page.getByRole("button", { name: "Salvar escala", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  await page.getByRole("button", { name: "Salvar escala", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar escala", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await readState(page)).publications[0]).toEqual(published);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".publication-strip")).toContainText(
    "A versão 1 está protegida",
  );
  await page.getByLabel("Ir para data").fill("2027-01-11");
  await expect(page.locator(".publication-strip")).toHaveCount(0);
});

test("V05 · semana, ações e Montar escala cabem de 360 a 430 px e usam bem o desktop", async ({
  page,
}) => {
  const data = createWorkspace({
    companyName: "Mercadinho Bom Preço",
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa"],
    slotEmployees: [0, 1, 2, 3, 4],
    mode: "5X2",
    startDate: "2027-01-04",
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    coverage: [4, 4, 4, 4, 4, 4, 4],
    rest: { rhythm: "rotating", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
    experienceLevel: "complete",
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  data.settings.setupCompletedAt = new Date().toISOString();
  await openWorkspace(page, data);
  await page.getByLabel("Ir para data").fill("2027-01-04");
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
      await dialog.evaluate(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
      `ações ${width}`,
    ).toBe(true);
    const target = dialog.getByRole("button", { name: /Trocar folga/ });
    const box = await target.boundingBox();
    expect(box!.height, "área de toque").toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
  }
  await page.goto("/#escala");
  await noOverflow(page, "escala 430");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".wk-status")).toHaveCount(1);
});

test("V06 · base local da versão anterior abre, guarda cópia antes de atualizar e preserva dados", async ({
  page,
}) => {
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
          db.createObjectStore("reports", {
            keyPath: "publicationId",
          }).createIndex("createdAt", "createdAt");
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
  await expect(page.getByTestId("day-5").locator(".rest-area")).toContainText(
    "Diego",
  );
  const state = await readState(page);
  expect(state.modelVersions).toEqual(legacy.modelVersions);
  expect(state.employees).toEqual(legacy.employees);
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Dados e backup", exact: true }).click();
  await page.getByRole("button", { name: "Ver cópias de recuperação" }).click();
  await expect(page.getByRole("dialog")).toContainText("Base da versão 2.0");
  await expect(page.getByRole("dialog")).toContainText("Antes da atualização");
});
