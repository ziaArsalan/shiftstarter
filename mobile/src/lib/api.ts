import { supabase } from "./supabase";
import { API_BASE_URL } from "./config";

/**
 * Small typed fetch client for the ShiftStarter API — the same endpoints and
 * the same `{ error: { code, message, details[] } }` error shape the web
 * client uses (client/shared/src/lib/api.ts). A fresh Supabase access token is
 * attached on every call, with one refresh-and-retry on a 401.
 */

/** One field-level problem from a server VALIDATION_ERROR. `path` is dotted, e.g. "changes.hourlyRate". */
export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: ApiErrorDetail[];
  /** Plain sentences the server lists, e.g. everything still missing from a registration. */
  readonly items: string[];

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = [], items: string[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.items = items;
  }
}

function toDetails(raw: unknown): ApiErrorDetail[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (d): d is { path: unknown; message: string } =>
        typeof d === "object" && d !== null && typeof (d as { message?: unknown }).message === "string",
    )
    .map((d) => ({ path: typeof d.path === "string" ? d.path : "", message: d.message }));
}

async function parseError(res: Reply): Promise<ApiError> {
  let code = "ERROR";
  let message = res.status >= 500 ? "The server had a problem. Please try again." : "Request failed";
  let details: ApiErrorDetail[] = [];
  let items: string[] = [];
  try {
    const body = await res.json();
    if (body?.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
      details = toDetails(body.error.details);
      if (Array.isArray(body.error.details)) {
        items = body.error.details.filter((d: unknown): d is string => typeof d === "string");
      }
    }
  } catch {
    /* non-JSON response */
  }
  return new ApiError(res.status, code, message, details, items);
}

/** The part of a fetch Response this client uses, so uploads can return it too. */
type Reply = Pick<Response, "ok" | "status" | "json">;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
}

async function currentToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

const UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Send a form with a local file. Expo replaces `fetch` with its own, which
 * rejects React Native's `{ uri, name, type }` files; XMLHttpRequest still
 * takes them, and sets the content type itself (it needs the boundary).
 */
function uploadForm(url: string, method: string, headers: Record<string, string>, form: FormData): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.onload = () =>
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        json: async () => JSON.parse(xhr.responseText),
      });
    xhr.onerror = () => reject(new Error("Upload failed"));
    xhr.ontimeout = () => reject(new Error("Upload timed out"));
    xhr.send(form);
  });
}

async function rawRequest(path: string, opts: RequestOptions, token: string | null): Promise<Reply> {
  const url = `${API_BASE_URL}${path}`;
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    if (opts.body instanceof FormData) return await uploadForm(url, method, headers, opts.body);
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    return await fetch(url, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Can't reach ShiftStarter. Check your connection and try again.",
    );
  }
}

/** JSON request with the caller's Supabase token; refreshes the session once on a 401. */
export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  let token = await currentToken();
  let res = await rawRequest(path, opts, token);

  if (res.status === 401) {
    const { data } = await supabase.auth.refreshSession();
    token = data.session?.access_token ?? null;
    if (token) res = await rawRequest(path, opts, token);
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Plain-words error text
// ---------------------------------------------------------------------------

const FIELD_LABELS: Record<string, string> = {
  hourlyRate: "Hourly rate",
  startAt: "Start",
  endAt: "End",
  assistantOnSite: "Assistant on site",
  technicianOnSite: "Technician on site",
  commuteReimbursementCents: "Commute reimbursement",
  accommodationReimbursementCents: "Accommodation reimbursement",
  workerRole: "Role",
  fullName: "Name",
  coverNote: "Message",
  changeNote: "Reason",
  minRate: "Minimum rate",
  radiusKm: "Distance",
};

/** "changes.hourlyRate" -> "Hourly rate"; "address.postalCode" -> "Postal code". */
export function humanizePath(path: string): string {
  const last = path.replace(/^changes\./, "").split(".").pop() ?? "";
  if (!last) return "";
  if (FIELD_LABELS[last]) return FIELD_LABELS[last];
  const words = last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** One plain-words line for any failure (API validation details included). */
export function apiErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "VALIDATION_ERROR" && err.details.length > 0) {
      return err.details
        .map((d) => {
          const label = humanizePath(d.path);
          return label ? `${label}: ${d.message}` : d.message;
        })
        .join(" · ");
    }
    return err.message;
  }
  if (err && typeof err === "object" && typeof (err as { message?: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return "Something went wrong. Please try again.";
}
