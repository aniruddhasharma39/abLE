const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('blob:') || pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('/api/') || pathOrUrl === '/api') {
    const suffix = pathOrUrl.slice(4);
    return `${API_BASE}${suffix}`;
  }
  if (pathOrUrl.startsWith('/')) {
    return `${API_BASE}${pathOrUrl}`;
  }
  return `${API_BASE}/${pathOrUrl}`;
}

let refreshPromise: Promise<string | null> | null = null;

export function decodeJwtPayload(token: string): { sub?: string; role?: string; exp?: number } | null {
  try {
    const parts = token.split('.');
    const payloadPart = parts[1];
    if (parts.length !== 3 || !payloadPart) return null;
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(window.atob(padded)) as { sub?: string; role?: string; exp?: number };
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

export async function ensureValidAccessToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const token = window.localStorage.getItem('divyang_token');
  if (!token) return null;

  const payload = decodeJwtPayload(token);
  // Keep non-JWT mock tokens intact for E2E tests
  if (!payload || typeof payload.exp !== 'number') {
    return token;
  }
  if (!forceRefresh && payload.exp * 1000 > Date.now() + 5 * 60_000) {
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

export function notifyActivityUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('able:notifications-changed'));
}

const SEEN_INQ_KEY_PREFIX = 'able_seen_inq_';

export function getSeenSellerInquiryIds(userId: string | null | undefined): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(`${SEEN_INQ_KEY_PREFIX}${userId ?? 'anon'}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markSellerInquiriesSeen(userId: string | null | undefined, inquiryIds: string[]): void {
  if (typeof window === 'undefined' || inquiryIds.length === 0) return;
  try {
    const existing = getSeenSellerInquiryIds(userId);
    for (const id of inquiryIds) {
      if (id) existing.add(id);
    }
    const recent = [...existing].slice(-200);
    window.localStorage.setItem(`${SEEN_INQ_KEY_PREFIX}${userId ?? 'anon'}`, JSON.stringify(recent));
  } catch {
    // Ignore storage quota issues
  }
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
