import type { Holiday, HolidayPolicy } from "./types";

/** A source catalogue is evidence of a date, never an instruction to close a shop. */
export const HOLIDAY_SOURCE_2026 =
  "https://www.pmvc.ba.gov.br/prefeitura-divulga-calendario-de-feriados-e-pontos-facultativos-de-2026/";
export const JUNE_SOURCE_2026 =
  "https://www.pmvc.ba.gov.br/confira-o-funcionamento-dos-servicos-municipais-durante-ponto-facultativo-e-feriado-de-sao-joao/";
const REPUBLIC_SOURCE =
  "https://www.legislacao.pr.gov.br/legislacao/listarAtosAno.do?action=exibirImpressao&codAto=379324";

/**
 * What a date is, in plain words (CLARA 2.14: no region is guessed from the
 * class). A ponto facultativo or a company date is not a holiday: it is a
 * normal day for pay.
 */
export const HOLIDAY_LEVEL_LABELS: Record<Holiday["level"], string> = {
  national: "Feriado nacional",
  state: "Feriado estadual",
  municipal: "Feriado municipal",
  optional: "Ponto facultativo",
  custom: "Data da empresa",
};

/** Catalog titles shared by multiple dates in the same year (need MM-DD key). */
const REPEATED_CATALOG_TITLES = new Set([
  "Ponto facultativo · fim de ano",
  "Ponto facultativo · São João",
]);

/** Stable exception key for `HolidayPolicy.except` (disambiguates shared titles). */
export function holidayExceptionKey(
  holiday: Pick<Holiday, "title"> & { date?: string },
): string {
  return holiday.date && REPEATED_CATALOG_TITLES.has(holiday.title)
    ? `${holiday.title} (${holiday.date.slice(5)})`
    : holiday.title;
}

/** What the standing answer says about a date of the calendar (2.15). */
export function policyOperation(
  holiday: Pick<Holiday, "title" | "level"> & { date?: string },
  policy: Pick<HolidayPolicy, "mode" | "optional" | "except">,
): "open" | "closed" {
  const usual = holiday.level === "optional" ? policy.optional : policy.mode;
  const key = holidayExceptionKey(holiday);
  const excepted = Boolean(
    policy.except?.includes(key) ||
      (key !== holiday.title && policy.except?.includes(holiday.title)),
  );
  return excepted ? (usual === "open" ? "closed" : "open") : usual;
}
/**
 * A date of the calendar without its own decision follows the standing answer.
 * Dates added by the manager are always decided one by one.
 */
export function withHolidayPolicy(
  holiday: Holiday,
  policy: HolidayPolicy | undefined,
): Holiday {
  return policy &&
    holiday.operation === "needs_review" &&
    holiday.level !== "custom"
    ? {
        ...holiday,
        operation: policyOperation(holiday, policy),
        verification: "confirmed",
        validatedBy: "Gestor",
      }
    : holiday;
}
/** The same answer with one date (by its stable exception key) switched to `operation`. */
export function policyWith(
  policy: HolidayPolicy,
  holiday: Pick<Holiday, "title" | "level"> & { date?: string },
  operation: "open" | "closed",
): HolidayPolicy {
  const key = holidayExceptionKey(holiday);
  let except = [...(policy.except ?? [])];
  // Migrate a legacy bare repeated title into sibling keys so toggling one
  // date does not flip the other dates sharing that title.
  if (key !== holiday.title && except.includes(holiday.title)) {
    except = except.filter((entry) => entry !== holiday.title);
    const year = Number(holiday.date?.slice(0, 4) || 2026);
    for (const sibling of holidayCatalog(year))
      if (sibling.title === holiday.title)
        except.push(holidayExceptionKey(sibling));
  }
  except = except.filter((entry) => entry !== key);
  const { mode, optional, updatedAt } = policy;
  if (operation !== policyOperation(holiday, { mode, optional }))
    except.push(key);
  return {
    mode,
    optional,
    updatedAt,
    ...(except.length ? { except: [...new Set(except)].sort() } : {}),
  };
}

/** Gregorian Meeus/Jones/Butcher computus. Civil dates do not use local timezones. */
export function easterDate(year: number): string {
  if (!Number.isInteger(year) || year < 1583 || year > 9999)
    throw new Error("Informe um ano gregoriano entre 1583 e 9999.");
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function offset(date: string, days: number): string {
  const civil = new Date(`${date}T12:00:00Z`);
  civil.setUTCDate(civil.getUTCDate() + days);
  return civil.toISOString().slice(0, 10);
}

/**
 * 2026: PMVC calendar (Decree 24.007/2025) and the June amendment (24.279/2026).
 * Other years: recurring suggestions only. Extraordinary administrative days off
 * are intentionally not projected, and all operations require manager review.
 */
export function holidayCatalog(year: number): Holiday[] {
  const easter = easterDate(year);
  const confirmed = year === 2026;
  const entries: Holiday[] = [];
  const add = (
    date: string,
    title: string,
    level: Holiday["level"],
    sourceUrl = HOLIDAY_SOURCE_2026,
    note?: string,
  ) => {
    entries.push({
      id: `catalog-${date}`,
      date,
      title,
      level,
      sourceUrl,
      referenceYear: 2026,
      verification: confirmed ? "confirmed" : "projected",
      operation: "needs_review",
      note: [
        confirmed
          ? "Data do catálogo oficial de 2026; funcionamento da unidade a confirmar."
          : `Projeção para ${year} a partir do catálogo de 2026. Confirme a data, a classificação e o funcionamento no calendário oficial do ano.`,
        level === "optional"
          ? "Ponto facultativo da administração pública; não determina fechamento da unidade."
          : "",
        note ?? "",
      ]
        .filter(Boolean)
        .join(" "),
    });
  };
  const fixed: [string, string, Holiday["level"]][] = [
    ["01-01", "Confraternização Universal", "national"],
    ["04-21", "Tiradentes", "national"],
    ["05-01", "Dia do Trabalho", "national"],
    ["06-24", "São João", "municipal"],
    ["07-02", "Independência da Bahia", "state"],
    ["08-15", "Nossa Senhora das Vitórias", "municipal"],
    ["09-07", "Independência do Brasil", "national"],
    ["10-12", "Nossa Senhora Aparecida", "national"],
    ["11-02", "Finados", "national"],
    ["11-09", "Aniversário de Vitória da Conquista", "municipal"],
    ["11-20", "Dia da Consciência Negra", "national"],
    ["12-25", "Natal", "national"],
  ];
  for (const [day, title, level] of fixed) add(`${year}-${day}`, title, level);
  // 15 November is absent from the PMVC article's non-exhaustive list; use a
  // second official 2026 calendar for this national date rather than imply it was listed.
  add(`${year}-11-15`, "Proclamação da República", "national", REPUBLIC_SOURCE);
  add(
    offset(easter, -2),
    "Paixão de Cristo",
    "national",
    HOLIDAY_SOURCE_2026,
    "Classificação reproduzida do portal municipal de 2026. A natureza jurídica e o tratamento operacional devem ser revistos pelo gestor; não há certificação legal.",
  );
  add(offset(easter, 60), "Corpus Christi", "municipal");
  add(offset(easter, -48), "Carnaval · segunda-feira", "optional");
  add(offset(easter, -47), "Carnaval · terça-feira", "optional");
  add(offset(easter, -46), "Quarta-feira de Cinzas", "optional");

  if (confirmed) {
    const optional: [string, string][] = [
      ["01-02", "Ponto facultativo · Ano Novo"],
      ["04-20", "Ponto facultativo · Tiradentes"],
      ["06-05", "Ponto facultativo · Corpus Christi"],
      ["07-03", "Ponto facultativo · Independência da Bahia"],
      ["10-30", "Dia do Servidor Público · ponto facultativo"],
      ["12-24", "Véspera de Natal · ponto facultativo"],
      ["12-28", "Ponto facultativo · fim de ano"],
      ["12-29", "Ponto facultativo · fim de ano"],
      ["12-30", "Ponto facultativo · fim de ano"],
      ["12-31", "Véspera de Ano Novo · ponto facultativo"],
    ];
    for (const [day, title] of optional)
      add(`${year}-${day}`, title, "optional");
    add(
      `${year}-06-22`,
      "Ponto facultativo · São João",
      "optional",
      JUNE_SOURCE_2026,
      "Decreto municipal nº 24.279/2026.",
    );
    add(
      `${year}-06-23`,
      "Ponto facultativo · São João",
      "optional",
      JUNE_SOURCE_2026,
      "Decreto municipal nº 24.279/2026.",
    );
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}
