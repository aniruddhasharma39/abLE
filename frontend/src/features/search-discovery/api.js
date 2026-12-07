const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000';

export const searchApi = {
  async searchListings(params = {}, accessToken = null) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      qs.set(k, String(v));
    }
    const headers = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const response = await fetch(`${API_BASE}/api/v1/search${suffix}`, { headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || 'Search failed');
      err.status = response.status;
      throw err;
    }
    return data;
  },
};
