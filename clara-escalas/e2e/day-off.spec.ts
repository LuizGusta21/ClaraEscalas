import { test, expect } from "@playwright/test";
import { openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const names = ["Lia", "Davi", "Rosa", "Téo", "Bia"];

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
  test(`F01 · folga avulsa com compensação e desfazer (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await openWorkspace(page, base());
    await page.getByLabel("Ir para data").fill("2026-12-07");
    await page.getByRole("button", { name: "Por pessoa", exact: true }).click();
    await page
      .getByRole("button", { name: /^Lia, .*minutos de intervalo\. Ver ações$/ })
      .first()
      .click();
    await page.getByRole("button", { name: /Dar folga neste dia/ }).click();
    await page.getByLabel("Compensar em").selectOption({ index: 1 });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Ver como fica", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText("Folga avulsa");
    const acknowledge = page.getByLabel(/Entendo os alertas/);
    if (await acknowledge.count()) await acknowledge.check();
    const reason = page.getByLabel("Justificativa para manter cobertura menor");
    if (await reason.count()) await reason.fill("Consulta combinada");
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(
      page.getByRole("button", { name: /^Lia, .*: Folga avulsa\. Ver ações$/ }),
    ).toHaveCount(1);
    const saved = (await readState(page)).events;
    expect(saved.map((event) => event.kind)).toEqual(["dayoff"]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page
      .getByRole("button", { name: /^Lia, .*: Folga avulsa\. Ver ações$/ })
      .click();
    await page.getByRole("button", { name: /Cancelar a folga avulsa/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Desfazer|Confirmar/ })
      .last()
      .click();
    await expect(
      page.getByRole("button", { name: /Folga avulsa\. Ver ações$/ }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });
