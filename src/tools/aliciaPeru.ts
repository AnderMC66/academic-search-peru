import { fetchJson } from "../lib/http.js";
import type { Paper, SearchFilters } from "../lib/types.js";

// ALICIA (CONCYTEC) es el repositorio nacional peruano de ciencia y tecnología,
// corre sobre DSpace 7 y expone su buscador via la REST API de "discover".
const ALICIA_API = "https://repositorio.concytec.gob.pe/server/api/discover/search/objects";
const ALICIA_ITEM_BASE = "https://repositorio.concytec.gob.pe/handle";

interface DSpaceMetadataValue {
  value: string;
}

interface DSpaceItem {
  handle: string;
  metadata: Record<string, DSpaceMetadataValue[] | undefined>;
}

interface DSpaceSearchResponse {
  _embedded?: {
    searchResult?: {
      _embedded?: {
        objects?: Array<{
          _embedded?: { indexableObject?: DSpaceItem };
        }>;
      };
    };
  };
}

function firstValue(item: DSpaceItem, field: string): string | null {
  return item.metadata[field]?.[0]?.value ?? null;
}

function allValues(item: DSpaceItem, field: string): string[] {
  return (item.metadata[field] ?? []).map((v) => v.value);
}

export async function searchAliciaPeru(filters: SearchFilters): Promise<Paper[]> {
  const { query, fromDate, toDate, maxResults = 10 } = filters;

  const params = new URLSearchParams({
    query,
    size: String(Math.min(maxResults, 50)),
  });

  const json = await fetchJson<DSpaceSearchResponse>(
    `${ALICIA_API}?${params.toString()}`,
    "alicia_peru",
  );

  const objects = json._embedded?.searchResult?._embedded?.objects ?? [];

  const papers: Paper[] = objects
    .map((o) => o._embedded?.indexableObject)
    .filter((item): item is DSpaceItem => Boolean(item))
    .map((item) => {
      const dateIssued = firstValue(item, "dc.date.issued");
      // dc.date.issued suele venir como solo el año ("2011") o fecha completa
      const normalizedDate = dateIssued && /^\d{4}$/.test(dateIssued) ? dateIssued : dateIssued;

      return {
        source: "alicia_peru",
        title: firstValue(item, "dc.title") ?? "(sin título)",
        authors: allValues(item, "dc.contributor.author"),
        date: normalizedDate,
        abstract: firstValue(item, "dc.description.abstract"),
        url: `${ALICIA_ITEM_BASE}/${item.handle}`,
        pdfUrl: null, // requeriría llamadas extra a /bundles + /bitstreams por item
        venue: firstValue(item, "dc.publisher") ?? "Repositorio ALICIA (CONCYTEC)",
        citationCount: null,
        extra: { type: firstValue(item, "dc.type"), handle: item.handle },
      };
    });

  return filterByYearOrDate(papers, fromDate, toDate);
}

function filterByYearOrDate(papers: Paper[], fromDate?: string, toDate?: string): Paper[] {
  if (!fromDate && !toDate) return papers;
  const fromYear = fromDate ? Number(fromDate.slice(0, 4)) : undefined;
  const toYear = toDate ? Number(toDate.slice(0, 4)) : undefined;
  return papers.filter((p) => {
    if (!p.date) return true;
    const year = Number(p.date.slice(0, 4));
    if (Number.isNaN(year)) return true;
    if (fromYear !== undefined && year < fromYear) return false;
    if (toYear !== undefined && year > toYear) return false;
    return true;
  });
}
