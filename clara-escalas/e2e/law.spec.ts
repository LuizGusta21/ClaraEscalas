import { expect, test } from "@playwright/test";
import { openWorkspace, readState } from "./fixtures";
import { createWorkspace } from "../src/domain/setup";
import { legacyDayShifts } from "../src/domain/rotation";
import { addDays, mondayOf, todayCivil } from "../src/domain/dates";
import { getLiveWeek, shiftOfPerson } from "../src/domain/engine";
import { weekLaw } from "../src/domain/laborLaw";
import { setPersonRoutine } from "../src/domain/personRoutines";
import type { AppData, Model, Shift } from "../src/domain/types";

/** CLARA 2.12: EC 141/2026, each person's hours and the day hour by hour. */
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [0, 1, 2, 3, 4];

function workspace(options: {
  level: "essential" | "guided" | "complete";
  names: string[];
  mode: Model;
  workDays: number;
  openDays: number[];
  coverage: number[];
  hours: number;
  shift: Shift;
  segment: string;
}): AppData {
  const data = createWorkspace({
    experienceLevel: options.level,
    companyName: "Unidade Teste",
    names: options.names,
    mode: options.mode,
    startDate: mondayOf(todayCivil()),
    slotEmployees: options.names.map((_, index) => index),
    weekdayShift: options.shift,
    saturdayShift: options.shift,
    dayShifts: legacyDayShifts(options.shift, options.shift),
    openDays: options.openDays,
    rest: { rhythm: "rotating", everyWeeks: 1, workDays: options.workDays },
    coverage: options.coverage,
    contractWeeklyHours: options.hours,
    holidayScope: "national",
    businessSegment: options.segment,
  });
  data.settings.setupCompletedAt = new Date().toISOString();
  // Holidays would close days and change the counts under test.
  data.dismissedHolidays = data.holidays.map((holiday) => holiday.id);
  return data;
}

test("L01 · padaria em 6×1 com 44 h, modo essencial: a Clara mostra a nova jornada, adapta e a virada não passa de 6 dias seguidos", async ({
  page,
}) => {
  const data = workspace({
    level: "essential",
    names: ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio"],
    mode: "6X1",
    workDays: 6,
    openDays: ALL_DAYS,
    coverage: [4, 4, 4, 4, 4, 5, 4],
    hours: 44,
    shift: { start: "06:00", end: "15:00", breakMinutes: 60 },
    segment: "padaria",
  });
  const next = addDays(mondayOf(todayCivil()), 7);
  const law = weekLaw(next, data.settings);
  expect(law.ec141).toBe(true);
  await openWorkspace(page, data);

  const card = page.locator(".law-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("EC 141/2026");
  await card.getByRole("button", { name: /Adaptar a escala/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("O que a Clara propõe");
  await expect(dialog).toContainText(
    `Toda a equipe trabalha mais de ${law.maxWorkDays} dias por semana.`,
  );
  await expect(dialog).toContainText(
    "Cada pessoa passa a trabalhar 5 dias por semana (escala 5×2)",
  );
  // The model name already says the work days: no repetition.
  await expect(dialog).not.toContainText("6 dias de trabalho por pessoa");
  // Rests moved at the change (if any) are listed before saving.
  const turns = await dialog.locator(".law-changes li", { hasText: "Na virada" }).count();
  await dialog.getByRole("button", { name: /Revisar e aplicar/ }).click();
  await dialog.getByRole("button", { name: "Confirmar adaptação" }).click();
  await expect(dialog).toContainText("Pronto.");

  const saved = await readState(page);
  expect(saved.modelVersions).toHaveLength(2);
  expect(saved.modelVersions.at(-1)).toMatchObject({ mode: "5X2", effectiveFrom: next });
  expect(saved.settings.contractWeeklyHours).toBe(law.weeklyHours);
  expect(saved.audit.at(-1)?.type).toBe("law_adaptation");
  // The saved schedule: nobody passes 5 work days or 6 days in a row at the change.
  for (const monday of [next, addDays(next, 7)]) {
    const week = getLiveWeek(saved, monday);
    expect(week.issues.filter((issue) => issue.code === "consecutive_days")).toEqual([]);
    for (const employee of week.employees)
      expect(
        week.days.filter((day) => day.working.includes(employee.id)).length,
      ).toBeLessThanOrEqual(5);
  }
  // Each rest moved at the change is a saved one-off day off, as listed.
  expect(saved.events.filter((event) => event.kind === "dayoff")).toHaveLength(turns);

  await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByLabel("Ir para data").fill(next);
  await expect(page.getByTestId("day-0")).toBeVisible();
  await expect(page.locator(".law-card")).toHaveCount(0);
});

test("L02 · horário de cada pessoa: turno, almoço fixo e hora extra combinada entram na semana", async ({
  page,
}) => {
  const data = workspace({
    level: "guided",
    names: ["Ana", "Bia", "Caio", "Davi"],
    mode: "5X2",
    workDays: 5,
    openDays: WEEKDAYS,
    coverage: [2, 2, 2, 2, 2, 0, 0],
    hours: 40,
    shift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    segment: "academia",
  });
  const ana = data.employees.find((employee) => employee.name === "Ana")!.id;
  await openWorkspace(page, data);
  await expect(page.locator(".law-card")).toHaveCount(0);

  await page.evaluate(() => (location.hash = "equipe"));
  const panel = page.getByRole("region", { name: /^Pessoas da equipe/ });
  await panel.getByRole("button", { name: "Ajustar horário de Ana" }).click();
  const dialog = page.getByRole("dialog");
  // Gyms get shift presets (morning, afternoon, night).
  await expect(dialog.getByRole("radiogroup", { name: "Turno de Ana" })).toContainText("Manhã");
  await dialog.getByLabel("Ana almoça sempre no mesmo horário").check();
  await dialog.getByLabel("Começa às").fill("11:00");
  await dialog.getByLabel("Ana costuma ficar além do horário").check();
  await dialog
    .getByRole("group", { name: "Tempo de hora extra por dia" })
    .getByRole("button", { name: "1h", exact: true })
    .click();
  const preview = dialog.getByRole("region", { name: "Como fica a semana" });
  await expect(preview).toContainText("almoço 11:00–12:00");
  await expect(preview).toContainText("de hora extra");
  await dialog.getByRole("button", { name: "Salvar horário de Ana" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel).toContainText("Almoço às 11:00 (1h)");

  const saved = await readState(page);
  const routine = saved.settings.personRoutines?.find((row) => row.employeeId === ana);
  expect(routine).toMatchObject({
    lunch: { start: "11:00", minutes: 60 },
    overtime: { minutes: 60, at: "end" },
  });
  const week = getLiveWeek(saved, routine!.effectiveFrom);
  const day = week.days.find(
    (item) =>
      item.working.includes(ana) && routine!.overtime!.weekdays.includes(item.weekday),
  )!;
  const shift = shiftOfPerson(day, ana);
  expect(shift).toMatchObject({ breakStart: "11:00", overtimeMinutes: 60 });
  // After the exit is the default: the field is only written for "start".
  expect(shift.overtimeAt ?? "end").toBe("end");
});

test("L03 · dia hora a hora: almoços juntos aparecem como buraco e a Clara escalona", async ({
  page,
}) => {
  const base = workspace({
    level: "complete",
    names: ["Ana", "Bia", "Caio"],
    mode: "5X2",
    workDays: 5,
    openDays: WEEKDAYS,
    coverage: [2, 2, 2, 2, 2, 0, 0],
    hours: 40,
    shift: { start: "08:00", end: "17:00", breakMinutes: 60 },
    segment: "mercado",
  });
  const next = addDays(mondayOf(todayCivil()), 7);
  const ids = base.employees.map((employee) => employee.id);
  const data = setPersonRoutine(base, ids, { lunch: { start: "12:00", minutes: 60 } }, next);
  await openWorkspace(page, data);
  await page.getByLabel("Ir para data").fill(next);
  await page.getByTestId("day-0").getByRole("button", { name: /^Editar/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Ver o dia hora a hora/ }).click();

  const map = page.getByRole("dialog");
  await expect(map).toContainText("hora a hora");
  await expect(map.locator(".daymap-verdict")).toHaveText("Falta gente em 1 momento do dia.");
  const gaps = map.getByRole("region", { name: "Onde falta gente" });
  await expect(gaps).toContainText("12:00–13:00");
  await expect(gaps).toContainText("0 de 2");
  await expect(gaps).toContainText("Ana, Bia e Caio no almoço");
  await expect(map.getByRole("region", { name: "Almoços ao mesmo tempo" })).toBeVisible();

  await map.getByRole("button", { name: /Sugerir almoços escalonados/ }).click();
  const plan = map.getByRole("region", { name: "Almoços escalonados" });
  await expect(plan.getByRole("listitem")).toHaveCount(3);
  await plan.getByRole("button", { name: "Aplicar almoços" }).click();
  await expect(map.locator(".daymap-verdict")).toHaveText(
    "O dia fica coberto em todos os horários.",
  );
  await expect(map.getByRole("region", { name: "Almoços ao mesmo tempo" })).toHaveCount(0);

  const saved = await readState(page);
  const starts = ids.map(
    (id) =>
      saved.settings.personRoutines!.filter((row) => row.employeeId === id).at(-1)!.lunch!
        .start,
  );
  expect(new Set(starts).size).toBe(3);
});
