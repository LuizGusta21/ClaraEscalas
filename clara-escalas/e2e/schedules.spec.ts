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
  test(`J01 · equipe, jornada própria e filtro no painel (${viewport.width})`, async ({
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
    const section = page.getByRole("region", { name: "Equipes e jornadas" });
    await section.getByText("Mostrar opções de equipe e horário próprio").click();
    await section.getByLabel("Equipe de Lia").fill("Manhã");
    await section.getByRole("button", { name: "Salvar equipes" }).click();
    await expect.poll(async () => (await readState(page)).employees[0].team).toBe("Manhã");
    await section.getByLabel("Para quem").selectOption({ label: "Equipe Manhã" });
    await section.getByLabel("A partir de (segunda)").fill("2026-12-07");
    await section.getByRole("button", { name: "Salvar jornada" }).click();
    await expect(section).toContainText("08:00 – 14:00");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await menu();
    await page.getByRole("button", { name: /^(Semana|Escala)/ }).first().click();
    await page.getByLabel("Ir para data").fill("2026-12-07");
    const panel = page.getByRole("region", { name: "Horas da equipe" });
    await panel.getByLabel("Equipe").selectOption("Manhã");
    await expect(panel).toContainText("28h45 de 40h contratadas");
    expect(errors).toEqual([]);
  });
