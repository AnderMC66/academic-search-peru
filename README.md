# MCP Web Scraping Académico (búsqueda inteligente, foco Perú)

Servidor MCP que busca papers académicos en paralelo en varias fuentes y deja que Claude arme
resúmenes comparativos con contexto peruano. Corre localmente por stdio.

## Fuentes

| Tool | Fuente | Qué aporta |
|---|---|---|
| `search_arxiv` | arXiv.org (API oficial) | Preprints muy recientes, fuerte en `econ.*`/`q-fin.*` |
| `search_semantic_scholar` | Semantic Scholar Graph API | Cobertura amplia en ciencias sociales, citas, abstracts |
| `search_crossref` | Crossref API | Metadata de casi cualquier journal con DOI |
| `search_alicia_peru` | ALICIA / CONCYTEC (REST, DSpace 7) | Investigación producida en el Perú (tesis, reportes) |
| `search_bcrp_peru` | BCRP — Documentos de Trabajo (scraping HTML) | Working papers de macro peruana directamente del banco central |
| `search_academic_all` | Todas las anteriores en paralelo | Deduplica por título y ordena por fecha. Úsalo por defecto. |

También incluye el prompt `resumen_comparativo_peru`, que le da a Claude una plantilla para: buscar,
tabular hallazgos, y compararlos explícitamente contra la situación peruana actual.

## Limitaciones a tener en cuenta

- **Google Scholar no está incluido.** No tiene API oficial; hacer scraping directo viola sus
  Términos de Servicio y es frágil (captchas). La única vía viable es un servicio de pago como
  SerpApi — si lo necesitas, se puede agregar como tool adicional con una API key propia.
- **BCRP tiene protección anti-bot (Imperva/Incapsula).** El scraper usa headers de navegador
  real y reintentos, pero el sitio puede bloquear peticiones automatizadas de forma intermitente.
  Si falla, el error incluye el link para revisarlo manualmente.
- **arXiv pide no exceder ~1 request cada 3 segundos** desde la misma IP. El cliente ya reintenta
  con backoff ante 429, pero si haces muchas búsquedas seguidas puede tardar o fallar temporalmente.
- **Semantic Scholar sin API key tiene rate limits estrictos** (compartidos entre todos los
  usuarios no autenticados). Para uso serio, consigue una key gratuita (ver abajo).

## Instalación

```bash
npm install
npm run build
```

## Configurar en Claude Desktop / Claude Code

Edita tu `claude_desktop_config.json` (Claude Desktop) o la config de MCP servers de Claude Code
y agrega:

```json
{
  "mcpServers": {
    "scraping-academico": {
      "command": "node",
      "args": ["C:/source/mcp-nuevo/build/index.js"],
      "env": {
        "MCP_CONTACT_EMAIL": "tu-email@ejemplo.com",
        "SEMANTIC_SCHOLAR_API_KEY": "opcional, pide una gratis en semanticscholar.org/product/api"
      }
    }
  }
}
```

`MCP_CONTACT_EMAIL` se usa solo para identificarte ante Crossref/arXiv en el header `User-Agent`
(mejora tus rate limits — es la práctica recomendada por esas APIs, no se envía a nadie más).

## Ejemplo de uso

> "Busca los últimos 3 papers sobre impacto de políticas monetarias en países emergentes
> publicados en el último semestre y hazme un resumen comparativo con nuestra situación actual
> en Perú"

Claude va a usar `search_academic_all` (con `fromDate` calculado a partir de "último semestre"),
cruzarlo con `search_bcrp_peru`/`search_alicia_peru` para el ángulo local, y seguir la estructura
del prompt `resumen_comparativo_peru` para armar la comparación.

## Desarrollo

```bash
npm run dev    # tsc --watch
npm start       # corre el server compilado (stdio) — para probarlo con un cliente MCP
```
