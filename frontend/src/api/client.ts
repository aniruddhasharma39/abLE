const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`;
    try {
      const data = (await res.json()) as { error?: { message?: string }; message?: string };
      if (data?.error?.message) {
        message = data.error.message;
      } else if (data?.message) {
        message = data.message;
      }
    } catch {
      // ignore non-JSON error responses
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}
