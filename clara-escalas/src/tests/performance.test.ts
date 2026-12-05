import { describe, expect, it } from "vitest";
import {
  addDays,
  civilStamp,
  isCivilDate,
  mondayOf,
  weekdayOf,
  weeksBetween,
} from "../domain/dates";
import { timeMinutes } from "../domain/hours";
import { fmt } from "../components/format";
import { formatMoney } from "../domain/overtime";
import {
  assignmentsForWeek,
  compensationUnsafe,
  engineIndex,
  getLiveWeek,
  getWeek,
  isAbsent,
  latestPublication,
} from "../domain/engine";
import { applyShiftChange, previewShiftChange } from "../domain/adjustments";
import { applyAbsence, previewAbsence } from "../domain/mutations";
import { publishWeek } from "../domain/publication";
import { cloneData, previewSource, samePreviewSource } from "../domain/shared";
import { validateData } from "../data/schema";
import type { AppData, SwapEvent } from "../domain/types";
import { heavyWorkspace } from "./heavyWorkspace";

// The helpers before memoization, kept here as the reference behavior.
const reference = {
  isCivilDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const stamp = Date.parse(`${value}T12:00:00Z`);
    return (
      Number.isFinite(stamp) &&
      new Date(stamp).toISOString().slice(0, 10) === value
    );
  },
  addDays(value: string, amount: number): string {
    return new Date(Date.parse(`${value}T12:00:00Z`) + amount * 86_400_000)
      .toISOString()
      .slice(0, 10);
  },
  mondayOf(value: string): string {
    const day = new Date(Date.parse(`${value}T12:00:00Z`)).getUTCDay();
    return reference.addDays(value, -((day + 6) % 7));
  },
};

describe("Utilitários memoizados", () => {
  it("datas: mesmos resultados de antes em mais de 37 mil dias e entradas inválidas", () => {
    for (
      let stamp = Date.UTC(1999, 11, 20, 12);
      stamp <= Date.UTC(2101, 0, 10, 12);
      stamp += 86_400_000
    ) {
      const date = new Date(stamp).toISOString().slice(0, 10);
      expect(isCivilDate(date)).toBe(true);
      expect(civilStamp(date)).toBe(stamp);
      expect(mondayOf(date)).toBe(reference.mondayOf(date));
      expect(weekdayOf(date)).toBe((new Date(stamp).getUTCDay() + 6) % 7);
    }
    for (const amount of [-400, -7, -1, 0, 1, 6, 7, 84, 366])
      for (const date of ["2024-02-29", "2026-11-23", "2027-12-31"])
        expect(addDays(date, amount)).toBe(reference.addDays(date, amount));
    expect(weeksBetween("2026-01-05", "2026-11-23")).toBe(46);
    for (const invalid of [
      "2026-02-29",
      "2026-02-30",
      "2026-13-01",
      "2026-00-10",
      "2026-1-01",
      "26-01-01",
      "",
      "abcd-ef-gh",
      "2026-11-23T00:00",
    ]) {
      // Twice: the second call must not come from a cache.
      expect(isCivilDate(invalid)).toBe(reference.isCivilDate(invalid));
      expect(isCivilDate(invalid)).toBe(false);
      expect(() => addDays(invalid, 1)).toThrow("Informe uma data válida.");
      expect(() => mondayOf(invalid)).toThrow("Informe uma data válida.");
    }
    expect(isCivilDate("0000-01-01")).toBe(reference.isCivilDate("0000-01-01"));
    expect(isCivilDate("9999-12-31")).toBe(true);
    // An equivalence check (~185k comparisons), not a timing check: an
    // explicit limit keeps it stable while the exhaustive suites share the CPU.
  }, 60_000);

  it("horários: os 1.440 valores válidos e os inválidos continuam recusados", () => {
    for (let minute = 0; minute < 1440; minute++) {
      const value = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      expect(timeMinutes(value)).toBe(minute);
      expect(timeMinutes(value)).toBe(minute);
    }
    for (const invalid of ["24:00", "7:00", "12:60", "", "12-30"]) {
      expect(() => timeMinutes(invalid)).toThrow("Informe um horário válido");
      expect(() => timeMinutes(invalid)).toThrow("Informe um horário válido");
    }
  });

  it("formatação reaproveitada: o mesmo texto que um formatador novo", () => {
    const options: (Intl.DateTimeFormatOptions | undefined)[] = [
      undefined,
      { day: "numeric" },
      { day: "numeric", month: "long" },
      { day: "2-digit", month: "short", year: "numeric" },
      { weekday: "long" },
    ];
    for (const option of options)
      for (const date of ["2026-01-01", "2026-11-23", "2027-06-30"]) {
        const fresh = new Intl.DateTimeFormat(
          "pt-BR",
          option ?? { day: "2-digit", month: "2-digit" },
        ).format(new Date(`${date}T12:00:00`));
        expect(fmt(date, option)).toBe(fresh);
        expect(fmt(date, option)).toBe(fresh);
      }
    for (const value of [0, 12.5, 1234.567, 98765.4])
      expect(formatMoney(value)).toBe(
        value.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
          maximumFractionDigits: 2,
        }),
      );
  });
});

describe("Histórico longo: índice do motor, prévias e cópias", () => {
  // 10 pessoas, 16 semanas: trocas, faltas, férias, horários, chamadas e revisões.
  const data = heavyWorkspace({ people: 10, weeks: 16, start: "2026-03-02" });
  const mondays = Array.from({ length: 22 }, (_, index) =>
    addDays("2026-02-16", index * 7),
  );

  it("o gerador produz uma base válida e com histórico", () => {
    expect(() => validateData(data)).not.toThrow();
    expect(data.events.length).toBeGreaterThan(60);
    expect(data.publications.length).toBeGreaterThan(16);
  });

  it("um índice compartilhado dá exatamente as mesmas semanas", () => {
    const index = engineIndex(data);
    for (const monday of mondays) {
      expect(JSON.stringify(getLiveWeek(data, monday, index))).toBe(
        JSON.stringify(getLiveWeek(data, monday)),
      );
      expect(JSON.stringify(getWeek(data, monday, index))).toBe(
        JSON.stringify(getWeek(data, monday)),
      );
      expect(index.latest(monday)).toBe(latestPublication(data, monday));
    }
    for (const event of data.events.filter(
      (item): item is SwapEvent => item.kind === "swap",
    ))
      expect(compensationUnsafe(data, event, index)).toBe(
        compensationUnsafe(data, event),
      );
    for (const employee of data.employees)
      for (let day = 0; day < 120; day += 3) {
        const date = addDays("2026-03-02", day);
        expect(isAbsent(data, employee.id, date, index)).toBe(
          isAbsent(data, employee.id, date),
        );
      }
  });

  it("um índice de outra base é ignorado e o resultado devolvido é uma cópia", () => {
    const other = structuredClone(data);
    other.events = other.events.filter((event) => event.kind !== "absence");
    const foreign = engineIndex(data);
    const monday = "2026-03-09";
    expect(JSON.stringify(getLiveWeek(other, monday, foreign))).toBe(
      JSON.stringify(getLiveWeek(other, monday)),
    );
    const index = engineIndex(data);
    const first = assignmentsForWeek(data, monday, index);
    const id = data.employees[0].id;
    first.assignments[id] = 999;
    first.issues.push({ code: "x", severity: "error", message: "x" });
    const second = assignmentsForWeek(data, monday, index);
    expect(second.assignments[id]).not.toBe(999);
    expect(second.issues).toHaveLength(0);
  });

  it("prévia: mesma base passa; base diferente ou alterada no lugar é recusada", () => {
    const monday = addDays("2026-03-02", 7 * 16);
    const input = {
      date: addDays(monday, 2),
      shift: { start: "09:30", end: "17:50", breakMinutes: 60 },
    };
    const preview = previewShiftChange(data, input);
    expect(applyShiftChange(data, preview).events.length).toBe(
      data.events.length + 1,
    );
    // Equal content in another object is accepted, as before.
    expect(() =>
      applyShiftChange(structuredClone(data), preview),
    ).not.toThrow();
    const changed = applyShiftChange(
      data,
      previewShiftChange(data, { ...input, date: addDays(monday, 3) }),
    );
    expect(() => applyShiftChange(changed, preview)).toThrow(
      "A escala mudou desde a prévia",
    );
    const absence = previewAbsence(data, {
      employeeId: data.employees[1].id,
      start: addDays(monday, 1),
      end: addDays(monday, 1),
      category: "Falta",
    });
    const mutated = structuredClone(data);
    const stale = previewAbsence(mutated, absence.input);
    mutated.events.push(structuredClone(mutated.events[0]));
    mutated.events.at(-1)!.id = "evento-inserido";
    expect(() => applyAbsence(mutated, stale, "Teste")).toThrow(
      "A escala mudou desde a prévia",
    );
    const source = previewSource(data, input);
    expect(samePreviewSource(source, data, input)).toBe(true);
    expect(samePreviewSource(source, data, { ...input, date: "x" })).toBe(
      false,
    );
  });

  it("cópia de decisão: tudo independente, publicações compartilhadas e intactas", () => {
    const copy = cloneData(data);
    expect(JSON.stringify(copy)).toBe(JSON.stringify(data));
    expect(copy.publications).not.toBe(data.publications);
    expect(copy.publications[0]).toBe(data.publications[0]);
    expect(copy.events).not.toBe(data.events);
    expect(copy.events[0]).not.toBe(data.events[0]);
    expect(copy.settings).not.toBe(data.settings);
    copy.events[0].reason = "alterado só na cópia";
    expect(data.events[0].reason).not.toBe("alterado só na cópia");
    const publications = data.publications.length;
    const next = publishWeek(data, addDays("2026-03-02", 7 * 16));
    expect(next.publications.length).toBe(publications + 1);
    expect(data.publications.length).toBe(publications);
  });
});

describe("Validação com índices: as mesmas recusas", () => {
  const base: AppData = heavyWorkspace({
    people: 6,
    weeks: 6,
    start: "2026-03-02",
  });
  const rejects = (change: (copy: AppData) => void, message: string) => {
    const copy = structuredClone(base);
    change(copy);
    expect(() => validateData(copy)).toThrow(message);
  };
  it("recusa reversões sem par, decisões ausentes e autorizações sem registro", () => {
    expect(() => validateData(base)).not.toThrow();
    rejects(
      (copy) =>
        copy.events.push({
          id: "reversao-orfa",
          kind: "reversal",
          targetId: "inexistente",
          createdAt: copy.events[0].createdAt,
          reason: "x",
        }),
      "Reversão sem alteração original correspondente.",
    );
    rejects((copy) => {
      copy.events[2].reversedBy = "nada";
    }, "Reversão inconsistente.");
    // The published week keeps its record; removing the decision is refused.
    rejects((copy) => {
      const published = copy.publications
        .flatMap((publication) => publication.snapshot.days)
        .find((day) => Object.keys(day.personShifts ?? {}).length);
      expect(published).toBeDefined();
      const person = Object.keys(published!.personShifts!)[0];
      copy.events = copy.events.filter(
        (event) =>
          !(
            event.kind === "shift" &&
            event.date === published!.date &&
            event.employeeId === person
          ),
      );
    }, "Horário individual publicado sem decisão registrada.");
    rejects((copy) => {
      const published = copy.publications
        .flatMap((publication) => publication.snapshot.days)
        .find((day) => day.extra?.length);
      expect(published).toBeDefined();
      const person = published!.extra![0];
      const call = copy.events.find(
        (event) =>
          event.kind === "extra" &&
          event.date === published!.date &&
          event.employeeId === person,
      );
      expect(call).toBeDefined();
      if (call?.kind === "extra")
        call.employeeId = copy.employees.find((e) => e.id !== person)!.id;
    }, "Chamada extra publicada sem decisão registrada.");
    rejects((copy) => {
      const authorized = copy.publications.find((publication) =>
        publication.snapshot.issues.some((issue) => issue.authorized),
      );
      expect(authorized).toBeDefined();
      copy.overrides = copy.overrides.filter(
        (override) => override.monday !== authorized!.weekMonday,
      );
    }, "Exceção de cobertura sem autorização correspondente.");
    rejects((copy) => {
      copy.events.find((event) => event.kind === "absence")!.start =
        "2026-02-30";
    }, "Data inválida.");
  });
});
