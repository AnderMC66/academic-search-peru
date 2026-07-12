const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 1_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(err: unknown): boolean {
  if (err instanceof UpstreamError) return err.status === 429 || err.status >= 500;
  // timeouts (AbortError) y errores de red también son transitorios
  return true;
}

// Crossref/Semantic Scholar dan mejor rate-limit a quien se identifica con un contacto real
// ("polite pool"). Configurable via env var para no atarlo a una persona.
export const CONTACT_EMAIL = process.env.MCP_CONTACT_EMAIL ?? "rodrigocapiz67@gmail.com";
export const USER_AGENT = `mcp-scraping-academico/1.0 (mailto:${CONTACT_EMAIL})`;

export class UpstreamError extends Error {
  constructor(
    public readonly source: string,
    public readonly status: number,
    message: string,
  ) {
    super(`[${source}] HTTP ${status}: ${message}`);
    this.name = "UpstreamError";
  }
}

async function fetchTextOnce(
  url: string,
  source: string,
  extraHeaders: Record<string, string>,
  timeoutMs: number,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, ...extraHeaders },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new UpstreamError(source, res.status, await res.text().catch(() => res.statusText));
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(
  url: string,
  source: string,
  extraHeaders: Record<string, string> = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fetchTextOnce(url, source, extraHeaders, timeoutMs);
    } catch (err) {
      lastErr = err;
      if (attempt === MAX_RETRIES || !isRetryable(err)) throw err;
      await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
    }
  }
  throw lastErr;
}

export async function fetchJson<T>(
  url: string,
  source: string,
  extraHeaders: Record<string, string> = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const text = await fetchText(url, source, { Accept: "application/json", ...extraHeaders }, timeoutMs);
  return JSON.parse(text) as T;
}
