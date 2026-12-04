/* KEYFLOW — Live Racing Hub (Solo vs Bots, Global Matchmaking, Private Rooms) */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui, TypingEngine, passages } = window.KEYFLOW;
  const user = await ui.renderNavbar('/race');

  const lobbyPanel = document.getElementById('race-lobby-panel');
  const arenaPanel = document.getElementById('race-arena-panel');
  const lanesEl = document.getElementById('race-lanes');
  const statusTitle = document.getElementById('race-status-title');
  const statusSub = document.getElementById('race-status-sub');
  const roomBadge = document.getElementById('race-room-badge');
  const resultsBox = document.getElementById('race-results-box');
  const inviteBtn = document.getElementById('btn-invite-friend');
  const startNowBtn = document.getElementById('btn-start-private-now');

  let activeRoom = null;
  let pollTimer = null;
  let localBotTimer = null;
  let raceEngine = null;
  let raceFinishedSaved = false;

  async function loadRaceHistory() {
    const tbody = document.getElementById('race-history-body');
    if (!user) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-muted" style="text-align:center;padding:20px;">Sign in to save global & bot race rankings.</td></tr>`;
      return;
    }
    try {
      const res = await api.request('/api/races/history');
      const rows = res.races || [];
      if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-muted" style="text-align:center;padding:20px;">No races completed yet.</td></tr>`;
        return;
      }
      tbody.innerHTML = rows.map((r) => `
        <tr>
          <td>${ui.formatDateShort(r.created_at)}</td>
          <td><span class="kf-pill" style="text-transform:uppercase;">${ui.escapeHtml(r.race_type)}</span></td>
          <td class="text-cyan" style="font-weight:700;">#${r.placement}</td>
          <td>${r.wpm} WPM</td>
          <td>${r.accuracy}%</td>
          <td class="text-muted">${ui.escapeHtml((r.opponents || []).join(', '))}</td>
        </tr>
      `).join('');
    } catch {}
  }

  function renderLanes(participants) {
    lanesEl.innerHTML = participants.map((p) => {
      const isSelf = (user && p.id === user.id) || p.id === 'guest_self';
      return `
        <div class="race-lane ${isSelf ? 'self' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.86rem;">
            <div style="display:flex;align-items:center;gap:8px;">
              ${ui.avatarHTML(p.avatar_id || 'cyan-diamond', 24)}
              <strong>${ui.escapeHtml(p.name)}</strong>
              ${p.is_bot ? '<span class="kf-pill kf-pill-muted" style="font-size:0.68rem;">BOT</span>' : ''}
              ${p.placement ? `<span class="kf-pill" style="font-size:0.7rem;">#${p.placement}</span>` : ''}
            </div>
            <div style="font-family:var(--font-mono);">
              <span class="text-cyan">${Math.round(p.wpm || 0)} WPM</span>
              <span class="text-muted"> • ${Math.round(p.progress || 0)}%</span>
            </div>
          </div>
          <div class="race-bar-track">
            <div class="race-bar-fill ${p.is_bot ? 'bot' : ''}" style="width:${Math.min(100, p.progress || 0)}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  function leaveRace() {
    clearInterval(pollTimer);
    clearInterval(localBotTimer);
    if (raceEngine) {
      raceEngine.destroy();
      raceEngine = null;
    }
    activeRoom = null;
    arenaPanel.style.display = 'none';
    lobbyPanel.style.display = 'grid';
    roomBadge.style.display = 'none';
    resultsBox.style.display = 'none';
  }

  function renderPostRaceLeaderboard(room) {
    if (raceFinishedSaved) return;
    raceFinishedSaved = true;
    const sorted = [...room.participants].sort((a, b) => (a.placement || 99) - (b.placement || 99) || b.progress - a.progress);
    const self = sorted.find((p) => (user && p.id === user.id) || p.id === 'guest_self');
    const placement = self?.placement || sorted.indexOf(self) + 1;

    resultsBox.style.display = 'block';
    resultsBox.innerHTML = `
      <h3 class="font-display" style="font-size:1.12rem;font-weight:700;margin-bottom:12px;">
        Race Finished — You placed <span class="text-cyan">#${placement}</span>!
      </h3>
      <div class="kf-table-wrap">
        <table class="kf-table">
          <thead><tr><th>Place</th><th>Racer</th><th>WPM</th><th>Accuracy</th><th>Action</th></tr></thead>
          <tbody>
            ${sorted.map((p, idx) => {
              const isSelf = (user && p.id === user.id) || p.id === 'guest_self';
              const canAdd = user && !isSelf && !p.is_bot;
              return `
                <tr>
                  <td class="text-cyan" style="font-weight:700;">#${p.placement || idx + 1}</td>
                  <td>${ui.escapeHtml(p.name)} ${p.is_bot ? '<span class="kf-pill kf-pill-muted">BOT</span>' : ''}</td>
                  <td>${Math.round(p.wpm || 0)}</td>
                  <td>${(p.accuracy || 100).toFixed(1)}%</td>
                  <td>
                    ${canAdd ? `<button class="kf-btn kf-btn-outline kf-btn-sm add-friend-race" data-uid="${ui.escapeHtml(p.id)}">Add Friend</button>` : '<span class="text-muted">—</span>'}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    resultsBox.querySelectorAll('.add-friend-race').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.request('/api/friends/request', {
            method: 'POST',
            body: JSON.stringify({ target_user_id: btn.dataset.uid }),
          });
          btn.textContent = 'Requested';
          btn.disabled = true;
          ui.toast('Friend request sent!');
        } catch (err) {
          ui.toast(err.message, 'error');
        }
      });
    });

    if (user && !room.localOnly) {
      api.request('/api/races/history', {
        method: 'POST',
        body: JSON.stringify({
          room_id: room.id,
          race_type: room.race_type,
          placement,
          wpm: self?.wpm || 0,
          accuracy: self?.accuracy || 100,
          opponents: sorted.filter((x) => x.id !== user.id).map((x) => x.name),
        }),
      }).then(() => loadRaceHistory()).catch(() => {});
    }
  }

  function startTypingInRoom(room) {
    if (raceEngine) return;
    raceFinishedSaved = false;
    raceEngine = new TypingEngine({
      container: document.getElementById('race-typing-box'),
      passage: room.passage,
      durationSec: 0,
      onTick: (snap) => {
        if (!activeRoom) return;
        if (activeRoom.status === 'countdown' || activeRoom.status === 'waiting') {
          // Wait until race starts
          return;
        }
        if (activeRoom.localOnly) {
          const self = activeRoom.participants.find((p) => p.id === 'guest_self');
          if (self) {
            self.progress = snap.progress;
            self.wpm = snap.netWpm;
            self.accuracy = snap.accuracy;
          }
        }
      },
      onKey: (_exp, _typed, _ok, snap) => {
        if (!activeRoom || activeRoom.status !== 'racing') return;
        if (!activeRoom.localOnly) {
          api.request(`/api/races/${activeRoom.id}/progress`, {
            method: 'POST',
            body: JSON.stringify({ progress: snap.progress, wpm: snap.netWpm, accuracy: snap.accuracy, finished: false }),
          }).catch(() => {});
        }
      },
      onComplete: async (snap) => {
        if (!activeRoom) return;
        await api.saveAttempt({
          mode: 'race',
          difficulty: activeRoom.difficulty || 'medium',
          duration_sec: snap.durationSec || 30,
          gross_wpm: snap.grossWpm,
          net_wpm: snap.netWpm,
          accuracy: snap.accuracy,
          consistency: snap.consistency,
          longest_streak: snap.longestStreak,
          correct_chars: snap.correctChars,
          incorrect_chars: snap.incorrectChars,
          total_errors: snap.totalErrors,
          key_errors: snap.keyErrors,
          confused_pairs: snap.confusedPairs,
          weak_bigrams: snap.weakBigrams,
          passage_title: `Race (${activeRoom.race_type})`,
        });
        if (activeRoom.localOnly) {
          const self = activeRoom.participants.find((p) => p.id === 'guest_self');
          if (self && !self.finished) {
            self.finished = true;
            self.progress = 100;
            self.wpm = snap.netWpm;
            self.accuracy = snap.accuracy;
            self.placement = activeRoom.participants.filter((p) => p.finished).length;
          }
          renderPostRaceLeaderboard(activeRoom);
        } else {
          await api.request(`/api/races/${activeRoom.id}/progress`, {
            method: 'POST',
            body: JSON.stringify({ progress: 100, wpm: snap.netWpm, accuracy: snap.accuracy, finished: true }),
          });
          const latest = await api.request(`/api/races/${activeRoom.id}`);
          activeRoom = latest;
          renderLanes(latest.participants);
          renderPostRaceLeaderboard(latest);
        }
      },
    });
  }

  async function enterServerRoom(roomId) {
    lobbyPanel.style.display = 'none';
    arenaPanel.style.display = 'block';
    resultsBox.style.display = 'none';
    raceFinishedSaved = false;

    const refresh = async () => {
      try {
        const snap = await api.request(`/api/races/${roomId}`);
        activeRoom = snap;
        roomBadge.style.display = 'inline-flex';
        roomBadge.textContent = `Room Code: ${snap.code}`;
        inviteBtn.style.display = snap.race_type === 'private' ? 'inline-flex' : 'none';
        startNowBtn.style.display = snap.status === 'waiting' ? 'inline-flex' : 'none';

        if (!raceEngine) startTypingInRoom(snap);

        if (snap.status === 'waiting') {
          statusTitle.textContent = `Waiting in Room ${snap.code}`;
          statusSub.textContent = 'Share the room code with friends or click "Start Race Now".';
          raceEngine.container.style.pointerEvents = 'none';
        } else if (snap.status === 'countdown') {
          const rem = Math.max(1, Math.ceil((snap.start_ts || snap.server_time) - snap.server_time));
          statusTitle.innerHTML = `Starting in <span class="text-cyan">${rem}</span>...`;
          statusSub.textContent = 'Hands on home row!';
          raceEngine.container.style.pointerEvents = 'none';
        } else if (snap.status === 'racing') {
          statusTitle.innerHTML = `<span class="text-cyan">RACE LIVE!</span>`;
          statusSub.textContent = 'Type the passage below as fast and accurately as possible.';
          if (raceEngine.container.style.pointerEvents !== 'auto') {
            raceEngine.container.style.pointerEvents = 'auto';
            raceEngine.focus();
          }
        } else if (snap.status === 'finished') {
          statusTitle.textContent = 'Race Complete';
          statusSub.textContent = 'Final standings below.';
          renderPostRaceLeaderboard(snap);
        }
        renderLanes(snap.participants);
      } catch (err) {
        ui.toast(err.message, 'error');
        leaveRace();
      }
    };

    await refresh();
    clearInterval(pollTimer);
    pollTimer = setInterval(refresh, 450);
  }

  // Local Guest Bot Race fallback (so Guest Mode can also race bots!)
  function startLocalGuestBotRace(difficulty) {
    const passage = passages.getPassage('intermediate');
    const bots = {
      easy: [['ByteBot', 34], ['EchoBot', 39]],
      medium: [['PulseBot', 58], ['VectorBot', 64]],
      hard: [['VortexBot', 82], ['NovaBot', 89]],
      expert: [['HyperBot', 108], ['ApexBot', 118]],
    }[difficulty] || [['PulseBot', 58], ['VectorBot', 64]];

    activeRoom = {
      id: 'local_bot_' + Date.now(),
      code: 'LOCAL',
      race_type: 'bot',
      difficulty,
      status: 'countdown',
      passage,
      localOnly: true,
      participants: [
        { id: 'guest_self', name: 'Guest (You)', avatar_id: 'cyan-diamond', is_bot: false, progress: 0, wpm: 0, accuracy: 100, finished: false, placement: null },
        ...bots.map(([name, wpm], idx) => ({
          id: 'lbot_' + idx, name, avatar_id: 'cyber-shield', is_bot: true, bot_wpm: wpm, progress: 0, wpm: 0, accuracy: 96.5, finished: false, placement: null
        })),
      ],
    };

    lobbyPanel.style.display = 'none';
    arenaPanel.style.display = 'block';
    resultsBox.style.display = 'none';
    startTypingInRoom(activeRoom);
    raceEngine.container.style.pointerEvents = 'none';
    renderLanes(activeRoom.participants);

    let count = 3;
    statusTitle.innerHTML = `Starting in <span class="text-cyan">${count}</span>...`;
    const cd = setInterval(() => {
      count--;
      if (count > 0) {
        statusTitle.innerHTML = `Starting in <span class="text-cyan">${count}</span>...`;
      } else {
        clearInterval(cd);
        activeRoom.status = 'racing';
        statusTitle.innerHTML = `<span class="text-cyan">RACE LIVE!</span>`;
        statusSub.textContent = 'Beat the AI bots to the finish line!';
        raceEngine.container.style.pointerEvents = 'auto';
        raceEngine.focus();
        const startMs = performance.now();
        localBotTimer = setInterval(() => {
          if (!activeRoom || activeRoom.status !== 'racing') return;
          const elapsed = (performance.now() - startMs) / 1000;
          for (const p of activeRoom.participants) {
            if (!p.is_bot || p.finished) continue;
            const cps = (p.bot_wpm * 5) / 60;
            p.progress = Math.min(100, Number((((elapsed * cps) / passage.length) * 100).toFixed(1)));
            p.wpm = p.bot_wpm;
            if (p.progress >= 100) {
              p.finished = true;
              p.placement = activeRoom.participants.filter((x) => x.finished).length;
            }
          }
          renderLanes(activeRoom.participants);
        }, 200);
      }
    }, 1000);
  }

  // Button bindings
  document.getElementById('btn-start-bot-race').addEventListener('click', async () => {
    const diff = document.getElementById('bot-diff-select').value;
    if (!user) {
      startLocalGuestBotRace(diff);
      return;
    }
    try {
      const res = await api.request('/api/races/create', {
        method: 'POST',
        body: JSON.stringify({ race_type: 'bot', difficulty: diff, bot_backfill: true }),
      });
      await enterServerRoom(res.room_id);
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-global-match').addEventListener('click', async () => {
    if (!user) {
      ui.toast('Sign in to enter global matchmaking lobbies.', 'error');
      return;
    }
    try {
      const res = await api.request('/api/races/matchmake', {
        method: 'POST',
        body: JSON.stringify({
          difficulty: 'medium',
          bot_backfill: document.getElementById('global-bot-backfill').checked,
        }),
      });
      await enterServerRoom(res.room_id);
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-create-private').addEventListener('click', async () => {
    if (!user) {
      ui.toast('Sign in to host private race rooms.', 'error');
      return;
    }
    try {
      const res = await api.request('/api/races/create', {
        method: 'POST',
        body: JSON.stringify({ race_type: 'private', difficulty: 'medium', bot_backfill: false }),
      });
      ui.toast(`Private room created! Code: ${res.code}`);
      await enterServerRoom(res.room_id);
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  });

  async function joinByCode(code) {
    if (!user) {
      ui.toast('Sign in to join private race rooms.', 'error');
      return;
    }
    try {
      const res = await api.request('/api/races/join', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim().toUpperCase() }),
      });
      await enterServerRoom(res.room_id);
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  }

  document.getElementById('btn-join-private').addEventListener('click', () => {
    const code = document.getElementById('private-code-input').value;
    if (code) joinByCode(code);
  });

  startNowBtn.addEventListener('click', async () => {
    if (!activeRoom) return;
    await api.request(`/api/races/${activeRoom.id}/start`, { method: 'POST', body: '{}' });
  });

  inviteBtn.addEventListener('click', async () => {
    if (!activeRoom || !user) return;
    const fRes = await api.request('/api/friends');
    const friends = fRes.friends || [];
    if (!friends.length) {
      ui.toast('Add friends first on the Social page to send direct invites.', 'error');
      return;
    }
    const modal = ui.showModal(`Invite Friend to Room ${activeRoom.code}`, `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${friends.map((f) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px;border-radius:10px;background:rgba(255,255,255,0.03);">
            <span><strong>@${ui.escapeHtml(f.username)}</strong> (${ui.escapeHtml(f.full_name)})</span>
            <button class="kf-btn kf-btn-primary kf-btn-sm send-race-invite" data-fid="${ui.escapeHtml(f.id)}">Send Invite</button>
          </div>
        `).join('')}
      </div>
    `, '460px');
    modal.querySelectorAll('.send-race-invite').forEach((b) => {
      b.addEventListener('click', async () => {
        await api.request('/api/friends/challenge', {
          method: 'POST',
          body: JSON.stringify({ friend_id: b.dataset.fid, room_id: activeRoom.id, code: activeRoom.code }),
        });
        b.textContent = 'Invited!';
        b.disabled = true;
        ui.toast('Race invite sent!');
      });
    });
  });

  document.getElementById('btn-leave-race').addEventListener('click', leaveRace);

  await loadRaceHistory();
  const urlCode = new URLSearchParams(window.location.search).get('code');
  if (urlCode && user) {
    document.getElementById('private-code-input').value = urlCode;
    joinByCode(urlCode);
  }
});
