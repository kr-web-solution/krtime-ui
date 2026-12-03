import { publicEnv } from "@/lib/env";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Turn FastAPI `detail` (string | object | validation array) into a readable message. */
export function formatApiDetail(detail: unknown, fallback = "Request failed"): string {
  if (detail == null || detail === "") return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const row = item as { msg?: unknown; detail?: unknown; message?: unknown };
          const msg = row.msg ?? row.detail ?? row.message;
          return typeof msg === "string" ? msg : null;
        }
        return null;
      })
      .filter((s): s is string => Boolean(s));
    return parts.length > 0 ? parts.join("; ") : fallback;
  }
  if (typeof detail === "object") {
    const row = detail as { detail?: unknown; message?: unknown; code?: unknown };
    if (typeof row.detail === "string" && row.detail.trim()) return row.detail;
    if (typeof row.message === "string" && row.message.trim()) return row.message;
    if (typeof row.code === "string" && row.code.trim()) return row.code;
  }
  return fallback;
}

let redirectingToLogin = false;
/** Single-flight refresh so parallel 401s share one /auth/refresh. */
let refreshInFlight: Promise<string | null> | null = null;

function loginPathForPortal(): string {
  return "/";
}

function isAuthPage(pathname: string): boolean {
  return (
    pathname === "/" ||
    /^\/(en|ta)(\/|$)/.test(pathname) ||
    /\/login\//.test(pathname) ||
    /\/kiosk/.test(pathname) ||
    /\/verify\//.test(pathname)
  );
}

function isPublicAuthPath(path: string): boolean {
  return (
    path.startsWith("/api/v1/auth/login") ||
    path.startsWith("/api/v1/auth/refresh") ||
    path.startsWith("/api/v1/auth/logout") ||
    path.startsWith("/api/v1/payslips/verify/")
  );
}

/** Clear session and send browser to the right login portal (once). */
export function redirectToLogin(): void {
  if (typeof window === "undefined") return;
  if (redirectingToLogin) return;
  if (isAuthPage(window.location.pathname)) {
    localStorage.removeItem("krtime_access");
    return;
  }
  redirectingToLogin = true;
  localStorage.removeItem("krtime_access");
  const target = loginPathForPortal();
  localStorage.removeItem("krtime_portal");
  window.location.replace(target);
}

/**
 * Use HttpOnly refresh cookie to mint a new access token.
 * Returns the new access token, or null if the session is dead.
 */
async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch(`${publicEnv.apiUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    if (!data.access_token) return null;
    localStorage.setItem("krtime_access", data.access_token);
    return data.access_token;
  } catch {
    return null;
  }
}

function refreshOnce(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

type ApiInit = RequestInit & { /** Internal: already retried after refresh */ _retried?: boolean };

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const token =
    typeof window !== "undefined" ? localStorage.getItem("krtime_access") : null;
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const isPublicAuth = isPublicAuthPath(path);
  if (typeof window !== "undefined" && !token && !isPublicAuth) {
    // Access token missing — try refresh cookie before kicking to login
    const renewed = await refreshOnce();
    if (renewed) {
      return api<T>(path, { ...init, _retried: true });
    }
    redirectToLogin();
    throw new ApiError(401, "Not authenticated");
  }

  const res = await fetch(`${publicEnv.apiUrl}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let message = res.statusText || "Request failed";
    try {
      const body = await res.json();
      message = formatApiDetail(body.detail, message);
    } catch {
      /* ignore */
    }

    if (res.status === 401 && !isPublicAuth && !init._retried) {
      const renewed = await refreshOnce();
      if (renewed) {
        return api<T>(path, { ...init, _retried: true });
      }
      redirectToLogin();
    } else if (res.status === 401 && !isPublicAuth) {
      redirectToLogin();
    }

    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
