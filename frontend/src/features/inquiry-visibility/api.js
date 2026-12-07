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

export const inquiryApi = {
  getPrivacySettings(accessToken) {
    return requestJson('/api/v1/inquiries/privacy/me', { accessToken });
  },
  updatePrivacySettings(accessToken, payload) {
    return requestJson('/api/v1/inquiries/privacy/me', {
      method: 'PUT',
      body: payload,
      accessToken,
    });
  },
  getSellerContact(accessToken, sellerId) {
    return requestJson(`/api/v1/inquiries/sellers/${encodeURIComponent(sellerId)}/contact`, {
      accessToken,
    });
  },
  submitInquiry(accessToken, payload) {
    return requestJson('/api/v1/inquiries', {
      method: 'POST',
      body: payload,
      accessToken,
    });
  },
  listBuyerInquiries(accessToken) {
    return requestJson('/api/v1/inquiries/buyer', { accessToken });
  },
  listSellerInquiries(accessToken) {
    return requestJson('/api/v1/inquiries/seller', { accessToken });
  },
  acceptInquiry(accessToken, inquiryId) {
    return requestJson(`/api/v1/inquiries/${encodeURIComponent(inquiryId)}/accept`, {
      method: 'POST',
      accessToken,
    });
  },
  declineInquiry(accessToken, inquiryId, payload = {}) {
    return requestJson(`/api/v1/inquiries/${encodeURIComponent(inquiryId)}/decline`, {
      method: 'POST',
      body: payload,
      accessToken,
    });
  },
  undoDecline(accessToken, inquiryId) {
    return requestJson(`/api/v1/inquiries/${encodeURIComponent(inquiryId)}/decline/undo`, {
      method: 'POST',
      accessToken,
    });
  },
  finalizeDecline(accessToken, inquiryId) {
    return requestJson(`/api/v1/inquiries/${encodeURIComponent(inquiryId)}/decline/finalize`, {
      method: 'POST',
      accessToken,
    });
  },
  reportInquiry(accessToken, inquiryId, payload = {}) {
    return requestJson(`/api/v1/inquiries/${encodeURIComponent(inquiryId)}/report`, {
      method: 'POST',
      body: payload,
      accessToken,
    });
  },
  listNotifications(accessToken) {
    return requestJson('/api/v1/inquiries/notifications', { accessToken });
  },
  markNotificationRead(accessToken, notificationId) {
    return requestJson(
      `/api/v1/inquiries/notifications/${encodeURIComponent(notificationId)}/read`,
      {
        method: 'POST',
        accessToken,
      },
    );
  },
};
