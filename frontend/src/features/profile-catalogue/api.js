const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000';

export function resolveMediaSrc(urlPath) {
  if (!urlPath) return '';
  if (urlPath.startsWith('http://') || urlPath.startsWith('https://')) {
    return urlPath;
  }
  return `${API_BASE}${urlPath}`;
}

async function requestJson(path, { method = 'GET', body, accessToken } = {}) {
  const headers = {};
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || 'Request failed');
    err.status = response.status;
    err.code = data.error || 'API_ERROR';
    throw err;
  }
  return data;
}

export const catalogueApi = {
  listCategories(type = null) {
    const qs = type ? `?type=${encodeURIComponent(type)}` : '';
    return requestJson(`/api/v1/catalogue/categories${qs}`);
  },
  getMyProfile(accessToken) {
    return requestJson('/api/v1/catalogue/profile/me', { accessToken });
  },
  updateMyProfile(accessToken, payload) {
    return requestJson('/api/v1/catalogue/profile/me', {
      method: 'PUT',
      body: payload,
      accessToken,
    });
  },
  getPublicProfile(sellerId, accessToken) {
    return requestJson(`/api/v1/catalogue/profiles/${encodeURIComponent(sellerId)}`, {
      accessToken,
    });
  },
  uploadMedia(accessToken, formData) {
    return requestJson('/api/v1/catalogue/media', {
      method: 'POST',
      body: formData,
      accessToken,
    });
  },
  deleteMedia(accessToken, mediaId) {
    return requestJson(`/api/v1/catalogue/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      accessToken,
    });
  },
  listMyListings(accessToken) {
    return requestJson('/api/v1/catalogue/listings/me', { accessToken });
  },
  createListing(accessToken, payload) {
    return requestJson('/api/v1/catalogue/listings', {
      method: 'POST',
      body: payload,
      accessToken,
    });
  },
  updateListing(accessToken, listingId, payload) {
    return requestJson(`/api/v1/catalogue/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH',
      body: payload,
      accessToken,
    });
  },
  changeListingStatus(accessToken, listingId, status) {
    return requestJson(`/api/v1/catalogue/listings/${encodeURIComponent(listingId)}/status`, {
      method: 'POST',
      body: { status },
      accessToken,
    });
  },
  deleteListing(accessToken, listingId) {
    return requestJson(`/api/v1/catalogue/listings/${encodeURIComponent(listingId)}`, {
      method: 'DELETE',
      accessToken,
    });
  },
  getPublicListing(listingId, accessToken) {
    return requestJson(`/api/v1/catalogue/listings/${encodeURIComponent(listingId)}`, {
      accessToken,
    });
  },
};
