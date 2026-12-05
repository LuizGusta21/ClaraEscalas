import { test, expect, type Page } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";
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
const sundayRow = (page: Page) =>
  page.getByRole("group", { name: "Horário · Domingo" }).getByRole("checkbox");
async function team(page: Page, names: string[]) {
  await page.goto("/");
  await page.getByLabel("Nome da unidade").fill("Padaria do Bairro");
  await page
    .getByLabel("Quantidade de funcionários")
    .selectOption(String(names.length));
  for (const [index, name] of names.entries())
    await page
      .getByLabel(`Nome da pessoa ${index + 1}`, { exact: true })
      .fill(name);
  await page.getByRole("radio", { name: "Ainda não sei" }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Segunda-feira de início").fill("2027-01-04");
}

test("D01 · cadastro: abrir o domingo troca o rodízio de seg a sáb por 5×2 e sugere o domingo livre", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await team(page, ["Lia", "Davi", "Rosa", "Téo", "Bia"]);
  // The default Monday–Saturday rotation no longer locks Sunday.
  await expect(sundayRow(page)).toBeEnabled();
  await expect(
    page.getByRole("radio", { name: /Mais cobertura no sábado/ }),
  ).toBeChecked();
  await sundayRow(page).check();
  await expect(page.locator(".setup-regime-note")).toContainText(
    "Passamos para 5×2",
  );
  await expect(page.getByRole("radio", { name: /5×2 ·/ })).toBeChecked();
  await expect(
    page.getByRole("radio", { name: /Mais cobertura no sábado/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /^Folga fixa \+ domingo revezado/ }),
  ).toBeChecked();
  await expect(page.getByText("sugerido para os domingos")).toBeVisible();
  const sundays = page.getByRole("group", { name: "Domingos" });
  await expect(sundays).toContainText("1 domingo livre a cada 3 semanas");
  await expect(sundays).toContainText("Dentro da regra");
  await expect(sundays).toContainText("Lei 10.101/2000");
  await sundays.getByLabel("Regra de domingo livre").selectOption("0");
  await expect(sundays).toContainText("Os domingos continuam visíveis");
  await sundays.getByLabel("Regra de domingo livre").selectOption("3");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await expect(
    page.getByRole("heading", { name: "Escala da semana", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Ir para data").fill("2027-01-04");
  const panel = page.locator(".sunday-panel");
  await expect(panel).toContainText("Domingo, 10 de janeiro");
  await expect(panel).toContainText("regra: 1 domingo livre a cada 3 semanas");
  const saved = await readState(page);
  expect(saved.settings.sundayRestWeeks).toBe(3);
  expect(saved.modelVersions[0].mode).toBe("5X2");
  expect(saved.modelVersions[0].restPlan?.rhythm).toBe("hybrid");
  expect(saved.modelVersions[0].restPlan?.openDays).toContain(6);
  expect(errors).toEqual([]);
});

test("D02 · empresa com rodízio de seg a sáb abre aos domingos com vigência, sem mudar semanas anteriores", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openConfiguredWorkspace(page);
  await page.getByLabel("Ir para data").fill("2026-11-16");
  const strip = page.locator(".sunday");
  await expect(strip).toContainText("fechado");
  await strip.getByRole("button", { name: "Abrir aos domingos" }).click();
  await expect(
    page.getByRole("tab", { name: "Horários e regras" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(sundayRow(page)).toBeEnabled();
  await sundayRow(page).check();
  await expect(page.locator(".regime-note")).toContainText("Passamos para 5×2");
  await expect(page.getByRole("radio", { name: /^5×2 ·/ })).toBeChecked();
  const sundays = page.getByRole("group", { name: "Domingos" });
  await expect(sundays).toBeVisible();
  await sundays.getByLabel("Regra de domingo livre").selectOption("2");
  await expect(sundays).toContainText("CLT (art. 386)");
  const effective = await page
    .getByLabel("Aplicar regras a partir de (segunda-feira)", { exact: true })
    .inputValue();
  await page.getByRole("button", { name: "Revisar alterações", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar preferências", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await readState(page);
  expect(saved.settings.sundayRestWeeks).toBe(2);
  expect(saved.modelVersions[0].mode).toBe("M2");
  const latest = saved.modelVersions.at(-1)!;
  expect(latest.effectiveFrom).toBe(effective);
  expect(latest.mode).toBe("5X2");
  expect(latest.restPlan?.openDays).toContain(6);
  await page.goto("/#semana");
  await page.getByLabel("Ir para data").fill(effective);
  await expect(page.locator(".sunday-panel")).toContainText(
    "regra: 1 domingo livre a cada 2 semanas",
  );
  await expect(page.locator(".day-card.sunday-card")).toHaveCount(1);
  // Weeks before the rule keep Sunday closed.
  await page.getByLabel("Ir para data").fill("2026-11-16");
  await expect(page.locator(".sunday")).toContainText("fechado");
  await expect(page.locator(".sunday-panel")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("D03 · domingos seguidos: aviso na semana em que a regra estoura e atalho para a pessoa", async ({
  page,
}) => {
  await team(page, ["Ana", "Beto", "Cida", "Dani", "Edu", "Fia", "Gil"]);
  await sundayRow(page).check();
  await page.getByRole("radio", { name: /6×1 ·/ }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  // Fixed rest on weekdays: most people would work every Sunday.
  await page.getByRole("radio", { name: /^Folgas fixas/ }).check();
  const sundays = page.getByRole("group", { name: "Domingos" });
  await expect(sundays).toContainText("alguém nunca folga no domingo");
  await expect(sundays).toContainText("Fora da regra");
  await expect(
    sundays.getByRole("button", { name: /^Usar a sugestão: Folga fixa \+ domingo livre a cada 3 semanas/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Começar minha escala" }).click();
  await page.getByLabel("Ir para data").fill("2027-01-04");
  await expect(page.locator(".sunday-panel-soon")).toContainText(
    "chega a 3 seguidos em 24/01",
  );
  await page.getByLabel("Ir para data").fill("2027-01-18");
  const alert = page.locator(".sunday-panel-alert");
  await expect(alert).toContainText("3º domingo seguido");
  await expect(alert).toContainText("1 domingo livre a cada 3 semanas");
  const person = page.locator(".sunday-person.attention").first();
  await expect(person).toContainText("fora da regra");
  await person.click();
  await expect(page.getByRole("dialog")).toContainText("24/01");
});
