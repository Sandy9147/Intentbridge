/**
 * analytics.js - Analytics Page
 * Charts: risk over time, distribution donut, ambiguity+similarity dual-line,
 * vague words bar, per-speaker breakdown, and summary mini trends.
 */
import * as State from './state.js';
import { deriveRiskLevel, esc } from './ui.js';

const _charts = {};

export function init() {
  document.addEventListener('pageshow', e => {
    if (e.detail.page === 'analytics') render();
  });
  State.on('messages', () => {
    if (State.get('activePage') === 'analytics') render();
  });
}

export function render() {
  const msgs = State.get('messages');
  const id = State.get('conversationId');

  const empty = document.getElementById('analytics-empty');
  const content = document.getElementById('analytics-content');
  if (!empty || !content) return;

  if (!id || !msgs.length) {
    empty.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }

  empty.classList.add('hidden');
  content.classList.remove('hidden');

  _renderSummary(msgs);
  _renderMiniTrends(msgs);
  _renderRiskOverTime(msgs);
  _renderDistribution(msgs);
  _renderAmbSim(msgs);
  _renderVagueWords(msgs);
  _renderSpeakers(msgs);
}

function _destroyChart(key) {
  if (_charts[key]) {
    try { _charts[key].destroy(); } catch {}
    _charts[key] = null;
  }
}

function _riskColor(level) {
  return { high: '#f85149', medium: '#d29922', low: '#3fb950' }[level] || '#8b949e';
}

function _renderSummary(msgs) {
  const total = msgs.length;
  const high = msgs.filter(m => deriveRiskLevel(m.result?.risk_score) === 'high').length;
  const medium = msgs.filter(m => deriveRiskLevel(m.result?.risk_score) === 'medium').length;
  const low = total - high - medium;
  const avgR = total ? msgs.reduce((s, m) => s + (m.result?.risk_score || 0), 0) / total : 0;

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('an-total', total);
  set('an-high', high);
  set('an-medium', medium);
  set('an-low', low);
  set('an-avgr', `${Math.round(avgR * 100)}%`);
}

function _renderMiniTrends(msgs) {
  _destroyChart('riskMini');
  _destroyChart('ambMini');

  const labels = msgs.map((_, i) => `#${i + 1}`);
  const riskData = msgs.map(m => Math.round((m.result?.risk_score || 0) * 100));
  const ambData = msgs.map(m => Math.round((m.result?.ambiguity?.ambiguity_score || 0) * 100));

  const riskCtx = document.getElementById('chart-risk-mini');
  const ambCtx = document.getElementById('chart-amb-mini');

  if (riskCtx) {
    _charts.riskMini = new Chart(riskCtx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: riskData,
          borderColor: '#b91c1c',
          backgroundColor: 'rgba(185,28,28,0.12)',
          pointRadius: 0,
          borderWidth: 2,
          fill: true,
          tension: 0.35,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: true } },
        scales: { x: { display: false }, y: { display: false, min: 0, max: 100 } },
      },
    });
  }

  if (ambCtx) {
    _charts.ambMini = new Chart(ambCtx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: ambData,
          borderColor: '#c2410c',
          backgroundColor: 'rgba(194,65,12,0.12)',
          pointRadius: 0,
          borderWidth: 2,
          fill: true,
          tension: 0.35,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: true } },
        scales: { x: { display: false }, y: { display: false, min: 0, max: 100 } },
      },
    });
  }
}

function _renderRiskOverTime(msgs) {
  _destroyChart('riskTime');
  const ctx = document.getElementById('chart-risk-time');
  if (!ctx) return;

  const labels = msgs.map((_, i) => `#${i + 1}`);
  const scores = msgs.map(m => Math.round((m.result?.risk_score || 0) * 100));
  const ptColors = msgs.map(m => _riskColor(deriveRiskLevel(m.result?.risk_score)));

  _charts.riskTime = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Risk Score %',
        data: scores,
        borderColor: '#388bfd',
        borderWidth: 2,
        pointBackgroundColor: ptColors,
        pointBorderColor: '#0d1117',
        pointBorderWidth: 2,
        pointRadius: 6,
        pointHoverRadius: 8,
        fill: { target: 'origin', above: 'rgba(56,139,253,0.06)' },
        tension: 0.3,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 500 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1c2333',
          borderColor: '#2a3546',
          borderWidth: 1,
          titleColor: '#e6edf3',
          bodyColor: '#8b949e',
          callbacks: {
            label: context => {
              const m = msgs[context.dataIndex];
              return [
                ` Risk: ${context.parsed.y}%`,
                ` Level: ${deriveRiskLevel(m.result?.risk_score).toUpperCase()}`,
                ` Speaker: ${m.speaker}`,
              ];
            },
          },
        },
        annotation: {
          annotations: {
            highZone: { type: 'box', yMin: 70, yMax: 100, backgroundColor: 'rgba(248,81,73,0.04)', borderWidth: 0 },
            medZone: { type: 'box', yMin: 40, yMax: 70, backgroundColor: 'rgba(210,153,34,0.04)', borderWidth: 0 },
          },
        },
      },
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4d5c6e', font: { family: 'DM Mono', size: 10 } } },
        y: {
          min: 0, max: 100,
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#4d5c6e', font: { family: 'DM Mono', size: 10 }, callback: v => `${v}%` },
        },
      },
    },
  });
}

function _renderDistribution(msgs) {
  _destroyChart('dist');
  const ctx = document.getElementById('chart-dist');
  if (!ctx) return;

  const total = msgs.length;
  const high = msgs.filter(m => deriveRiskLevel(m.result?.risk_score) === 'high').length;
  const medium = msgs.filter(m => deriveRiskLevel(m.result?.risk_score) === 'medium').length;
  const low = total - high - medium;

  _charts.dist = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Low', 'Medium', 'High'],
      datasets: [{
        data: [low, medium, high],
        backgroundColor: ['#3fb950', '#d29922', '#f85149'],
        borderColor: '#0d1117',
        borderWidth: 3,
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      animation: { duration: 500 },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: '#8b949e', font: { family: 'DM Mono', size: 10 }, padding: 12, boxWidth: 10 },
        },
        tooltip: {
          backgroundColor: '#1c2333',
          borderColor: '#2a3546',
          borderWidth: 1,
          callbacks: {
            label: context => {
              const val = context.parsed || 0;
              return ` ${context.label}: ${val} (${Math.round((val / total) * 100)}%)`;
            },
          },
        },
      },
    },
  });
}

function _renderAmbSim(msgs) {
  _destroyChart('ambSim');
  const ctx = document.getElementById('chart-amb-sim');
  if (!ctx) return;

  const labels = msgs.map((_, i) => `#${i + 1}`);
  const ambData = msgs.map(m => Math.round((m.result?.ambiguity?.ambiguity_score || 0) * 100));
  const simData = msgs.map(m => Math.round((m.result?.similarity?.similarity_score || 0) * 100));

  _charts.ambSim = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Ambiguity %',
          data: ambData,
          borderColor: '#d29922',
          borderWidth: 2,
          borderDash: [4, 3],
          pointBackgroundColor: '#d29922',
          pointBorderColor: '#0d1117',
          pointRadius: 4,
          fill: false,
          tension: 0.3,
        },
        {
          label: 'Similarity %',
          data: simData,
          borderColor: '#3fb950',
          borderWidth: 2,
          pointBackgroundColor: '#3fb950',
          pointBorderColor: '#0d1117',
          pointRadius: 4,
          fill: false,
          tension: 0.3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 500 },
      plugins: {
        legend: { labels: { color: '#8b949e', font: { family: 'DM Mono', size: 10 }, boxWidth: 12 } },
        tooltip: {
          backgroundColor: '#1c2333',
          borderColor: '#2a3546',
          borderWidth: 1,
          titleColor: '#e6edf3',
          bodyColor: '#8b949e',
        },
      },
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4d5c6e', font: { family: 'DM Mono', size: 10 } } },
        y: { min: 0, max: 100, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4d5c6e', font: { family: 'DM Mono', size: 10 }, callback: v => `${v}%` } },
      },
    },
  });
}

function _renderVagueWords(msgs) {
  _destroyChart('vague');
  const ctx = document.getElementById('chart-vague');
  if (!ctx) return;

  const counts = {};
  const isTemporal = {};

  for (const m of msgs) {
    const amb = m.result?.ambiguity || {};
    const vague = amb.found_vague_words || [];
    const temp = amb.found_temporal_vague || [];
    for (const w of vague) {
      counts[w] = (counts[w] || 0) + 1;
      if (temp.includes(w)) isTemporal[w] = true;
    }
  }

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (!sorted.length) return;

  const labels = sorted.map(([w]) => w);
  const values = sorted.map(([, c]) => c);
  const colors = sorted.map(([w]) => isTemporal[w] ? '#f85149' : '#d29922');

  _charts.vague = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: 'Occurrences', data: values, backgroundColor: colors, borderRadius: 4, borderSkipped: false }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y',
      animation: { duration: 500 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1c2333',
          borderColor: '#2a3546',
          borderWidth: 1,
          callbacks: {
            label: context => ` ${context.parsed.x} occurrence${context.parsed.x !== 1 ? 's' : ''}`,
            afterLabel: context => {
              const w = labels[context.dataIndex];
              return isTemporal[w] ? ' (temporal)' : ' (general)';
            },
          },
        },
      },
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4d5c6e', font: { family: 'DM Mono', size: 10 }, stepSize: 1 } },
        y: { grid: { display: false }, ticks: { color: '#8b949e', font: { family: 'DM Mono', size: 11 } } },
      },
    },
  });
}

function _renderSpeakers(msgs) {
  const container = document.getElementById('speaker-breakdown');
  if (!container) return;

  const groups = {};
  for (const m of msgs) {
    const sp = m.speaker;
    if (!groups[sp]) groups[sp] = [];
    groups[sp].push(m.result?.risk_score || 0);
  }

  const colors = { A: '#388bfd', B: '#a371f7', system: '#4d5c6e' };

  container.innerHTML = Object.entries(groups).map(([sp, scores]) => {
    const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
    const pctVal = Math.round(avg * 100);
    const color = colors[sp] || '#8b949e';
    const name = { A: 'You', B: 'Alex', system: 'System' }[sp] || sp;
    return `
      <div class="speaker-card">
        <div class="speaker-card-name">${esc(name)}</div>
        <div class="speaker-card-score" style="color:${color}">${pctVal}%</div>
        <div class="speaker-card-sub">${scores.length} message${scores.length !== 1 ? 's' : ''}</div>
        <div style="margin-top:0.5rem">
          <div style="height:3px;background:#0d1117;border-radius:2px;overflow:hidden">
            <div style="height:100%;width:${pctVal}%;background:${color};border-radius:2px;transition:width 0.5s"></div>
          </div>
        </div>
      </div>`;
  }).join('');
}
