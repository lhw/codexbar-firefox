/**
 * The dashboard-v1 HTTP client and endpoint normalisation.
 *
 * The contract is documented in docs/RESEARCH.md. This module is pure enough to
 * test in Node: the caller supplies `fetchImpl`.
 */

export const SNAPSHOT_PATH = "/dashboard/v1/snapshot";
export const COST_PATH = "/cost";

// The server names icon files after provider ids, apart from these shared ones.
const ICON_ALIASES = new Map([
  ["alibabatokenplan", "alibaba"],
  ["azureopenai", "codex"],
  ["moonshot", "kimi"],
  ["openai", "codex"]
]);
const MAX_ICON_LENGTH = 64 * 1024;

export function iconPath(id) {
  return `/icons/ProviderIcon-${encodeURIComponent(ICON_ALIASES.get(id) || id)}.svg`;
}

export class ApiError extends Error {
  constructor(message, { kind = "http", status = 0, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

function trimSlashes(value) {
  return value.replace(/\/+$/, "");
}

/**
 * Accepts a bare origin, an origin with a path prefix, or a full snapshot URL and
 * returns the pieces the extension needs. Query strings are dropped on purpose:
 * the token must never live in a URL.
 */
export function normalizeEndpoint(input) {
  const raw = String(input ?? "").trim();
  if (!raw) {
    return { ok: false, error: "Enter the URL of your CodexBar server." };
  }

  let candidate = raw;
  if (candidate.startsWith("//")) candidate = `http:${candidate}`;
  else if (!candidate.includes("://")) candidate = `http://${candidate}`;

  let url;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: "That is not a valid URL." };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// endpoints are supported." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Put credentials in the token field, not in the URL." };
  }

  let path = trimSlashes(url.pathname);
  for (const suffix of [SNAPSHOT_PATH, "/dashboard/v1", "/dashboard"]) {
    if (path === suffix || path.endsWith(suffix)) {
      path = trimSlashes(path.slice(0, -suffix.length));
      break;
    }
  }

  const baseUrl = `${url.origin}${path}`;
  // WebExtension match patterns do not take a port; grant access to the whole
  // host and keep the port only in the request URLs.
  const patternHost = url.hostname.includes(":") && !url.hostname.startsWith("[")
    ? `[${url.hostname}]`
    : url.hostname;
  return {
    ok: true,
    baseUrl,
    encrypted: url.protocol === "https:",
    loopback: /^(localhost|127(\.\d+){3}|\[::1\])$/.test(url.hostname),
    originPattern: `${url.protocol}//${patternHost}/*`,
    webUrl: `${baseUrl}/`
  };
}

export function snapshotQuery({ detail, provider } = {}) {
  const params = new URLSearchParams();
  if (detail) params.set("detail", detail);
  if (provider) params.set("provider", provider);
  const query = params.toString();
  return query ? `?${query}` : "";
}

function payloadError(message) {
  return new ApiError(message, { kind: "payload" });
}

function validateSnapshot(payload, { expectProvider } = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw payloadError("The endpoint did not return a CodexBar dashboard snapshot.");
  }
  if (payload.schemaVersion !== 1) {
    throw payloadError(
      `Unsupported dashboard schema version ${JSON.stringify(payload.schemaVersion)}; expected 1.`
    );
  }
  if (!Array.isArray(payload.providers)) {
    throw payloadError("The dashboard snapshot has no provider list.");
  }
  if (expectProvider) {
    const row = payload.providers.find(item => item && item.id === expectProvider);
    if (!row) throw payloadError("The provider was missing from the dashboard response.");
    return row;
  }
  return payload;
}

function statusError(status) {
  if (status === 401) {
    return new ApiError(
      "The server rejected the dashboard token. Set the token in the extension settings.",
      { kind: "auth", status }
    );
  }
  if (status === 403) {
    return new ApiError("The server refused this request (HTTP 403).", { kind: "auth", status });
  }
  if (status === 404) {
    return new ApiError(
      "The dashboard endpoint was not found (HTTP 404). Check the URL, including any path prefix.",
      { kind: "not-found", status }
    );
  }
  if (status === 504) {
    return new ApiError(
      "The server is still building its first snapshot — this can take a minute or two on large local histories. Retrying automatically.",
      { kind: "building", status }
    );
  }
  if (status === 502 || status === 503) {
    return new ApiError(`The server is not ready (HTTP ${status}). Retrying automatically.`, {
      kind: "building",
      status
    });
  }
  return new ApiError(`The server returned HTTP ${status}.`, { kind: "http", status });
}

export function createClient({ baseUrl, token = "", fetchImpl, timeoutMs = 30_000 } = {}) {
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== "function") throw new TypeError("No fetch implementation available.");

  async function request(
    path,
    { accept = "application/json", authorize = true, read = response => response.json() } = {}
  ) {
    const controller = new AbortController();
    // The timer covers the body too: a stalled response must not hang a refresh.
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = { Accept: accept };
    if (authorize && token) headers.Authorization = `Bearer ${token}`;

    try {
      const response = await doFetch(`${baseUrl}${path}`, {
        headers,
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal
      });
      if (!response.ok) throw statusError(response.status);
      return await read(response);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error?.name === "AbortError") {
        throw new ApiError("The server did not answer before the request timed out.", {
          kind: "timeout"
        });
      }
      if (error instanceof SyntaxError) {
        throw new ApiError("The endpoint did not return valid JSON.", {
          kind: "payload",
          cause: error
        });
      }
      throw new ApiError(
        `Could not reach ${baseUrl}. Is codexbar serve running and reachable from this browser?`,
        { kind: "network", cause: error }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async shell() {
      return validateSnapshot(await request(SNAPSHOT_PATH + snapshotQuery({ detail: "shell" })));
    },
    async provider(id) {
      const payload = await request(SNAPSHOT_PATH + snapshotQuery({ provider: id }));
      return validateSnapshot(payload, { expectProvider: id });
    },
    async cost() {
      const payload = await request(COST_PATH);
      if (!Array.isArray(payload)) {
        throw payloadError("The cost endpoint did not return a list.");
      }
      return payload;
    },
    /**
     * A provider icon as a data: URL, or "" when the server has no usable one.
     * The route is public, so the token is not sent. Pages only use the result
     * as a CSS mask, where SVG scripts and external references do not run.
     */
    async icon(id) {
      let svg;
      try {
        svg = await request(iconPath(id), {
          accept: "image/svg+xml",
          authorize: false,
          read: response => response.text()
        });
      } catch (error) {
        if (error.kind === "not-found") return "";
        throw error;
      }
      if (svg.length > MAX_ICON_LENGTH || !/<svg[\s/>]/i.test(svg)) return "";
      return `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }
  };
}

export function errorText(error) {
  if (error instanceof ApiError) return error.message;
  if (error && typeof error.message === "string" && error.message) return error.message;
  return "The dashboard could not be refreshed.";
}
