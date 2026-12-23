import { supabase } from "./supabase";

export const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:4000/api/v1";

/** One field-level problem from a server VALIDATION_ERROR. `path` is dotted, e.g. "address.city". */
export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  /** Field-level validation details; always an array (empty when the server sent none). */
  readonly details: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function toDetails(raw: unknown): ApiErrorDetail[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((d: unknown) => (typeof d === "string" ? { path: "", message: d } : d))
    .filter(
      (d): d is { path: unknown; message: string } =>
        typeof d === "object" && d !== null && typeof (d as { message?: unknown }).message === "string",
    )
    .map((d) => ({ path: typeof d.path === "string" ? d.path : "", message: d.message }));
}

async function parseError(res: Response): Promise<ApiError> {
  let code = "ERROR";
  let message = res.statusText || "Request failed";
  let details: ApiErrorDetail[] = [];
  try {
    const body = await res.json();
    if (body?.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
      details = toDetails(body.error.details);
    }
  } catch {
    /* non-JSON response */
  }
  return new ApiError(res.status, code, message, details);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Set true for multipart/FormData bodies (no JSON content-type). */
  formData?: boolean;
}

async function currentToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * The organization every org-scoped API call acts on, sent as X-Organization-Id.
 * Owned by AuthContext (it validates the id against the user's memberships and
 * sets it before any org page renders). Null = let the server pick the user's
 * first organization, which is all a single-organization account needs.
 */
let activeOrganizationId: string | null = null;

export function setActiveOrganizationId(id: string | null): void {
  activeOrganizationId = id;
}

export function getActiveOrganizationId(): string | null {
  return activeOrganizationId;
}

async function rawRequest(path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {};
  if (!opts.formData && opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (token && activeOrganizationId) headers["X-Organization-Id"] = activeOrganizationId;

  return fetch(`${API_URL}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body:
      opts.body === undefined
        ? undefined
        : opts.formData
          ? (opts.body as BodyInit)
          : JSON.stringify(opts.body),
  });
}

/** Core JSON request: attaches the Supabase token and refreshes once on a 401. */
export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  let token = await currentToken();
  let res = await rawRequest(path, opts, token);

  if (res.status === 401) {
    const { data } = await supabase.auth.refreshSession();
    token = data.session?.access_token ?? null;
    if (token) {
      res = await rawRequest(path, opts, token);
    }
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Fetch a binary resource (e.g. a credential document) as a Blob with the
 * Supabase access token attached, refreshing once on a 401.
 */
export async function apiBlob(path: string): Promise<Blob> {
  let token = await currentToken();
  let res = await rawRequest(path, {}, token);
  if (res.status === 401) {
    const { data } = await supabase.auth.refreshSession();
    token = data.session?.access_token ?? null;
    if (token) res = await rawRequest(path, {}, token);
  }
  if (!res.ok) throw await parseError(res);
  return res.blob();
}
