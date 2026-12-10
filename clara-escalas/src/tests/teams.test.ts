import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createWorkspace, type SetupInput } from "../domain/setup";
import { applyAbsence, previewAbsence } from "../domain/mutations";
import { companyGaps, teamOverview } from "../domain/overview";
import {
  activeWorkspaceId,
  backWorkspaceId,
  db,
  listTeams,
  loadAllTeams,
  newWorkspaceId,
  saveData,
  setActiveWorkspace,
  startWorkspace,
} from "../data/db";

const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
  configurable: true,
});

const start = "2027-01-04";
function team(
  name: string,
  shift: { start: string; end: string },
  extra: Partial<SetupInput> = {},
) {
  const day = { ...shift, breakMinutes: 0 };
  const data = createWorkspace({
    companyName: name,
    names: ["Ana", "Bia", "Caio", "Davi", "Eva"],
    slotEmployees: [0, 1, 2, 3, 4],
    mode: "5X2",
    startDate: start,
    weekdayShift: day,
    saturdayShift: day,
    dayShifts: Array.from({ length: 7 }, () => ({ ...day })),
    openDays: [0, 1, 2, 3, 4, 5],
    holidayScope: "national",
    ...extra,
  });
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

beforeEach(async () => {
  store.clear();
  await db.state.clear();
  await db.recoveryBackups.clear();
});

describe("Várias equipes na mesma empresa", () => {
  it("cada equipe fica em seu próprio registro e uma não altera a outra", async () => {
    await startWorkspace(
      team("Padaria · Turno A", { start: "05:00", end: "13:00" }),
      null,
    );
    expect(activeWorkspaceId()).toBe("main");
    const second = newWorkspaceId();
    setActiveWorkspace(second, "main");
    expect(activeWorkspaceId()).toBe(second);
    expect(backWorkspaceId()).toBe("main");
    await startWorkspace(
      team("Padaria · Turno B", { start: "13:00", end: "21:00" }),
      null,
    );
    const teams = await listTeams();
    expect(teams.map((t) => t.name)).toEqual([
      "Padaria · Turno A",
      "Padaria · Turno B",
    ]);
    expect(teams.map((t) => t.active)).toEqual([false, true]);
    // Saving the active team (B) never touches the first team's record.
    const b = (await loadAllTeams()).find((t) => t.id === second)!.data;
    b.settings.companyName = "Padaria · Noite";
    await saveData(b);
    const all = await loadAllTeams();
    expect(all.map((t) => t.name)).toEqual([
      "Padaria · Turno A",
      "Padaria · Noite",
    ]);
    expect(all[0].data.revision).toBeLessThan(all[1].data.revision + 1);
    expect(all[0].data.employees).toHaveLength(5);
  });

  it("um registro sem cadastro concluído ou com id estranho não vira equipe", async () => {
    await db.state.put({
      id: "main",
      data: { settings: { demo: true } } as never,
    });
    await db.state.put({
      id: "lixo",
      data: team("X", { start: "08:00", end: "17:00" }),
    });
    expect(await listTeams()).toEqual([]);
    expect(() => setActiveWorkspace("../etc")).toThrow();
  });

  it("a primeira equipe continua sendo a base já salva", async () => {
    setActiveWorkspace("main");
    await db.state.put({
      id: "main",
      data: team("Loja antiga", { start: "08:00", end: "17:00" }),
    });
    const teams = await listTeams();
    expect(teams).toHaveLength(1);
    expect(teams[0]).toMatchObject({ id: "main", active: true, people: 5 });
  });
});

describe("Visão geral das equipes", () => {
  const a = team("Turno A", { start: "05:00", end: "13:00" });
  const b = team("Turno B", { start: "15:00", end: "21:00" });
  it("resume cobertura e acha o intervalo sem ninguém entre os turnos", () => {
    const one = teamOverview("main", a, start);
    const two = teamOverview("ws:11111111-1111", b, start);
    expect(one.people).toBe(5);
    expect(one.openDays).toBeGreaterThanOrEqual(20);
    expect(one.gaps).toEqual([]);
    expect(one.shifts["2027-01-04"]).toEqual({ start: "05:00", end: "13:00" });
    expect(one.shifts["2027-01-10"]).toBeNull();
    const gaps = companyGaps([one, two], start);
    expect(gaps.length).toBeGreaterThanOrEqual(5);
    expect(gaps[0]).toEqual({ date: "2027-01-04", from: "13:00", to: "15:00" });
  });
  it("turnos que se encontram não geram intervalo; um só turno também não", () => {
    const c = teamOverview(
      "c",
      team("C", { start: "13:00", end: "21:00" }),
      start,
    );
    const first = teamOverview("a", a, start);
    expect(companyGaps([first, c], start)).toEqual([]);
    expect(companyGaps([first], start)).toEqual([]);
  });
  it("mostra dia sem gente suficiente de uma equipe", () => {
    const base = team("Magra", { start: "08:00", end: "17:00" });
    const thin = applyAbsence(
      base,
      previewAbsence(base, {
        employeeId: base.employees[0].id,
        start: "2027-01-05",
        end: "2027-01-08",
        category: "Falta",
      }),
      "Apoio da gestão.",
    );
    const overview = teamOverview("t", thin, start);
    expect(overview.people).toBe(5);
    expect(overview.gaps.length).toBeGreaterThan(0);
    expect(overview.gaps[0].missing).toBeGreaterThan(0);
  });
});
