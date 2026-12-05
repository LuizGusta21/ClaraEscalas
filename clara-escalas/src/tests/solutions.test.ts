import { describe, expect, it } from "vitest";
import {
  applyAbsenceSolution,
  getWeek,
  previewAbsenceSolution,
  seedData,
  suggestAbsenceSolutions,
  previewAbsence,
} from "../domain";
import { validateData } from "../data/schema";
const input = {
  employeeId: "F2",
  start: "2026-11-17",
  end: "2026-11-17",
  category: "Falta" as const,
  privateNote: "Nota privada",
};
describe("solução aprovada para imprevisto", () => {
  it("recupera a cobertura sem autorização fictícia ou trabalho durante ausência", () => {
    const data = seedData();
    const suggestions = suggestAbsenceSolutions(
      data,
      previewAbsence(data, input),
    );
    expect(suggestions.length).toBeGreaterThan(0);
    const preview = previewAbsenceSolution(data, input, suggestions[0]);
    expect(data.events).toHaveLength(0);
    expect(preview.after[0].days[1].working).toHaveLength(4);
    const next = applyAbsenceSolution(data, preview, { acceptPending: true });
    expect(getWeek(next, "2026-11-16").days[1].working).not.toContain("F2");
    expect(next.overrides).toHaveLength(0);
    expect(next.events.filter((e) => e.kind === "absence")).toHaveLength(1);
    expect(next.events.filter((e) => e.kind === "swap")).toHaveLength(1);
    expect(validateData(next).schemaVersion).toBe(2);
  });
  it("exige nova prévia quando os dados mudam", () => {
    const data = seedData(),
      swap = { monday: "2026-11-16", employeeA: "F1", employeeB: "F2" };
    const preview = previewAbsenceSolution(data, input, swap);
    data.revision++;
    expect(() =>
      applyAbsenceSolution(data, preview, { acceptPending: true }),
    ).toThrow("mudou");
  });
});
