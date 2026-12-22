import { test, expect, type Page } from "@playwright/test";
import { openConfiguredWorkspace, openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";
import type { Model } from "../src/domain/types";

const weekdayShift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const saturdayShift = { start: "08:00", end: "13:00", breakMinutes: 0 };

function regimeWorkspace(
  mode: Model,
  count: number,
  options: {
    openDays?: number[];
    workDays?: number;
    rhythm?: "fixed" | "rotating" | "hybrid";
  } = {},
) {
  const names = Array.from({ length: count }, (_, i) => `Pessoa ${i + 1}`);
  const openDays = options.openDays ?? [0, 1, 2, 3, 4, 5, 6];
  const workDays =
    options.workDays ?? (mode === "4X3" ? 4 : mode === "6X1" ? 6 : 5);
  const data = createWorkspace({
    companyName: "Equipe flexível",
    names,
    slotEmployees: names.map((_, i) => i),
    mode,
    startDate: "2027-01-04",
    weekdayShift,
    saturdayShift,
    dayShifts: legacyDayShifts(weekdayShift, saturdayShift),
    openDays,
    rest: {
      rhythm: options.rhythm ?? "rotating",
      everyWeeks: 1,
      workDays,
    },
    holidayScope: "national",
    experienceLevel: "complete",
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  data.settings.setupCompletedAt = new Date().toISOString();
  return data;
}

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const [mode, regime, hours] of [
  ["5X2", "5×2", ["37h"]],
  ["4X3", "4×3", ["29h", "32h"]],
  ["6X1", "6×1", ["45h"]],
] as const) {
  test(`${regime}: domingo aberto, sete dias, relatório e persistência`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await openWorkspace(page, regimeWorkspace(mode, 2));
    await page.getByLabel("Ir para data").fill("2027-01-04");
    await expect(page.locator(".day-card")).toHaveCount(7);
    await expect(page.locator(".day-card:not(.closed)")).toHaveCount(7);
    await page.getByRole("button", { name: "Por pessoa", exact: true }).click();
    await expect(page.locator(".week-matrix thead")).toContainText("Dom");
    for (const value of hours)
      await expect(page.locator(".week-matrix")).toContainText(value);
    expect(await fitsWidth(page)).toBe(true);
    await page.reload();
    await page.getByLabel("Ir para data").fill("2027-01-04");
    await page.goto("/#relatorio");
    await expect(page.getByTestId("report-sheet")).toContainText("Domingo");
    await expect(page.getByTestId("report-sheet")).toContainText(
      "Folgas que giram toda semana",
    );
    await expect(page.getByTestId("report-sheet")).not.toContainText(
      "undefined",
    );
    await page.goto("/#gestao");
    await expect(page.getByText("Cíclica semanal", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("4×3 com folgas fixas: troca folgas, publica e exporta os sete dias", async ({
  page,
}) => {
  await openWorkspace(page, regimeWorkspace("4X3", 7, { rhythm: "fixed" }));
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByTestId("day-6").locator(".day-people")).toContainText(
    "Trabalham 4",
  );
  await page.getByRole("button", { name: "Trocar folga", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Primeira pessoa", exact: true })
    .selectOption("F1");
  await page
    .getByRole("combobox", { name: "Trocar com", exact: true })
    .selectOption("F2");
  await page.getByRole("button", { name: "Ver impacto", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Mudanças agora");
  await page
    .getByLabel("Entendo e aceito que a equidade ficará pendente.")
    .check();
  await page
    .getByRole("button", { name: "Confirmar alteração", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/#relatorio");
  await expect(page.getByTestId("report-sheet")).toContainText("Domingo");
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar imagem PNG", exact: true })
    .click();
  const file = await downloading;
  await file.saveAs("artifacts/relatorio-4x3.png");
  await page
    .getByRole("button", { name: "Marcar como publicada", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sim, já compartilhei", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("report-sheet")).toContainText("Folgas fixas");
});

test("semana personalizada: 3 dias por pessoa em loja aberta seg, qua, sex e dom", async ({
  page,
}) => {
  await openWorkspace(
    page,
    regimeWorkspace("CUSTOM", 2, {
      openDays: [0, 2, 4, 6],
      workDays: 3,
      rhythm: "rotating",
    }),
  );
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".day-card:not(.closed)")).toHaveCount(4);
  await page.goto("/#gestao");
  await expect(
    page.getByRole("region", { name: "Distribuição por colaborador" }),
  ).toContainText("Folgas domingo");
  await expect(
    page.getByRole("region", { name: "Distribuição por colaborador" }),
  ).toContainText("24h");
  await page
    .getByRole("button", { name: /^(Ciclo|Período) · 2 semanas$/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Distribuição por colaborador" }),
  ).toContainText("48h");
  await page.reload();
  await expect(page.getByText("Cíclica semanal", { exact: true })).toBeVisible();
});

test("migra cadastro existente para 4×3, abre o domingo à noite com vigência e mantém o histórico", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openConfiguredWorkspace(page);
  // 2.15: old #modelos redirects to #escala (Montar escala).
  await page.goto("/#modelos");
  await expect(page).toHaveURL(/#escala$/);
  await expect(
    page.getByRole("heading", { name: "Montar escala", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Quem trabalha e a regra de cada um/ })
    .click();
  await page
    .getByRole("button", { name: "Ajustar a regra de toda a equipe" })
    .click();
  await page
    .getByRole("radio", { name: "4 dias de trabalho por semana" })
    .check();
  await page.getByRole("radio", { name: "Outra data" }).check();
  await page.getByLabel("Aplicar a partir de (segunda-feira)").fill("2027-01-04");
  await expect(
    page.getByRole("button", { name: "Salvar escala", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  await page.getByRole("button", { name: "Salvar escala", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar escala", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Schedule Sunday open from 2027-01-11 while keeping 2027-01-04 Sunday closed.
  await page.getByRole("button", { name: /Quando a empresa funciona/ }).click();
  await page.getByRole("button", { name: "Abre: Domingo", exact: true }).click();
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

  const saved = await readState(page);
  expect(saved.modelVersions.length).toBe(3);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByTestId("day-6")).toContainText("Unidade fechada");
  await page.getByLabel("Ir para data").fill("2027-01-11");
  await expect(page.getByTestId("day-6")).not.toContainText("Unidade fechada");

  await page.getByRole("button", { name: "Usar tema escuro" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await fitsWidth(page)).toBe(true);
  expect(errors).toEqual([]);
});
