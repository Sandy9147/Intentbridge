/**
 * history.js — History Page
 * List all conversations, search/filter, expand inline,
 * export JSON or CSV, load into chat.
 */
import * as API   from './api.js';
import * as State from './state.js';
import { toast, formatDateTime, esc, downloadBlob, setLoading, riskBadgeHTML, deriveRiskLevel } from './ui.js';
import { loadConversation } from './sidebar.js';

export function init() {
  document.addEventListener('pageshow', e => {
    if (e.detail.page === 'history') render();
  });
  document.getElementById('history-search')?.addEventListener('input', () => _filterRows());
}

export async function render() {
  const container = document.getElementById('history-list');
  const countEl   = document.getElementById('history-count');
  if (!container) return;

  container.innerHTML = `
    <div class="empty-state">
      <div class="spinner" style="width:24px;height:24px;margin:0 auto"></div>
    </div>`;

  const { data, error } = await API.listConversations();

  if (error) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">⚠</div>
        <div class="empty-state-title">Could not load history</div>
        <div class="empty-state-sub">${esc(error)}</div>
      </div>`;
    return;
  }

  const convs = data?.conversations || [];
  if (countEl) countEl.textContent = `${data.total || convs.length} conversation${convs.length !== 1 ? 's' : ''}`;

  if (!convs.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📭</div>
        <div class="empty-state-title">No conversations yet</div>
        <div class="empty-state-sub">Go to Chat and start your first conversation</div>
      </div>`;
    return;
  }

  container.innerHTML = convs.map(c => _buildRow(c)).join('');
  _bindRows(container);
}

function _buildRow(c) {
  const shortId  = c.conversation_id.slice(0, 22) + '…';
  const msgCount = c.message_count || 0;
  const created  = formatDateTime(c.created_at);
  const updated  = c.last_updated ? formatDateTime(c.last_updated) : created;

  return `
    <div class="history-row" data-id="${esc(c.conversation_id)}">
      <div class="history-row-head">
        <span class="history-row-id" title="${esc(c.conversation_id)}">${esc(shortId)}</span>
        <span class="history-row-meta">${msgCount} msg${msgCount !== 1 ? 's' : ''}</span>
        <span class="history-row-meta" style="display:none;min-width:140px" data-role="created">${esc(created)}</span>
        <div class="history-row-actions">
          <button class="btn btn-sm btn-primary"   data-action="open"  title="Expand messages">Open</button>
          <button class="btn btn-sm btn-secondary" data-action="load"  title="Load into Chat">Chat</button>
          <button class="btn btn-sm btn-secondary" data-action="json"  title="Export JSON">JSON</button>
          <button class="btn btn-sm btn-secondary" data-action="csv"   title="Export CSV">CSV</button>
          <button class="btn btn-sm btn-danger"    data-action="delete" title="Delete">Del</button>
        </div>
      </div>
      <div class="history-detail" data-detail="${esc(c.conversation_id)}">
        <div class="empty-state" style="padding:1.5rem">
          <div class="spinner" style="width:18px;height:18px;margin:0 auto"></div>
        </div>
      </div>
    </div>`;
}

function _bindRows(container) {
  container.querySelectorAll('.history-row').forEach(row => {
    const id = row.dataset.id;
    row.querySelector('[data-action="open"]')?.addEventListener('click',   e => { e.stopPropagation(); _toggleDetail(row, id); });
    row.querySelector('[data-action="load"]')?.addEventListener('click',   e => { e.stopPropagation(); loadConversation(id); });
    row.querySelector('[data-action="json"]')?.addEventListener('click',   e => { e.stopPropagation(); _exportRow(id, 'json', e.target); });
    row.querySelector('[data-action="csv"]')?.addEventListener('click',    e => { e.stopPropagation(); _exportRow(id, 'csv', e.target); });
    row.querySelector('[data-action="delete"]')?.addEventListener('click', e => { e.stopPropagation(); _deleteRow(row, id); });
  });
}

async function _toggleDetail(row, id) {
  const detail = row.querySelector('[data-detail]');
  if (!detail) return;
  const isOpen = detail.classList.contains('open');

  // Close all others first
  document.querySelectorAll('.history-detail.open').forEach(d => d.classList.remove('open'));
  document.querySelectorAll('[data-action="open"]').forEach(b => b.textContent = 'Open');

  if (isOpen) return; // toggle off

  detail.classList.add('open');
  row.querySelector('[data-action="open"]').textContent = 'Close';

  // Fetch messages if not already loaded
  if (detail.dataset.loaded) return;

  const { data, error } = await API.getConversation(id);

  if (error) {
    detail.innerHTML = `<div style="color:var(--risk-high);font-size:0.8rem;padding:0.5rem">${esc(error)}</div>`;
    return;
  }

  const msgs = data.messages || [];
  if (!msgs.length) {
    detail.innerHTML = `<div style="color:var(--text-muted);font-size:0.8rem;padding:0.5rem">No messages</div>`;
    return;
  }

  detail.innerHTML = msgs.map(m => {
    const risk   = deriveRiskLevel(m.risk_score);
    const score  = m.risk_score != null ? `${Math.round(m.risk_score * 100)}%` : '—';
    const spName = { A: 'You', B: 'Alex', system: 'System' }[m.speaker] || m.speaker;
    return `
      <div class="history-msg-item risk-${risk}">
        <span class="history-msg-speaker">${esc(spName)}</span>
        <span class="history-msg-text">${esc(m.text)}</span>
        <span class="history-msg-risk">${riskBadgeHTML(risk)}&nbsp;${score}</span>
      </div>`;
  }).join('');

  detail.dataset.loaded = '1';
}

async function _exportRow(id, fmt, btn) {
  setLoading(btn, true, '…');
  const { data: blob, error } = await API.exportConversation(id, fmt);
  setLoading(btn, false);
  if (error) { toast(error, 'error'); return; }
  downloadBlob(blob, `conv_${id.slice(0, 8)}.${fmt}`);
  toast(`${fmt.toUpperCase()} downloaded`, 'success');
}

async function _deleteRow(row, id) {
  const { confirm: doConfirm } = await import('./ui.js');
  const ok = await doConfirm('Delete conversation?', `This permanently removes conversation ${id.slice(0, 12)}… and all its messages.`);
  if (!ok) return;

  const { error } = await API.deleteConversation(id);
  if (error) { toast(error, 'error'); return; }

  // If it was the active conversation, clear state
  if (State.get('conversationId') === id) State.clearConversation();

  row.style.opacity = '0';
  row.style.transition = 'opacity 0.25s';
  setTimeout(() => { row.remove(); _updateCount(); }, 250);
  toast('Conversation deleted', 'success');
}

function _updateCount() {
  const rows   = document.querySelectorAll('#history-list .history-row');
  const countEl= document.getElementById('history-count');
  if (countEl) countEl.textContent = `${rows.length} conversation${rows.length !== 1 ? 's' : ''}`;
}

function _filterRows() {
  const q = (document.getElementById('history-search')?.value || '').toLowerCase();
  document.querySelectorAll('#history-list .history-row').forEach(row => {
    const id = (row.dataset.id || '').toLowerCase();
    row.style.display = !q || id.includes(q) ? '' : 'none';
  });
}
