import { loadConfig } from "../config/loadConfig";
import { scanPromptInjection } from "../utils/scanPromptInjection";
import { logger } from "../utils/logger";
import { isSafeHttpUrlWithDns } from "./urlSafety";

export interface FetchPageResult {
  ok: boolean;
  url: string;
  finalUrl?: string;
  status?: number;
  contentType?: string;
  fetchedAt: string;
  html?: string;
  error?: string;
}

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 512 * 1024;

async function readBodyCapped(
  res: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!res.body) {
    const text = await res.text();
    const buf = Buffer.from(text, "utf8");
    if (buf.length > maxBytes) {
      return { text: buf.subarray(0, maxBytes).toString("utf8"), truncated: true };
    }
    return { text, truncated: false };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, Math.max(0, maxBytes - total)));
        total = maxBytes;
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { text: merged.toString("utf8"), truncated };
}

export async function fetchPageHtml(url: string): Promise<FetchPageResult> {
  const config = loadConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.browseTimeoutMs);

  try {
    let currentUrl = url;
    let res: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const safety = await isSafeHttpUrlWithDns(currentUrl);
      if (!safety.ok) {
        return {
          ok: false,
          url,
          finalUrl: currentUrl !== url ? currentUrl : undefined,
          fetchedAt: new Date().toISOString(),
          error: `Unsafe URL: ${safety.reason}`,
        };
      }

      res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": config.browseUserAgent,
          "accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });

      const isRedirect = [301, 302, 303, 307, 308].includes(res.status);
      if (!isRedirect) break;

      const location = res.headers.get("location");
      if (!location) {
        return {
          ok: false,
          url,
          finalUrl: currentUrl,
          status: res.status,
          fetchedAt: new Date().toISOString(),
          error: "Redirect response missing Location header",
        };
      }
      if (hop === MAX_REDIRECTS) {
        return {
          ok: false,
          url,
          finalUrl: currentUrl,
          status: res.status,
          fetchedAt: new Date().toISOString(),
          error: `Too many redirects (max ${MAX_REDIRECTS})`,
        };
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).toString();
      } catch {
        return {
          ok: false,
          url,
          finalUrl: currentUrl,
          status: res.status,
          fetchedAt: new Date().toISOString(),
          error: "Invalid redirect Location URL",
        };
      }
      // Drain the redirect body before following it.
      await res.body?.cancel().catch(() => {});
      currentUrl = nextUrl;
      res = null;
    }

    if (!res) {
      return {
        ok: false,
        url,
        fetchedAt: new Date().toISOString(),
        error: "No response received",
      };
    }

    const contentType = res.headers.get("content-type") ?? "";
    const status = res.status;

    if (!contentType.toLowerCase().includes("text/html")) {
      return {
        ok: false,
        url,
        finalUrl: currentUrl,
        status,
        contentType,
        fetchedAt: new Date().toISOString(),
        error: `Non-HTML content-type blocked: ${contentType}`,
      };
    }

    const { text: html, truncated } = await readBodyCapped(res, MAX_RESPONSE_BYTES);
    if (truncated) {
      logger.warn(`fetchPageHtml truncated response body for ${currentUrl} at ${MAX_RESPONSE_BYTES} bytes`);
    }

    // Scan raw HTML for injection patterns (defense-in-depth)
    const scan = scanPromptInjection(html.slice(0, 50_000), "fetched_html");
    if (!scan.clean) {
      return {
        ok: false,
        url,
        finalUrl: currentUrl,
        status,
        contentType,
        fetchedAt: new Date().toISOString(),
        error: `Prompt injection patterns detected in HTML (${scan.findings.length}). Dropped.`,
      };
    }

    return {
      ok: res.ok,
      url,
      finalUrl: currentUrl,
      status,
      contentType,
      fetchedAt: new Date().toISOString(),
      html,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`fetchPageHtml failed: ${msg}`);
    return {
      ok: false,
      url,
      fetchedAt: new Date().toISOString(),
      error: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}
