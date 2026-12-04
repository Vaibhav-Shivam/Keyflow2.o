/* KEYFLOW — Analytics, Heatmap, Top 10 Keys, Trends, Comparison & History */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui, VirtualKeyboard } = window.KEYFLOW;
  await ui.renderNavbar('/analytics');

  const [analytics, histRes] = await Promise.all([
    api.getAnalytics(),
    api.getAttempts({ limit: 100 }),
  ]);
  const attempts = histRes.attempts || [];

  // Heatmap keyboard
  const inspector = document.getElementById('key-inspector');
  const kb = new VirtualKeyboard(document.getElementById('analytics-heatmap-kb'), {
    mode: 'heatmap',
    onKeyInspect: (keyCode) => {
      const st = (analytics.heatmap || {})[keyCode];
      if (!st) {
        inspector.innerHTML = `<strong class="text-cyan">${ui.escapeHtml(keyCode.toUpperCase())}</strong>: No recorded strokes yet.`;
        return;
      }
      const conf = (st.top_confused || []).map((c) => `'${c.typed.toUpperCase()}' (${c.count}x)`).join(', ');
      inspector.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <strong class="text-cyan" style="font-family:var(--font-mono);font-size:1rem;">Key '${ui.escapeHtml(keyCode.toUpperCase())}'</strong>
            &nbsp;•&nbsp; Hits: <strong>${st.hits}</strong>
            &nbsp;•&nbsp; Misses: <strong style="color:var(--error-coral);">${st.misses}</strong>
            &nbsp;•&nbsp; Error Rate: <strong>${st.error_rate}%</strong>
            ${conf ? `&nbsp;•&nbsp; Often mistyped as: <strong>${ui.escapeHtml(conf)}</strong>` : ''}
          </div>
          <a href="/practice?mode=weak_key&keys=${encodeURIComponent(keyCode)}" class="kf-btn kf-btn-outline kf-btn-sm">Practice '${ui.escapeHtml(keyCode.toUpperCase())}'</a>
        </div>
      `;
    },
  });
  kb.applyHeatmap(analytics.heatmap || {});

  // Top 10 Mistyped Keys
  const topWeak = analytics.top_weak_keys || [];
  if (topWeak.length) {
    document.getElementById('an-drill-cta').href = `/practice?mode=weak_key&keys=${encodeURIComponent(topWeak.slice(0, 5).map((x) => x.key).join(','))}`;
  }
  const weakListEl = document.getElementById('top-weak-keys-list');
  if (!topWeak.length) {
    weakListEl.innerHTML = `<div class="text-muted" style="font-size:0.88rem;">No key errors recorded yet. Complete a practice test to populate rankings.</div>`;
  } else {
    const maxMiss = Math.max(...topWeak.map((x) => x.misses), 1);
    weakListEl.innerHTML = topWeak.map((k, idx) => `
      <div style="display:flex;align-items:center;gap:12px;">
        <span class="text-muted" style="width:22px;font-size:0.8rem;">#${idx + 1}</span>
        <span class="font-mono" style="width:42px;text-align:center;padding:4px 0;border-radius:6px;background:rgba(255,77,109,0.14);border:1px solid rgba(255,77,109,0.4);font-weight:700;">${ui.escapeHtml(k.key.toUpperCase())}</span>
        <div style="flex:1;height:8px;border-radius:99px;background:rgba(255,255,255,0.06);overflow:hidden;">
          <div style="height:100%;width:${Math.round((k.misses / maxMiss) * 100)}%;background:linear-gradient(90deg,#F59E0B,#FF4D6D);"></div>
        </div>
        <span style="font-size:0.82rem;min-width:115px;text-align:right;">${k.misses} err (${k.error_rate}%)</span>
      </div>
    `).join('');
  }

  // Confused Pairs & Bigrams & Coaching
  const cpEl = document.getElementById('confused-pairs-list');
  const pairs = analytics.confused_pairs || [];
  cpEl.innerHTML = pairs.length
    ? pairs.map((p) => `<span class="kf-pill kf-pill-error font-mono">${ui.escapeHtml(p.expected.toUpperCase())} → ${ui.escapeHtml(p.typed.toUpperCase())} (${p.count}x)</span>`).join('')
    : '<span class="text-muted" style="font-size:0.85rem;">No substitution patterns yet.</span>';

  const bgEl = document.getElementById('weak-bigrams-list');
  const bigrams = analytics.weak_bigrams || [];
  bgEl.innerHTML = bigrams.length
    ? bigrams.map((b) => `<span class="kf-pill font-mono">"${ui.escapeHtml(b.bigram)}" (${b.errors}x)</span>`).join('')
    : '<span class="text-muted" style="font-size:0.85rem;">No weak bigrams detected yet.</span>';

  document.getElementById('an-coaching-list').innerHTML = (analytics.coaching_tips || [])
    .map((t) => `<div style="padding:8px 11px;border-radius:9px;background:rgba(0,229,212,0.06);border:1px solid rgba(0,229,212,0.2);">${ui.escapeHtml(t)}</div>`)
    .join('');

  // Charts
  ui.renderTrendChart(document.getElementById('an-wpm-chart'), analytics.trend || [], {
    primaryKey: 'wpm',
    secondaryKey: 'consistency',
    primaryLabel: 'Net WPM',
    secondaryLabel: 'Consistency',
  });
  ui.renderTrendChart(document.getElementById('an-weak-trend-chart'), analytics.weak_key_trend || [], {
    primaryKey: 'error_rate',
    primaryLabel: 'Weak-Key Err %',
    showSecondary: false,
  });

  // Session-to-Session Comparison
  const cmpA = document.getElementById('cmp-a');
  const cmpB = document.getElementById('cmp-b');
  const cmpOut = document.getElementById('cmp-result');
  if (attempts.length >= 2) {
    const optsHtml = attempts.map((a, i) => `<option value="${ui.escapeHtml(a.id)}">#${i + 1} • ${ui.formatDateShort(a.created_at)} — ${a.mode} (${a.net_wpm} WPM, ${a.accuracy}%)</option>`).join('');
    cmpA.innerHTML = optsHtml;
    cmpB.innerHTML = optsHtml;
    cmpB.selectedIndex = 1;

    const renderCmp = () => {
      const a = attempts.find((x) => x.id === cmpA.value);
      const b = attempts.find((x) => x.id === cmpB.value);
      if (!a || !b) return;
      const diff = (x, y, unit = '') => {
        const d = (Number(x) - Number(y)).toFixed(1);
        const col = Number(d) >= 0 ? '#34D399' : '#FF4D6D';
        return `<span style="color:${col};font-weight:700;">${Number(d) >= 0 ? '+' : ''}${d}${unit}</span>`;
      };
      cmpOut.innerHTML = `
        <div class="kf-grid-4">
          <div class="hud-stat"><div class="hud-label">Net WPM</div><div class="hud-value text-cyan">${a.net_wpm} vs ${b.net_wpm}</div><div>${diff(a.net_wpm, b.net_wpm, ' WPM')}</div></div>
          <div class="hud-stat"><div class="hud-label">Accuracy</div><div class="hud-value">${a.accuracy}% vs ${b.accuracy}%</div><div>${diff(a.accuracy, b.accuracy, '%')}</div></div>
          <div class="hud-stat"><div class="hud-label">Consistency</div><div class="hud-value">${a.consistency}% vs ${b.consistency}%</div><div>${diff(a.consistency, b.consistency, '%')}</div></div>
          <div class="hud-stat"><div class="hud-label">Best Streak</div><div class="hud-value">${a.longest_streak} vs ${b.longest_streak}</div><div>${diff(a.longest_streak, b.longest_streak)}</div></div>
        </div>
      `;
    };
    cmpA.addEventListener('change', renderCmp);
    cmpB.addEventListener('change', renderCmp);
    renderCmp();
  } else {
    cmpOut.innerHTML = `<div class="text-muted">Complete at least 2 sessions to compare metrics side-by-side.</div>`;
  }

  // Filterable History Table
  const histBody = document.getElementById('hist-body');
  const histSearch = document.getElementById('hist-search');
  const histMode = document.getElementById('hist-mode');

  function renderHistory() {
    const q = histSearch.value.trim().toLowerCase();
    const m = histMode.value;
    const filtered = attempts.filter((a) => {
      if (m && a.mode !== m) return false;
      if (q && !`${a.mode} ${a.difficulty} ${a.passage_title || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (!filtered.length) {
      histBody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-secondary);padding:22px;">No matching sessions found.</td></tr>`;
      return;
    }
    histBody.innerHTML = filtered.map((a) => `
      <tr style="cursor:pointer;" data-aid="${ui.escapeHtml(a.id)}">
        <td>${ui.formatDateShort(a.created_at)}</td>
        <td><span class="kf-pill">${ui.escapeHtml(a.mode)}</span></td>
        <td style="text-transform:capitalize;">${ui.escapeHtml(a.difficulty)}</td>
        <td class="text-cyan" style="font-weight:700;">${a.net_wpm}</td>
        <td>${a.gross_wpm}</td>
        <td>${a.accuracy}%</td>
        <td>${a.longest_streak}</td>
        <td style="color:${a.total_errors ? 'var(--error-coral)' : 'var(--text-secondary)'};">${a.total_errors}</td>
      </tr>
    `).join('');

    histBody.querySelectorAll('tr[data-aid]').forEach((row) => {
      row.addEventListener('click', () => {
        const a = attempts.find((x) => x.id === row.dataset.aid);
        if (!a) return;
        const pairsHtml = Object.entries(a.confused_pairs || {}).map(([p, c]) => `<span class="kf-pill kf-pill-error font-mono">${ui.escapeHtml(p)} (${c}x)</span>`).join(' ');
        ui.showModal(`Attempt Drill-Down • ${ui.formatDateShort(a.created_at)}`, `
          <div class="kf-grid-3" style="margin-bottom:14px;">
            <div class="hud-stat"><div class="hud-label">Net WPM</div><div class="hud-value text-cyan">${a.net_wpm}</div></div>
            <div class="hud-stat"><div class="hud-label">Accuracy</div><div class="hud-value">${a.accuracy}%</div></div>
            <div class="hud-stat"><div class="hud-label">Consistency</div><div class="hud-value">${a.consistency}%</div></div>
          </div>
          <p class="text-muted" style="margin-bottom:10px;">Title: <strong>${ui.escapeHtml(a.passage_title || a.mode)}</strong> • Correct: ${a.correct_chars} • Incorrect: ${a.incorrect_chars} • Errors: ${a.total_errors}</p>
          <div><strong>Confused Pairs:</strong><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">${pairsHtml || '<span class="text-muted">None</span>'}</div></div>
        `);
      });
    });
  }

  histSearch.addEventListener('input', renderHistory);
  histMode.addEventListener('change', renderHistory);
  renderHistory();
});
