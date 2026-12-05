import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedData } from "../src/domain/seed";
import type { DemandProfile } from "../src/domain/demandProfile";
import type { AppData } from "../src/domain/types";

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
/** The configured test workspace (rotation 02, five people), adjusted. */
async function openWorkspace(page: Page, change: (data: AppData) => void) {
  await page.goto("/");
  await expect(page.getByLabel("Nome da unidade")).toBeVisible();
  const data = seedData();
  data.settings.setupCompletedAt = new Date().toISOString();
  change(data);
  await page.evaluate(
    (fixture) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("clara-escalas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("state", "readwrite");
          tx.objectStore("state").put({ id: "main", data: fixture });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
      }),
    data,
  );
  await page.reload();
}
const PROFILE: DemandProfile = {
  weekdays: [-1, -1, 0, 0, 1, 1, 0],
  monthParts: [0, 0, 1],
  months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  holidayEves: false,
  calmPeople: 2,
  normalPeople: 3,
  busyPeople: 4,
  note: "Pagamento da prefeitura no dia 5",
  updatedAt: "2026-11-20T12:00:00.000Z",
};
const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function press(scope: Locator, name: string) {
  const chip = scope.getByRole("button", { name, exact: true });
  if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
}

test("S01 · sete perguntas a partir da semana: o movimento fica salvo e marca os dias", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openWorkspace(page, () => undefined);
  const insight = page.getByRole("complementary", {
    name: "Sugestão para esta semana",
  });
  await expect(insight).toContainText("Conte como é o seu movimento");
  await insight.getByRole("button", { name: "Responder · 1 minuto" }).click();
  const dialog = page.getByRole("dialog", { name: "Como é o seu movimento?" });
  await expect(dialog).toContainText("Pergunta 1 de 7");
  // The type of business is optional: skipping keeps the saved minimums.
  await expect(dialog).toContainText("Qual é o tipo do seu negócio?");
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText("Pergunta 2 de 7");
  // The first answers come from the saved minimums (rotation 02).
  await expect(dialog).toContainText("Já marcamos pelos mínimos");
  await expect(
    dialog.getByRole("button", { name: "Mais calmos: Sábado", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await press(dialog, "Mais cheios: Sexta-feira");
  await press(dialog, "Mais cheios: Sábado");
  await press(dialog, "Mais calmos: Segunda-feira");
  await press(dialog, "Mais calmos: Terça-feira");
  await expect(
    dialog.getByRole("button", { name: "Mais cheios: Segunda-feira" }),
  ).toHaveAttribute("aria-pressed", "false");
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText("Pergunta 3 de 7");
  await dialog
    .getByRole("group", { name: /Fim do mês/ })
    .getByLabel("Mais cheio")
    .check();
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await press(dialog, "Meses mais cheios: dezembro");
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText("Quantas pessoas cada tipo de dia pede?");
  await expect(dialog.getByLabel("Dia normal: 4 pessoas")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Dia cheio: uma pessoa a mais" })
    .click();
  await expect(dialog).toContainText("a Clara considera 8 pessoas");
  await dialog
    .getByRole("button", { name: "Dia cheio: uma pessoa a menos" })
    .click();
  await expect(dialog).toContainText("a Clara considera 6 pessoas");
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText(
    "Quando faltar gente, o que você prefere?",
  );
  await expect(
    dialog.getByRole("radio", { name: /^Pagar hora extra/ }),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(dialog).toContainText("Sexta e sábado são os dias mais cheios");
  await dialog
    .getByLabel(/Algo mais que muda o movimento/)
    .fill("Feira no sábado");
  await dialog.getByRole("button", { name: /Salvar e ver sugestões/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Sugestões", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".sg-aside")).toContainText(
    "Segunda e terça são os dias mais calmos.",
  );
  await expect(
    page.getByRole("region", { name: "Hora extra ou contratar?" }),
  ).toBeVisible();
  const saved = await readState(page);
  expect(saved.settings.demandProfile).toMatchObject({
    weekdays: [-1, -1, 0, 0, 1, 1, 0],
    monthParts: [0, 0, 1],
    calmPeople: 3,
    normalPeople: 4,
    busyPeople: 5,
    note: "Feira no sábado",
  });
  expect(saved.settings.demandProfile!.months[11]).toBe(1);
  expect(saved.settings.staffingPolicy).toMatchObject({
    whenShort: "overtime",
    maxWeeklyOvertimeHours: 10,
    partTimeOk: true,
  });
  expect(saved.settings.businessSegment).toBeUndefined();
  // The week marks calm and busy days by the movement.
  await page.goto("/#semana");
  // Middle of January: calm Monday and Tuesday, busy Friday and Saturday.
  await page.getByLabel("Ir para data").fill("2027-01-11");
  await expect(page.locator(".day-kind.calm").first()).toContainText("calmo");
  await expect(
    page.locator(".day-kind.busy, .day-kind.peak").first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("S02 · sugestões: folgas nos dias cheios a partir da segunda escolhida, sem mexer no passado", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openWorkspace(page, (data) => {
    data.settings.demandProfile = PROFILE;
    data.settings.contractWeeklyHours = 44;
    data.settings.costs = {
      monthlyDivisor: 220,
      overtimePercent: 50,
      sundayHolidayPercent: 100,
      defaultMonthlySalary: 1800,
      salaries: {},
    };
  });
  const before = await readState(page);
  await page.goto("/#sugestoes");
  await expect(
    page.getByRole("heading", { name: "Sugestões", exact: true }),
  ).toBeVisible();
  const card = page.getByRole("region", {
    name: "Mais gente nos dias cheios",
  });
  await expect(
    card.getByRole("button", { name: /Usar esta sugestão/ }),
  ).toBeVisible();
  await expect(card).toContainText("passa a ser 5×2");
  await expect(card.getByRole("table")).toContainText("Seu movimento pede");
  const select = card.getByLabel("Começar em");
  const mondays = await select
    .locator("option")
    .evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value),
    );
  expect(mondays).toHaveLength(8);
  await select.selectOption(mondays[1]);
  await card.getByRole("button", { name: /Usar esta sugestão/ }).click();
  await expect(
    card.getByRole("group", { name: "Confirmar a sugestão" }),
  ).toContainText("as semanas publicadas ficam como estão");
  await card.getByRole("button", { name: /Confirmar mudança/ }).click();
  await expect(
    page.getByRole("region", { name: "Sua escala e o seu movimento" }),
  ).toContainText("As folgas já estão nos melhores dias");
  const saved = await readState(page);
  expect(saved.modelVersions).toHaveLength(2);
  expect(saved.modelVersions[0]).toEqual(before.modelVersions[0]);
  expect(saved.publications).toEqual(before.publications);
  const latest = saved.modelVersions.at(-1)!;
  expect(latest.effectiveFrom).toBe(mondays[1]);
  expect(latest.mode).toBe("5X2");
  expect(latest.restPlan?.openDays).toEqual([0, 1, 2, 3, 4, 5]);
  // Overtime or hiring: management only, with the recommended path marked.
  const hire = page.getByRole("region", { name: "Hora extra ou contratar?" });
  await expect(hire).toContainText("Só para a gestão");
  await expect(hire).toContainText("Um salário equivale a cerca de 147 h");
  await expect(hire.locator(".sg-pick")).toHaveCount(1);
  // The team report never shows the movement or its note.
  await page.goto("/#relatorio");
  await expect(page.locator("main")).not.toContainText(
    "Pagamento da prefeitura",
  );
  await expect(page.locator("main")).not.toContainText("pelo que você contou");
  expect(errors).toEqual([]);
});

test("S03 · reforço: um dia cheio com pouca gente abre o ajuste daquele dia", async ({
  page,
}) => {
  await openWorkspace(page, (data) => {
    data.settings.demandProfile = { ...PROFILE, busyPeople: 5 };
  });
  await page.goto("/#sugestoes");
  const card = page.getByRole("region", { name: "Semanas que pedem reforço" });
  await expect(card).toContainText("têm dias com menos gente");
  const gap = card.locator(".sg-gap").first();
  const label = (await gap.getAttribute("aria-label")) ?? "";
  expect(label).toMatch(/: dia (cheio|pico|normal|calmo), \d+ de \d+ pessoas/);
  await gap.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText(
    /Chamar alguém de folga/,
  );
});

test("S04 · guia rápido: seis passos, dúvidas comuns e atalhos para cada tela", async ({
  page,
}) => {
  await openWorkspace(page, () => undefined);
  await page.getByRole("button", { name: /Como usar a Clara/ }).click();
  const guide = page.getByRole("dialog", { name: "Guia rápido" });
  await expect(guide).toContainText("Passo 1 de 6");
  await expect(guide).toContainText("A semana num olhar");
  for (let step = 2; step <= 6; step++) {
    await guide.getByRole("button", { name: "Próximo", exact: true }).click();
    await expect(guide).toContainText(`Passo ${step} de 6`);
  }
  await expect(guide).toContainText("Seus dados, no seu controle");
  await guide
    .getByRole("button", { name: "Dúvidas comuns", exact: true })
    .click();
  await guide.getByText("Abro aos domingos. Como fica?").click();
  await expect(guide).toContainText(
    "Marque o domingo em Equipe e preferências",
  );
  await guide.getByRole("button", { name: /Concluir/ }).click();
  await expect(guide).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("clara.guide.seen")),
  ).not.toBeNull();
  // A step goes straight to its screen.
  await page.getByRole("button", { name: /Como usar a Clara/ }).click();
  await guide.getByRole("button", { name: /passo 3 de 6/ }).click();
  await guide.getByRole("button", { name: /Abrir o relatório/ }).click();
  await expect(guide).toHaveCount(0);
  await expect(page).toHaveURL(/#relatorio$/);
  // And the movement step opens the questions.
  await page.getByRole("button", { name: /Como usar a Clara/ }).click();
  await guide.getByRole("button", { name: /passo 4 de 6/ }).click();
  await guide.getByRole("button", { name: /Responder agora/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Como é o seu movimento?" }),
  ).toBeVisible();
});

test("S05 · primeiros passos depois do cadastro: progresso, guia e ocultar", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Mercadinho Central");
  for (const [index, name] of ["Ana", "Rui", "Lia", "Téo", "Bia"].entries())
    await page
      .getByLabel(`Nome da pessoa ${index + 1}`, { exact: true })
      .fill(name);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("button", { name: "Começar minha escala", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  const steps = page.getByRole("region", { name: "Primeiros passos" });
  await expect(steps).toBeVisible();
  await expect(steps.getByLabel("1 de 4 passos feitos")).toBeVisible();
  await expect(steps).toContainText("Criar a escala (feito)");
  // While the checklist is on screen, the week does not repeat the invite.
  await expect(
    page.getByRole("complementary", { name: "Sugestão para esta semana" }),
  ).toHaveCount(0);
  await steps.getByRole("button", { name: "Ver o guia" }).click();
  await page
    .getByRole("dialog", { name: "Guia rápido" })
    .getByRole("button", { name: "Fechar janela" })
    .click();
  await expect(steps.getByLabel("2 de 4 passos feitos")).toBeVisible();
  await steps.getByRole("button", { name: "Responder" }).click();
  const dialog = page.getByRole("dialog", { name: "Como é o seu movimento?" });
  for (let step = 1; step < 7; step++)
    await dialog
      .getByRole("button", { name: "Continuar", exact: true })
      .click();
  await dialog.getByRole("button", { name: /Salvar e ver sugestões/ }).click();
  // Saving ends on Sugestões; going to the week before that races with it.
  await expect(
    page.getByRole("heading", { name: "Sugestões", exact: true }),
  ).toBeVisible();
  await page.goto("/#semana");
  await expect(steps.getByLabel("3 de 4 passos feitos")).toBeVisible();
  await steps.getByRole("button", { name: "Ocultar primeiros passos" }).click();
  await expect(steps).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Primeiros passos" }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("S06 · celular 390 px: sugestões e perguntas sem rolagem lateral", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page, (data) => {
    data.settings.demandProfile = PROFILE;
  });
  await page.goto("/#sugestoes");
  await expect(
    page.getByRole("region", { name: "Hora extra ou contratar?" }),
  ).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  await page.getByRole("button", { name: /Refazer as perguntas/ }).click();
  const dialog = page.getByRole("dialog", { name: "Como é o seu movimento?" });
  for (let step = 1; step <= 7; step++) {
    await expect(dialog).toContainText(`Pergunta ${step} de 7`);
    expect(await fitsWidth(page)).toBe(true);
    if (step < 7)
      await dialog
        .getByRole("button", { name: "Continuar", exact: true })
        .click();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // On the phone the guide sits in the menu.
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: /Como usar a Clara/ }).click();
  await expect(page.getByRole("dialog", { name: "Guia rápido" })).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
});

test("S07 · sem internet: as sugestões calculam em segundo plano a partir do cache", async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.CLARA_E2E_PREVIEW,
    "O cache offline exige o build de produção.",
  );
  await openWorkspace(page, (data) => {
    data.settings.demandProfile = PROFILE;
  });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))))
    await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Sugestões", exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Mais gente nos dias cheios" })
      .getByRole("button", { name: /Usar esta sugestão/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Hora extra ou contratar?" }),
  ).toContainText("Um salário equivale a cerca de");
  await expect(page.getByText("Não foi possível calcular")).toHaveCount(0);
});
