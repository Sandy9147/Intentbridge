/**
 * api.js - ContextGuard API Client
 * All communication with the FastAPI backend.
 * Every function returns { data, error } and never throws.
 */

const REQUEST_TIMEOUT_MS = 12000;

function defaultApiBase() {
  const host = window.location.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1') {
    return 'http://localhost:8000/api/v1';
  }
  return `${window.location.origin}/api/v1`;
}

function normalizeApiBase(url) {
  const raw = String(url || '').trim();
  if (!raw) return defaultApiBase();
  const withProto = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  const base = withProto.replace(/\/+$/, '');
  const normalized = base.endsWith('/api/v1') ? base : `${base}/api/v1`;
  try {
    const parsed = new URL(normalized);
    if (!/^https?:$/.test(parsed.protocol)) return defaultApiBase();
    return normalized;
  } catch {
    return defaultApiBase();
  }
}

function wsBaseFromApiBase(apiBase) {
  const parsed = new URL(apiBase);
  const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
}

let _apiBase = defaultApiBase();
let _apiKey = '';
let _authToken = '';

export function setApiKey(key) { _apiKey = key; }
export function getApiKey() { return _apiKey; }
export function setAuthToken(token) { _authToken = token || ''; }
export function getAuthToken() { return _authToken; }

export function setApiBase(url) {
  _apiBase = normalizeApiBase(url);
  return _apiBase;
}

export function getApiBase() { return _apiBase; }

function _headers(extra = {}) {
  const h = { 'Content-Type': 'application/json', ...extra };
  if (_apiKey) h['X-API-Key'] = _apiKey;
  if (_authToken) h['Authorization'] = `Bearer ${_authToken}`;
  return h;
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function _request(method, path, body = null) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);

  try {
    const opts = { method, headers: _headers(), signal: ctrl.signal };
    if (body !== null) opts.body = JSON.stringify(body);

    const res = await fetch(`${_apiBase}${path}`, opts);
    if (res.status === 204) return { data: null, error: null };

    const json = await safeJson(res);
    if (!res.ok) {
      const msg = json?.detail || json?.message || `HTTP ${res.status}`;
      return { data: null, error: typeof msg === 'string' ? msg : JSON.stringify(msg) };
    }
    return { data: json, error: null };
  } catch (e) {
    if (e?.name === 'AbortError') {
      return { data: null, error: `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s` };
    }
    if (e instanceof TypeError && String(e.message || '').toLowerCase().includes('fetch')) {
      return { data: null, error: `Cannot connect to backend at ${_apiBase}` };
    }
    return { data: null, error: e?.message || 'Network request failed' };
  } finally {
    clearTimeout(timer);
  }
}

/* Health */
export function checkHealth() { return _request('GET', '/health'); }
export function login(email, password) { return _request('POST', '/login', { email, password }); }
export function register(fullName, email, password, confirmPassword) {
  return _request('POST', '/register', {
    full_name: fullName,
    email,
    password,
    confirm_password: confirmPassword,
  });
}

/* Conversations */
export function createConversation() { return _request('POST', '/conversations', {}); }
export function listConversations() { return _request('GET', '/conversations'); }
export function getConversation(id) { return _request('GET', `/conversations/${id}`); }
export function deleteConversation(id) { return _request('DELETE', `/conversations/${id}`); }

/* Analysis */
export function analyseMessage(convId, text, speaker = 'A') {
  return _request('POST', `/conversations/${convId}/analyse`, { text, speaker });
}

export function batchAnalyse(messages, convId = null) {
  const body = { messages };
  if (convId) body.conversation_id = convId;
  return _request('POST', '/conversations/batch-analyse', body);
}

/* Export */
export async function exportConversation(convId, format = 'json') {
  try {
    const headers = {};
    if (_apiKey) headers['X-API-Key'] = _apiKey;
    if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
    const res = await fetch(`${_apiBase}/conversations/${convId}/export?format=${format}`, { headers });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return { data: null, error: json?.detail || `HTTP ${res.status}` };
    }
    const blob = await res.blob();
    return { data: blob, error: null };
  } catch (e) {
    return { data: null, error: e?.message || 'Export failed' };
  }
}

/* WebSocket */
export class WSClient {
  constructor(convId, { onAnalysis, onError, onConnected, onClose } = {}) {
    this._convId = convId;
    this._onAnalysis = onAnalysis || (() => {});
    this._onError = onError || (() => {});
    this._onConnected = onConnected || (() => {});
    this._onClose = onClose || (() => {});
    this._ws = null;
    this._connected = false;
    this._intentionalClose = false;
    this._reconnectAttempts = 0;
    this._reconnectTimer = null;
    this._maxReconnectAttempts = 5;
  }

  get connected() { return this._connected; }

  connect() {
    if (!this._convId) {
      this._onError({ code: 0, detail: 'Missing conversation ID.' });
      return;
    }

    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }

    const key = _apiKey ? `?api_key=${encodeURIComponent(_apiKey)}` : '';
    const authToken = _authToken ? `${key ? '&' : '?'}token=${encodeURIComponent(_authToken)}` : '';
    const url = `${wsBaseFromApiBase(_apiBase)}/ws/${this._convId}${key}${authToken}`;
    this._intentionalClose = false;

    try {
      this._ws = new WebSocket(url);
    } catch (e) {
      this._onError({ code: 0, detail: e?.message || 'WebSocket init failed.' });
      return;
    }

    this._ws.onmessage = (evt) => {
      let event;
      try {
        event = JSON.parse(evt.data);
      } catch {
        return;
      }

      if (event.event === 'connected') {
        this._connected = true;
        this._reconnectAttempts = 0;
        this._onConnected(event);
      } else if (event.event === 'analysis') {
        this._onAnalysis(event.data);
      } else if (event.event === 'error') {
        this._onError(event);
      }
    };

    this._ws.onerror = () => {
      this._onError({ code: 0, detail: 'WebSocket connection error.' });
    };

    this._ws.onclose = (evt) => {
      this._connected = false;
      if (!this._intentionalClose) {
        this._onClose(evt.code, evt.reason);
        this._scheduleReconnect();
      }
    };
  }

  _scheduleReconnect() {
    if (this._intentionalClose) return;
    if (this._reconnectAttempts >= this._maxReconnectAttempts) return;

    this._reconnectAttempts += 1;
    const waitMs = Math.min(1500 * this._reconnectAttempts, 7000);
    this._reconnectTimer = setTimeout(() => this.connect(), waitMs);
  }

  send(text, speaker = 'A') {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) {
      this._onError({ code: 0, detail: 'WebSocket not connected.' });
      return false;
    }
    this._ws.send(JSON.stringify({ text, speaker }));
    return true;
  }

  close() {
    this._intentionalClose = true;
    this._connected = false;

    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }

    if (this._ws) {
      this._ws.close(1000, 'Client disconnect');
      this._ws = null;
    }
  }
}
