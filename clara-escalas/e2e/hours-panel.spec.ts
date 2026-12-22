import { test, expect, type Page } from "@playwright/test";
import { openWorkspace } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import type { AppData } from "../src/domain/types";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const names = ["Lia", "Davi", "Rosa", "Téo", "Bia"];

function base(level: "essential" | "guided" | "complete" = "essential") {
  const data = createWorkspace({
    companyName: "Padaria do Bairro",
    names,
    slotEmployees: names.map((_, index) => index),
    mode: "5X2",
    startDate: "2026-11-30",
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6], workDays: 5 },
    contractWeeklyHours: 40,
    holidayScope: "national",
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  data.settings.setupCompletedAt = new Date().toISOString();
  data.settings.experienceLevel = level;
  return data;
}
const panel = (page: Page) =>
  page.getByRole("region", { name: "Horas da equipe" });
async function open(page: Page, data: AppData) {
  await openWorkspace(page, data);
  await page.getByLabel("Ir para data").fill("2026-12-07");
}

/** Lowest text contrast inside the panel, against the nearest painted background. */
const lowestContrast = (page: Page) =>
  panel(page).evaluate((root) => {
    const parse = (color: string) => color.match(/[\d.]+/g)!.map(Number);
    const light = ([r, g, b]: number[]) => {
      const channel = (v: number) =>
        v / 255 <= 0.03928
          ? v / 255 / 12.92
          : ((v / 255 + 0.055) / 1.055) ** 2.4;
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const backgroundOf = (element: Element | null): number[] => {
      for (let node = element; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color.length < 4 || color[3] > 0.5) return color;
      }
      return [255, 255, 255];
    };
    let lowest = 21;
    for (const element of root.querySelectorAll("*")) {
      const own = [...element.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent!.trim(),
      );
      if (!own) continue;
      const a = light(parse(getComputedStyle(element).color));
      const b = light(backgroundOf(element));
      lowest = Math.min(
        lowest,
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      );
    }
    return lowest;
  });

for (const level of ["essential", "guided", "complete"] as const)
  test(`H01 · semana mostra escaladas, contratadas e sem uso (${level})`, async ({
    page,
  }) => {
    await open(page, base(level));
    await expect(panel(page)).toContainText("184h de 200h contratadas");
    await expect(panel(page)).toContainText("16h sem uso");
    await expect(panel(page)).toContainText("Davi 32h (folga extra)");
    await expect(panel(page)).toContainText("Bia 32h (folga extra)");
    await expect(
      page.getByRole("heading", { name: "Quem trabalha e quem folga" }),
    ).toBeVisible();
  });

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 360, height: 800 },
])
  test(`H02 · mês por pessoa, setas e volta para a semana (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await open(page, base());
    await panel(page).getByRole("button", { name: "Mês", exact: true }).click();
    await expect(panel(page)).toContainText("dezembro de 2026");
    await expect(panel(page)).toContainText("de 800h contratadas");
    const table = panel(page).getByRole("table");
    await expect(table).toContainText("Davi");
    // 2.13: the month opens inside the hours card; the week stays on screen.
    await expect(
      page.getByRole("heading", { name: "Quem trabalha e quem folga" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(table.getByRole("rowheader", { name: "Lia" })).toHaveCSS(
      "position",
      "sticky",
    );
    await panel(page).getByRole("button", { name: "Próximo mês" }).click();
    await expect(panel(page)).toContainText("janeiro de 2027");
    await panel(page).getByRole("button", { name: "Mês anterior" }).click();
    await panel(page)
      .getByRole("button", { name: /Abrir a semana de 14/ })
      .click();
    await expect(page.getByLabel("Ir para data")).toHaveValue("2026-12-14");
    await expect(
      page.getByRole("heading", { name: "Quem trabalha e quem folga" }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });

for (const theme of ["light", "dark"])
  test(`H03 · contraste AA no painel (${theme})`, async ({ page }) => {
    await page.addInitScript(
      (value) => localStorage.setItem("clara-theme", value),
      theme,
    );
    await open(page, base());
    await expect(panel(page)).toContainText("contratadas");
    expect(await lowestContrast(page)).toBeGreaterThanOrEqual(4.5);
    await panel(page).getByRole("button", { name: "Mês", exact: true }).click();
    await expect(panel(page).getByRole("table")).toBeVisible();
    expect(await lowestContrast(page)).toBeGreaterThanOrEqual(4.5);
  });

test("H04 · sem carga cadastrada não inventa máximo, e o relatório não leva o painel", async ({
  page,
}) => {
  const data = base();
  delete data.settings.contractWeeklyHours;
  await open(page, data);
  await expect(panel(page)).toContainText("5 pessoas sem carga semanal");
  await expect(panel(page)).not.toContainText("contratadas");
  await panel(page)
    .getByRole("button", { name: "Definir em Montar escala" })
    .click();
  await expect(page).toHaveURL(/#escala$/);
  await expect(
    page.getByRole("button", { name: /Quem trabalha e a regra de cada um/ }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.goto("/#relatorio");
  await expect(
    page.getByRole("heading", {
      name: /Relatório da equipe|Revise antes de enviar/,
    }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("contratadas");
});
