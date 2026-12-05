import { describe, expect, it } from "vitest";
import {
  easterDate,
  holidayCatalog,
  HOLIDAY_SOURCE_2026,
  JUNE_SOURCE_2026,
} from "../domain/holidays";

describe("Catálogo anual de feriados de Vitória da Conquista", () => {
  it.each([
    [2024, "2024-03-31"],
    [2025, "2025-04-20"],
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2000, "2000-04-23"],
    [1900, "1900-04-15"],
    [2038, "2038-04-25"],
    [1818, "1818-03-22"],
  ])("calcula a Páscoa de %i no calendário gregoriano", (year, expected) => {
    expect(easterDate(year)).toBe(expected);
  });

  it("rejeita anos inválidos sem normalização silenciosa", () => {
    for (const year of [2026.5, NaN, 0, 10000])
      expect(() => easterDate(year)).toThrow();
  });

  it("confirma as datas móveis e municipais do catálogo de 2026 com fonte", () => {
    const holidays = holidayCatalog(2026);
    expect(holidays.find((h) => h.title === "Corpus Christi")).toMatchObject({
      date: "2026-06-04",
      level: "municipal",
      sourceUrl: HOLIDAY_SOURCE_2026,
    });
    expect(holidays.find((h) => h.title === "Paixão de Cristo")?.date).toBe(
      "2026-04-03",
    );
    expect(holidays.find((h) => h.date === "2026-07-02")?.level).toBe("state");
    expect(holidays.find((h) => h.date === "2026-08-15")?.level).toBe(
      "municipal",
    );
    expect(holidays.find((h) => h.date === "2026-11-09")?.level).toBe(
      "municipal",
    );
    expect(holidays.every((h) => h.verification === "confirmed")).toBe(true);
  });

  it("inclui todos os nove feriados nacionais fixos, inclusive 15/11", () => {
    const dates = holidayCatalog(2026)
      .filter((h) => h.level === "national")
      .map((h) => h.date.slice(5));
    for (const fixed of [
      "01-01",
      "04-21",
      "05-01",
      "09-07",
      "10-12",
      "11-02",
      "11-15",
      "11-20",
      "12-25",
    ])
      expect(dates).toContain(fixed);
  });

  it("nunca fecha a unidade automaticamente, mesmo em feriados confirmados", () => {
    expect(
      holidayCatalog(2026).every((h) => h.operation === "needs_review"),
    ).toBe(true);
    expect(
      holidayCatalog(2027).every((h) => h.operation === "needs_review"),
    ).toBe(true);
  });

  it("mantém os pontos facultativos separados e inclui a alteração oficial de junho", () => {
    const holidays = holidayCatalog(2026);
    expect(holidays.find((h) => h.date === "2026-02-16")?.level).toBe(
      "optional",
    );
    expect(holidays.find((h) => h.date === "2026-06-22")).toMatchObject({
      level: "optional",
      sourceUrl: JUNE_SOURCE_2026,
    });
    expect(holidays.find((h) => h.date === "2026-06-23")).toMatchObject({
      level: "optional",
      sourceUrl: JUNE_SOURCE_2026,
    });
  });

  it("projeta anos futuros e não replica pontes administrativas de 2026", () => {
    const holidays = holidayCatalog(2027);
    expect(
      holidays.every(
        (h) => h.verification === "projected" && h.referenceYear === 2026,
      ),
    ).toBe(true);
    expect(holidays.find((h) => h.title === "Corpus Christi")?.date).toBe(
      "2027-05-27",
    );
    expect(holidays.find((h) => h.date === "2027-06-22")).toBeUndefined();
    expect(holidays.find((h) => h.date === "2027-10-30")).toBeUndefined();
  });

  it("gera catálogo estável, ordenado e sem colisões de identificador", () => {
    const first = holidayCatalog(2026);
    const second = holidayCatalog(2026);
    expect(first).toEqual(second);
    expect(first.map((h) => h.date)).toEqual(first.map((h) => h.date).sort());
    expect(new Set(first.map((h) => h.id)).size).toBe(first.length);
    first[0].operation = "closed";
    expect(second[0].operation).toBe("needs_review");
  });
});
