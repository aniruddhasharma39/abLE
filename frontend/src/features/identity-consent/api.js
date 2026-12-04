const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000';

async function requestJson(path, { method = 'GET', body, accessToken } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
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

export const authApi = {
  registerBuyer(payload) {
    return requestJson('/api/v1/auth/register/buyer', { method: 'POST', body: payload });
  },
  registerSeller(payload) {
    return requestJson('/api/v1/auth/register/seller', { method: 'POST', body: payload });
  },
  verifyChannel(payload) {
    return requestJson('/api/v1/auth/verify-channel', { method: 'POST', body: payload });
  },
  requestLoginOtp(payload) {
    return requestJson('/api/v1/auth/otp/request', { method: 'POST', body: payload });
  },
  loginOtp(payload) {
    return requestJson('/api/v1/auth/login/otp', { method: 'POST', body: payload });
  },
  loginPassword(payload) {
    return requestJson('/api/v1/auth/login/password', { method: 'POST', body: payload });
  },
  me(accessToken) {
    return requestJson('/api/v1/auth/me', { accessToken });
  },
  consents(accessToken) {
    return requestJson('/api/v1/auth/consents', { accessToken });
  },
  logout(accessToken) {
    return requestJson('/api/v1/auth/logout', { method: 'POST', accessToken });
  },
};
