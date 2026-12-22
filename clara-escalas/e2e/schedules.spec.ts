import { test, expect } from "@playwright/test";
import { openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const names = ["Lia", "Davi", "Rosa"];

function base() {
  const data = createWorkspace({
    companyName: "Padaria do Bairro",
    names,
    slotEmployees: names.map((_, index) => index),
    mode: "5X2",
    startDate: "2026-11-30",
    weekdayShift: shift,
    saturdayShift: shift,
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  data.settings.setupCompletedAt = new Date().toISOString();
  return data;
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 360, height: 800 },
])
  test(`J01 · horário próprio pela lista da equipe e filtro por turno (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await openWorkspace(page, base());
    const menu = async () => {
      if (viewport.width < 500)
        await page.getByRole("button", { name: "Abrir menu" }).click();
    };
    await menu();
    await page.getByRole("button", { name: /^Equipe/ }).first().click();
    // 2.13: one list of people; each one's hours open from the same row.
    const people = page.getByRole("region", { name: /^Pessoas da equipe/ });
    await people.getByRole("button", { name: "Ajustar horário de Lia" }).click();
    const dialog = page.getByRole("dialog");
    const from = await dialog.getByLabel("A partir de").inputValue();
    await dialog.getByRole("radio", { name: "Outro horário" }).check();
    await dialog.getByLabel("Entrada", { exact: true }).fill("08:00");
    await dialog.getByLabel(/^Saída/).fill("14:00");
    await dialog.getByLabel("Intervalo (min)").fill("15");
    await dialog.getByRole("button", { name: "Salvar horário de Lia" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(people).toContainText("08:00 – 14:00");
    const saved = await readState(page);
    expect(saved.settings.standingShifts?.at(-1)).toMatchObject({
      effectiveFrom: from,
      shift: { start: "08:00", end: "14:00", breakMinutes: 15 },
    });
    // The old per-person label is no longer asked for.
    await expect(page.getByText("Equipes e jornadas")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await menu();
    await page.getByRole("button", { name: /^(Semana|Escala)/ }).first().click();
    await page.getByLabel("Ir para data").fill(from);
    const panel = page.getByRole("region", { name: "Horas da equipe" });
    const filter = panel.getByLabel("Turno");
    const own = (await filter
      .locator("option", { hasText: "08:00 – 14:00" })
      .textContent())!.trim();
    await filter.selectOption({ label: own });
    await expect(panel).toContainText("28h45 de 40h contratadas");
    expect(errors).toEqual([]);
  });
