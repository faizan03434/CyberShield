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
  localStorage.setItem('cs_token', data.token);
  return data;
}

export function logout() {
  localStorage.removeItem('cs_token');
}

export function isLoggedIn() {
  return Boolean(getToken());
}

// ── Events ────────────────────────────────────────────────────────────────────
export function fetchEvents({ from, to, page = 1, pageSize = 50 } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (from) params.set('from', from);
  if (to)   params.set('to', to);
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
export function fetchHourlyStats({ from, to } = {}) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to)   params.set('to', to);
  return request(`/stats/hourly?${params}`);
}

export function fetchRefreshStatus() {
  return request('/stats/refresh');
}

// ── Audit ─────────────────────────────────────────────────────────────────────
export function fetchAuditVerify() {
  return request('/audit/verify');
}
