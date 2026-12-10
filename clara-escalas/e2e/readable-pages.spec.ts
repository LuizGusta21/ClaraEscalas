import { test, expect } from "@playwright/test";
import { openConfiguredWorkspace } from "./fixtures";

const pages = [
  "semana",
  "sugestoes",
  "planejamento",
  "ciclo",
  "modelos",
  "ajustes",
  "feriados",
  "equipe",
  "gestao",
  "relatorio",
];

/** Every screen is readable by someone who is not used to technology. */
for (const width of [360, 1440])
  test(`R01 · telas legíveis e sem rolagem lateral (${width})`, async ({
    page,
  }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width, height: 900 });
    await openConfiguredWorkspace(page);
    const problems: string[] = [];
    for (const id of pages) {
      await page.goto(`/#${id}`);
      await expect(page.locator("main h1").first()).toBeVisible();
      const result = await page.evaluate(() => {
        const skip = ".avatar, .report-sheet, [aria-hidden='true'] svg";
        const tiny = [...document.querySelectorAll("main *, .sidebar *")]
          .filter(
            (element) =>
              !element.closest(skip) &&
              [...element.childNodes].some(
                (node) => node.nodeType === 3 && node.textContent!.trim(),
              ) &&
              getComputedStyle(element).display !== "none" &&
              parseFloat(getComputedStyle(element).fontSize) < 13,
          )
          .map(
            (element) =>
              `${element.tagName.toLowerCase()}.${element.className} ${getComputedStyle(element).fontSize}`,
          );
        return {
          tiny: [...new Set(tiny)].slice(0, 8),
          wide: document.documentElement.scrollWidth > innerWidth,
        };
      });
      if (result.tiny.length)
        problems.push(`${id}: texto pequeno ${result.tiny.join(" | ")}`);
      if (result.wide) problems.push(`${id}: rolagem lateral`);
    }
    expect(problems).toEqual([]);
  });
