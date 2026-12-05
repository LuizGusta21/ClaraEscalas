import { test, expect, type Page } from "@playwright/test";
import { openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const names = ["Lia", "Davi", "Rosa", "Téo", "Bia"];

/** A hybrid base saved before "Manter carga cheia" existed. */
function hybridBase(mode: "5X2" | "6X1") {
  const data = createWorkspace({
    companyName: "Padaria do Bairro",
    names,
    slotEmployees: names.map((_, index) => index),
    mode,
    startDate: "2026-11-30",
    weekdayShift: shift,
    saturdayShift: shift,
    dayShifts: Array.from({ length: 7 }, () => ({ ...shift })),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    rest: {
      rhythm: "hybrid",
      everyWeeks: 3,
      weekendDays: [6],
      workDays: mode === "5X2" ? 5 : 6,
    },
    contractWeeklyHours: 44,
    holidayScope: "national",
  });
  data.settings.setupCompletedAt = new Date().toISOString();
  return data;
}
const notice = (page: Page) =>
  page.getByRole("region", { name: "Dias a menos na escala" });
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: /Manter carga cheia/ });
const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 360, height: 800 },
])
  test(`K01 · aviso leva à prévia e liga a carga cheia com vigência (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await openWorkspace(page, hybridBase("5X2"));
    await expect(notice(page)).toContainText(
      "ficam com um dia a menos em algumas semanas",
    );
    await notice(page)
      .getByRole("button", { name: "Ver como ficaria" })
      .click();
    await expect(
      page.getByRole("tab", { name: "Horários e regras" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(toggle(page)).toBeChecked();
    const preview = page.getByRole("region", {
      name: "Como fica a carga cheia",
    });
    await expect(preview).toContainText("32h → 40h");
    await expect(preview).toContainText("Lia");
    expect(await noSideScroll(page)).toBe(true);
    const effective = await page
      .getByLabel("Aplicar regras a partir de (segunda-feira)", { exact: true })
      .inputValue();
    await page
      .getByRole("button", { name: "Revisar alterações", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirmar preferências", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const saved = await readState(page);
    expect(saved.modelVersions[0].restPlan?.turnSlots).toBeUndefined();
    expect(saved.modelVersions.at(-1)!.effectiveFrom).toBe(effective);
    expect(saved.modelVersions.at(-1)!.restPlan?.turnSlots).toHaveLength(5);
    await page.goto("/#semana");
    await expect(
      page.getByRole("heading", { name: "Escala da semana", exact: true }),
    ).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test("K02 · aviso dispensado continua oculto depois de recarregar", async ({
  page,
}) => {
  await openWorkspace(page, hybridBase("5X2"));
  await notice(page).getByRole("button", { name: "Dispensar aviso" }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("K03 · 6×1: não há aviso e a chave explica por que não cabe", async ({
  page,
}) => {
  await openWorkspace(page, hybridBase("6X1"));
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await page.goto("/#equipe");
  await page.getByRole("tab", { name: "Horários e regras" }).click();
  await expect(toggle(page)).not.toBeChecked();
  await toggle(page).check();
  await expect(
    page.getByRole("region", { name: "Como fica a carga cheia" }),
  ).toContainText("passaria de 6 dias seguidos");
});

test("K04 · cadastro 5×2 com domingo revezado começa com a carga cheia", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Padaria do Bairro");
  await page.getByLabel("Quantidade de funcionários").selectOption("5");
  for (const [index, name] of names.entries())
    await page
      .getByLabel(`Nome da pessoa ${index + 1}`, { exact: true })
      .fill(name);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page
    .getByRole("group", { name: "Horário · Domingo" })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /^Folga fixa \+ domingo revezado/ }),
  ).toBeChecked();
  await expect(toggle(page)).toBeChecked();
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  const saved = await readState(page);
  expect(saved.modelVersions[0].restPlan?.turnSlots).toHaveLength(5);
});
