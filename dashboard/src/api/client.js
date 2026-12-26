/**
 * api/client.js — thin fetch wrapper
 * Reads the JWT from localStorage and attaches it as a Bearer token.
 * All requests go to /api (proxied to ASP.NET Core by Vite in dev).
 */

const BASE = '/api';

function getToken() {
  return localStorage.getItem('cs_token') ?? '';
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${BASE}${path}`, { ...options, headers });

  if (res.status === 401) {
    // Token expired or invalid — clear storage and reload to login.
    localStorage.removeItem('cs_token');
    window.location.reload();
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(body.message ?? `HTTP ${res.status}`);
  }

  // 204 No Content — return null.
  if (res.status === 204) return null;
  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────────────────────
export async function login(username, password) {
  const data = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  // If 2FA required, return as-is for the UI to handle
  if (data.requires2fa) return data;
  localStorage.setItem('cs_token', data.token);
  return data;
}

export async function login2fa(username, password, otp) {
  const data = await request('/auth/login/2fa', {
    method: 'POST',
    body: JSON.stringify({ username, password, otp }),
  });
  localStorage.setItem('cs_token', data.token);
  return data;
}

export async function register(username, email, password) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, email, password }),
  });
}

export async function forgotPassword(email) {
  return request('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifyOtp(email, otp, purpose) {
  return request('/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp, purpose }),
  });
}

export async function resetPassword(email, token, newPassword) {
  return request('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, token, newPassword }),
  });
}

export function logout() {
  localStorage.removeItem('cs_token');
}

export function isLoggedIn() {
  return Boolean(getToken());
}

// ── Events ────────────────────────────────────────────────────────────────────
export function fetchEvents({ from, to, page = 1, pageSize = 50, search } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (from) params.set('from', from);
  if (to)   params.set('to', to);
  if (search) params.set('search', search);
  return request(`/events?${params}`);
}

// ── Alerts ────────────────────────────────────────────────────────────────────
export function fetchAlerts({ status } = {}) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  return request(`/alerts?${params}`);
}

export function patchAlertStatus(id, newStatus, note = null) {
  return request(`/alerts/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: newStatus, note }),
  });
}

// ── Stats ─────────────────────────────────────────────────────────────────────
export function fetchHourlyStats({ from, to, all } = {}) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to)   params.set('to', to);
  if (all) params.set('all', 'true');
  return request(`/stats/hourly?${params}`);
}

export function fetchRefreshStatus() {
  return request('/stats/refresh');
}

// ── Audit ─────────────────────────────────────────────────────────────────────
export function fetchAuditVerify() {
  return request('/audit/verify');
}

export function fetchWorkspaceSummary() { return request('/workspace/summary'); }
export function fetchEvaluationLabels() { return request('/workspace/evaluation-labels'); }

// ── User settings ────────────────────────────────────────────────────────────
export function fetchMyProfile() { return request('/settings/profile'); }
export function updateMyProfile(profile) {
  return request('/settings/profile', { method: 'PUT', body: JSON.stringify(profile) });
}
export function changeMyPassword(currentPassword, newPassword) {
  return request('/settings/password', {
    method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }),
  });
}
export function fetchNotificationPreferences() { return request('/settings/notifications'); }
export function saveNotificationPreferences(preferences) {
  return request('/settings/notifications', {
    method: 'PUT', body: JSON.stringify({ preferences }),
  });
}

// ── Health ────────────────────────────────────────────────────────────────────
// No auth header needed; falls back to raw fetch so a 503 still returns JSON.
export async function fetchDbHealth() {
  try {
    const res = await fetch(`${BASE}/health`);
    const body = await res.json().catch(() => ({ connected: false, message: 'No response' }));
    return { connected: body.connected ?? false, message: body.message ?? '' };
  } catch {
    return { connected: false, message: 'API unreachable' };
  }
}
