import { test, expect } from "@playwright/test";
import { openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";

test("cadastro noturno com limites individuais, relatório e ajustes persistem no celular", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const nightShift = { start: "22:00", end: "06:00", breakMinutes: 60 };
  const base = createWorkspace({
    companyName: "Operação Noturna",
    names: ["Ana", "Bruno"],
    slotEmployees: [0, 1],
    mode: "5X2",
    startDate: "2027-01-04",
    weekdayShift: nightShift,
    saturdayShift: nightShift,
    dayShifts: legacyDayShifts(nightShift, nightShift),
    openDays: [0, 1, 2, 3, 4, 5],
    rest: { rhythm: "rotating", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 40,
    employeeWeeklyHours: [30, undefined],
    holidayScope: "national",
    experienceLevel: "complete",
  });
  base.dismissedHolidays = base.holidays.map((h) => h.id);
  base.settings.setupCompletedAt = new Date().toISOString();

  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page, base);
  await page.getByRole("button", { name: "Usar tema escuro" }).click();
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.getByText(/Excesso de 5h/).first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await page.goto("/#gestao");
  await page
    .getByRole("button", { name: /^(Ciclo|Período) · 2 semanas$/ })
    .click();
  const excesses = page.getByRole("region", {
    name: "Excessos de horas semanais",
  });
  await expect(excesses.getByRole("row")).toHaveCount(3);
  await expect(excesses).toContainText("Ana");
  await expect(excesses).not.toContainText("Bruno");

  await page.goto("/#relatorio");
  await expect(page.locator(".report-sheet")).toContainText("06:00 (+1 dia)");

  // Adjust future shift via Montar escala (#escala) and verify persistence.
  await page.goto("/#escala");
  await page.getByRole("button", { name: /Quando a empresa funciona/ }).click();
  await page.getByRole("radio", { name: "Outra data" }).check();
  await page.getByLabel("Aplicar a partir de (segunda-feira)").fill("2027-02-01");
  await page.getByRole("button", { name: "Salvar escala", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar escala", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await readState(page);
  expect(saved.modelVersions.length).toBe(2);
  expect(saved.modelVersions.at(-1)!.effectiveFrom).toBe("2027-02-01");
  expect(errors).toEqual([]);
});
