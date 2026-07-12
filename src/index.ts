#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { searchArxiv } from "./tools/arxiv.js";
import { searchSemanticScholar } from "./tools/semanticScholar.js";
import { searchCrossref } from "./tools/crossref.js";
import { searchAliciaPeru } from "./tools/aliciaPeru.js";
import { searchBcrpPeru } from "./tools/bcrpPeru.js";
import { searchAllSources, ALL_SOURCES } from "./tools/searchAll.js";
import type { Paper } from "./lib/types.js";

const server = new McpServer({
  name: "scraping-academico",
  version: "1.0.0",
});

const dateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "usar formato YYYY-MM-DD")
  .optional()
  .describe("Fecha límite en formato YYYY-MM-DD");

function toolResult(papers: Paper[], errors?: { source: string; message: string }[]) {
  const summary = { count: papers.length, errors: errors ?? [], papers };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(summary, null, 2) }],
  };
}

server.registerTool(
  "search_arxiv",
  {
    title: "Buscar en arXiv",
    description:
      "Busca preprints en arXiv.org. Ideal para papers muy recientes de economía cuantitativa " +
      "(categorías econ.* y q-fin.*), CS, física, matemáticas. Ordena por fecha de envío descendente.",
    inputSchema: {
      query: z.string().describe("Términos de búsqueda (en inglés funciona mejor)"),
      categories: z
        .array(z.string())
        .optional()
        .describe('Categorías arXiv, p.ej. ["econ.GN","q-fin.GN"] para macro/finanzas'),
      fromDate: dateField,
      toDate: dateField,
      maxResults: z.number().int().min(1).max(50).default(10),
    },
  },
  async (args) => toolResult(await searchArxiv(args)),
);

server.registerTool(
  "search_semantic_scholar",
  {
    title: "Buscar en Semantic Scholar",
    description:
      "Busca en Semantic Scholar (200M+ papers de todas las disciplinas, incluye ciencias sociales " +
      "y economía). Devuelve abstract, venue y conteo de citas. Buena cobertura de journals.",
    inputSchema: {
      query: z.string().describe("Términos de búsqueda"),
      fieldsOfStudy: z
        .array(z.string())
        .optional()
        .describe('p.ej. ["Economics"], ["Political Science"]'),
      minCitationCount: z.number().int().min(0).optional(),
      fromDate: dateField,
      toDate: dateField,
      maxResults: z.number().int().min(1).max(50).default(10),
    },
  },
  async (args) => toolResult(await searchSemanticScholar(args)),
);

server.registerTool(
  "search_crossref",
  {
    title: "Buscar en Crossref",
    description:
      "Busca en Crossref, el índice de metadata más amplio de journals académicos con DOI " +
      "(prácticamente todas las revistas indexadas). Útil para verificar si un paper ya está " +
      "publicado formalmente (a diferencia de un preprint).",
    inputSchema: {
      query: z.string().describe("Términos de búsqueda"),
      fromDate: dateField,
      toDate: dateField,
      maxResults: z.number().int().min(1).max(50).default(10),
    },
  },
  async (args) => toolResult(await searchCrossref(args)),
);

server.registerTool(
  "search_alicia_peru",
  {
    title: "Buscar en ALICIA (CONCYTEC, repositorio nacional del Perú)",
    description:
      "Busca en ALICIA, el repositorio nacional peruano de ciencia y tecnología administrado por " +
      "CONCYTEC. Incluye tesis, artículos y reportes de universidades e instituciones peruanas — " +
      "útil para encontrar investigación producida localmente sobre el tema.",
    inputSchema: {
      query: z.string().describe("Términos de búsqueda (funciona mejor en español)"),
      fromDate: dateField,
      toDate: dateField,
      maxResults: z.number().int().min(1).max(50).default(10),
    },
  },
  async (args) => toolResult(await searchAliciaPeru(args)),
);

server.registerTool(
  "search_bcrp_peru",
  {
    title: "Buscar en Documentos de Trabajo del BCRP",
    description:
      "Busca en los 'Documentos de Trabajo' (working papers) del Banco Central de Reserva del Perú " +
      "— la fuente más directa de investigación macroeconómica sobre Perú (política monetaria, " +
      "tipo de cambio, inflación, ciclo económico, dolarización, etc). El sitio del BCRP tiene " +
      "protección anti-bot y puede fallar intermitentemente; si eso ocurre, reintenta.",
    inputSchema: {
      query: z.string().describe("Términos de búsqueda (funciona mejor en español)"),
      fromDate: dateField,
      toDate: dateField,
      maxResults: z.number().int().min(1).max(50).default(10),
    },
  },
  async (args) => toolResult(await searchBcrpPeru(args)),
);

server.registerTool(
  "search_academic_all",
  {
    title: "Búsqueda académica combinada (todas las fuentes)",
    description:
      "Busca en paralelo en arXiv, Semantic Scholar, Crossref, ALICIA (Perú) y BCRP (Perú), " +
      "deduplica resultados por título y devuelve todo ordenado por fecha descendente. Es la " +
      "herramienta recomendada para consultas del tipo 'los últimos papers sobre X'. Si una fuente " +
      "falla (p.ej. BCRP bloqueado por su WAF), lo reporta en 'errors' sin detener las demás.",
    inputSchema: {
      query: z.string().describe("Términos de búsqueda"),
      sources: z
        .array(z.enum(ALL_SOURCES as [string, ...string[]]))
        .optional()
        .describe(`Subconjunto de fuentes a consultar. Por defecto todas: ${ALL_SOURCES.join(", ")}`),
      fromDate: dateField,
      toDate: dateField,
      maxResults: z
        .number()
        .int()
        .min(1)
        .max(50)
        .default(10)
        .describe("Máximo de resultados por fuente (no total)"),
    },
  },
  async (args) => {
    const { papers, errors } = await searchAllSources(args as any);
    return toolResult(papers, errors);
  },
);

server.registerPrompt(
  "resumen_comparativo_peru",
  {
    title: "Resumen comparativo con contexto peruano",
    description:
      "Genera instrucciones para que, a partir de resultados de búsqueda académica ya obtenidos, " +
      "se produzca un resumen comparativo contra la situación económica/política actual del Perú.",
    argsSchema: {
      tema: z.string().describe("Tema central, p.ej. 'impacto de políticas monetarias en países emergentes'"),
      situacionActual: z
        .string()
        .optional()
        .describe("Contexto peruano actual a comparar (si no se da, usar el mejor conocimiento disponible)"),
    },
  },
  ({ tema, situacionActual }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text:
            `Usa las herramientas search_academic_all / search_arxiv / search_semantic_scholar / ` +
            `search_crossref / search_alicia_peru / search_bcrp_peru para encontrar los papers más ` +
            `relevantes y recientes sobre: "${tema}".\n\n` +
            `Luego arma un resumen comparativo con esta estructura:\n` +
            `1. Tabla de papers encontrados (título, autores, fecha, fuente, link).\n` +
            `2. Hallazgos clave de cada paper (2-3 líneas c/u).\n` +
            `3. Comparación explícita contra la situación actual del Perú` +
            (situacionActual ? `: ${situacionActual}` : " (usa datos/indicadores peruanos recientes que conozcas, aclarando su fecha de corte)") +
            `.\n` +
            `4. Qué implicancias de política tendrían estos hallazgos si se aplicaran al caso peruano.\n` +
            `5. Vacíos: qué preguntas quedan sin responder por la literatura encontrada.\n\n` +
            `Prioriza papers de search_bcrp_peru y search_alicia_peru cuando existan, ya que dan el ` +
            `ángulo local directo; usa las fuentes internacionales para el benchmark comparativo.`,
        },
      },
    ],
  }),
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP scraping-academico corriendo (stdio)");
}

main().catch((err) => {
  console.error("Error fatal iniciando el servidor MCP:", err);
  process.exit(1);
});
