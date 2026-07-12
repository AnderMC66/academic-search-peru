import { XMLParser } from "fast-xml-parser";
import { fetchText } from "../lib/http.js";
import type { Paper, SearchFilters } from "../lib/types.js";

const ARXIV_API = "https://export.arxiv.org/api/query";

interface ArxivFilters extends SearchFilters {
  categories?: string[]; // p.ej. ["econ.GN", "q-fin.GN"]
}

function toArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

export async function searchArxiv(filters: ArxivFilters): Promise<Paper[]> {
  const { query, categories, maxResults = 10 } = filters;

  let searchQuery = `all:${query}`;
  if (categories?.length) {
    const catClause = categories.map((c) => `cat:${c}`).join(" OR ");
    searchQuery = `(${searchQuery}) AND (${catClause})`;
  }

  const params = new URLSearchParams({
    search_query: searchQuery,
    start: "0",
    max_results: String(Math.min(maxResults, 50)),
    sortBy: "submittedDate",
    sortOrder: "descending",
  });

  // export.arxiv.org puede tardar bastante en el handshake inicial en algunas redes;
  // se usa un timeout más generoso que el default para evitar abortos prematuros.
  const xml = await fetchText(`${ARXIV_API}?${params.toString()}`, "arxiv", {}, 35_000);
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
  const parsed = parser.parse(xml);

  const entries = toArray(parsed?.feed?.entry);

  const papers: Paper[] = entries.map((entry: any) => {
    const links = toArray(entry.link);
    const pdfLink = links.find((l: any) => l["@_title"] === "pdf")?.["@_href"] ?? null;
    const htmlLink = links.find((l: any) => l["@_rel"] === "alternate")?.["@_href"] ?? entry.id;
    const authors = toArray(entry.author).map((a: any) => a.name);
    const categoriesList = toArray(entry.category).map((c: any) => c["@_term"]);
    const publishedDate: string | null = entry.published ? String(entry.published).slice(0, 10) : null;

    return {
      source: "arxiv",
      title: String(entry.title ?? "").replace(/\s+/g, " ").trim(),
      authors,
      date: publishedDate,
      abstract: entry.summary ? String(entry.summary).replace(/\s+/g, " ").trim() : null,
      url: htmlLink,
      pdfUrl: pdfLink,
      venue: "arXiv preprint",
      citationCount: null,
      extra: { categories: categoriesList, arxivId: entry.id },
    };
  });

  return filterByDate(papers, filters.fromDate, filters.toDate);
}

function filterByDate(papers: Paper[], fromDate?: string, toDate?: string): Paper[] {
  if (!fromDate && !toDate) return papers;
  return papers.filter((p) => {
    if (!p.date) return true;
    if (fromDate && p.date < fromDate) return false;
    if (toDate && p.date > toDate) return false;
    return true;
  });
}
