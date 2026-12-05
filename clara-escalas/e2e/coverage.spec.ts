import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { AppData } from "../src/domain/types";

/**
 * CLARA 2.5: the need is asked on the first step and the coverage advisor
 * shows how to reach it (overtime, folguista, more days, hiring), with costs,
 * cautions and actions that only save after a confirmation.
 */
const artifacts = path.resolve("artifacts");

async function readState(page: Page): Promise<AppData> {
  return page.evaluate(
    () =>
      new Promise<AppData>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction("state").objectStore("state").get("main");
          read.onsuccess = () => {
            db.close();
            resolve(read.result.data);
          };
          read.onerror = () => {
            db.close();
            reject(read.error);
          };
        };
      }),
  );
}
const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/** Two people who must both be working; stops on the third step. */
async function twoPeople(
  page: Page,
  options: { regime: RegExp; sunday?: boolean; segment?: string },
) {
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Lotérica Central");
  if (options.segment)
    await page
      .getByLabel("Tipo de negócio (opcional)")
      .selectOption({ label: options.segment });
  await page.getByLabel("Quantidade de funcionários").selectOption("2");
  await page.getByLabel("Nome da pessoa 1", { exact: true }).fill("Ana");
  await page.getByLabel("Nome da pessoa 2", { exact: true }).fill("Bia");
  // The need is required: continuing without it points to the question.
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(
    page.getByText(/Escolha quantas pessoas precisam trabalhar ao mesmo tempo/),
  ).toBeVisible();
  await page.getByRole("radio", { name: "2 pessoas ao mesmo tempo" }).check();
  await expect(page.locator(".setup-need-note")).toContainText(
    "Todo mundo ao mesmo tempo",
  );
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("radio", { name: options.regime }).check();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  if (options.sunday)
    await page
      .getByRole("group", { name: "Horário · Domingo" })
      .getByRole("checkbox")
      .check();
  await page.getByRole("button", { name: "44 h", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
}
async function finish(page: Page) {
  await page
    .getByRole("button", { name: "Começar minha escala", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2027-01-04");
}
async function openOptions(page: Page) {
  await page
    .getByRole("button", { name: "Comparar contratar × hora extra", exact: true })
    .click();
  return page
    .getByRole("dialog")
    .getByRole("region", { name: "Como cobrir a falta de gente" });
}
async function confirmSettings(page: Page) {
  await page.getByRole("button", { name: "Revisar alterações", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.beforeAll(async () => {
  await mkdir(artifacts, { recursive: true });
});

test("C01 · 2 pessoas em 6×1, aberto todo dia, precisando das 2: não diz que basta, mostra folguista, cuidados e custos", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await twoPeople(page, {
    regime: /6×1 ·/,
    sunday: true,
    segment: "Lotérica ou correspondente",
  });
  // Step 3: the honest verdict, before anything is saved. The suggested
  // free Sunday every 3 weeks keeps the weekday rest, so the text adds up:
  // 14 − 11,3 = 2,7.
  await expect(
    page.getByRole("radio", { name: /^Folga fixa \+ domingo revezado/ }),
  ).toBeChecked();
  const status = page.locator(".setup-capacity");
  await expect(status).toContainText(
    "Faltam 2,7 dias de trabalho por semana para ter o mínimo",
  );
  await expect(status).toContainText(
    "2 pessoas × 6 dias entregam 12, ou 11,3 em média com as folgas a mais (como o domingo livre)",
  );
  await expect(status).not.toContainText("A equipe cobre o mínimo");
  const preview = page.getByRole("region", { name: "Como cobrir a falta de gente" });
  await expect(
    preview.getByRole("article", {
      name: "Sugerido: Contratar um folguista (meio período)",
    }),
  ).toBeVisible();
  await expect(preview).toContainText("Só com hora extra não dá");
  await page.getByLabel("Salário médio por pessoa (opcional)").fill("1.800");
  await expect(preview).toContainText("R$");
  await finish(page);

  // The week says it too, with the suggestion in one line.
  await expect(page.locator(".week-status")).not.toContainText("7 de 7 dias cobertos");
  await expect(page.locator(".diagnosis-suggestion")).toContainText(
    "Contratar um folguista (meio período)",
  );
  const options = await openOptions(page);
  await expect(options).toContainText("Premium · liberado no teste");
  const suggested = options.getByRole("article", {
    name: "Sugerido: Contratar um folguista (meio período)",
  });
  await expect(suggested).toContainText("R$");
  await expect(suggested).toContainText("por semana");
  await expect(
    suggested.getByRole("button", { name: "Cadastrar quem entrar" }),
  ).toBeVisible();
  await options.getByRole("button", { name: /^Ver as outras/ }).click();
  // Overtime alone cannot cover: each person's only weekly rest stays.
  const calls = options.getByRole("article", {
    name: "Chamar em dia de folga (hora extra)",
  });
  await expect(calls).toContainText("não cobre tudo");
  await expect(calls).toContainText("nenhuma chamada possível");
  await expect(
    options.getByRole("article", { name: "Contratar 1 pessoa" }),
  ).toContainText("R$ 1.800,00 por mês");
  await expect(options.locator(".cov-list.cautions")).toContainText(
    "Só com hora extra não dá",
  );
  await expect(options.locator(".cov-list.tips")).toContainText(
    "Um salário equivale a cerca de",
  );
  await page.screenshot({
    path: path.join(artifacts, "cobertura-folguista.png"),
    fullPage: true,
  });
  await page.keyboard.press("Escape");

  // Charges make hiring cost more; the note says what is included.
  await page
    .getByRole("button", { name: "Preferências do gestor", exact: true })
    .click();
  await page.getByRole("tab", { name: "Custos e horas extras", exact: true }).click();
  await page
    .getByLabel("Encargos sobre o salário")
    .selectOption({ label: "Simples Nacional (≈ 29%)" });
  await expect(
    page.getByRole("checkbox", { name: /Somar o reflexo da hora extra frequente/ }),
  ).toBeChecked();
  await confirmSettings(page);
  const saved = await readState(page);
  expect(saved.settings.costs).toMatchObject({
    chargesPercent: 29,
    overtimeReflex: true,
    defaultMonthlySalary: 1800,
  });
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill("2027-01-04");
  const priced = await openOptions(page);
  await priced.getByRole("button", { name: /^Ver as outras/ }).click();
  await expect(
    priced.getByRole("article", { name: "Contratar 1 pessoa" }),
  ).toContainText("R$ 2.322,00 por mês");
  await expect(page.getByRole("dialog")).toContainText(
    "Inclui encargos de 29% e o reflexo da hora extra no descanso semanal",
  );
  await page.keyboard.press("Escape");

  // Salary and costs never reach the team report.
  await page.goto("/#relatorio");
  await expect(page.locator("main")).not.toContainText("1.800");
  await expect(page.locator("main")).not.toContainText("2.322");
  await expect(page.locator("main")).not.toContainText("folguista");
  expect(errors).toEqual([]);
});

test("C02 · 2 pessoas em 5×2, segunda a sábado: plano de hora extra com confirmação, sem tirar a folga da semana", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await twoPeople(page, { regime: /5×2 ·/ });
  await page.getByLabel("Salário médio por pessoa (opcional)").fill("1800");
  await finish(page);
  await expect(page.locator(".week-status")).not.toContainText("6 de 6 dias cobertos");
  const before = await readState(page);
  const options = await openOptions(page);
  const suggested = options.getByRole("article", {
    name: "Sugerido: Chamar em dia de folga (hora extra)",
  });
  await expect(suggested).toContainText("R$");
  await suggested
    .getByRole("button", { name: "Planejar a hora extra das próximas 4 semanas" })
    .click();
  const plan = suggested.getByRole("group", { name: "Confirmar o plano de hora extra" });
  await expect(plan).toContainText("8 chamadas em dia de folga");
  await expect(plan).toContainText("em 4 semanas a partir de");
  // Nothing is saved before the confirmation.
  expect((await readState(page)).events).toEqual(before.events);
  await plan.getByRole("button", { name: "Confirmar as chamadas", exact: true }).click();
  await expect(page.getByText("8 chamadas de hora extra planejadas")).toBeVisible();
  const after = await readState(page);
  const extras = after.events.filter((event) => event.kind === "extra");
  expect(extras).toHaveLength(8);
  for (const event of extras) {
    expect(event.date >= "2027-01-04" && event.date <= "2027-01-30").toBe(true);
    // Sunday is closed: it stays the weekly rest of everyone.
    expect(new Date(`${event.date}T12:00:00Z`).getUTCDay()).not.toBe(0);
  }
  // One call per person per week.
  const perWeek = new Map<string, number>();
  for (const event of extras) {
    const monday = new Date(`${event.date}T12:00:00Z`);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const key = `${event.employeeId}@${monday.toISOString().slice(0, 10)}`;
    perWeek.set(key, (perWeek.get(key) ?? 0) + 1);
  }
  expect([...perWeek.values()].every((count) => count === 1)).toBe(true);
  // The panel closes after the confirmation: the week shows the calls.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".week-status")).toContainText("6 de 6 dias cobertos");
  await expect(page.getByText("chamada extra").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("C03 · questionário: tipo de negócio e o que fazer quando faltar gente ficam salvos", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Padaria Central");
  for (const [index, name] of ["Ana", "Bia", "Caio", "Davi", "Eva"].entries())
    await page.getByLabel(`Nome da pessoa ${index + 1}`, { exact: true }).fill(name);
  // Everyone at once: each rest needs someone to cover it.
  await page.getByRole("radio", { name: "5 pessoas ao mesmo tempo" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await finish(page);
  await page.goto("/#sugestoes");
  await page.getByRole("button", { name: /Responder agora/ }).click();
  const dialog = page.getByRole("dialog", { name: "Como é o seu movimento?" });
  await dialog.getByRole("button", { name: /Padaria ou confeitaria/ }).click();
  await expect(
    dialog.getByRole("button", { name: /Padaria ou confeitaria/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText("Já marcamos o comum para");
  for (let i = 0; i < 4; i++)
    await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText("Quando faltar gente, o que você prefere?");
  await dialog.getByRole("radio", { name: /^Contratar/ }).check();
  for (let i = 0; i < 3; i++)
    await dialog
      .getByRole("button", { name: "Hora extra por pessoa: uma hora a mais" })
      .click();
  await expect(dialog).toContainText("passar das 2 h extras por dia");
  await dialog.getByLabel("Salário médio por pessoa (opcional)").fill("2.100");
  await page.screenshot({
    path: path.join(artifacts, "questionario-cobertura.png"),
  });
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await dialog.getByRole("button", { name: /Salvar e ver sugestões/ }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await readState(page);
  expect(saved.settings.businessSegment).toBe("padaria");
  expect(saved.settings.staffingPolicy).toMatchObject({
    whenShort: "hire",
    maxWeeklyOvertimeHours: 13,
    partTimeOk: true,
  });
  expect(saved.settings.costs?.defaultMonthlySalary).toBe(2100);
  await expect(
    page.getByRole("region", { name: "Como ter o mínimo todos os dias" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await fitsWidth(page)).toBe(true);
  expect(errors).toEqual([]);
});
