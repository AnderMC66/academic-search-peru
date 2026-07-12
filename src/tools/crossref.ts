import { fetchJson } from "../lib/http.js";
import type { Paper, SearchFilters } from "../lib/types.js";

const CROSSREF_API = "https://api.crossref.org/works";

interface CrossrefResponse {
  message: {
    items: Array<{
      title?: string[];
      author?: { given?: string; family?: string }[];
      abstract?: string;
      "container-title"?: string[];
      published?: { "date-parts"?: number[][] };
      DOI: string;
      URL: string;
      "is-referenced-by-count"?: number;
      link?: { URL: string; "content-type": string }[];
    }>;
  };
}

export async function searchCrossref(filters: SearchFilters): Promise<Paper[]> {
  const { query, fromDate, toDate, maxResults = 10 } = filters;

  const params = new URLSearchParams({
    query,
    rows: String(Math.min(maxResults, 50)),
    // Se ordena por relevancia (default de Crossref), no por fecha: bibliográficamente
    // Crossref tiene bastante metadata sucia (fechas erróneas/futuras) y sort=published
    // hace que esos registros basura salgan primero aunque no tengan relación con la query.
  });

  const filterParts: string[] = [];
  if (fromDate) filterParts.push(`from-pub-date:${fromDate}`);
  if (toDate) filterParts.push(`until-pub-date:${toDate}`);
  if (filterParts.length) params.set("filter", filterParts.join(","));

  const json = await fetchJson<CrossrefResponse>(`${CROSSREF_API}?${params.toString()}`, "crossref");

  return (json.message.items ?? []).map((item) => {
    const dateParts = item.published?.["date-parts"]?.[0];
    const date = dateParts ? dateParts.map((n) => String(n).padStart(2, "0")).join("-") : null;
    const pdfLink = item.link?.find((l) => l["content-type"] === "application/pdf")?.URL ?? null;

    return {
      source: "crossref",
      title: item.title?.[0] ?? "(sin título)",
      authors: (item.author ?? []).map((a) => [a.given, a.family].filter(Boolean).join(" ")),
      date,
      abstract: item.abstract ? item.abstract.replace(/<[^>]+>/g, "").trim() : null,
      url: item.URL,
      pdfUrl: pdfLink,
      venue: item["container-title"]?.[0] ?? null,
      citationCount: item["is-referenced-by-count"] ?? null,
      extra: { doi: item.DOI },
    };
  });
}
