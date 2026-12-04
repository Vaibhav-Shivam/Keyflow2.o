/* KEYFLOW — Profile, Avatar Picker, Badges & Privacy Controller */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui } = window.KEYFLOW;
  const user = await ui.renderNavbar('/profile');

  if (!user) {
    document.getElementById('prof-guest-gate').style.display = 'block';
    return;
  }
  document.getElementById('prof-main').style.display = 'block';

  let selectedAvatar = user.avatar_id || 'cyan-diamond';

  function renderAvatarPicker() {
    const grid = document.getElementById('prof-avatar-grid');
    grid.innerHTML = Object.entries(ui.AVATARS).map(([id, meta]) => `
      <button type="button" data-av="${id}" title="${ui.escapeHtml(meta.label)}"
        style="padding:4px;border-radius:12px;background:transparent;cursor:pointer;border:2px solid ${selectedAvatar === id ? '#22F3E5' : 'rgba(255,255,255,0.1)'};box-shadow:${selectedAvatar === id ? '0 0 16px rgba(34,243,229,0.45)' : 'none'};">
        ${ui.avatarHTML(id, 42)}
      </button>
    `).join('');
    grid.querySelectorAll('button[data-av]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAvatar = btn.dataset.av;
        renderAvatarPicker();
      });
    });
  }

  document.getElementById('prof-fullname').value = user.full_name;
  document.getElementById('prof-username').value = user.username;
  document.getElementById('prof-email').value = user.email || '';
  document.getElementById('priv-public').checked = user.privacy_settings?.public_profile !== false;
  document.getElementById('priv-friends').checked = user.privacy_settings?.allow_friend_requests !== false;
  document.getElementById('priv-leaderboard').checked = user.privacy_settings?.show_on_leaderboard !== false;

  document.getElementById('prof-level').textContent = user.level;
  document.getElementById('prof-xp').textContent = user.xp;
  document.getElementById('prof-bwpm').textContent = user.best_wpm;
  document.getElementById('prof-bacc').textContent = `${user.best_accuracy}%`;

  renderAvatarPicker();

  document.getElementById('prof-update-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api.request('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: document.getElementById('prof-fullname').value.trim(),
          username: document.getElementById('prof-username').value.trim(),
          avatar_id: selectedAvatar,
          privacy_settings: {
            public_profile: document.getElementById('priv-public').checked,
            allow_friend_requests: document.getElementById('priv-friends').checked,
            show_on_leaderboard: document.getElementById('priv-leaderboard').checked,
          },
        }),
      });
      api.setUser(res.user);
      ui.toast('Profile and privacy settings saved!');
      ui.renderNavbar('/profile');
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  });

  document.getElementById('prof-pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.request('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: document.getElementById('pw-current').value,
          new_password: document.getElementById('pw-new').value,
        }),
      });
      document.getElementById('prof-pw-form').reset();
      ui.toast('Password updated successfully!');
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  });

  document.getElementById('prof-logout-btn').addEventListener('click', () => api.logout());

  // Achievements grid
  const achRes = await api.request('/api/achievements');
  const badges = achRes.badges || [];
  document.getElementById('prof-badges-grid').innerHTML = badges.map((b) => `
    <div style="padding:16px;border-radius:14px;background:${b.unlocked ? 'rgba(0,229,212,0.08)' : 'rgba(255,255,255,0.02)'};border:1px solid ${b.unlocked ? 'rgba(0,229,212,0.45)' : 'rgba(255,255,255,0.07)'};opacity:${b.unlocked ? '1' : '0.52'};">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span class="kf-pill ${b.unlocked ? '' : 'kf-pill-muted'}">${b.unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
        <span class="text-cyan" style="font-size:0.78rem;font-weight:700;">+${b.xp} XP</span>
      </div>
      <div class="font-display" style="font-weight:700;font-size:1rem;margin-bottom:4px;">${ui.escapeHtml(b.name)}</div>
      <div class="text-muted" style="font-size:0.8rem;">${ui.escapeHtml(b.desc)}</div>
    </div>
  `).join('');
});
