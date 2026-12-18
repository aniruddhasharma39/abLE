const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

let refreshPromise: Promise<string | null> | null = null;

export function decodeJwtPayload(token: string): { role?: string; exp?: number } | null {
  try {
    const parts = token.split('.');
    const payloadPart = parts[1];
    if (parts.length !== 3 || !payloadPart) return null;
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(window.atob(padded)) as { role?: string; exp?: number };
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('divyang_token');
  window.localStorage.removeItem('divyang_refresh_token');
  window.localStorage.removeItem('divyang_user_role');
  window.localStorage.removeItem('divyang_admin_scope');
}

export async function ensureValidAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const token = window.localStorage.getItem('divyang_token');
  if (!token) return null;

  const payload = decodeJwtPayload(token);
  // Keep non-JWT mock tokens intact for E2E tests
  if (!payload || typeof payload.exp !== 'number') {
    return token;
  }
  if (payload.exp * 1000 > Date.now() + 10_000) {
    return token;
  }

  const refreshToken = window.localStorage.getItem('divyang_refresh_token');
  if (!refreshToken) {
    clearStoredSession();
    return null;
  }

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) {
          clearStoredSession();
          return null;
        }
        const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
        if (!data.accessToken) {
          clearStoredSession();
          return null;
        }
        window.localStorage.setItem('divyang_token', data.accessToken);
        if (data.refreshToken) {
          window.localStorage.setItem('divyang_refresh_token', data.refreshToken);
        }
        return data.accessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };

  const authHeader = headers.Authorization ?? headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.slice(7).trim();
    const payload = decodeJwtPayload(rawToken);
    if (payload && typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now() + 10_000) {
      const freshToken = await ensureValidAccessToken();
      if (freshToken) {
        headers = { ...headers, Authorization: `Bearer ${freshToken}` };
      } else {
        const nextHeaders = { ...headers };
        delete nextHeaders.Authorization;
        delete nextHeaders.authorization;
        headers = nextHeaders;
      }
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`;
    try {
      const body = (await res.json()) as { error?: { message?: string }; message?: string };
      message = body.error?.message ?? body.message ?? message;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}
