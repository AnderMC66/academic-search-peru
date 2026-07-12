import * as cheerio from "cheerio";
import { fetchText } from "../lib/http.js";
import type { Paper, SearchFilters } from "../lib/types.js";

// BCRP no expone una API de búsqueda: esta página HTML lista todos los
// "Documentos de Trabajo" (working papers) desde 2005 hasta hoy. El sitio está
// detrás de un WAF (Imperva/Incapsula) que a veces exige headers de navegador
// real; si el fetch es bloqueado, se lanza un error explicando la limitación
// en vez de fallar en silencio.
const BCRP_URL = "https://www.bcrp.gob.pe/publicaciones/documentos-de-trabajo.html";
const BCRP_ORIGIN = "https://www.bcrp.gob.pe";

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-PE,es;q=0.9,en;q=0.8",
};

const MONTHS_ES: Record<string, string> = {
  enero: "01",
  febrero: "02",
  marzo: "03",
  abril: "04",
  mayo: "05",
  junio: "06",
  julio: "07",
  agosto: "08",
  setiembre: "09",
  septiembre: "09",
  octubre: "10",
  noviembre: "11",
  diciembre: "12",
};

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function parseFecha(fecha: string | null): string | null {
  if (!fecha) return null;
  const match = fecha.trim().toLowerCase().match(/([a-záéíóúñ]+)\s+(\d{4})/);
  if (!match) return null;
  const month = MONTHS_ES[match[1]];
  const year = match[2];
  return month ? `${year}-${month}` : year;
}

function parseAuthors(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .replace(/^Autor\(es\):\s*/i, "")
    .split(/,| y /)
    .map((a) => a.trim())
    .filter(Boolean);
}

interface RawEntry {
  dtNumber: string | null;
  title: string;
  pdfUrl: string;
  authors: string[];
  fecha: string | null;
  abstract: string | null;
}

function parseBcrpHtml(html: string): RawEntry[] {
  const $ = cheerio.load(html);
  const entries: RawEntry[] = [];

  $("ul.espaciado > li").each((_, li) => {
    const $li = $(li);
    const mainLink = $li.children("a").first();
    const rawTitle = mainLink.find("strong").text().trim() || mainLink.text().trim();
    if (!rawTitle) return;

    const href = mainLink.attr("href");
    if (!href) return;
    const pdfUrl = href.startsWith("http") ? href : `${BCRP_ORIGIN}${href}`;

    const titleMatch = rawTitle.match(/^DT\s*N[°º]\s*([\d-]+)\s*:\s*(.+)$/i);
    const dtNumber = titleMatch ? titleMatch[1] : null;
    const title = titleMatch ? titleMatch[2] : rawTitle;

    let authors: string[] = [];
    let fecha: string | null = null;
    let abstract: string | null = null;

    $li
      .find("> ul > li")
      .each((_, metaLi) => {
        const text = $(metaLi).text().trim();
        if (/^Autor/i.test(text)) authors = parseAuthors(text);
        else if (/^Fecha/i.test(text)) fecha = text.replace(/^Fecha:\s*/i, "").trim();
        else if (/^Resumen/i.test(text)) abstract = text.replace(/^Resumen:\s*/i, "").trim();
      });

    entries.push({ dtNumber, title, pdfUrl, authors, fecha, abstract });
  });

  return entries;
}

export async function searchBcrpPeru(filters: SearchFilters): Promise<Paper[]> {
  const { query, fromDate, toDate, maxResults = 10 } = filters;

  const blockedError = () =>
    new Error(
      "El sitio del BCRP bloqueó la petición con su protección anti-bot (Imperva/Incapsula). " +
        "Esto es intermitente: reintenta en unos minutos o revisa manualmente: " +
        BCRP_URL,
    );

  let html: string;
  try {
    html = await fetchText(BCRP_URL, "bcrp_peru", BROWSER_HEADERS);
  } catch (err) {
    throw blockedError();
  }

  // El WAF a veces responde 200 OK con una página de "challenge" en vez de bloquear con un
  // status de error — hay que detectarla explícitamente o terminamos reportando "0 resultados"
  // en silencio cuando en realidad la petición nunca llegó al contenido real.
  if (html.length < 50_000 || /Pardon Our Interruption|_Incapsula_Resource/i.test(html)) {
    throw blockedError();
  }

  const entries = parseBcrpHtml(html);
  const queryWords = normalize(query).split(/\s+/).filter(Boolean);

  const matches = entries.filter((e) => {
    const haystack = normalize(`${e.title} ${e.abstract ?? ""}`);
    return queryWords.every((w) => haystack.includes(w));
  });

  const papers: Paper[] = matches.map((e) => ({
    source: "bcrp_peru",
    title: e.title,
    authors: e.authors,
    date: parseFecha(e.fecha),
    abstract: e.abstract,
    url: e.pdfUrl,
    pdfUrl: e.pdfUrl,
    venue: "BCRP - Documentos de Trabajo",
    citationCount: null,
    extra: { dtNumber: e.dtNumber, fechaOriginal: e.fecha },
  }));

  const filtered = papers.filter((p) => {
    if (!p.date) return true;
    if (fromDate && p.date < fromDate.slice(0, 7)) return false;
    if (toDate && p.date > toDate.slice(0, 7)) return false;
    return true;
  });

  filtered.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  return filtered.slice(0, maxResults);
}
