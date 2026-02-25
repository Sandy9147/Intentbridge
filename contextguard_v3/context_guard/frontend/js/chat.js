/**
 * chat.js â€” Chat Page
 * Handles message input, REST analysis, WebSocket mode, live stats.
 */
import * as API   from './api.js';
import * as State from './state.js';
import { toast, buildMessageCard, buildPostAnalysis, deriveRiskLevel, formatTime, setLoading } from './ui.js';
import { newConversation } from './sidebar.js';

let _pendingText    = '';
let _pendingSpeak   = 'A';

export function init() {
  _bindInputArea();
  _bindWelcomeBtn();
  _bindDynamicUiActions();

  // Re-render on state changes
  State.on('messages',        () => _renderMessages());
  State.on('conversationId',  id => _onConvChange(id));
  State.on('wsConnected',     v  => _updateWsBtn(v));

  // Events from sidebar
  document.addEventListener('conversationCleared', () => _onConvChange(null));
  document.addEventListener('conversationLoaded',  e  => _onConvChange(e.detail.id));
  document.addEventListener('pageshow', e => {
    if (e.detail.page === 'chat') _render();
  });

  _render();
}

/* â”€â”€ Welcome screen â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function _bindWelcomeBtn() {
  document.getElementById('btn-start-conv')?.addEventListener('click', async () => {
    const id = await newConversation();
    if (id) _render();
  });
}

/* â”€â”€ Main render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function _render() {
  const id = State.get('conversationId');
  const welcome = document.getElementById('chat-welcome');
  const active  = document.getElementById('chat-active');
  if (!welcome || !active) return;

  if (!id) {
    welcome.classList.remove('hidden');
    active.classList.add('hidden');
  } else {
    welcome.classList.add('hidden');
    active.classList.remove('hidden');
    _renderStats();
    _renderMessages();
  }
}

function _onConvChange(id) {
  // Disconnect any open WS when conversation changes
  const ws = State.get('wsClient');
  if (ws) { ws.close(); State.set('wsClient', null); State.set('wsConnected', false); }
  _render();
}

/* â”€â”€ Stats strip â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function _renderStats() {
  const msgs   = State.get('messages');
  const total  = msgs.length;
  const high   = msgs.filter(m => deriveRiskLevel(m.result?.risk_score) === 'high').length;
  const medium = msgs.filter(m => deriveRiskLevel(m.result?.risk_score) === 'medium').length;
  const low    = total - high - medium;
  const avgAmb = total
    ? msgs.reduce((s, m) => s + (m.result?.ambiguity?.ambiguity_score || 0), 0) / total
    : 0;
  const avgRisk = total
    ? msgs.reduce((s, m) => s + (m.result?.risk_score || 0), 0) / total
    : 0;
  const ambiguousPhrases = msgs.reduce((s, m) => s + ((m.result?.ambiguity?.found_vague_words || []).length), 0);
  const clarificationsNeeded = high + medium;
  const clarityScore = Math.max(0, Math.round((1 - avgRisk) * 100));

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('stat-total',  total);
  set('stat-high',   high);
  set('stat-medium', medium);
  set('stat-low',    low);
  set('stat-amb',    `${Math.round(avgAmb * 100)}%`);
  set('summary-ambiguous', `${ambiguousPhrases} ambiguous phrases detected`);
  set('summary-clarifications', `${clarificationsNeeded} clarification${clarificationsNeeded === 1 ? '' : 's'} needed`);
  set('summary-clarity', `Overall clarity score: ${clarityScore}%`);
}

/* â”€â”€ Message list â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function _renderMessages() {
  const container = document.getElementById('chat-messages');
  if (!container) return;

  const msgs = State.get('messages');
  const linkHints = _computeLinkHints(msgs);
  _renderStats();
  _renderLatestAnalysis(msgs);

  if (!msgs.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding:3rem 0">
        <div class="empty-state-icon">Chat</div>
        <div class="empty-state-title">No messages yet</div>
        <div class="empty-state-sub">Type a message below to start analysis</div>
      </div>`;
    return;
  }

  container.innerHTML = msgs.map((entry, index) => buildMessageCard(entry, {
    index,
    linkTarget: linkHints[index]?.targetIndex ?? null,
  })).join('');

  for (const hint of linkHints) {
    if (!hint) continue;
    const targetEl = container.querySelector(`[data-msg-index="${hint.targetIndex}"]`);
    targetEl?.classList.add('msg-card-link-target');
  }

  const lastEntry = msgs[msgs.length - 1];
  const lastRisk = deriveRiskLevel(lastEntry?.result?.risk_score);
  if (lastRisk === 'high' || lastRisk === 'medium') {
    const lastCard = container.querySelector(`[data-msg-index="${msgs.length - 1}"]`);
    if (lastCard) {
      lastCard.classList.add('msg-risk-pop');
      setTimeout(() => lastCard.classList.remove('msg-risk-pop'), 650);
    }
  }

  _ensurePostAnalysisCollapsed();
  // Scroll to bottom smoothly
  requestAnimationFrame(() => {
    container.scrollTop = container.scrollHeight;
  });
}

function _computeLinkHints(msgs) {
  return msgs.map((entry, index) => {
    if (index === 0) return null;
    const sim = entry?.result?.similarity;
    const score = Number(sim?.similarity_score || 0);
    const sufficient = !!sim?.sufficient_context;
    if (sufficient && score < 0.35) {
      return { targetIndex: index - 1 };
    }
    return null;
  });
}

/* â”€â”€ Input area â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function _bindInputArea() {
  const input    = document.getElementById('chat-input');
  const sendBtn  = document.getElementById('btn-send');
  const wsBtn    = document.getElementById('btn-ws-toggle');
  const expBtn   = document.getElementById('btn-export');
  const speakerSel = document.getElementById('speaker-select');

  if (!input || !sendBtn) return;
  _autoResizeComposer(input);

  // Enter sends; Shift+Enter inserts newline.
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendBtn.click();
    }
  });
  input.addEventListener('input', () => _autoResizeComposer(input));

  sendBtn.addEventListener('click', async () => {
    let text      = input.value.trim();
    const speaker = speakerSel?.value || 'A';
    const id      = State.get('conversationId');

    if (!text)   { toast('Please enter a message', 'warning'); return; }
    if (!id)     { toast('No active conversation', 'warning'); return; }

    if (_isLiveCoachingOn()) {
      const coaching = _buildLiveCoachingSuggestion(text);
      if (coaching && coaching.suggested !== text) {
        input.value = coaching.suggested;
        _autoResizeComposer(input);
        toast(`Live Clarity Mode: Risk ${coaching.risk}% detected. Draft improved before sending.`, 'warning', 5200);
        return;
      }
    }

    // WS mode
    const ws = State.get('wsClient');
    if (ws && ws.connected) {
      _pendingText  = text;
      _pendingSpeak = speaker;
      const sent = ws.send(text, speaker);
      if (sent) {
        input.value = '';
        _autoResizeComposer(input);
        setLoading(sendBtn, true, 'Analysing...');
      }
      return;
    }

    // REST mode
    setLoading(sendBtn, true, 'Analysing...');
    input.disabled     = true;
    if (speakerSel) speakerSel.disabled = true;

    const { data, error } = await API.analyseMessage(id, text, speaker);

    setLoading(sendBtn, false);
    input.disabled     = false;
    if (speakerSel) speakerSel.disabled = false;

    if (error) { toast(error, 'error'); return; }

    State.addMessage(text, speaker, data);
    input.value = '';
    _autoResizeComposer(input);
    input.focus();
  });

  wsBtn?.addEventListener('click', () => _toggleWs());
  expBtn?.addEventListener('click', () => _exportConversation());
}

function _renderLatestAnalysis(msgs) {
  const panel = document.getElementById('post-analysis-panel');
  const body  = document.getElementById('post-analysis-body');
  const time  = document.getElementById('post-analysis-time');
  if (!panel || !body || !time) return;

  const latest = msgs[msgs.length - 1];
  if (!latest?.result) {
    panel.classList.add('hidden');
    body.innerHTML = '';
    time.textContent = '';
    return;
  }

  body.innerHTML = buildPostAnalysis(latest);
  time.textContent = formatTime(latest.result.timestamp || '');
  panel.classList.remove('hidden');
  _ensurePostAnalysisCollapsed();
}

function _ensurePostAnalysisCollapsed() {
  const details = document.getElementById('post-analysis-details');
  const toggle = document.querySelector('.analysis-toggle-btn[data-target-id="post-analysis-details"]');
  if (details) details.classList.add('hidden');
  if (toggle) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'View Analysis Details ▼';
  }
}

function _autoResizeComposer(input) {
  if (!input) return;
  input.style.height = 'auto';
  const nextHeight = Math.min(input.scrollHeight, 128);
  input.style.height = `${Math.max(nextHeight, 40)}px`;
}

function _bindDynamicUiActions() {
  if (document.body.dataset.dynamicUiBound === '1') return;
  document.body.dataset.dynamicUiBound = '1';

  document.addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('.analysis-toggle-btn');
    if (toggleBtn) {
      const targetId = toggleBtn.getAttribute('data-target-id');
      if (!targetId) return;
      const target = document.getElementById(targetId);
      if (!target) return;
      const isOpen = !target.classList.contains('hidden');
      target.classList.toggle('hidden', isOpen);
      toggleBtn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
      toggleBtn.textContent = isOpen ? 'View Analysis Details ▼' : 'Hide Analysis Details ▲';
      return;
    }

    const copyBtn = e.target.closest('.rewrite-copy-btn');
    if (copyBtn) {
      const text = copyBtn.getAttribute('data-copy-text') || '';
      try {
        await navigator.clipboard.writeText(text);
        toast('Suggested rewrite copied', 'success');
      } catch {
        toast('Copy failed', 'error');
      }
      return;
    }

    const replaceBtn = e.target.closest('.rewrite-replace-btn');
    if (replaceBtn) {
      const text = replaceBtn.getAttribute('data-replace-text') || '';
      const input = document.getElementById('chat-input');
      if (!input) return;
      input.value = text;
      _autoResizeComposer(input);
      input.focus();
      toast('Suggested message inserted into composer', 'success');
      return;
    }

    const jumpBtn = e.target.closest('.link-jump-btn');
    if (jumpBtn) {
      const targetIndex = jumpBtn.getAttribute('data-target-index');
      const target = document.querySelector(`.msg-card[data-msg-index="${targetIndex}"]`);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('msg-card-link-flash');
      setTimeout(() => target.classList.remove('msg-card-link-flash'), 1200);
      return;
    }

    const scenarioBtn = e.target.closest('.scenario-chip');
    if (scenarioBtn) {
      const template = (scenarioBtn.getAttribute('data-template') || '').trim();
      if (!template) return;

      let id = State.get('conversationId');
      if (!id) {
        id = await newConversation();
        if (!id) return;
      }

      const input = document.getElementById('chat-input');
      if (!input) return;
      input.value = template;
      _autoResizeComposer(input);
      input.focus();
      toast('Scenario loaded. Edit and send when ready.', 'info');
    }
  });
}

function _isLiveCoachingOn() {
  const toggle = document.getElementById('live-coaching-toggle');
  return !!toggle?.checked;
}

function _buildLiveCoachingSuggestion(text) {
  const source = String(text || '').trim();
  if (!source) return null;
  const replacements = [
    { re: /\blater\b/ig, to: 'tomorrow at 3 PM' },
    { re: /\bsoon\b/ig, to: 'today by 4 PM' },
    { re: /\basap\b/ig, to: 'today by end of day (5 PM)' },
    { re: /\bmaybe\b/ig, to: 'I confirm' },
    { re: /\bsometime\b/ig, to: 'on Friday at 2 PM' },
  ];
  let suggested = source;
  let hits = 0;
  for (const item of replacements) {
    item.re.lastIndex = 0;
    if (item.re.test(suggested)) {
      hits += 1;
      suggested = suggested.replace(item.re, item.to);
    }
  }
  if (!hits) return null;
  const risk = Math.min(95, 35 + hits * 20);
  return { suggested, risk };
}
/* -- WebSocket mode â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function _toggleWs() {
  const ws = State.get('wsClient');
  if (ws && ws.connected) {
    ws.close();
    State.set('wsClient', null);
    State.set('wsConnected', false);
    toast('Live connection closed', 'info');
    return;
  }

  const id = State.get('conversationId');
  if (!id) { toast('Start a conversation first', 'warning'); return; }

  const client = new API.WSClient(id, {
    onConnected: () => {
      State.set('wsConnected', true);
      toast('Live connection active', 'success');
    },
    onAnalysis: (result) => {
      // Re-enable send button now that response arrived
      const sendBtn = document.getElementById('btn-send');
      if (sendBtn) setLoading(sendBtn, false);
      State.addMessage(_pendingText, _pendingSpeak, result);
      _pendingText = '';
      _pendingSpeak = 'A';
    },
    onError: (ev) => {
      const sendBtn = document.getElementById('btn-send');
      if (sendBtn) setLoading(sendBtn, false);
      // 4004 = conversation not found (server closed after error event)
      if (ev.code === 4004) {
        toast(`Conversation not found on server. It may have expired.`, 'error');
        State.set('wsClient', null);
        State.set('wsConnected', false);
      } else {
        toast(`WS error ${ev.code || ''}: ${ev.detail}`, 'error');
      }
    },
    onClose: (code, reason) => {
      const sendBtn = document.getElementById('btn-send');
      if (sendBtn) setLoading(sendBtn, false);
      State.set('wsConnected', false);
      State.set('wsClient', null);
      if (code !== 1000) toast(`Live connection closed (${code})`, 'warning');
    },
  });

  client.connect();
  State.set('wsClient', client);
}

function _updateWsBtn(connected) {
  const btn = document.getElementById('btn-ws-toggle');
  const dot = document.getElementById('ws-dot');
  const lbl = document.getElementById('ws-label');
  if (!btn) return;

  if (connected) {
    btn.className = 'btn btn-ws-active';
    if (dot) dot.classList.add('connected');
    if (lbl) lbl.textContent = 'Disconnect Live';
  } else {
    btn.className = 'btn btn-secondary';
    if (dot) dot.classList.remove('connected');
    if (lbl) lbl.textContent = 'Connect Live';
  }
}

/* â”€â”€ Export â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
async function _exportConversation() {
  const id = State.get('conversationId');
  if (!id) { toast('No active conversation', 'warning'); return; }

  const btn = document.getElementById('btn-export');
  setLoading(btn, true, 'Exporting...');

  const { data: blob, error } = await API.exportConversation(id, 'json');
  setLoading(btn, false);

  if (error) { toast(error, 'error'); return; }

  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href = url; a.download = `conversation_${id.slice(0, 8)}.json`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  toast('Export downloaded', 'success');
}




