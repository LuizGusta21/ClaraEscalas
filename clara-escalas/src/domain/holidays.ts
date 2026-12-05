import type { Holiday } from "./types";

/** A source catalogue is evidence of a date, never an instruction to close a shop. */
export const HOLIDAY_SOURCE_2026 =
  "https://www.pmvc.ba.gov.br/prefeitura-divulga-calendario-de-feriados-e-pontos-facultativos-de-2026/";
export const JUNE_SOURCE_2026 =
  "https://www.pmvc.ba.gov.br/confira-o-funcionamento-dos-servicos-municipais-durante-ponto-facultativo-e-feriado-de-sao-joao/";
const REPUBLIC_SOURCE =
  "https://www.legislacao.pr.gov.br/legislacao/listarAtosAno.do?action=exibirImpressao&codAto=379324";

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
          ? "Ponto facultativo da administração pública; não determina fechamento da lotérica."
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
