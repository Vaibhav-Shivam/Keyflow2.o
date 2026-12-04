/* KEYFLOW — Leaderboard Controller */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui } = window.KEYFLOW;
  const user = await ui.renderNavbar('/leaderboard');

  const tbody = document.getElementById('lb-body');
  const rangeBtns = document.querySelectorAll('.lb-range-btn');

  async function loadRange(range) {
    rangeBtns.forEach((b) => {
      b.className = `kf-btn kf-btn-sm lb-range-btn ${b.dataset.range === range ? 'kf-btn-primary' : 'kf-btn-ghost'}`;
    });
    const res = await api.request(`/api/leaderboard?range=${encodeURIComponent(range)}`);
    const entries = res.entries || [];
    if (!entries.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-muted" style="text-align:center;padding:24px;">No ranked sessions in this window yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = entries.map((e) => {
      const isMe = user && e.user_id === user.id;
      return `
        <tr style="${isMe ? 'background:rgba(0,229,212,0.08);' : ''}">
          <td class="font-display text-cyan" style="font-weight:800;">#${e.rank}</td>
          <td>
            <div style="display:flex;align-items:center;gap:10px;">
              ${ui.avatarHTML(e.avatar_id, 32)}
              <div>
                <div style="font-weight:600;">${ui.escapeHtml(e.full_name)} ${isMe ? '<span class="kf-pill" style="font-size:0.68rem;">YOU</span>' : ''}</div>
                <div class="text-muted" style="font-size:0.76rem;">@${ui.escapeHtml(e.username)}</div>
              </div>
            </div>
          </td>
          <td>Lvl ${e.level} • <span class="text-cyan">${e.xp} XP</span></td>
          <td class="font-display text-cyan" style="font-weight:800;font-size:1.05rem;">${e.wpm}</td>
          <td>${e.accuracy}%</td>
          <td>${e.runs}</td>
          <td>
            ${user && !isMe ? `<button class="kf-btn kf-btn-outline kf-btn-sm lb-add-friend" data-uid="${ui.escapeHtml(e.user_id)}">Add Friend</button>` : '<span class="text-muted">—</span>'}
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.lb-add-friend').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.request('/api/friends/request', {
            method: 'POST',
            body: JSON.stringify({ target_user_id: btn.dataset.uid }),
          });
          btn.textContent = 'Sent';
          btn.disabled = true;
          ui.toast('Friend request sent!');
        } catch (err) {
          ui.toast(err.message, 'error');
        }
      });
    });
  }

  rangeBtns.forEach((b) => b.addEventListener('click', () => loadRange(b.dataset.range)));
  await loadRange('global');
});
