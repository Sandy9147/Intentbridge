/**
 * ui.js - UI Utilities
 * Toasts, formatters, DOM helpers, component builders.
 */

/* Toast notifications */
let _toastContainer = null;

function _getToastContainer() {
  if (!_toastContainer) {
    _toastContainer = document.createElement('div');
    _toastContainer.className = 'toast-container';
    _toastContainer.setAttribute('role', 'status');
    _toastContainer.setAttribute('aria-live', 'polite');
    document.body.appendChild(_toastContainer);
  }
  return _toastContainer;
}

const TOAST_ICONS = { success: 'OK', error: 'X', warning: '!', info: 'i' };

export function toast(message, type = 'info', duration = 4000) {
  const container = _getToastContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <span class="toast-icon">${TOAST_ICONS[type] || 'i'}</span>
    <span class="toast-msg">${esc(message)}</span>
    <button class="toast-close" aria-label="Close">x</button>
  `;
  el.querySelector('.toast-close').onclick = () => removeToast(el);
  container.appendChild(el);
  if (duration > 0) setTimeout(() => removeToast(el), duration);
  return el;
}

function removeToast(el) {
  el.style.opacity = '0';
  el.style.transform = 'translateX(20px)';
  el.style.transition = 'opacity 0.2s, transform 0.2s';
  setTimeout(() => el.remove(), 200);
}

/* Formatters */
export function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function attrEsc(str) {
  return esc(str).replace(/"/g, '&quot;');
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

export function formatTime(isoStr) {
  if (!isoStr) return '';
  try {
    return new Date(isoStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return isoStr;
  }
}

export function formatDateTime(isoStr) {
  if (!isoStr) return '';
  try {
    return new Date(isoStr).toLocaleString([], {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  } catch {
    return isoStr;
  }
}

export function pct(val) { return `${Math.round((val || 0) * 100)}%`; }
export function truncate(str, n = 60) { return str.length <= n ? str : str.slice(0, n - 1) + '...'; }

/* Risk helpers */
export function deriveRiskLevel(riskScore) {
  const risk = clamp01(riskScore) * 100;
  if (risk >= 70) return 'high';
  if (risk >= 40) return 'medium';
  return 'low';
}

export function computeConfidence(result) {
  const ambiguity = clamp01(result?.ambiguity?.ambiguity_score);
  const similarity = clamp01(result?.similarity?.similarity_score);
  const hasContext = !!result?.similarity?.sufficient_context;
  const clarity = 1 - ambiguity;
  const base = hasContext
    ? (0.62 * similarity + 0.38 * clarity)
    : (0.52 * clarity + 0.48);
  return clamp01(base);
}

export function riskBadgeHTML(level) {
  const icons = { low: 'OK', medium: '!', high: '!!' };
  const icon = icons[level] || '*';
  return `<span class="badge badge-${level}">${icon} ${level.toUpperCase()}</span>`;
}

export function scoreBarHTML(score, colorVar, label) {
  const similarityPercent = clamp01(score) * 100;
  const pctVal = Math.round(similarityPercent);
  return `
    <div class="score-bar-wrap">
      <div class="score-bar-label">
        <span>${esc(label)}</span>
        <span>${pctVal}%</span>
      </div>
      <div class="score-bar-track">
        <div class="score-bar-fill" style="width:${similarityPercent}%;background:var(${colorVar})"></div>
      </div>
    </div>`;
}

export function speakerChipHTML(speaker) {
  const cls = { A: 'a', B: 'b', system: 'sys' }[speaker] || 'sys';
  const name = { A: 'You', B: 'Alex', system: 'System' }[speaker] || speaker;
  return `<span class="speaker-chip ${cls}">${esc(name)}</span>`;
}

const FALLBACK_WORD_FIXES = {
  soon: 'Use a specific time, e.g. by 4:00 PM',
  later: 'Use an exact time or date',
  maybe: 'State a clear yes/no or confidence level',
  sometime: 'Specify a date or time window',
  thing: 'Name the exact item or task',
  stuff: 'List the exact items',
  this: 'Name the exact document or item',
  that: 'Name the exact document or item',
  it: 'Name the exact subject or object',
  quick: 'Give a measurable estimate, e.g. in 10 minutes',
  asap: 'Give a deadline, e.g. by end of day',
};

function buildWordFixes(rephrases = [], vagueWords = []) {
  const fixes = [];
  const seen = new Set();

  for (const r of rephrases) {
    const from = String(r?.original_phrase || '').trim();
    const to = String((r?.alternatives || []).find(Boolean) || r?.example_rewrite || '').trim();
    if (!from || !to) continue;
    const key = from.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    fixes.push({ from, to });
  }

  for (const rawWord of vagueWords) {
    const word = String(rawWord || '').trim();
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    const fallback = FALLBACK_WORD_FIXES[key];
    if (!fallback) continue;
    seen.add(key);
    fixes.push({ from: word, to: fallback });
  }

  return fixes.slice(0, 4);
}

function wordFixesHTML(fixes = []) {
  if (!fixes.length) return '';
  const rows = fixes.map(f => `
    <div class="word-fix-item">
      <span class="word-fix-bad">${esc(f.from)}</span>
      <span class="word-fix-arrow">-></span>
      <span class="word-fix-good">${esc(f.to)}</span>
    </div>
  `).join('');

  return `
    <div class="word-fix-section">
      <div class="word-fix-label">Better Wording</div>
      <div class="word-fix-list">${rows}</div>
    </div>
  `;
}

/* Highlight vague words in text */
export function highlightVague(text, vagueWords = [], temporal = []) {
  let result = esc(text);
  const sorted = [...vagueWords].sort((a, b) => b.length - a.length);
  for (const phrase of sorted) {
    const cls = temporal.includes(phrase) ? 'temporal' : 'general';
    const re = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'gi');
    result = result.replace(re, m => `<mark class="${cls}">${m}</mark>`);
  }
  return result;
}

/* Message card HTML builder */
export function buildMessageCard(entry, opts = {}) {
  const { text, speaker, result } = entry;
  if (!result) return '';

  const messageIndex = Number(opts.index) || 0;
  const cardId = `msg-card-${messageIndex}`;
  const detailsId = `analysis-details-${messageIndex}`;
  const linkTarget = Number.isInteger(opts.linkTarget) ? opts.linkTarget : null;

  const riskScore = clamp01(result.risk_score);
  const riskLevel = deriveRiskLevel(riskScore);
  const warning = result.warning || '';
  const timestamp = result.timestamp || '';
  const ambiguity = result.ambiguity || {};
  const similarity = result.similarity || {};
  const suggestions = result.suggestions || [];
  const rephrases = result.rephrase_suggestions || [];

  const vagueWords = ambiguity.found_vague_words || [];
  const temporal = ambiguity.found_temporal_vague || [];
  const ambScore = clamp01(ambiguity.ambiguity_score);
  const simScore = clamp01(similarity.similarity_score);
  const sufficient = similarity.sufficient_context || false;
  const confidence = computeConfidence(result);
  const riskPercent = Math.round(riskScore * 100);
  const displayText = highlightVague(text, vagueWords, temporal);
  const wordFixes = buildWordFixes(rephrases, vagueWords);
  const bestRewrite = rephrases.find(r => r?.example_rewrite)?.example_rewrite
    || (rephrases[0]?.alternatives || []).find(Boolean)
    || '';

  const pillsHTML = suggestions.length ? `
    <div class="suggestion-pills">
      ${suggestions.slice(0, 3).map(s => `<span class="suggestion-pill">${esc(s.slice(0, 80))}</span>`).join('')}
    </div>` : '';

  let rephraseHTML = '';
  if (rephrases.length && (riskLevel === 'medium' || riskLevel === 'high')) {
    const cards = rephrases.slice(0, 3).map(r => {
      const alts = (r.alternatives || []).slice(0, 2).map(a => `<em>${esc(a)}</em>`).join(' / ');
      return `
        <div class="rephrase-card">
          <span class="rephrase-original">"${esc(r.original_phrase)}"</span>
          <span class="rephrase-arrow">-></span>
          <div class="rephrase-example">${esc(r.example_rewrite || '')}</div>
          <div class="rephrase-alts">Options: ${alts}</div>
        </div>`;
    }).join('');
    rephraseHTML = `
      <div class="rephrase-section">
        <div class="rephrase-label">Rephrase Suggestions</div>
        ${cards}
      </div>`;
  }

  const rewriteHTML = bestRewrite ? `
    <div class="rewrite-box">
      <div class="rewrite-head">
        <span>Suggested Message</span>
        <button class="btn btn-secondary btn-sm rewrite-copy-btn" data-copy-text="${attrEsc(bestRewrite)}">Copy</button>
        <button class="btn btn-primary btn-sm rewrite-replace-btn" data-replace-text="${attrEsc(bestRewrite)}">Replace Message</button>
      </div>
      <div class="rewrite-text">"${esc(bestRewrite)}"</div>
      <div class="rewrite-meta">AI Confidence: ${pct(confidence)}</div>
    </div>` : '';

  const riskAlertHTML = (riskLevel === 'high' || riskLevel === 'medium') ? `
    <div class="risk-assistant-block">
      <div class="risk-assistant-title">Risk detected: ${riskPercent}%</div>
      <div class="risk-assistant-sub">${esc(warning || 'Possible misunderstanding: ambiguous time reference')}</div>
      <div class="risk-assistant-label">Suggested Message</div>
      <div class="risk-assistant-before">Instead of: "${esc(text)}"</div>
      <div class="risk-assistant-after">Use: "${esc(bestRewrite || text)}"</div>
      <div class="risk-assistant-actions">
        <button class="btn btn-secondary btn-sm rewrite-copy-btn" data-copy-text="${attrEsc(bestRewrite || text)}">Copy</button>
        <button class="btn btn-primary btn-sm rewrite-replace-btn" data-replace-text="${attrEsc(bestRewrite || text)}">Replace Message</button>
      </div>
      <div class="risk-assistant-confidence">AI Confidence: ${pct(confidence)}</div>
    </div>` : '';

  const hasDetails = Boolean(warning || suggestions.length || rephrases.length || wordFixes.length);
  const detailsHTML = hasDetails ? `
    <button class="analysis-toggle-btn" data-target-id="${detailsId}" aria-expanded="false">
      View Analysis Details ▼
    </button>
    <div class="analysis-details hidden" id="${detailsId}">
      ${warning ? `<div class="msg-warning ${riskLevel}">${esc(warning)}</div>` : ''}
      ${pillsHTML}
      ${wordFixesHTML(wordFixes)}
      ${rewriteHTML}
      ${rephraseHTML}
    </div>` : '';

  const linkHTML = linkTarget !== null ? `
    <div class="msg-linking-indicator">
      <span>This message may be disconnected from context.</span>
      <button class="btn btn-ghost btn-sm link-jump-btn" data-target-index="${linkTarget}">Jump to previous related message</button>
    </div>` : '';

  const tagsHTML = vagueWords.length
    ? `<div class="vague-tags">${vagueWords.slice(0, 8).map(w =>
        `<span class="vague-tag ${temporal.includes(w) ? 'temporal' : 'general'}">${esc(w)}</span>`
      ).join('')}</div>`
    : '';

  const speakerCls = speaker === 'A' ? 'speaker-you' : (speaker === 'B' ? 'speaker-alex' : 'speaker-system');

  return `
    <div class="msg-card ${speakerCls} risk-${riskLevel}" id="${cardId}" data-msg-index="${messageIndex}">
      <div class="msg-card-head">
        ${speakerChipHTML(speaker)}
        <span class="msg-timestamp">${formatTime(timestamp)}</span>
        <span class="msg-confidence">Confidence: ${pct(confidence)}</span>
        <span class="msg-badge-wrap">${riskBadgeHTML(riskLevel)}</span>
      </div>
      <div class="msg-body">${displayText}</div>
      ${linkHTML}
      ${riskAlertHTML}
      ${detailsHTML}
      <div class="msg-scores">
        ${scoreBarHTML(riskScore, '--risk-' + riskLevel, 'Risk')}
        ${scoreBarHTML(ambScore, '--risk-medium', 'Ambiguity')}
        ${scoreBarHTML(simScore, '--risk-low', sufficient ? 'Similarity' : 'Similarity (No context yet)')}
      </div>
      ${tagsHTML}
    </div>`;
}

/* Latest analysis panel builder */
export function buildPostAnalysis(entry) {
  if (!entry?.result) return '';

  const { result } = entry;
  const riskLevel = deriveRiskLevel(result.risk_score);
  const warning = result.warning || '';
  const suggestions = result.suggestions || [];
  const rephrases = result.rephrase_suggestions || [];
  const vagueWords = result.ambiguity?.found_vague_words || [];
  const ambiguity = clamp01(result.ambiguity?.ambiguity_score);
  const similarity = clamp01(result.similarity?.similarity_score);
  const confidence = computeConfidence(result);
  const wordFixes = buildWordFixes(rephrases, vagueWords);

  const bestRewrite = rephrases.find(r => r?.example_rewrite)?.example_rewrite || '';
  const actionable = [];
  for (const s of suggestions) {
    if (typeof s === 'string' && s.trim()) actionable.push(s.trim());
    if (actionable.length >= 2) break;
  }
  if (bestRewrite && actionable.length < 3) actionable.push(`Try: ${bestRewrite}`);

  const warningHTML = warning ? `<div class="post-analysis-warning ${esc(riskLevel)}">${esc(warning)}</div>` : '';
  const rewriteHTML = bestRewrite ? `
    <div class="rewrite-box compact">
      <div class="rewrite-head">
        <span>Suggested Message</span>
        <button class="btn btn-secondary btn-sm rewrite-copy-btn" data-copy-text="${attrEsc(bestRewrite)}">Copy</button>
        <button class="btn btn-primary btn-sm rewrite-replace-btn" data-replace-text="${attrEsc(bestRewrite)}">Replace Message</button>
      </div>
      <div class="rewrite-text">"${esc(bestRewrite)}"</div>
      <div class="rewrite-meta">AI Confidence: ${pct(confidence)}</div>
    </div>` : '';

  const listHTML = actionable.length
    ? `<div class="post-analysis-suggest">
        <div class="post-analysis-label">What to do next</div>
        <ul class="post-analysis-list">
          ${actionable.map(item => `<li>${esc(item)}</li>`).join('')}
        </ul>
      </div>`
    : `<div class="post-analysis-empty">No action needed. Message is already clear.</div>`;

  return `
    <div class="post-analysis-summary">
      ${riskBadgeHTML(riskLevel)}
      <span>Ambiguity ${pct(ambiguity)} · Similarity ${pct(similarity)} · Confidence ${pct(confidence)}</span>
    </div>
    <button class="analysis-toggle-btn compact" data-target-id="post-analysis-details" aria-expanded="false">View Analysis Details ▼</button>
    <div class="analysis-details hidden" id="post-analysis-details">
      ${warningHTML}
      ${wordFixesHTML(wordFixes.slice(0, 2))}
      ${rewriteHTML}
      ${listHTML}
    </div>
  `;
}

/* Confirm modal */
export function confirm(title, body) {
  return new Promise(resolve => {
    const backdrop = document.getElementById('confirm-modal');
    if (!backdrop) { resolve(false); return; }
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-body').textContent = body;
    backdrop.classList.add('open');

    const ok = document.getElementById('confirm-ok');
    const no = document.getElementById('confirm-cancel');

    const cleanup = () => {
      backdrop.classList.remove('open');
      ok.replaceWith(ok.cloneNode(true));
      no.replaceWith(no.cloneNode(true));
    };

    document.getElementById('confirm-ok').onclick = () => { cleanup(); resolve(true); };
    document.getElementById('confirm-cancel').onclick = () => { cleanup(); resolve(false); };
  });
}

/* Download helper */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/* Spinner helpers */
export function setLoading(btn, loading, originalText) {
  if (loading) {
    btn.disabled = true;
    btn.dataset.orig = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span> ${originalText || 'Working...'}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.orig) {
      btn.innerHTML = btn.dataset.orig;
      delete btn.dataset.orig;
    }
  }
}
