const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000';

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

export const verificationApi = {
  getMyVerification(accessToken) {
    return requestJson('/api/v1/verification/me', { accessToken });
  },
  submitVerification(accessToken, formData) {
    return requestJson('/api/v1/verification/submit', {
      method: 'POST',
      body: formData,
      accessToken,
    });
  },
  getAdminQueue(accessToken, filters = {}) {
    const params = new URLSearchParams();
    if (filters.state) params.set('state', filters.state);
    if (filters.flag) params.set('flag', filters.flag);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return requestJson(`/api/v1/verification/admin/queue${qs}`, { accessToken });
  },
  issueDocumentUrl(accessToken, verificationId) {
    return requestJson(`/api/v1/verification/admin/verifications/${verificationId}/document-url`, {
      method: 'POST',
      accessToken,
    });
  },
  async fetchSignedDocument(accessToken, signedUrl) {
    const response = await fetch(`${API_BASE}${signedUrl}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error('Unable to load signed verification document.');
    }
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const blob = await response.blob();
    return { blobUrl: URL.createObjectURL(blob), contentType };
  },
  submitDecision(accessToken, verificationId, payload) {
    return requestJson(`/api/v1/verification/admin/verifications/${verificationId}/decision`, {
      method: 'POST',
      body: payload,
      accessToken,
    });
  },
};
