import { test, expect } from "@playwright/test";
import { openConfiguredWorkspace, openWorkspace, readState, signup } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";

test("D01 · cadastro com domingo aberto cria escala com domingo livre e painel de domingos", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await signup(page, {
    company: "Padaria do Bairro",
    segment: "Padaria ou confeitaria",
    names: ["Lia", "Davi", "Rosa", "Téo", "Bia"],
    atOnce: 2,
    startDate: "2027-01-04",
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.getByLabel("Ir para data").fill("2027-01-04");
  const panel = page.locator(".sunday-panel");
  await expect(panel).toContainText("Domingo, 10 de janeiro");
  await expect(panel).toContainText("regra: 1 domingo livre a cada 3 semanas");
  const saved = await readState(page);
  expect(saved.settings.sundayRestWeeks).toBe(3);
  expect(saved.modelVersions[0].restPlan?.openDays).toContain(6);
  expect(errors).toEqual([]);
});

test("D02 · empresa com rodízio de seg a sáb abre aos domingos com vigência, sem mudar semanas anteriores", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openConfiguredWorkspace(page);
  await page.getByLabel("Ir para data").fill("2026-11-16");
  const strip = page.locator(".sunday");
  await expect(strip).toContainText("fechado");
  await strip.getByRole("button", { name: "Abrir aos domingos" }).click();
  await expect(
    page.getByRole("heading", { name: "Montar escala", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Abre: Domingo", exact: true }).click();
  await page.getByRole("radio", { name: "Outra data" }).check();
  const effective = "2027-01-04";
  await page.getByLabel("Aplicar a partir de (segunda-feira)").fill(effective);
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
  expect(saved.modelVersions[0].mode).toBe("M2");
  const latest = saved.modelVersions.at(-1)!;
  expect(latest.effectiveFrom).toBe(effective);
  expect(latest.restPlan?.openDays).toContain(6);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill(effective);
  await expect(page.locator(".sunday-panel")).toBeVisible();
  await expect(page.locator(".day-card.sunday-card")).toHaveCount(1);
  // Weeks before the rule keep Sunday closed.
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.locator(".sunday")).toContainText("fechado");
  await expect(page.locator(".sunday-panel")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("D03 · domingos seguidos: aviso na semana em que a regra estoura e atalho para a pessoa", async ({
  page,
}) => {
  const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
  const names = ["Ana", "Beto", "Cida", "Dani", "Edu", "Fia", "Gil"];
  const fixedSunday = createWorkspace({
    companyName: "Padaria do Bairro",
    names,
    slotEmployees: names.map((_, index) => index),
    mode: "6X1",
    startDate: "2027-01-04",
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: legacyDayShifts(shift, shift),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "fixed", everyWeeks: 1, workDays: 6 },
    sundayRestWeeks: 3,
    contractWeeklyHours: 42,
    holidayScope: "national",
    experienceLevel: "complete",
  });
  fixedSunday.dismissedHolidays = fixedSunday.holidays.map((h) => h.id);
  await openWorkspace(page, fixedSunday);
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".sunday-panel-soon")).toContainText(
    "chega a 3 seguidos em 24/01",
  );
  await page.getByLabel("Ir para data").fill("2027-01-18");
  const alert = page.locator(".sunday-panel-alert");
  await expect(alert).toContainText("3º domingo seguido");
  await expect(alert).toContainText("1 domingo livre a cada 3 semanas");
  const person = page.locator(".sunday-person.attention").first();
  await expect(person).toContainText("fora da regra");
  await person.click();
  await expect(page.getByRole("dialog")).toContainText("24/01");
});
