import { test, expect, type Page } from "@playwright/test";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";
import type { AppData, Model, RestRhythm } from "../src/domain/types";

/**
 * Validation round of 30/11/2026: regressions found by the exploratory test
 * team (every screen and control crawled, onboarding matrix, contrast audit).
 */
const START = "2027-01-04";
const SHIFT = { start: "08:00", end: "17:00", breakMinutes: 60 };
const NAMES = [
  "Ana",
  "Bia",
  "Caio",
  "Davi",
  "Eva",
  "Fábio",
  "Gil",
  "Hugo",
  "Iara",
  "João",
  "Kátia",
  "Léo",
  "Mia",
  "Nina",
  "Otto",
];

function workspace(
  count: number,
  need: number,
  rhythm: RestRhythm,
  mode: Model = "6X1",
): AppData {
  const names = NAMES.slice(0, count);
  return createWorkspace({
    companyName: "Unidade Teste",
    names,
    mode,
    startDate: START,
    slotEmployees: names.map((_, index) => index),
    weekdayShift: SHIFT,
    saturdayShift: SHIFT,
    dayShifts: legacyDayShifts(SHIFT, SHIFT),
    openDays: [0, 1, 2, 3, 4, 5, 6],
    coverage: Array(7).fill(need),
    rest: {
      rhythm,
      everyWeeks: rhythm === "hybrid" ? 3 : 1,
      ...(rhythm === "hybrid" ? { weekendDays: [6] } : {}),
    },
    contractWeeklyHours: 44,
    holidayScope: "national",
    sundayRestWeeks: 3,
    monthlySalary: 1900,
    experienceLevel: "complete",
  });
}
async function open(page: Page, data: AppData, hash = "semana") {
  await page.goto("/");
  await expect(page.getByLabel("Nome da unidade")).toBeVisible();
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
          tx.onerror = () => reject(tx.error);
        };
      }),
    data,
  );
  await page.goto(`/#${hash}`);
  await page.reload();
}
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
        };
      }),
  );
}

test("Q01 · domingo livre que gira: o cartão da semana e a sugestão pedem as mesmas pessoas", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, workspace(15, 13, "hybrid"));
  await page.getByLabel("Ir para data").fill(START);
  const card = page.locator(".diagnosis-card");
  await expect(card).toContainText(
    "Precisa de +5 pessoas para cumprir os mínimos sem hora extra",
  );
  await expect(card).toContainText(
    "Na semana do domingo livre, o domingo fica com 10 de 13.",
  );
  await expect(card.locator(".diagnosis-suggestion")).toContainText(
    "Contratar 5 pessoas",
  );
  await page
    .getByRole("button", {
      name: "Comparar contratar × hora extra",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Conta o domingo livre que gira.");
  await expect(
    dialog.getByRole("article", { name: "Sugerido: Contratar 5 pessoas" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("Q02 · semana anterior ao início: sem travar, com aviso e volta ao início", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, workspace(5, 3, "hybrid"));
  await page.getByLabel("Ir para data").fill(START);
  await page.getByRole("button", { name: "Semana anterior" }).click();
  const strip = page.locator(".pre-start");
  await expect(strip).toContainText("A escala começa em 04/01");
  await expect(page.locator(".sunday-panel")).toBeVisible();
  await strip
    .getByRole("button", { name: "Ir para a primeira semana" })
    .click();
  await expect(page.locator(".pre-start")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Q03 · desfazer só a falta, tocando em quem faltou, mesmo com ajustes depois", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, workspace(5, 3, "fixed", "5X2"));
  await page.getByLabel("Ir para data").fill(START);
  const tuesday = page.getByTestId("day-1");
  const worker = tuesday
    .locator(".day-people > .person-list .person-button")
    .first();
  const who = ((await worker.getAttribute("aria-label")) ?? "")
    .split(/[:,]/)[0]
    .trim();
  await worker.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Marcar falta ou férias/ })
    .click();
  const absence = page.getByRole("dialog", { name: "Faltou alguém?" });
  await absence.getByRole("button", { name: "Ver impacto" }).click();
  const reason = absence.getByRole("textbox").last();
  if (await absence.getByText(/Justificativa/).count())
    await reason.fill("Cobertura reduzida aceita");
  await absence
    .getByRole("button", { name: /Confirmar/ })
    .last()
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // A later adjustment: a call on a rest day.
  const saturday = page.getByTestId("day-5");
  await saturday.locator(".rest-area .person-button").first().click();
  const call = page.getByRole("dialog");
  await call
    .getByRole("button", { name: /Chamar para trabalhar neste dia/ })
    .click();
  const ack = call.getByRole("checkbox", { name: /Entendo os alertas/ });
  if (await ack.count()) await ack.check();
  const justification = call.getByLabel(
    "Justificativa para manter cobertura menor",
  );
  if (await justification.count())
    await justification.fill("Cobertura reduzida aceita");
  await call.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The absent person is a button now; the absence can be undone alone.
  await tuesday
    .locator(".unavailable")
    .getByRole("button", { name: new RegExp(`^${who}, ausente`) })
    .click();
  const quick = page.getByRole("dialog");
  await quick
    .getByRole("group", { name: "Desfazer um ajuste" })
    .getByRole("button", { name: /Desfazer a falta/ })
    .click();
  const undo = page.getByRole("dialog", { name: "Desfazer com segurança" });
  await expect(undo).toContainText(`Desfazer a falta de ${who}`);
  await expect(undo).toContainText(
    "A pessoa volta à escala nos dias da ausência.",
  );
  await undo.getByRole("button", { name: "Confirmar reversão" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await readState(page);
  expect(
    saved.events.find((event) => event.kind === "absence")!.reversedBy,
  ).toBeTruthy();
  expect(
    saved.events.filter((event) => event.kind === "extra" && !event.reversedBy),
  ).toHaveLength(1);
  await expect(tuesday.locator(".unavailable")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Q04 · trocar o regime em Horários e regras mantém o mínimo que o gestor pediu", async ({
  page,
}) => {
  await open(page, workspace(5, 5, "rotating", "5X2"), "equipe");
  await page.getByRole("tab", { name: "Horários e regras" }).click();
  await page.getByRole("radio", { name: /^4×3/ }).check();
  await expect(
    page.getByLabel("Pessoas no mínimo · Segunda a sexta"),
  ).toHaveValue("5");
});

test("Q05 · apagar o mínimo para digitar outro número grava o número digitado", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Unidade Teste");
  for (const [index, name] of NAMES.slice(0, 5).entries())
    await page
      .getByLabel(`Nome da pessoa ${index + 1}`, { exact: true })
      .fill(name);
  await page.getByRole("radio", { name: "3 pessoas ao mesmo tempo" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  const field = page.getByLabel("Pessoas no mínimo · Segunda a sexta");
  await field.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await expect(field).toHaveValue("");
  await page.keyboard.type("4");
  await expect(field).toHaveValue("4");
  await field.blur();
  await expect(field).toHaveValue("4");
});

test("Q06 · tema escuro: a folha do relatório mantém os dias legíveis", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("clara-theme", "dark"));
  await open(page, workspace(5, 3, "rotating", "5X2"), "relatorio");
  const title = page.locator(".report-sheet__day-heading h3").first();
  await expect(title).toBeVisible();
  // Dark ink on the white sheet, as in the light theme (it vanished before).
  await expect(title).toHaveCSS("color", "rgb(29, 33, 31)");
});

test("Q07 · semana com falta de gente: registrar o motivo libera a publicação", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, workspace(2, 2, "rotating", "6X1"));
  await page.getByLabel("Ir para data").fill(START);
  await page
    .getByRole("button", { name: /Enviar para a equipe/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Revise antes de enviar" }),
  ).toBeVisible();
  const mark = page.getByRole("button", { name: "Marcar como publicada" });
  await expect(mark).toBeDisabled();
  const authorize = page.getByRole("button", {
    name: "Autorizar esta semana com menos gente",
  });
  await expect(authorize).toBeDisabled();
  await page
    .getByLabel("Motivo (fica só no histórico da gestão)")
    .fill("Contratação de folguista em andamento");
  await authorize.click();
  await expect(
    page.getByRole("heading", { name: "Relatório da equipe" }),
  ).toBeVisible();
  await expect(mark).toBeEnabled();
  await expect(page.locator(".report-sheet")).not.toContainText("folguista");
  await mark.click();
  await page.getByRole("button", { name: "Sim, já compartilhei" }).click();
  await expect(
    page.getByRole("button", { name: "Publicação registrada" }),
  ).toBeVisible();
  const saved = await readState(page);
  expect(saved.publications).toHaveLength(1);
  expect(saved.overrides).toHaveLength(1);
  expect(JSON.stringify(saved.publications[0].snapshot)).not.toContain(
    "folguista",
  );
  expect(errors).toEqual([]);
});

test("Q08 · férias no dia de folga: a pessoa aparece uma vez, como ausente", async ({
  page,
}) => {
  const { applyAbsence, previewAbsence } =
    await import("../src/domain/mutations");
  const { getWeek } = await import("../src/domain/engine");
  let data = workspace(4, 2, "fixed", "5X2");
  const restDay = getWeek(data, START).days.find((day) =>
    day.off.includes("F1"),
  )!;
  data = applyAbsence(
    data,
    previewAbsence(data, {
      employeeId: "F1",
      start: START,
      end: "2027-01-09",
      category: "Férias",
    }),
    "Férias combinadas",
  );
  await open(page, data);
  await page.getByLabel("Ir para data").fill(START);
  const card = page.getByTestId(`day-${restDay.weekday}`);
  await expect(card.locator(".rest-area")).not.toContainText("Ana");
  await expect(card.locator(".unavailable")).toContainText("Ana");
});
