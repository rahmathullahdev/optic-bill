import { readCookie } from "@/lib/cookies-client";
import { loadEntries, queueEntry, trimStore, wipeStore, roughBytes, MAX_ENTRIES, MAX_ENTRY_BYTES, MAX_AGE_MS } from "@/lib/browser-store";

let dynamicApiUrl = "";

async function getApiBaseUrl(): Promise<string> {
  if (dynamicApiUrl) return dynamicApiUrl;

  if (typeof window !== "undefined" && (window as any).electron && (window as any).electron.getEnv) {
    try {
      const env = await (window as any).electron.getEnv();
      if (env && env.PORT) {
        dynamicApiUrl = `http://127.0.0.1:${env.PORT}/api`;
        return dynamicApiUrl;
      }
    } catch (err) {
      console.warn("Failed to fetch env from electron:", err);
    }
  }

  dynamicApiUrl = process.env.NEXT_PUBLIC_API_URL || "/api";
  return dynamicApiUrl;
}

interface FetchOptions extends RequestInit {
  data?: any;
  /** Limit a list to the branch chosen under "Figures for", as reports are. */
  reportBranch?: boolean;
  /** Pass false to skip the short-lived cache of rarely changing lists and ask the server again. */
  useCache?: boolean;
}

/**
 * Reference lists: they rarely change and many screens ask for them (shop
 * settings, branches, categories, masters, staff, doctors, attribute
 * definitions, suppliers). A GET for one of these is shared between the
 * components asking at the same moment, kept for REFERENCE_TTL_MS, and kept in
 * the browser between visits (lib/browser-store): a form opens without asking
 * for them at all. Any write forgets them, so an edit shows at once.
 */
const CACHED_PATHS = [/^\/settings$/, /^\/locations$/, /^\/categories$/, /^\/masters\/[^/]+$/, /^\/users\/staff$/, /^\/doctors$/, /^\/product-attributes(\/|$)/, /^\/vendors$/];
const REFERENCE_TTL_MS = 5 * 60_000;
/** Older than this, a kept reference list is not shown before the server answers. */
const REFERENCE_STALE_MAX_MS = 60 * 60_000;
const responseCache = new Map<string, { at: number; value: Promise<unknown> }>();
const REFERENCE_PREFIX = "ref|";

/** Forget every cached list and every remembered screen, e.g. after signing out. */
export function clearApiCache(): void {
  responseCache.clear();
  lastResponses.clear();
  void wipeStore();
}

/** Forget the reference lists (a write may have changed one); what screens showed last stays. */
export function forgetReferenceLists(): void {
  responseCache.clear();
  for (const key of Array.from(lastResponses.keys())) {
    if (key.startsWith(REFERENCE_PREFIX)) {
      lastResponses.delete(key);
      queueEntry(key, null);
    }
  }
}

/**
 * The last answer each screen got, so coming back to a page shows it at once
 * while the fresh answer loads (see useFetch). Kept per person and branch,
 * in memory for this tab and in the browser store for the next visit.
 */
const lastResponses = new Map<string, { at: number; value: unknown }>();
let preloaded: Promise<void> | null = null;

/**
 * Load what the browser kept from earlier visits into memory. Awaited once when
 * the app opens (AuthProvider), before any page renders.
 */
export function preloadRemembered(): Promise<void> {
  if (!preloaded) {
    preloaded = loadEntries()
      .then((entries) => {
        for (const e of entries) if (!lastResponses.has(e.key)) lastResponses.set(e.key, { at: e.at, value: e.value });
        void trimStore();
      })
      .catch(() => {});
  }
  return preloaded;
}

/** Who is signed in, from the session in localStorage. */
function sessionUserId(): string {
  try {
    return String(JSON.parse(localStorage.getItem("optics_session") || "null")?.user?.id ?? "");
  } catch {
    return "";
  }
}

/** Who is asking and for which branch, so one person's or branch's answer is never shown for another. */
export function requestKey(endpoint: string): string {
  const h = sessionHeaders(endpoint);
  return [endpoint, sessionUserId(), h["X-Branch-Id"] || "", h["X-Report-Branch"] || ""].join("|");
}

export function rememberResponse(key: string, value: unknown): void {
  const entry = { at: Date.now(), value };
  lastResponses.delete(key);
  lastResponses.set(key, entry);
  if (lastResponses.size > MAX_ENTRIES) {
    const oldest = lastResponses.keys().next().value as string;
    lastResponses.delete(oldest);
    queueEntry(oldest, null);
  }
  if (roughBytes(value) <= MAX_ENTRY_BYTES) queueEntry(key, { key, ...entry });
}

export function rememberedResponse<T>(key: string): T | null {
  const hit = lastResponses.get(key);
  return hit && Date.now() - hit.at <= MAX_AGE_MS ? (hit.value as T) : null;
}

/**
 * Change what screens remember after a write, so the next view shows the saved
 * record before the server answers. `update` gets each remembered answer whose
 * endpoint starts with `endpointPrefix` and returns the new one (or null to leave it).
 */
export function updateRemembered(endpointPrefix: string, update: (value: any, endpoint: string) => unknown | null): void {
  const who = sessionUserId();
  for (const [key, hit] of Array.from(lastResponses.entries())) {
    const [endpoint, userId] = key.split("|");
    if (userId !== who || !endpoint.startsWith(endpointPrefix)) continue;
    try {
      const next = update(structuredClone(hit.value), endpoint);
      if (next != null) rememberResponse(key, next);
    } catch {
      // A shape this updater does not know: the fresh answer replaces it anyway.
    }
  }
}

function isCacheable(endpoint: string): boolean {
  const path = (endpoint.startsWith("/") ? endpoint : `/${endpoint}`).split("?")[0];
  return CACHED_PATHS.some((re) => re.test(path));
}

/**
 * Ask for `endpoint` now so the page that needs it opens with the answer (see
 * useFetch `instant`). Skipped when a fresh enough answer is already kept.
 */
export function warmEndpoint(endpoint: string, maxAgeMs = 60_000): void {
  if (typeof window === "undefined") return;
  const key = requestKey(endpoint);
  const hit = lastResponses.get(key);
  if (hit && Date.now() - hit.at < maxAgeMs) return;
  fetchClient<unknown>(endpoint).then((value) => rememberResponse(key, value)).catch(() => {});
}

/** The shared promise, but rejected with an AbortError for this caller alone when its signal aborts. */
function withSignal<T>(promise: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return promise;
  const aborted = () => new DOMException("The request was aborted.", "AbortError");
  if (signal.aborted) return Promise.reject(aborted());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(aborted());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => { signal.removeEventListener("abort", onAbort); resolve(value); },
      (error) => { signal.removeEventListener("abort", onAbort); reject(error); }
    );
  });
}

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export interface PaginationMeta {
  totalRecords: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
}

/** The screen was locked and its session handed in (see AuthProvider.lock). */
function isLocked(): boolean {
  try { return Boolean(JSON.parse(localStorage.getItem("optics_session") || "null")?.lockPass); } catch { return false; }
}

/** Who is signed in, the branch picked in the header bar, and the branch a report is limited to. */
function sessionHeaders(endpoint: string, forReport = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (typeof window === "undefined") return headers;
  try {
    const token = JSON.parse(localStorage.getItem("optics_session") || "null")?.token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    console.warn("Failed to read token from localStorage");
  }
  try {
    const branch = JSON.parse(localStorage.getItem("activeBranch") || "null");
    if (branch?.id) headers["X-Branch-Id"] = String(branch.id);
    const reportBranch = readCookie("ob_report_branch");
    if (reportBranch && (forReport || /^\/?(reports|exports|accounts)\//.test(endpoint))) headers["X-Report-Branch"] = reportBranch;
  } catch {
    // A damaged entry means the main branch.
  }
  return headers;
}

export async function fetchClient<T>(endpoint: string, options: FetchOptions = {}): Promise<T> {
  const { data, reportBranch, useCache, ...rest } = options;

  const defaultHeaders = sessionHeaders(endpoint, reportBranch);

  const restHeaders = rest.headers as any || {};
  let mergedHeaders: Record<string, string> = { ...defaultHeaders };

  if (typeof Headers !== "undefined" && restHeaders instanceof Headers) {
    restHeaders.forEach((value, key) => {
      mergedHeaders[key] = value;
    });
  } else if (Array.isArray(restHeaders)) {
    restHeaders.forEach(([key, value]) => {
      mergedHeaders[key] = value;
    });
  } else {
    mergedHeaders = { ...mergedHeaders, ...restHeaders };
  }

  const config: RequestInit = {
    ...rest,
    method: rest.method ? rest.method : (data ? "POST" : "GET"),
  };

  if (data) {
    if (data instanceof FormData) {
      delete mergedHeaders["Content-Type"];
      config.body = data;
    } else {
      mergedHeaders["Content-Type"] = "application/json";
      config.body = JSON.stringify(data);
    }
  }

  config.headers = mergedHeaders;

  const baseUrl = await getApiBaseUrl();
  const url = `${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

  if (String(config.method).toUpperCase() !== "GET") {
    // A write may change any of the reference lists, so forget them before and after it.
    forgetReferenceLists();
    try {
      return await request<T>(url, config);
    } finally {
      forgetReferenceLists();
    }
  }
  if (!isCacheable(endpoint)) return request<T>(url, config);

  const key = [url, mergedHeaders.Authorization || "", mergedHeaders["X-Branch-Id"] || "", mergedHeaders["X-Report-Branch"] || ""].join("|");
  let hit = responseCache.get(key);
  if (!hit || useCache === false || Date.now() - hit.at > REFERENCE_TTL_MS) {
    const keptKey = REFERENCE_PREFIX + requestKey(endpoint);
    const kept = useCache === false ? undefined : lastResponses.get(keptKey);
    const age = kept ? Date.now() - kept.at : Infinity;
    // Shared by every caller, so no one caller's signal may cancel it.
    const ask = () => request<unknown>(url, { ...config, signal: undefined }).then((value) => { rememberResponse(keptKey, value); return value; });
    let entry: { at: number; value: Promise<unknown> };
    if (kept && age <= REFERENCE_TTL_MS) {
      // Kept from an earlier visit and still fresh: no request at all.
      entry = { at: kept.at, value: Promise.resolve(kept.value) };
    } else if (kept && age <= REFERENCE_STALE_MAX_MS) {
      // Shown as kept; the server's answer replaces it for the next asker.
      entry = { at: Date.now(), value: Promise.resolve(kept.value) };
      ask().then((value) => { if (responseCache.get(key) === entry) responseCache.set(key, { at: Date.now(), value: Promise.resolve(value) }); }).catch(() => {});
    } else {
      entry = { at: Date.now(), value: ask() };
      entry.value.catch(() => {
        if (responseCache.get(key) === entry) responseCache.delete(key);
      });
    }
    responseCache.set(key, entry);
    hit = entry;
  }
  // Each caller gets its own copy, so one screen changing its data cannot change another's.
  return withSignal(hit.value, rest.signal).then((value) => structuredClone(value) as T);
}

/** An API call slower than this is noted in the browser console, to find what makes pages slow. */
const SLOW_REQUEST_MS = 1500;

async function request<T>(url: string, config: RequestInit): Promise<T> {
  let response: Response;
  try {
    const started = performance.now();
    response = await fetch(url, config);
    const ms = Math.round(performance.now() - started);
    if (ms >= SLOW_REQUEST_MS) console.warn(`[slow API] ${ms} ms: ${config.method || "GET"} ${url}`);
  } catch (error: any) {
    if (error.name === "AbortError") {
      throw error;
    }
    // Catch native fetch network errors (ERR_CONNECTION_REFUSED, offline, DNS failure)
    console.error("Network Error or Connection Refused:", error);
    throw new ApiError(
      0, 
      "Cannot connect to the server. Please check your internet connection or ensure the backend is running.", 
      { isOffline: true }
    );
  }

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
    } catch (e) {
      errorData = { message: response.statusText };
    }
    
    // Auto-logout if unauthorized (e.g. token expired)
    // A locked screen has no session on purpose; it waits for the PIN.
    if (response.status === 401 && typeof window !== "undefined" && !isLocked()) {
      localStorage.removeItem("optics_session");
      // Prevent redirect loop if already on login page
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login?expired=true";
      }
    }

    // License Required / Expired
    if (response.status === 402 && typeof window !== "undefined") {
      if (!window.location.pathname.includes("/activation")) {
        window.location.href = "/activation";
      }
    }

    throw new ApiError(response.status, errorData.message || "An API error occurred", errorData);
  }

  // Handle empty responses
  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

export async function downloadFile(endpoint: string, filename: string): Promise<void> {
  const headers = sessionHeaders(endpoint);

  const baseUrl = await getApiBaseUrl();
  const url = `${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

  let response: Response;
  try {
    response = await fetch(url, { headers });
  } catch (error: any) {
    console.error("Network Error or Connection Refused during download:", error);
    throw new Error("Cannot connect to the server to download the file. Please check your connection.");
  }

  if (!response.ok) {
    throw new Error(`Failed to download file: ${response.statusText}`);
  }

  const blob = await response.blob();
  const downloadUrl = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = downloadUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(downloadUrl);
}

/**
 * Builds a query string from a plain object, skipping undefined/null values.
 * e.g. { page: 1, search: "abc" } => "?page=1&search=abc"
 */
export function buildQueryString(params?: Record<string, any>): string {
  if (!params) return "";
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (entries.length === 0) return "";
  return "?" + entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
}
