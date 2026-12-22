/**
 * What happens on the holidays, answered once for all the years (CLARA 2.15):
 * the usual answer and the dates that differ, by their names.
 */
import { addDays } from "../../domain/dates";
import { policyOperation, policyWith } from "../../domain/holidays";
import type { Segment } from "../../domain/segments";
import { scopedHolidayCatalog } from "../../domain/setup";
import type { Holiday, HolidayPolicy, HolidayScope } from "../../domain/types";

export interface HolidayAnswers {
  scope: HolidayScope;
  policy: HolidayPolicy;
  /** Dates of the town or of the company, added by the manager. */
  added: Holiday[];
}

export const startingHolidays = (segment?: Segment): HolidayAnswers => ({
  scope: "national",
  policy: {
    mode: segment?.onHolidays ?? "closed",
    optional: "open",
    updatedAt: "",
  },
  added: [],
});

export const isAdded = (holiday: Pick<Holiday, "id">) =>
  !holiday.id.startsWith("catalog-");
export const operationOf = (
  holiday: Holiday,
  policy: HolidayPolicy,
): "open" | "closed" =>
  isAdded(holiday)
    ? holiday.operation === "closed"
      ? "closed"
      : "open"
    : policyOperation(holiday, policy);

/** The dates of the next twelve months, the added ones included. */
export function nextHolidays(answers: HolidayAnswers, from: string): Holiday[] {
  const year = Number(from.slice(0, 4));
  const until = addDays(from, 365);
  const taken = new Set(answers.added.map((holiday) => holiday.date));
  return [
    ...[year, year + 1].flatMap((on) =>
      scopedHolidayCatalog(on, answers.scope),
    ),
  ]
    .filter((holiday) => !taken.has(holiday.date))
    .concat(answers.added)
    .filter((holiday) => holiday.date >= from && holiday.date < until)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** One date answered on its own; the calendar ones follow their name. */
export function decideHoliday(
  answers: HolidayAnswers,
  holiday: Holiday,
  operation: "open" | "closed",
): HolidayAnswers {
  return isAdded(holiday)
    ? {
        ...answers,
        added: answers.added.map((entry) =>
          entry.id === holiday.id ? { ...entry, operation } : entry,
        ),
      }
    : { ...answers, policy: policyWith(answers.policy, holiday, operation) };
}
const optionalNames = () =>
  new Set(
    [2026, 2027].flatMap((year) =>
      scopedHolidayCatalog(year)
        .filter((holiday) => holiday.level === "optional")
        .map((holiday) => holiday.title),
    ),
  );
const isOptionalException = (entry: string, names: ReadonlySet<string>) =>
  names.has(entry) || [...names].some((name) => entry.startsWith(`${name} (`));

/** The same answer for every official holiday; optional exceptions are kept. */
export function decideAll(
  answers: HolidayAnswers,
  mode: "open" | "closed",
): HolidayAnswers {
  const names = optionalNames();
  const { except = [], ...policy } = answers.policy;
  const kept = except.filter((entry) => isOptionalException(entry, names));
  return {
    ...answers,
    policy: {
      ...policy,
      mode,
      ...(kept.length ? { except: kept } : {}),
    },
  };
}
export function decideOptional(
  answers: HolidayAnswers,
  optional: "open" | "closed",
): HolidayAnswers {
  const names = optionalNames();
  const { except = [], ...policy } = answers.policy;
  const kept = except.filter((entry) => !isOptionalException(entry, names));
  return {
    ...answers,
    policy: { ...policy, optional, ...(kept.length ? { except: kept } : {}) },
  };
}
export const newHoliday = (
  title: string,
  date: string,
  operation: "open" | "closed",
): Holiday => ({
  id: crypto.randomUUID(),
  title: title.trim(),
  date,
  level: "municipal",
  verification: "confirmed",
  operation,
  validatedBy: "Gestor",
});
