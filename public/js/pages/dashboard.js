/* KEYFLOW — Dashboard Controller */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui } = window.KEYFLOW;
  const user = await ui.renderNavbar('/dashboard');

  if (user) {
    document.getElementById('dash-welcome').textContent = `Welcome back, ${user.full_name}`;
    document.getElementById('dash-sub').textContent = `@${user.username} • Level ${user.level} • ${user.xp} XP`;
    document.getElementById('kpi-xp').textContent = `Level ${user.level} • ${user.xp} XP`;
  } else {
    document.getElementById('dash-welcome').textContent = 'Welcome, Guest Typist';
    document.getElementById('dash-sub').textContent = 'Local practice mode active. Create an account anytime to sync globally.';
    document.getElementById('kpi-xp').textContent = 'Guest Mode';
  }

  const [attRes, analytics] = await Promise.all([
    api.getAttempts({ limit: 50 }),
    api.getAnalytics(),
  ]);
  const attempts = attRes.attempts || [];

  // Compute KPIs
  const bestWpm = attempts.length ? Math.max(...attempts.map((a) => Number(a.net_wpm || 0))) : (user?.best_wpm || 0);
  const avgWpm = attempts.length ? attempts.reduce((s, a) => s + Number(a.net_wpm || 0), 0) / attempts.length : 0;
  const bestAcc = attempts.length ? Math.max(...attempts.map((a) => Number(a.accuracy || 0))) : (user?.best_accuracy || 0);
  const avgAcc = attempts.length ? attempts.reduce((s, a) => s + Number(a.accuracy || 0), 0) / attempts.length : 0;

  document.getElementById('kpi-best-wpm').textContent = Math.round(bestWpm);
  document.getElementById('kpi-avg-wpm').textContent = `Avg: ${avgWpm.toFixed(1)} WPM`;
  document.getElementById('kpi-best-acc').textContent = `${bestAcc.toFixed(1)}%`;
  document.getElementById('kpi-avg-acc').textContent = `Avg: ${avgAcc.toFixed(1)}%`;
  document.getElementById('kpi-sessions').textContent = analytics.total_attempts || attempts.length;

  const topWeak = (analytics.top_weak_keys || [])[0];
  if (topWeak) {
    document.getElementById('kpi-weak-key').textContent = `'${topWeak.key.toUpperCase()}' (${topWeak.error_rate}%)`;
    document.getElementById('kpi-weak-link').href = `/practice?mode=weak_key&keys=${encodeURIComponent(analytics.top_weak_keys.slice(0, 4).map((x) => x.key).join(','))}`;
  }

  // Coaching tips
  const coachEl = document.getElementById('dash-coaching-list');
  coachEl.innerHTML = (analytics.coaching_tips || [])
    .map((tip) => `<div style="padding:10px 12px;border-radius:10px;background:rgba(0,229,212,0.06);border:1px solid rgba(0,229,212,0.2);">${ui.escapeHtml(tip)}</div>`)
    .join('');

  // Chart with range filters
  const chartBox = document.getElementById('dash-trend-chart');
  const allTrend = analytics.trend || [];
  function drawRange(range) {
    const now = Date.now();
    let filtered = allTrend;
    if (range === 'week') filtered = allTrend.filter((p) => now - new Date(p.date).getTime() <= 7 * 86400_000);
    if (range === 'month') filtered = allTrend.filter((p) => now - new Date(p.date).getTime() <= 30 * 86400_000);
    ui.renderTrendChart(chartBox, filtered, { primaryKey: 'wpm', secondaryKey: 'accuracy' });
  }
  drawRange('all');
  document.querySelectorAll('.dash-range').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.dash-range').forEach((b) => b.classList.remove('active', 'kf-btn-outline'));
      btn.classList.add('active', 'kf-btn-outline');
      drawRange(btn.dataset.range);
    });
  });

  // Recent attempts table
  const tbody = document.getElementById('dash-recent-body');
  if (!attempts.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-secondary);padding:26px;">No typing sessions yet. <a href="/practice" class="text-cyan">Start your first test →</a></td></tr>`;
  } else {
    tbody.innerHTML = attempts.slice(0, 8).map((a) => `
      <tr style="cursor:pointer;" data-attempt-id="${ui.escapeHtml(a.id)}">
        <td>${ui.formatDateShort(a.created_at)}</td>
        <td><span class="kf-pill">${ui.escapeHtml(a.mode)}</span></td>
        <td style="text-transform:capitalize;">${ui.escapeHtml(a.difficulty)}</td>
        <td class="text-cyan" style="font-weight:700;">${a.net_wpm}</td>
        <td>${a.accuracy}%</td>
        <td>${a.longest_streak}</td>
        <td style="color:${a.total_errors > 0 ? 'var(--error-coral)' : 'var(--text-secondary)'};">${a.total_errors}</td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr[data-attempt-id]').forEach((row) => {
      row.addEventListener('click', () => {
        const item = attempts.find((x) => x.id === row.dataset.attemptId);
        if (!item) return;
        const weakPairs = Object.entries(item.confused_pairs || {}).map(([p, c]) => `<span class="kf-pill kf-pill-error">${ui.escapeHtml(p)} (${c}x)</span>`).join(' ');
        ui.showModal(`Session Report • ${ui.formatDateShort(item.created_at)}`, `
          <div class="kf-grid-3" style="margin-bottom:16px;">
            <div class="hud-stat"><div class="hud-label">Net WPM</div><div class="hud-value text-cyan">${item.net_wpm}</div></div>
            <div class="hud-stat"><div class="hud-label">Gross WPM</div><div class="hud-value">${item.gross_wpm}</div></div>
            <div class="hud-stat"><div class="hud-label">Accuracy</div><div class="hud-value">${item.accuracy}%</div></div>
            <div class="hud-stat"><div class="hud-label">Consistency</div><div class="hud-value">${item.consistency}%</div></div>
            <div class="hud-stat"><div class="hud-label">Best Streak</div><div class="hud-value">${item.longest_streak}</div></div>
            <div class="hud-stat"><div class="hud-label">Total Errors</div><div class="hud-value text-error">${item.total_errors}</div></div>
          </div>
          <div style="margin-bottom:12px;"><strong>Mode:</strong> ${ui.escapeHtml(item.mode)} (${ui.escapeHtml(item.difficulty)}, ${item.duration_sec}s)</div>
          <div><strong>Confused Key Substitutions:</strong><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">${weakPairs || '<span class="text-muted">None — clean session!</span>'}</div></div>
        `);
      });
    });
  }
});
