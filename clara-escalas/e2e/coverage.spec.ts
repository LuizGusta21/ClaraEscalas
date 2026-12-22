import { test, expect, type Page } from "@playwright/test";
import { openWorkspace, readState, signup } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";
import { setLaborAgreement } from "../src/domain/laborLaw";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function confirmSettings(page: Page) {
  await page
    .getByRole("button", { name: "Revisar alterações", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("C01 · 2 pessoas em 6×1, aberto todo dia, precisando das 2: mostra falta, folguista, encargos e custos fora do relatório", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const data = createWorkspace({
    companyName: "Lotérica Central",
    names: ["Ana", "Bia"],
    slotEmployees: [0, 1],
    mode: "6X1",
    startDate: "2027-01-04",
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: legacyDayShifts(shift, shift),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    coverage: [2, 2, 2, 2, 2, 2, 2],
    rest: { rhythm: "hybrid", everyWeeks: 3, weekendDays: [6], workDays: 6 },
    contractWeeklyHours: 44,
    monthlySalary: 1800,
    businessSegment: "loterica",
    holidayScope: "national",
    experienceLevel: "complete",
  });
  data.dismissedHolidays = data.holidays.map((h) => h.id);
  data.settings.setupCompletedAt = new Date().toISOString();

  await openWorkspace(page, data);
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".wk-status")).toContainText("Falta gente");

  // Planejar equipe shows capacity advice with folguista & costs.
  await page.goto("/#planejamento");
  const capacity = page.getByRole("region", { name: "Sua equipe dá conta?" });
  await expect(capacity).toContainText("folguista");
  await expect(capacity).toContainText("R$");

  // Charges make hiring cost more and persist cleanly.
  await page.goto("/#equipe");
  await page
    .getByRole("tab", { name: "Custos e horas extras", exact: true })
    .click();
  await page
    .getByLabel("Encargos sobre o salário")
    .selectOption({ label: "Simples Nacional (≈ 29%)" });
  await expect(
    page.getByRole("checkbox", {
      name: /Somar o reflexo da hora extra frequente/,
    }),
  ).toBeChecked();
  await confirmSettings(page);
  const saved = await readState(page);
  expect(saved.settings.costs).toMatchObject({
    chargesPercent: 29,
    overtimeReflex: true,
    defaultMonthlySalary: 1800,
  });

  // Salary and costs never reach the team report.
  await page.goto("/#relatorio");
  await expect(page.locator("main")).not.toContainText("1.800");
  await expect(page.locator("main")).not.toContainText("2.322");
  await expect(page.locator("main")).not.toContainText("folguista");
  expect(errors).toEqual([]);
});

test("C02 · 2 pessoas em 5×2, segunda a sábado: sem acordo nada de 6º dia; com acordo, plano de hora extra com confirmação", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const base = createWorkspace({
    companyName: "Lotérica Central",
    names: ["Ana", "Bia"],
    slotEmployees: [0, 1],
    mode: "5X2",
    startDate: "2027-01-04",
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: legacyDayShifts(shift, shift),
    openDays: [0, 1, 2, 3, 4, 5],
    coverage: [2, 2, 2, 2, 2, 2, 0],
    rest: { rhythm: "fixed", everyWeeks: 1, workDays: 5 },
    contractWeeklyHours: 44,
    monthlySalary: 1800,
    holidayScope: "national",
    experienceLevel: "complete",
  });
  base.dismissedHolidays = base.holidays.map((h) => h.id);
  base.settings.setupCompletedAt = new Date().toISOString();

  await openWorkspace(page, base);
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".wk-status")).toContainText("Falta gente");
  await page.goto("/#planejamento");
  const withoutAgreement = page.getByRole("region", {
    name: "Sua equipe dá conta?",
  });
  await expect(withoutAgreement).toContainText("Pela EC 141/2026");

  // With collective agreement allowing 6 days, overtime plan becomes available.
  await openWorkspace(page, setLaborAgreement(base, true));
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await page.goto("/#planejamento");
  const withAgreement = page.getByRole("region", {
    name: "Sua equipe dá conta?",
  });
  const planBtn = withAgreement.getByRole("button", {
    name: /Planejar a hora extra das próximas 4 semanas/,
  });
  await expect(planBtn).toBeVisible();
  const before = await readState(page);
  await planBtn.click();
  const confirmBox = withAgreement.getByRole("group", {
    name: "Confirmar o plano de hora extra",
  });
  expect((await readState(page)).events).toEqual(before.events);
  await confirmBox
    .getByRole("button", { name: "Confirmar as chamadas", exact: true })
    .click();
  await expect(
    page.getByText(/chamadas de hora extra planejadas/),
  ).toBeVisible();
  const after = await readState(page);
  expect(after.events.filter((e) => e.kind === "extra").length).toBeGreaterThan(
    0,
  );
  expect(errors).toEqual([]);
});

test("C03 · questionário de movimento: preferência de falta e salário ficam salvos", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await signup(page, {
    company: "Padaria Central",
    segment: "Padaria ou confeitaria",
    names: ["Ana", "Bia", "Caio", "Davi", "Eva"],
    atOnce: 3,
    startDate: "2027-01-04",
  });
  await page.goto("/#sugestoes");
  await page.getByRole("button", { name: /Refazer as perguntas|Responder agora/ }).click();
  const dialog = page.getByRole("dialog", { name: "Como é o seu movimento?" });
  // Step through movement questions to staffing policy & salary.
  for (let step = 0; step < 6; step++) {
    const hireRadio = dialog.getByRole("radio", { name: /^Contratar/ });
    if (await hireRadio.count()) {
      await hireRadio.check();
      const salary = dialog.getByLabel("Salário médio por pessoa (opcional)");
      if (await salary.count()) await salary.fill("2.100");
    }
    const saveBtn = dialog.getByRole("button", { name: /Salvar e ver sugestões/ });
    if (await saveBtn.count()) {
      await saveBtn.click();
      break;
    }
    await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  }
  await expect(dialog).toHaveCount(0);
  const saved = await readState(page);
  expect(saved.settings.businessSegment).toBe("padaria");
  expect(saved.settings.staffingPolicy?.whenShort).toBe("hire");
  expect(saved.settings.costs?.defaultMonthlySalary).toBe(2100);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await fitsWidth(page)).toBe(true);
  expect(errors).toEqual([]);
});
