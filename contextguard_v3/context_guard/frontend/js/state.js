/**
 * state.js — Application State
 * Single source of truth for all runtime data.
 * Uses a simple pub/sub pattern for reactive updates.
 */

const _state = {
  // Active conversation
  conversationId: null,
  messages: [],          // [{text, speaker, result}]

  // WebSocket
  wsClient: null,
  wsConnected: false,

  // Backend health
  backendOk: null,       // null=unknown, true=ok, false=offline
  modelLoaded: false,
  uptimeSeconds: 0,

  // UI
  activePage: 'chat',
  batchResults: null,
  batchMessages: [],
  historyExpandedId: null,

  // Config
  apiKey: '',
  backendUrl: '',
  authToken: '',
  authUser: null,
};

const _listeners = {};

export function get(key) { return _state[key]; }

export function set(key, value) {
  const old = _state[key];
  _state[key] = value;
  if (old !== value && _listeners[key]) {
    _listeners[key].forEach(fn => fn(value, old));
  }
}

export function getAll() { return { ..._state }; }

export function on(key, fn) {
  if (!_listeners[key]) _listeners[key] = [];
  _listeners[key].push(fn);
  return () => {
    _listeners[key] = _listeners[key].filter(f => f !== fn);
  };
}

export function addMessage(text, speaker, result) {
  const msgs = [..._state.messages, { text, speaker, result }];
  set('messages', msgs);
}

export function clearConversation() {
  const ws = _state.wsClient;
  if (ws) ws.close();
  _state.wsClient    = null;
  _state.wsConnected = false;
  set('conversationId', null);
  set('messages', []);
  set('wsClient', null);
  set('wsConnected', false);
}

export function setConversation(id, messages = []) {
  _state.conversationId = id;
  _state.messages = messages;
  // Notify both at once
  if (_listeners['conversationId']) _listeners['conversationId'].forEach(fn => fn(id));
  if (_listeners['messages'])       _listeners['messages'].forEach(fn => fn(messages));
}

// Persist apiKey to localStorage
export function saveApiKey(key) {
  _state.apiKey = key;
  try { localStorage.setItem('cg_api_key', key); } catch {}
}

export function loadApiKey() {
  try { return localStorage.getItem('cg_api_key') || ''; } catch { return ''; }
}

export function saveBackendUrl(url) {
  _state.backendUrl = url;
  try { localStorage.setItem('cg_backend_url', url); } catch {}
}

export function loadBackendUrl() {
  try { return localStorage.getItem('cg_backend_url') || ''; } catch { return ''; }
}

export function saveAuthToken(token) {
  _state.authToken = token || '';
  try { localStorage.setItem('cg_auth_token', token || ''); } catch {}
}

export function loadAuthToken() {
  try { return localStorage.getItem('cg_auth_token') || ''; } catch { return ''; }
}

export function clearAuthToken() {
  _state.authToken = '';
  _state.authUser = null;
  try { localStorage.removeItem('cg_auth_token'); } catch {}
  try { localStorage.removeItem('cg_auth_user'); } catch {}
}

export function saveAuthUser(user) {
  _state.authUser = user || null;
  try {
    if (user) localStorage.setItem('cg_auth_user', JSON.stringify(user));
    else localStorage.removeItem('cg_auth_user');
  } catch {}
}

export function loadAuthUser() {
  try {
    const raw = localStorage.getItem('cg_auth_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
