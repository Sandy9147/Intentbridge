/**
 * sidebar.js — Sidebar Component
 * Handles: backend status polling, navigation, conversation CRUD, recent list.
 */
import * as API   from './api.js';
import * as State from './state.js';
import { toast, formatDateTime, esc, confirm, deriveRiskLevel } from './ui.js';

let _statusInterval = null;
let _recentInterval = null;

export function init() {
  _bindNav();
  _bindConvButtons();
  _startStatusPoll();
  _startRecentPoll();

  // Reflect active page on navigation changes
  State.on('activePage', page => _highlightNav(page));
  State.on('conversationId', id => _renderConvBox(id));
}

/* ── Navigation ───────────────────────────────────────────── */
function _bindNav() {
  document.querySelectorAll('.nav-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      const page = btn.dataset.page;
      State.set('activePage', page);
      _showPage(page);
    });
  });
  // Mobile toggle
  const toggle = document.getElementById('sidebar-toggle');
  const sidebar = document.getElementById('sidebar');
  if (toggle && sidebar) {
    toggle.addEventListener('click', () => sidebar.classList.toggle('open'));
    // Close on backdrop click (mobile)
    document.addEventListener('click', e => {
      if (window.innerWidth <= 768 &&
          !sidebar.contains(e.target) &&
          e.target !== toggle) {
        sidebar.classList.remove('open');
      }
    });
  }
}

export function _showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  const target = document.getElementById(`page-${page}`);
  if (target) target.classList.remove('hidden');
  _highlightNav(page);
  // Trigger page-specific render
  const ev = new CustomEvent('pageshow', { detail: { page } });
  document.dispatchEvent(ev);
}

function _highlightNav(page) {
  document.querySelectorAll('.nav-btn[data-page]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === page);
  });
}

/* ── Conversation box ─────────────────────────────────────── */
function _bindConvButtons() {
  document.getElementById('btn-new-conv')?.addEventListener('click', newConversation);
  document.getElementById('btn-clear-conv')?.addEventListener('click', clearConversation);
}

export async function newConversation() {
  const { data, error } = await API.createConversation();
  if (error) { toast(error, 'error'); return null; }
  State.clearConversation();
  State.setConversation(data.conversation_id, []);
  API.setApiKey(State.loadApiKey());
  _renderConvBox(data.conversation_id);
  await _loadRecent();
  State.set('activePage', 'chat');
  _showPage('chat');
  toast('New conversation started', 'success');
  return data.conversation_id;
}

async function clearConversation() {
  const id = State.get('conversationId');
  if (!id) return;
  const ok = await confirm('Clear conversation?', 'This removes messages from the view but keeps them stored. You can reload from History.');
  if (!ok) return;
  State.clearConversation();
  _renderConvBox(null);
  document.dispatchEvent(new CustomEvent('conversationCleared'));
}

function _renderConvBox(id) {
  const box     = document.getElementById('conv-id-box');
  const val     = document.getElementById('conv-id-value');
  const btnClear= document.getElementById('btn-clear-conv');
  if (!box || !val) return;
  if (id) {
    box.classList.remove('hidden');
    val.textContent = id;
    if (btnClear) btnClear.disabled = false;
  } else {
    box.classList.add('hidden');
    if (btnClear) btnClear.disabled = true;
  }
}

/* ── Backend status ───────────────────────────────────────── */
async function _pollStatus() {
  const dot    = document.getElementById('status-dot');
  const text   = document.getElementById('status-text');
  const uptime = document.getElementById('status-uptime');
  if (!dot) return;
  const backendUrl = API.getApiBase();

  const { data, error } = await API.checkHealth();

  if (error || !data) {
    dot.className   = 'status-dot offline';
    text.textContent= 'Offline';
    if (text) text.title = `Cannot reach ${backendUrl}`;
    if (uptime) uptime.textContent = '';
    State.set('backendOk', false);
    State.set('modelLoaded', false);
    return;
  }

  State.set('backendOk', true);
  State.set('modelLoaded', data.model_loaded);
  State.set('uptimeSeconds', data.uptime_seconds || 0);

  if (data.model_loaded) {
    dot.className    = 'status-dot online';
    text.textContent = 'Ready';
    if (text) text.title = `Connected to ${backendUrl}`;
  } else {
    dot.className    = 'status-dot loading';
    text.textContent = 'Loading model…';
    if (text) text.title = `Connected to ${backendUrl}`;
  }

  if (uptime) {
    const s = Math.round(data.uptime_seconds || 0);
    uptime.textContent = s < 3600 ? `${s}s` : `${Math.floor(s/3600)}h`;
  }
}

function _startStatusPoll() {
  _pollStatus();
  _statusInterval = setInterval(_pollStatus, 8000);
}

/* ── Recent conversations ─────────────────────────────────── */
async function _loadRecent() {
  const { data, error } = await API.listConversations();
  const list = document.getElementById('recent-list');
  if (!list) return;

  if (error || !data) {
    list.innerHTML = `<div class="text-muted" style="font-size:0.72rem;padding:0.25rem 0">Could not load</div>`;
    return;
  }

  const convs = (data.conversations || []).slice(0, 8);
  if (!convs.length) {
    list.innerHTML = `<div class="text-muted" style="font-size:0.72rem;padding:0.25rem 0">No conversations yet</div>`;
    return;
  }

  const activeId = State.get('conversationId');
  list.innerHTML = convs.map(c => {
    const shortId  = c.conversation_id.slice(0, 14) + '…';
    const count    = c.message_count || 0;
    const isActive = c.conversation_id === activeId;
    return `
      <button class="recent-item${isActive ? ' active-conv' : ''}"
              data-id="${esc(c.conversation_id)}"
              title="${esc(c.conversation_id)}">
        <span class="recent-item-id">${esc(shortId)}</span>
        <span class="recent-item-count">${count}msg</span>
      </button>`;
  }).join('');

  list.querySelectorAll('.recent-item').forEach(btn => {
    btn.addEventListener('click', () => loadConversation(btn.dataset.id));
  });
}

export async function loadConversation(id) {
  const { data, error } = await API.getConversation(id);
  if (error) { toast(`Could not load: ${error}`, 'error'); return; }

  State.clearConversation();
  // Rebuild messages — loaded from history won't have full result objects,
  // so we synthesise minimal ones from stored risk fields
  const msgs = (data.messages || []).map(m => ({
    text:    m.text,
    speaker: m.speaker,
    result: {
      conversation_id: id,
      message_id:      m.message_id,
      risk_level:      deriveRiskLevel(m.risk_score),
      risk_score:      m.risk_score  || 0,
      warning:         null,
      suggestions:     [],
      rephrase_suggestions: [],
      ambiguity:  { found_vague_words: [], found_temporal_vague: [], ambiguity_score: 0 },
      similarity: { similarity_score: 1, context_messages_used: 0, sufficient_context: false },
      timestamp:  m.timestamp,
    },
  }));

  State.setConversation(id, msgs);
  _renderConvBox(id);
  await _loadRecent();
  State.set('activePage', 'chat');
  _showPage('chat');
  document.dispatchEvent(new CustomEvent('conversationLoaded', { detail: { id, messages: msgs } }));
}

function _startRecentPoll() {
  _loadRecent();
  _recentInterval = setInterval(_loadRecent, 15000);
}

export { _loadRecent as refreshRecent };
