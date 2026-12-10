import { test, expect } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
])
  test(`D01 · telas redesenhadas: Semana, Feriados, Gestão (${viewport.width})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(viewport);
    await openConfiguredWorkspace(page);

    // Semana: one plain sentence comes first.
    await page.goto("/#semana");
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: /Esta semana está completa|Atenção: falta gente/ }),
    ).toBeVisible();

    // Feriados: one question first, the next 90 days by default.
    await page.goto("/#feriados");
    const verdict = page.locator(".holiday-verdict");
    await expect(verdict).toContainText(
      /datas? para você decidir|já foram decididas|Nenhuma data a decidir/,
    );
    await expect(
      page.getByRole("button", { name: "Próximos 90 dias" }),
    ).toHaveClass(/active/);
    await page.getByRole("button", { name: "Todas as datas" }).click();
    await expect(page.locator(".holiday-row").first()).toBeVisible();
    await page.getByRole("button", { name: "Próximos 90 dias" }).click();
    const decide = page.getByRole("button", { name: "Decidir a próxima" });
    if (await decide.count()) {
      await decide.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
    }

    // Gestão: the traceability section is folded until asked for.
    await page.goto("/#gestao");
    const audit = page.locator(".management-audit-section");
    await expect(audit).toHaveClass(/collapsed/);
    await audit.getByRole("button", { name: "Mostrar detalhes" }).click();
    await expect(audit).not.toHaveClass(/collapsed/);
    await expect(
      audit.getByRole("button", { name: "Ocultar detalhes" }),
    ).toBeVisible();

    // Agenda: the third view has a plain name.
    await page.goto("/#ciclo");
    await expect(
      page.getByRole("button", { name: "Folgas por semana", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
