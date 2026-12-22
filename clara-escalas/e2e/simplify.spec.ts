import { test, expect, type Page } from "@playwright/test";
import { openConfiguredWorkspace, openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import { applyLunchDraft } from "../src/domain/breaks";
import { addDays, mondayOf, todayCivil } from "../src/domain/dates";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const names = ["Ana", "Bia", "Caio"];
const nextMonday = addDays(mondayOf(todayCivil()), 7);

/** Three people, one to spare every day, all at lunch at 12:00 from next week. */
function lunchTogether() {
  const data = createWorkspace({
    companyName: "Café da Praça",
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
  data.modelVersions[0].coverage = [1, 1, 1, 1, 1, 1, 1];
  return applyLunchDraft(
    data,
    Object.fromEntries(
      data.employees.map((employee) => [
        employee.id,
        { start: "12:00", minutes: 60 },
      ]),
    ),
    nextMonday,
  );
}

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
])
  test(`R01 · almoço: da sugestão ao escalonamento salvo (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await openWorkspace(page, lunchTogether());

    // Sugestões names the moment and the people, and opens the right place.
    await page.goto("/#sugestoes");
    const now = page.getByRole("list", { name: "O que resolver agora" });
    const lunch = now.getByRole("listitem").filter({ hasText: "almoçam nessa hora" });
    await expect(lunch).toContainText("não fica ninguém para um mínimo de 1");
    // Who works that day (one of the three rests), named.
    await expect(lunch).toContainText(/(Ana|Bia|Caio)(, \w+)? e \w+ almoçam nessa hora/);
    expect(await noOverflow(page)).toBe(true);
    await lunch.getByRole("button", { name: /Escalonar almoços/ }).click();

    const planner = page.getByRole("region", { name: "Almoço e descanso" });
    await expect(planner).toBeInViewport();
    await expect(planner.locator(".daymap-verdict")).toContainText(
      "o almoço deixa menos gente que o mínimo",
    );
    // One list of people on the page: no second list of hours per person.
    await expect(page.getByRole("region", { name: "Horário de cada pessoa" })).toHaveCount(0);
    await expect(page.getByText("Equipes e jornadas")).toHaveCount(0);

    await planner.getByRole("button", { name: "Escalonar automaticamente" }).click();
    await expect(planner.locator(".daymap-verdict")).toContainText(
      "Durante os almoços ficam pelo menos",
    );
    await expect(planner.getByLabel("Valer a partir de")).toHaveValue(nextMonday);
    await planner.getByRole("button", { name: /^Salvar \d almoços$/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Almoços salvos a partir de" })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);

    const saved = await readState(page);
    const latest = saved.employees.map(
      (employee) =>
        saved.settings
          .personRoutines!.filter((row) => row.employeeId === employee.id)
          .at(-1)!,
    );
    for (const row of latest) {
      expect(row.effectiveFrom).toBe(nextMonday);
      expect(row.lunch?.minutes).toBe(60);
    }
    expect(new Set(latest.map((row) => row.lunch!.start)).size).toBeGreaterThan(1);
    expect(saved.audit.at(-1)!.description).toMatch(/^Almoços a partir de/);

    // The suggestion is gone once the lunches no longer leave the unit empty.
    await page.goto("/#sugestoes");
    await expect(
      page.getByRole("list", { name: "O que resolver agora" }).getByText("almoçam nessa hora"),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test("R02 · Sugestões: itens concretos e gratuitos antes da camada Premium", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  await page.goto("/#sugestoes");
  const now = page.getByRole("region", { name: "O que resolver agora" });
  await expect(now).toContainText("sempre gratuito");
  // No contracted hours in the sample team: the setup item says what it unlocks.
  const hours = now.getByRole("listitem").filter({ hasText: "Informe a carga semanal da equipe" });
  await expect(hours).toContainText("avisa quem faz hora extra");
  // The sample team never sent a week: one item for it, with its button.
  await expect(now.getByRole("button", { name: /Enviar à equipe/ })).toHaveCount(1);
  const advanced = page.getByRole("region", { name: /Análise avançada/ });
  await expect(advanced).toContainText("Premium · liberado no teste");
  await expect(advanced).toContainText("sempre gratuitos");
  // The old four-number summary is gone.
  await expect(page.getByRole("region", { name: "Em poucas palavras" })).toHaveCount(0);

  await hours.getByRole("button", { name: /Informar em Montar escala/ }).click();
  await expect(page).toHaveURL(/#escala$/);
  await page.goto("/#sugestoes");
  await page
    .getByRole("region", { name: "O que resolver agora" })
    .getByRole("button", { name: /Enviar à equipe/ })
    .click();
  await expect(page).toHaveURL(/#relatorio$/);
});

test("R03 · semana sem blocos repetidos e equipes com orientação de quando criar", async ({
  page,
}) => {
  await openConfiguredWorkspace(page);
  await expect(page.locator(".wk-status")).toHaveCount(1);
  await expect(page.locator(".week-status")).toHaveCount(0);
  await expect(page.getByText("Rodízio das próximas semanas")).toHaveCount(0);
  const hours = page.getByRole("region", { name: "Horas da equipe" });
  await expect(hours).toBeVisible();
  // The hours card comes after the days.
  const order = await page.evaluate(() => {
    const days = document.querySelector('[data-testid="day-0"]')!;
    const card = document.querySelector(".hours-panel")!;
    return Boolean(days.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);

  await page.getByRole("button", { name: /Trocar ou adicionar equipe/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("O que você precisa?");
  await expect(dialog).toContainText("Outra loja ou unidade");
  await expect(dialog.getByRole("button", { name: /Criar outra equipe/ })).toBeVisible();
});

/** Lowest text contrast inside an element, against the nearest painted background. */
const lowestContrast = (page: Page, selector: string) =>
  page.locator(selector).evaluate((root) => {
    const parse = (color: string) => color.match(/[\d.]+/g)!.map(Number);
    const light = ([r, g, b]: number[]) => {
      const channel = (v: number) =>
        v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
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
      lowest = Math.min(lowest, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
    }
    return lowest;
  });

for (const theme of ["light", "dark"])
  test(`R04 · contraste AA nas telas novas (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("clara-theme", value), theme);
    await openWorkspace(page, lunchTogether());
    await page.goto("/#sugestoes");
    await expect(page.locator(".sg-todo-item").first()).toBeVisible();
    expect(await lowestContrast(page, ".sg-now")).toBeGreaterThanOrEqual(4.5);
    expect(await lowestContrast(page, ".sg-advanced-head")).toBeGreaterThanOrEqual(4.5);
    await page.goto("/#equipe");
    await expect(page.locator(".breaks-planner")).toBeVisible();
    expect(await lowestContrast(page, ".breaks-rows")).toBeGreaterThanOrEqual(4.5);
    expect(await lowestContrast(page, ".breaks-planner .daymap-verdict")).toBeGreaterThanOrEqual(
      4.5,
    );
  });
