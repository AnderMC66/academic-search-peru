import { fetchJson } from "../lib/http.js";
import type { Paper, SearchFilters } from "../lib/types.js";

const S2_API = "https://api.semanticscholar.org/graph/v1/paper/search";
const FIELDS = [
  "title",
  "abstract",
  "authors",
  "year",
  "publicationDate",
  "venue",
  "citationCount",
  "url",
  "openAccessPdf",
  "externalIds",
  "fieldsOfStudy",
].join(",");

interface S2Response {
  total: number;
  data: Array<{
    title: string;
    abstract: string | null;
    authors: { name: string }[];
    year: number | null;
    publicationDate: string | null;
    venue: string | null;
    citationCount: number | null;
    url: string;
    openAccessPdf: { url: string } | null;
    fieldsOfStudy: string[] | null;
  }>;
}

interface SemanticScholarFilters extends SearchFilters {
  fieldsOfStudy?: string[]; // p.ej. ["Economics"]
  minCitationCount?: number;
}

export async function searchSemanticScholar(filters: SemanticScholarFilters): Promise<Paper[]> {
  const { query, fromDate, toDate, maxResults = 10, fieldsOfStudy, minCitationCount } = filters;

  const params = new URLSearchParams({
    query,
    limit: String(Math.min(maxResults, 50)),
    fields: FIELDS,
  });

  if (fromDate || toDate) {
    // API espera YYYY-MM-DD:YYYY-MM-DD (cualquiera de los dos lados puede omitirse)
    params.set("publicationDateOrYear", `${fromDate ?? ""}:${toDate ?? ""}`);
  }
  if (fieldsOfStudy?.length) {
    params.set("fieldsOfStudy", fieldsOfStudy.join(","));
  }

  const headers: Record<string, string> = {};
  if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
    headers["x-api-key"] = process.env.SEMANTIC_SCHOLAR_API_KEY;
  }

  const json = await fetchJson<S2Response>(
    `${S2_API}?${params.toString()}`,
    "semantic_scholar",
    headers,
  );

  let papers: Paper[] = (json.data ?? []).map((p) => ({
    source: "semantic_scholar",
    title: p.title,
    authors: (p.authors ?? []).map((a) => a.name),
    date: p.publicationDate ?? (p.year ? String(p.year) : null),
    abstract: p.abstract,
    url: p.url,
    pdfUrl: p.openAccessPdf?.url ?? null,
    venue: p.venue || null,
    citationCount: p.citationCount ?? null,
    extra: { fieldsOfStudy: p.fieldsOfStudy ?? [] },
  }));

  if (minCitationCount !== undefined) {
    papers = papers.filter((p) => (p.citationCount ?? 0) >= minCitationCount);
  }

  return papers;
}
