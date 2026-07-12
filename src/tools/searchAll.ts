import type { Paper, SearchFilters } from "../lib/types.js";
import { searchArxiv } from "./arxiv.js";
import { searchSemanticScholar } from "./semanticScholar.js";
import { searchCrossref } from "./crossref.js";
import { searchAliciaPeru } from "./aliciaPeru.js";
import { searchBcrpPeru } from "./bcrpPeru.js";

export type SourceName = "arxiv" | "semantic_scholar" | "crossref" | "alicia_peru" | "bcrp_peru";

export const ALL_SOURCES: SourceName[] = [
  "arxiv",
  "semantic_scholar",
  "crossref",
  "alicia_peru",
  "bcrp_peru",
];

interface AggregateFilters extends SearchFilters {
  sources?: SourceName[];
}

export interface AggregateResult {
  papers: Paper[];
  errors: { source: SourceName; message: string }[];
}

function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function dedupe(papers: Paper[]): Paper[] {
  const seen = new Map<string, Paper>();
  for (const p of papers) {
    const key = normalizeTitle(p.title).slice(0, 80);
    const existing = seen.get(key);
    // si hay duplicado entre fuentes, nos quedamos con el que trae más citas/abstract
    if (!existing || (p.citationCount ?? 0) > (existing.citationCount ?? 0)) {
      seen.set(key, p);
    }
  }
  return [...seen.values()];
}

export async function searchAllSources(filters: AggregateFilters): Promise<AggregateResult> {
  const sources = filters.sources?.length ? filters.sources : ALL_SOURCES;
  const perSourceLimit = filters.maxResults ?? 10;

  const tasks: { source: SourceName; run: () => Promise<Paper[]> }[] = sources.map((source) => {
    switch (source) {
      case "arxiv":
        return { source, run: () => searchArxiv({ ...filters, maxResults: perSourceLimit }) };
      case "semantic_scholar":
        return { source, run: () => searchSemanticScholar({ ...filters, maxResults: perSourceLimit }) };
      case "crossref":
        return { source, run: () => searchCrossref({ ...filters, maxResults: perSourceLimit }) };
      case "alicia_peru":
        return { source, run: () => searchAliciaPeru({ ...filters, maxResults: perSourceLimit }) };
      case "bcrp_peru":
        return { source, run: () => searchBcrpPeru({ ...filters, maxResults: perSourceLimit }) };
    }
  });

  const settled = await Promise.allSettled(tasks.map((t) => t.run()));

  const papers: Paper[] = [];
  const errors: { source: SourceName; message: string }[] = [];

  settled.forEach((result, i) => {
    if (result.status === "fulfilled") {
      papers.push(...result.value);
    } else {
      errors.push({ source: tasks[i].source, message: (result.reason as Error).message });
    }
  });

  const merged = dedupe(papers).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  return { papers: merged, errors };
}
