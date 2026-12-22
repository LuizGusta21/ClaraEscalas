import { test, expect, type Page } from "@playwright/test";
import { openWorkspace, readState, signup } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";

const shift = { start: "08:00", end: "17:00", breakMinutes: 60 };
const names = ["Lia", "Davi", "Rosa", "Téo", "Bia"];

/** A legacy hybrid base from before 2.15 composed schedules. */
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
  page.getByRole("region", { name: "Novo jeito de montar a escala" });
const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 360, height: 800 },
])
  test(`K01 · aviso leva à prévia de Montar escala e atualiza com vigência (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await openWorkspace(page, hybridBase("5X2"));
    await expect(notice(page)).toContainText(
      "Agora cada dia pode ter exatamente a gente que você pedir",
    );
    await notice(page)
      .getByRole("button", { name: "Ver como ficaria" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Montar escala", exact: true }),
    ).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    await page.getByRole("radio", { name: "Outra data" }).check();
    const effective = "2027-01-04";
    await page.getByLabel("Aplicar a partir de (segunda-feira)").fill(effective);
    await page
      .getByRole("button", { name: "Salvar escala", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirmar escala", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const saved = await readState(page);
    expect(saved.modelVersions.length).toBeGreaterThanOrEqual(2);
    expect(saved.modelVersions.at(-1)!.effectiveFrom).toBe(effective);
    expect(saved.modelVersions.at(-1)!.brief).toBeDefined();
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

test("K03 · 6×1 em Montar escala exige acordo coletivo sob EC 141", async ({
  page,
}) => {
  await openWorkspace(page, hybridBase("6X1"));
  await page.goto("/#escala");
  await expect(
    page.getByRole("heading", { name: "Montar escala", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Quem trabalha e a regra de cada um/ })
    .click();
  await page
    .getByRole("button", { name: "Ajustar a regra de toda a equipe" })
    .click();
  await expect(
    page.getByText("6 dias por semana só com acordo coletivo."),
  ).toBeVisible();
});

test("K04 · cadastro 5×2 com domingo aberto cria escala composta válida sem dias perdidos", async ({
  page,
}) => {
  await page.goto("/");
  await signup(page, {
    company: "Padaria do Bairro",
    segment: "Padaria ou confeitaria",
    names,
    atOnce: 2,
    startDate: "2027-01-04",
  });
  const saved = await readState(page);
  expect(saved.modelVersions[0].brief).toBeDefined();
  expect(saved.modelVersions[0].restPlan?.table?.length).toBeGreaterThanOrEqual(
    1,
  );
});
