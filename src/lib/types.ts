export interface Paper {
  source: "arxiv" | "semantic_scholar" | "crossref" | "alicia_peru" | "bcrp_peru";
  title: string;
  authors: string[];
  date: string | null; // ISO yyyy-mm-dd cuando se conoce, si no yyyy o null
  abstract: string | null;
  url: string;
  pdfUrl: string | null;
  venue: string | null;
  citationCount: number | null;
  extra?: Record<string, unknown>;
}

export interface SearchFilters {
  query: string;
  fromDate?: string; // ISO yyyy-mm-dd
  toDate?: string; // ISO yyyy-mm-dd
  maxResults?: number;
}
