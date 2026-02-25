/**
 * batch.js — Batch Import & Analysis Page
 * Tabs: Paste, Upload JSON, Demo
 * Results rendered per-message with expandable detail.
 * Each tab's results section uses tab-prefixed IDs — no duplicate key bugs.
 */
import * as API   from './api.js';
import * as State from './state.js';
import { toast, esc, riskBadgeHTML, scoreBarHTML, speakerChipHTML,
         highlightVague, downloadBlob, setLoading, deriveRiskLevel } from './ui.js';
import { _showPage } from './sidebar.js';

const DEMOS = {
  'Project Deadline Confusion': [
    { text: "Can you send me the project files soon?",               speaker: "A" },
    { text: "Sure, I'll do it later.",                               speaker: "B" },
    { text: "When exactly? We need them before the release.",        speaker: "A" },
    { text: "Asap, probably by end of day.",                         speaker: "B" },
    { text: "That's too vague. The release is at 3 PM. Confirm by noon?", speaker: "A" },
    { text: "Sure, I'll confirm by 12:00 PM today.",                 speaker: "B" },
  ],
  'Support Ticket Escalation': [
    { text: "The system is broken. Can someone fix it?",             speaker: "A" },
    { text: "We're looking into it, should be resolved soon.",       speaker: "B" },
    { text: "What does 'soon' mean? Users are impacted right now.",  speaker: "A" },
    { text: "Within 2 hours — by 4:30 PM EST.",                     speaker: "B" },
    { text: "Thank you. Please update ticket #4821 accordingly.",    speaker: "A" },
  ],
  'Ambiguous Design Review': [
    { text: "The design looks good, maybe change the color.",        speaker: "A" },
    { text: "Which color? The background or the buttons?",           speaker: "B" },
    { text: "The buttons, sort of a better blue.",                   speaker: "A" },
    { text: "I'll update them to #2563eb from our design system.",   speaker: "B" },
    { text: "Perfect, looks exactly right.",                         speaker: "A" },
  ],
};

export function init() {
  _bindTabs();
  _bindPasteTab();
  _bindUploadTab();
  _bindDemoTab();

  document.addEventListener('pageshow', e => {
    if (e.detail.page === 'batch') _renderDemoPreview();
  });
}

/* ── Tabs ─────────────────────────────────────────────────── */
function _bindTabs() {
  document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
    });
  });
}

/* ── Paste tab ────────────────────────────────────────────── */
function _bindPasteTab() {
  document.getElementById('btn-paste-analyse')?.addEventListener('click', async () => {
    const raw  = document.getElementById('paste-input')?.value?.trim();
    if (!raw) { toast('Please paste some messages first', 'warning'); return; }
    const msgs = _parseText(raw);
    if (!msgs.length) { toast('Could not parse any messages', 'warning'); return; }
    await _runBatch(msgs, 'paste');
  });
}

function _parseText(raw) {
  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  const out   = [];
  let altIdx  = 0;
  for (const line of lines) {
    if (/^A:/i.test(line))      out.push({ text: line.slice(2).trim(), speaker: 'A' });
    else if (/^B:/i.test(line)) out.push({ text: line.slice(2).trim(), speaker: 'B' });
    else if (/^SYSTEM:/i.test(line)) out.push({ text: line.slice(7).trim(), speaker: 'system' });
    else {
      out.push({ text: line, speaker: altIdx % 2 === 0 ? 'A' : 'B' });
      altIdx++;
    }
  }
  return out.filter(m => m.text);
}

/* ── Upload tab ───────────────────────────────────────────── */
function _bindUploadTab() {
  const fileInput = document.getElementById('upload-file');
  const analyseBtn= document.getElementById('btn-upload-analyse');
  let _parsedMsgs = null;

  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    const preview = document.getElementById('upload-preview');
    const previewBody = document.getElementById('upload-preview-body');

    try {
      const text = await file.text();
      let raw = JSON.parse(text);
      if (raw && typeof raw === 'object' && 'messages' in raw) raw = raw.messages;
      if (!Array.isArray(raw)) throw new Error('JSON must be an array or {messages:[…]}');

      _parsedMsgs = raw
        .filter(m => m && typeof m.text === 'string')
        .map(m => ({ text: m.text.trim(), speaker: m.speaker || 'A' }))
        .filter(m => m.text);

      if (!_parsedMsgs.length) throw new Error('No valid messages found');

      if (preview) preview.classList.remove('hidden');
      if (previewBody) {
        previewBody.innerHTML = _parsedMsgs.slice(0, 5).map(m =>
          `<div style="padding:0.3rem 0;font-size:0.82rem;color:var(--text-secondary)">
            <span style="font-family:'DM Mono',monospace;color:var(--text-muted);font-size:0.7rem;margin-right:0.5rem">${esc(m.speaker)}:</span>${esc(m.text)}
          </div>`
        ).join('') + (_parsedMsgs.length > 5
          ? `<div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.35rem">…and ${_parsedMsgs.length - 5} more</div>`
          : '');
      }
      if (analyseBtn) analyseBtn.disabled = false;
      toast(`${_parsedMsgs.length} messages parsed`, 'success');
    } catch (e) {
      _parsedMsgs = null;
      if (analyseBtn) analyseBtn.disabled = true;
      toast(`Parse error: ${e.message}`, 'error');
    }
  });

  analyseBtn?.addEventListener('click', async () => {
    if (!_parsedMsgs?.length) { toast('Upload and parse a file first', 'warning'); return; }
    await _runBatch(_parsedMsgs, 'upload');
  });
}

/* ── Demo tab ─────────────────────────────────────────────── */
function _bindDemoTab() {
  const sel    = document.getElementById('demo-select');
  const runBtn = document.getElementById('btn-demo-run');

  if (sel) {
    sel.innerHTML = Object.keys(DEMOS).map(k =>
      `<option value="${esc(k)}">${esc(k)}</option>`
    ).join('');
    sel.addEventListener('change', _renderDemoPreview);
  }

  runBtn?.addEventListener('click', async () => {
    const demo = DEMOS[sel?.value];
    if (!demo) return;
    await _runBatch(demo, 'demo');
  });

  _renderDemoPreview();
}

function _renderDemoPreview() {
  const sel     = document.getElementById('demo-select');
  const preview = document.getElementById('demo-preview');
  if (!sel || !preview) return;
  const demo = DEMOS[sel.value];
  if (!demo) return;

  const colors = { A: 'var(--speaker-a)', B: 'var(--speaker-b)', system: 'var(--speaker-sys)' };
  preview.innerHTML = demo.map(m => `
    <div style="padding:0.4rem 0;font-size:0.85rem;line-height:1.4">
      <span style="font-family:'DM Mono',monospace;font-size:0.7rem;font-weight:600;color:${colors[m.speaker] || 'var(--text-muted)'};margin-right:0.5rem">${esc(m.speaker)}:</span>
      <span style="color:var(--text-secondary)">${esc(m.text)}</span>
    </div>`
  ).join('');
}

/* ── Core batch runner ────────────────────────────────────── */
async function _runBatch(messages, tab) {
  if (messages.length > 50) {
    toast('Batch limited to 50 messages — truncating', 'warning');
    messages = messages.slice(0, 50);
  }

  const btn = document.getElementById(`btn-${tab}-analyse`) || document.getElementById('btn-demo-run');
  if (btn) setLoading(btn, true, 'Analysing…');

  const { data, error } = await API.batchAnalyse(messages);

  if (btn) setLoading(btn, false);

  if (error) { toast(`Batch failed: ${error}`, 'error'); return; }

  State.set('batchResults',  data);
  State.set('batchMessages', messages);
  // Set active conversation so analytics/history reflect it
  if (data.conversation_id) State.set('conversationId', data.conversation_id);

  _renderResults(data, messages, tab);
  toast(`Analysed ${data.total_analysed} messages`, 'success');
}

/* ── Results rendering ────────────────────────────────────── */
function _renderResults(data, messages, tab) {
  // Results section is shared, shown in current tab's panel
  const panelId = `tab-${tab}`;
  const panel   = document.getElementById(panelId);
  if (!panel) return;

  // Remove old results in this panel
  panel.querySelector('.batch-results')?.remove();

  const results = data.results || [];
  const total   = data.total_analysed || 0;
  const high    = results.filter(r => deriveRiskLevel(r.risk_score) === 'high').length;
  const medium  = results.filter(r => deriveRiskLevel(r.risk_score) === 'medium').length;
  const low     = total - high - medium;
  const cid     = data.conversation_id || '';

  const section = document.createElement('div');
  section.className = 'batch-results';

  section.innerHTML = `
    <!-- Summary -->
    <div class="metrics-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:1.25rem">
      <div class="metric-card total">
        <div class="metric-value">${total}</div>
        <div class="metric-label">Analysed</div>
      </div>
      <div class="metric-card high">
        <div class="metric-value" style="color:var(--risk-high)">${high}</div>
        <div class="metric-label">High Risk</div>
      </div>
      <div class="metric-card medium">
        <div class="metric-value" style="color:var(--risk-medium)">${medium}</div>
        <div class="metric-label">Medium</div>
      </div>
      <div class="metric-card low">
        <div class="metric-value" style="color:var(--risk-low)">${low}</div>
        <div class="metric-label">Clear</div>
      </div>
    </div>

    <!-- Actions — unique IDs per tab to avoid duplicates -->
    <div class="flex gap-2" style="margin-bottom:1.25rem;flex-wrap:wrap">
      <button class="btn btn-primary"   id="batch-open-chat-${tab}">Open in Chat</button>
      <button class="btn btn-secondary" id="batch-dl-json-${tab}">Download JSON</button>
      <button class="btn btn-secondary" id="batch-dl-csv-${tab}">Download CSV</button>
      <button class="btn btn-ghost"     id="batch-clear-${tab}">Clear Results</button>
    </div>

    <!-- Per-message list -->
    <div id="batch-msg-list-${tab}"></div>
  `;

  // Build per-message items
  const listEl = section.querySelector(`#batch-msg-list-${tab}`);
  results.forEach((res, i) => {
    const msgIn  = messages[i] || {};
    const item   = _buildResultItem(res, msgIn, i);
    listEl.appendChild(item);
  });

  panel.appendChild(section);

  // Bind action buttons
  section.querySelector(`#batch-open-chat-${tab}`)?.addEventListener('click', () => {
    _openInChat(data, messages);
  });

  section.querySelector(`#batch-dl-json-${tab}`)?.addEventListener('click', async () => {
    const btn = section.querySelector(`#batch-dl-json-${tab}`);
    setLoading(btn, true, '…');
    const { data: blob, error } = await API.exportConversation(cid, 'json');
    setLoading(btn, false);
    if (error) { toast(error, 'error'); return; }
    downloadBlob(blob, `batch_${cid.slice(0, 8)}.json`);
    toast('JSON downloaded', 'success');
  });

  section.querySelector(`#batch-dl-csv-${tab}`)?.addEventListener('click', async () => {
    const btn = section.querySelector(`#batch-dl-csv-${tab}`);
    setLoading(btn, true, '…');
    const { data: blob, error } = await API.exportConversation(cid, 'csv');
    setLoading(btn, false);
    if (error) { toast(error, 'error'); return; }
    downloadBlob(blob, `batch_${cid.slice(0, 8)}.csv`);
    toast('CSV downloaded', 'success');
  });

  section.querySelector(`#batch-clear-${tab}`)?.addEventListener('click', () => {
    section.remove();
    State.set('batchResults',  null);
    State.set('batchMessages', []);
  });
}

function _buildResultItem(res, msgIn, i) {
  const risk    = deriveRiskLevel(res.risk_score);
  const text    = msgIn.text      || '';
  const speaker = msgIn.speaker   || 'A';
  const amb     = res.ambiguity   || {};
  const sim     = res.similarity  || {};
  const rephrases = res.rephrase_suggestions || [];

  const vagueWords = amb.found_vague_words    || [];
  const temporal   = amb.found_temporal_vague || [];
  const ambScore   = amb.ambiguity_score      || 0;
  const simScore   = sim.similarity_score || 0;

  const el = document.createElement('div');
  el.className = `batch-result-item risk-${risk}`;
  el.style.borderLeft = `3px solid var(--risk-${risk})`;

  const preview = text.length > 60 ? text.slice(0, 59) + '…' : text;

  el.innerHTML = `
    <div class="batch-result-head">
      <span class="batch-result-num">#${i + 1}</span>
      ${speakerChipHTML(speaker)}
      <span class="batch-result-text">${esc(preview)}</span>
      ${riskBadgeHTML(risk)}
    </div>
    <div class="batch-result-body">
      <div style="margin-bottom:0.65rem;font-size:0.88rem;color:var(--text-primary);line-height:1.5">
        ${highlightVague(text, vagueWords, temporal)}
      </div>
      ${res.warning ? `<div class="msg-warning ${risk}">${esc(res.warning)}</div>` : ''}
      ${(res.suggestions || []).length
        ? `<div class="suggestion-pills">${res.suggestions.slice(0,3).map(s =>
            `<span class="suggestion-pill">${esc(s.slice(0,80))}</span>`).join('')}</div>`
        : ''}
      ${rephrases.length && risk !== 'low'
        ? `<div class="rephrase-section">
            <div class="rephrase-label">Rephrase Suggestions</div>
            ${rephrases.slice(0,2).map(r => {
              const alts = (r.alternatives||[]).slice(0,2).map(a=>`<em>${esc(a)}</em>`).join(' / ');
              return `<div class="rephrase-card">
                <span class="rephrase-original">"${esc(r.original_phrase)}"</span>
                <div class="rephrase-example">${esc(r.example_rewrite||'')}</div>
                <div class="rephrase-alts">Options: ${alts}</div>
              </div>`;
            }).join('')}
           </div>`
        : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.75rem;margin-top:0.75rem">
        ${scoreBarHTML(res.risk_score || 0, `--risk-${risk}`, 'Risk')}
        ${scoreBarHTML(ambScore, '--risk-medium', 'Ambiguity')}
        ${scoreBarHTML(simScore, '--risk-low', 'Similarity')}
      </div>
      ${vagueWords.length
        ? `<div class="vague-tags" style="margin-top:0.5rem;padding:0">
            ${vagueWords.slice(0,8).map(w =>
              `<span class="vague-tag ${temporal.includes(w)?'temporal':'general'}">${esc(w)}</span>`
            ).join('')}
           </div>`
        : ''}
    </div>`;

  // Toggle expand
  el.querySelector('.batch-result-head').addEventListener('click', () => {
    const body = el.querySelector('.batch-result-body');
    body.classList.toggle('open');
    // Auto-open high/medium on first render
  });

  // Auto-expand high/medium risk
  if (risk === 'high' || risk === 'medium') {
    el.querySelector('.batch-result-body').classList.add('open');
  }

  return el;
}

function _openInChat(data, messages) {
  const results = data.results || [];
  const msgs = messages.map((m, i) => ({
    text:    m.text,
    speaker: m.speaker || 'A',
    result:  results[i] || null,
  })).filter(m => m.result);

  State.setConversation(data.conversation_id, msgs);
  State.set('activePage', 'chat');
  _showPage('chat');
  document.dispatchEvent(new CustomEvent('conversationLoaded', {
    detail: { id: data.conversation_id, messages: msgs },
  }));
}
