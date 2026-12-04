/* KEYFLOW — Social, Friends, 1-to-1 Realtime Chat, Challenge & Moderation */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui } = window.KEYFLOW;
  const user = await ui.renderNavbar('/social');

  if (!user) {
    document.getElementById('social-guest-gate').style.display = 'block';
    return;
  }
  document.getElementById('social-main').style.display = 'block';

  let activePeer = null;
  let chatPoll = null;

  async function searchUsers(q = '') {
    const res = await api.request(`/api/users/search?q=${encodeURIComponent(q)}`);
    const box = document.getElementById('social-search-results');
    const list = res.users || [];
    if (!list.length) {
      box.innerHTML = `<div class="text-muted" style="font-size:0.85rem;">No typists matched your search.</div>`;
      return;
    }
    box.innerHTML = list.map((u) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.03);">
        <div style="display:flex;align-items:center;gap:9px;">
          ${ui.avatarHTML(u.avatar_id, 28)}
          <div>
            <div style="font-size:0.86rem;font-weight:600;">${ui.escapeHtml(u.full_name)}</div>
            <div class="text-muted" style="font-size:0.74rem;">@${ui.escapeHtml(u.username)} • ${u.best_wpm} WPM</div>
          </div>
        </div>
        <button class="kf-btn kf-btn-outline kf-btn-sm send-freq" data-uid="${ui.escapeHtml(u.id)}">Add</button>
      </div>
    `).join('');

    box.querySelectorAll('.send-freq').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.request('/api/friends/request', {
            method: 'POST',
            body: JSON.stringify({ target_user_id: btn.dataset.uid }),
          });
          btn.textContent = 'Sent';
          btn.disabled = true;
          ui.toast('Friend request sent!');
          loadFriends();
        } catch (err) {
          ui.toast(err.message, 'error');
        }
      });
    });
  }

  async function loadFriends() {
    const res = await api.request('/api/friends');
    const reqBox = document.getElementById('social-requests-list');
    const friendsBox = document.getElementById('social-friends-list');

    const incoming = res.incoming || [];
    const outgoing = res.outgoing || [];
    const blocked = res.blocked || [];

    const reqHtml = [
      ...incoming.map((p) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:9px;border-radius:10px;background:rgba(0,229,212,0.07);border:1px solid rgba(0,229,212,0.25);">
          <div><strong>@${ui.escapeHtml(p.username)}</strong> wants to connect</div>
          <div style="display:flex;gap:6px;">
            <button class="kf-btn kf-btn-primary kf-btn-sm resp-fr" data-fid="${ui.escapeHtml(p.friendship_id)}" data-act="accept">Accept</button>
            <button class="kf-btn kf-btn-ghost kf-btn-sm resp-fr" data-fid="${ui.escapeHtml(p.friendship_id)}" data-act="decline">Decline</button>
          </div>
        </div>
      `),
      ...outgoing.map((p) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.03);font-size:0.84rem;">
          <span>Pending sent to <strong>@${ui.escapeHtml(p.username)}</strong></span>
          <span class="kf-pill kf-pill-muted">Pending</span>
        </div>
      `),
      ...blocked.map((p) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(255,77,109,0.08);font-size:0.84rem;">
          <span>Blocked: <strong>@${ui.escapeHtml(p.username)}</strong></span>
          <button class="kf-btn kf-btn-ghost kf-btn-sm unblock-usr" data-uid="${ui.escapeHtml(p.id)}">Unblock</button>
        </div>
      `),
    ].join('');

    reqBox.innerHTML = reqHtml || `<div class="text-muted" style="font-size:0.85rem;">No pending requests or blocked users.</div>`;

    reqBox.querySelectorAll('.resp-fr').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.request('/api/friends/respond', {
          method: 'POST',
          body: JSON.stringify({ friendship_id: btn.dataset.fid, action: btn.dataset.act }),
        });
        ui.toast(btn.dataset.act === 'accept' ? 'Friend accepted!' : 'Request declined.');
        loadFriends();
      });
    });

    reqBox.querySelectorAll('.unblock-usr').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.request('/api/friends/unblock', {
          method: 'POST',
          body: JSON.stringify({ target_user_id: btn.dataset.uid }),
        });
        ui.toast('User unblocked.');
        loadFriends();
      });
    });

    const friends = res.friends || [];
    if (!friends.length) {
      friendsBox.innerHTML = `<div class="text-muted" style="font-size:0.85rem;">No accepted friends yet. Search typists above or add opponents after a race!</div>`;
      return;
    }

    friendsBox.innerHTML = friends.map((f) => {
      const isSelected = activePeer && activePeer.id === f.id;
      return `
        <div class="friend-row" data-uid="${ui.escapeHtml(f.id)}" style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;padding:10px;border-radius:10px;background:${isSelected ? 'rgba(0,229,212,0.12)' : 'rgba(255,255,255,0.03)'};border:1px solid ${isSelected ? 'rgba(0,229,212,0.45)' : 'rgba(255,255,255,0.06)'};">
          <div style="display:flex;align-items:center;gap:10px;">
            ${ui.avatarHTML(f.avatar_id, 32)}
            <div>
              <div style="font-weight:600;font-size:0.88rem;">${ui.escapeHtml(f.full_name)}</div>
              <div class="text-muted" style="font-size:0.74rem;">@${ui.escapeHtml(f.username)} • ${f.best_wpm} WPM</div>
            </div>
          </div>
          ${f.unread_messages > 0 ? `<span class="kf-pill">${f.unread_messages}</span>` : ''}
        </div>
      `;
    }).join('');

    friendsBox.querySelectorAll('.friend-row').forEach((row) => {
      row.addEventListener('click', () => {
        const peer = friends.find((x) => x.id === row.dataset.uid);
        if (peer) selectPeer(peer);
      });
    });
  }

  async function loadMessages() {
    if (!activePeer) return;
    const res = await api.request(`/api/messages?peer_id=${encodeURIComponent(activePeer.id)}`);
    const box = document.getElementById('chat-messages');
    const msgs = res.messages || [];
    if (!msgs.length) {
      box.innerHTML = `<div class="text-muted" style="text-align:center;margin:auto;">Say hello to @${ui.escapeHtml(activePeer.username)}!</div>`;
      return;
    }
    box.innerHTML = msgs.map((m) => {
      const mine = m.sender_id === user.id;
      return `
        <div class="chat-bubble ${mine ? 'mine' : 'theirs'}">
          <div>${ui.escapeHtml(m.content)}</div>
          <div class="text-muted" style="font-size:0.68rem;margin-top:4px;text-align:right;">${ui.formatDateShort(m.created_at)}</div>
        </div>
      `;
    }).join('');
    box.scrollTop = box.scrollHeight;
  }

  function selectPeer(peer) {
    activePeer = peer;
    document.getElementById('chat-peer-name').textContent = `${peer.full_name} (@${peer.username})`;
    document.getElementById('chat-peer-sub').textContent = `Level ${peer.level} • Peak ${peer.best_wpm} WPM`;
    document.getElementById('chat-peer-actions').style.display = 'flex';
    document.getElementById('chat-input').disabled = false;
    document.getElementById('chat-send-btn').disabled = false;
    loadFriends();
    loadMessages();
    clearInterval(chatPoll);
    chatPoll = setInterval(loadMessages, 3500);
  }

  document.getElementById('chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activePeer) return;
    const inp = document.getElementById('chat-input');
    const content = inp.value.trim();
    if (!content) return;
    inp.value = '';
    try {
      await api.request('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ receiver_id: activePeer.id, content }),
      });
      await loadMessages();
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-challenge-friend').addEventListener('click', async () => {
    if (!activePeer) return;
    const rm = await api.request('/api/races/create', {
      method: 'POST',
      body: JSON.stringify({ race_type: 'private', difficulty: 'medium', bot_backfill: false }),
    });
    await api.request('/api/friends/challenge', {
      method: 'POST',
      body: JSON.stringify({ friend_id: activePeer.id, room_id: rm.room_id, code: rm.code }),
    });
    ui.toast(`Challenge sent! Opening Room ${rm.code}...`);
    window.location.href = `/race?code=${encodeURIComponent(rm.code)}`;
  });

  document.getElementById('btn-block-friend').addEventListener('click', async () => {
    if (!activePeer) return;
    await api.request('/api/friends/block', {
      method: 'POST',
      body: JSON.stringify({ target_user_id: activePeer.id }),
    });
    ui.toast(`Blocked @${activePeer.username}`);
    activePeer = null;
    document.getElementById('chat-peer-actions').style.display = 'none';
    document.getElementById('chat-input').disabled = true;
    document.getElementById('chat-send-btn').disabled = true;
    document.getElementById('chat-messages').innerHTML = `<div class="text-muted" style="text-align:center;margin:auto;">User blocked.</div>`;
    loadFriends();
  });

  document.getElementById('btn-report-friend').addEventListener('click', () => {
    if (!activePeer) return;
    const modal = ui.showModal(`Report @${activePeer.username}`, `
      <form id="report-form">
        <label class="text-muted" style="font-size:0.82rem;display:block;margin-bottom:6px;">Reason</label>
        <select id="rep-reason" class="kf-select" style="width:100%;margin-bottom:12px;">
          <option value="abusive_chat">Abusive or offensive chat</option>
          <option value="spam">Spam or unsolicited links</option>
          <option value="cheating">Automated bot / cheating</option>
          <option value="other">Other safety concern</option>
        </select>
        <label class="text-muted" style="font-size:0.82rem;display:block;margin-bottom:6px;">Details</label>
        <textarea id="rep-details" class="kf-input" rows="3" placeholder="Optional context..."></textarea>
        <button type="submit" class="kf-btn kf-btn-danger" style="width:100%;margin-top:14px;">Submit Report</button>
      </form>
    `, '460px');

    modal.querySelector('#report-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await api.request('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          reported_id: activePeer.id,
          reason: modal.querySelector('#rep-reason').value,
          details: modal.querySelector('#rep-details').value,
        }),
      });
      modal.remove();
      ui.toast('Report submitted for moderation.');
    });
  });

  api.onRealtimeEvent((type, data) => {
    if (type === 'chat_message' && activePeer && data.sender_id === activePeer.id) {
      loadMessages();
    } else if (type === 'notification') {
      loadFriends();
    }
  });

  document.getElementById('social-search-btn').addEventListener('click', () => {
    searchUsers(document.getElementById('social-search-input').value);
  });

  await Promise.all([searchUsers(''), loadFriends()]);
});
