/* KEYFLOW — Shared UI Components, Brand Logo, Avatars, Navbar, Notifications & SVG Charts */

window.KEYFLOW = window.KEYFLOW || {};

(function () {
  const AVATARS = {
    'cyan-diamond': {
      label: 'Cyan Diamond',
      svg: `<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#0E141A"/><path d="M20 7L32 20L20 33L8 20L20 7Z" stroke="#22F3E5" stroke-width="2"/><path d="M15 22L20 16.5L25 22" stroke="#22F3E5" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    },
    'pulse-bolt': {
      label: 'Pulse Bolt',
      svg: `<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#0E141A"/><circle cx="20" cy="20" r="13" stroke="#22F3E5" stroke-width="1.8"/><path d="M21 10L13 21H20L19 30L27 19H20L21 10Z" stroke="#22F3E5" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
    },
    'neon-wave': {
      label: 'Neon Wave',
      svg: `<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#0E141A"/><path d="M8 22C11 14 14 14 17 22C20 30 23 30 26 22C28 16 30 16 32 20" stroke="#22F3E5" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    },
    'cyber-shield': {
      label: 'Cyber Shield',
      svg: `<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#0E141A"/><path d="M20 8L30 12V20C30 26.5 25.5 31 20 33C14.5 31 10 26.5 10 20V12L20 8Z" stroke="#22F3E5" stroke-width="1.8"/><circle cx="20" cy="19" r="3" fill="#22F3E5"/></svg>`,
    },
    'orbit-star': {
      label: 'Orbit Star',
      svg: `<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#0E141A"/><ellipse cx="20" cy="20" rx="14" ry="6" transform="rotate(-25 20 20)" stroke="#22F3E5" stroke-width="1.6"/><circle cx="20" cy="20" r="4" fill="#22F3E5"/></svg>`,
    },
    'prism-hex': {
      label: 'Prism Hex',
      svg: `<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#0E141A"/><polygon points="20,7 31,13.5 31,26.5 20,33 9,26.5 9,13.5" stroke="#22F3E5" stroke-width="1.8"/><circle cx="20" cy="20" r="4" stroke="#22F3E5" stroke-width="1.8"/></svg>`,
    },
  };

  function brandLogoSVG(size = 38) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 0 10px rgba(34,243,229,0.65));">
        <defs>
          <linearGradient id="kfCyanGrad" x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#38FFF2"/>
            <stop offset="55%" stop-color="#22F3E5"/>
            <stop offset="100%" stop-color="#00B8AD"/>
          </linearGradient>
        </defs>
        <rect x="16" y="16" width="32" height="32" rx="8" transform="rotate(45 32 32)" stroke="url(#kfCyanGrad)" stroke-width="4.4"/>
        <path d="M24 35L32 27L40 35" stroke="url(#kfCyanGrad)" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;
  }

  function avatarHTML(avatarId = 'cyan-diamond', size = 34) {
    const av = AVATARS[avatarId] || AVATARS['cyan-diamond'];
    return `<span class="inline-flex items-center justify-center rounded-lg overflow-hidden" style="display:inline-flex;width:${size}px;height:${size}px;border:1px solid rgba(0,229,212,0.4);border-radius:10px;overflow:hidden;flex-shrink:0;">${av.svg}</span>`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(message, type = 'info') {
    let wrap = document.getElementById('kf-toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'kf-toast-wrap';
      wrap.className = 'kf-toast-wrap';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = 'kf-toast' + (type === 'error' ? ' error' : '');
    el.innerHTML = `<div style="display:flex;align-items:center;gap:10px;">
      <span style="width:8px;height:8px;border-radius:99px;background:${type === 'error' ? '#FF4D6D' : '#22F3E5'};flex-shrink:0;"></span>
      <span>${escapeHtml(message)}</span>
    </div>`;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3800);
  }

  function showModal(title, bodyHtml, width = '680px') {
    const backdrop = document.createElement('div');
    backdrop.className = 'kf-modal-backdrop';
    backdrop.innerHTML = `
      <div class="kf-modal" style="max-width:${width}">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <h3 class="font-display" style="font-size:1.15rem;font-weight:700;">${escapeHtml(title)}</h3>
          <button class="kf-btn kf-btn-ghost kf-btn-sm" data-close-modal>Close</button>
        </div>
        <div class="kf-modal-body">${bodyHtml}</div>
      </div>
    `;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-close-modal]')) {
        backdrop.remove();
      }
    });
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function formatDateShort(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' +
        d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  }

  async function renderNavbar(activePath) {
    const user = await window.KEYFLOW.api.initSession();
    const mount = document.getElementById('kf-navbar-mount');
    if (!mount) return user;

    const navItems = [
      { href: '/dashboard', label: 'Dashboard' },
      { href: '/practice', label: 'Practice' },
      { href: '/games', label: 'Games' },
      { href: '/race', label: 'Race' },
      { href: '/analytics', label: 'Analytics' },
      { href: '/leaderboard', label: 'Leaderboard' },
      { href: '/social', label: 'Social' },
    ];

    const linksHtml = navItems
      .map((item) => `<a href="${item.href}" class="kf-nav-link ${activePath === item.href ? 'active' : ''}">${item.label}</a>`)
      .join('');

    const rightHtml = user
      ? `
        <div style="display:flex;align-items:center;gap:12px;">
          <div class="notif-wrap">
            <button id="kf-notif-btn" class="kf-btn kf-btn-ghost kf-btn-sm" title="Notifications" style="position:relative;padding:7px 10px;">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
              <span id="kf-notif-badge" class="notif-badge" style="display:${user._unread > 0 ? 'flex' : 'none'}">${user._unread || 0}</span>
            </button>
            <div id="kf-notif-dropdown" class="notif-dropdown" style="display:none;"></div>
          </div>
          <a href="/profile" style="display:flex;align-items:center;gap:9px;padding:4px 10px 4px 5px;border-radius:10px;border:1px solid rgba(255,255,255,0.09);background:rgba(255,255,255,0.03);">
            ${avatarHTML(user.avatar_id, 30)}
            <div style="line-height:1.15;">
              <div style="font-size:0.82rem;font-weight:600;">${escapeHtml(user.username)}</div>
              <div style="font-size:0.7rem;color:var(--cyan-bright);">Lvl ${user.level} • ${user.xp} XP</div>
            </div>
          </a>
        </div>
      `
      : `
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="kf-pill kf-pill-muted">Guest Mode</span>
          <a href="/login" class="kf-btn kf-btn-primary kf-btn-sm">Sign In / Save Progress</a>
        </div>
      `;

    mount.innerHTML = `
      <nav class="kf-navbar">
        <div class="kf-nav-inner">
          <a href="${user ? '/dashboard' : '/'}" class="kf-brand-link">
            ${brandLogoSVG(34)}
            <div class="kf-brand-text">
              <span class="kf-brand-title">KEYFLOW</span>
              <span class="kf-brand-sub">TYPE • LEARN • COMPETE</span>
            </div>
          </a>
          <div class="kf-nav-links" id="kf-nav-links">${linksHtml}</div>
          <div style="display:flex;align-items:center;gap:10px;">
            ${rightHtml}
            <button id="kf-mobile-menu-btn" class="kf-btn kf-btn-ghost kf-btn-sm" style="display:none;">Menu</button>
          </div>
        </div>
      </nav>
      ${
        !user
          ? `<div class="kf-guest-banner">
              <span>Practicing in <strong>Guest Mode</strong> — sessions are stored locally in your browser.</span>
              <a href="/login#signup" class="kf-btn kf-btn-primary kf-btn-sm" style="padding:4px 12px;">Create Free Account to Sync & Compete</a>
            </div>`
          : ''
      }
    `;

    // Mobile toggle visibility
    const mobBtn = document.getElementById('kf-mobile-menu-btn');
    const navLinks = document.getElementById('kf-nav-links');
    const updateMob = () => {
      if (mobBtn) mobBtn.style.display = window.innerWidth <= 720 ? 'inline-flex' : 'none';
    };
    updateMob();
    window.addEventListener('resize', updateMob);
    if (mobBtn && navLinks) {
      mobBtn.addEventListener('click', () => navLinks.classList.toggle('open'));
    }

    // Notification Bell wiring
    if (user) {
      const notifBtn = document.getElementById('kf-notif-btn');
      const dropdown = document.getElementById('kf-notif-dropdown');
      const badge = document.getElementById('kf-notif-badge');

      async function loadNotifications() {
        try {
          const data = await window.KEYFLOW.api.request('/api/notifications');
          const items = data.notifications || [];
          const unread = items.filter((n) => !n.is_read).length;
          if (badge) {
            badge.textContent = unread;
            badge.style.display = unread > 0 ? 'flex' : 'none';
          }
          if (!items.length) {
            dropdown.innerHTML = `<div style="padding:16px;text-align:center;color:var(--text-secondary);font-size:0.85rem;">No notifications yet.</div>`;
            return;
          }
          dropdown.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.08);">
              <strong style="font-size:0.85rem;">Notifications</strong>
              <button id="kf-mark-all-read" class="kf-btn kf-btn-ghost kf-btn-sm" style="padding:3px 9px;font-size:0.74rem;">Mark all read</button>
            </div>
            ${items.map(renderNotifRow).join('')}
          `;
          const markBtn = document.getElementById('kf-mark-all-read');
          if (markBtn) {
            markBtn.onclick = async () => {
              await window.KEYFLOW.api.request('/api/notifications/read', { method: 'POST', body: '{}' });
              loadNotifications();
            };
          }
        } catch {}
      }

      function renderNotifRow(n) {
        const p = n.payload || {};
        let text = p.message || 'Activity update';
        let link = '';
        if (n.type === 'friend_request') {
          text = `<strong>@${escapeHtml(p.from_username)}</strong> sent you a friend request.`;
          link = `<a href="/social" class="text-cyan" style="font-size:0.76rem;">View Request →</a>`;
        } else if (n.type === 'friend_accepted') {
          text = `<strong>@${escapeHtml(p.by_username)}</strong> accepted your friend request!`;
          link = `<a href="/social" class="text-cyan" style="font-size:0.76rem;">Open Chat →</a>`;
        } else if (n.type === 'race_invite') {
          text = `<strong>@${escapeHtml(p.from_username)}</strong> challenged you to a race (Code: <strong>${escapeHtml(p.code)}</strong>)`;
          link = `<a href="/race?code=${encodeURIComponent(p.code || '')}" class="text-cyan" style="font-size:0.76rem;">Join Race →</a>`;
        } else if (n.type === 'new_message') {
          text = `New message from <strong>@${escapeHtml(p.from_username)}</strong>: "${escapeHtml(p.preview || '')}"`;
          link = `<a href="/social" class="text-cyan" style="font-size:0.76rem;">Reply →</a>`;
        } else if (n.type === 'badge_unlocked') {
          text = `Badge Unlocked: <strong>${escapeHtml(p.badge?.name || 'Achievement')}</strong> (+${p.badge?.xp || 0} XP)`;
          link = `<a href="/profile" class="text-cyan" style="font-size:0.76rem;">View Badges →</a>`;
        }
        return `
          <div style="padding:9px;border-radius:10px;margin-bottom:6px;background:${n.is_read ? 'rgba(255,255,255,0.02)' : 'rgba(0,229,212,0.08)'};border:1px solid ${n.is_read ? 'rgba(255,255,255,0.05)' : 'rgba(0,229,212,0.28)'};font-size:0.82rem;">
            <div>${text}</div>
            <div style="display:flex;justify-content:space-between;margin-top:4px;color:var(--text-secondary);font-size:0.72rem;">
              <span>${formatDateShort(n.created_at)}</span>
              ${link}
            </div>
          </div>
        `;
      }

      if (notifBtn && dropdown) {
        notifBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const open = dropdown.style.display === 'block';
          dropdown.style.display = open ? 'none' : 'block';
          if (!open) loadNotifications();
        });
        document.addEventListener('click', (e) => {
          if (!dropdown.contains(e.target) && e.target !== notifBtn) {
            dropdown.style.display = 'none';
          }
        });
      }

      window.KEYFLOW.api.onRealtimeEvent((type, data) => {
        if (type === 'notification') {
          if (badge) {
            const cur = parseInt(badge.textContent || '0', 10) + 1;
            badge.textContent = cur;
            badge.style.display = 'flex';
          }
          if (data?.type === 'badge_unlocked') {
            toast(`Badge Unlocked: ${data.payload?.badge?.name}!`);
          } else if (data?.type === 'race_invite') {
            toast(`@${data.payload?.from_username} challenged you to a race (Code: ${data.payload?.code})`);
          } else if (data?.type === 'friend_request') {
            toast(`Friend request from @${data.payload?.from_username}`);
          }
        }
      });
    }

    return user;
  }

  /**
   * Render a crisp dual-series SVG trend chart (WPM + Accuracy/Consistency)
   */
  function renderTrendChart(container, points, options = {}) {
    if (!container) return;
    if (!points || points.length === 0) {
      container.innerHTML = `<div style="height:220px;display:flex;align-items:center;justify-content:center;color:var(--text-secondary);font-size:0.9rem;">Complete at least 1 typing session to generate trend graphs.</div>`;
      return;
    }

    const width = container.clientWidth || 640;
    const height = options.height || 230;
    const padL = 42, padR = 20, padT = 18, padB = 30;
    const plotW = Math.max(120, width - padL - padR);
    const plotH = height - padT - padB;

    const primaryKey = options.primaryKey || 'wpm';
    const secondaryKey = options.secondaryKey || 'accuracy';
    const showSecondary = options.showSecondary !== false;

    const vals1 = points.map((p) => Number(p[primaryKey] || 0));
    const max1 = Math.max(40, ...vals1) * 1.12;
    const min1 = 0;

    const xAt = (i) => (points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW);
    const yAt1 = (v) => padT + plotH - ((v - min1) / (max1 - min1)) * plotH;
    const yAtPct = (v) => padT + plotH - (Math.min(100, Math.max(0, v)) / 100) * plotH;

    const path1 = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt1(Number(p[primaryKey] || 0)).toFixed(1)}`).join(' ');
    const area1 = `${path1} L ${xAt(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    const path2 = showSecondary
      ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAtPct(Number(p[secondaryKey] || 0)).toFixed(1)}`).join(' ')
      : '';

    const gridLines = [0.25, 0.5, 0.75, 1].map((f) => {
      const y = (padT + plotH * (1 - f)).toFixed(1);
      const lbl = Math.round(max1 * f);
      return `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="rgba(255,255,255,0.06)" />
              <text x="${padL - 8}" y="${Number(y) + 4}" fill="#64748B" font-size="11" text-anchor="end">${lbl}</text>`;
    }).join('');

    const dots = points.map((p, i) => {
      const cx = xAt(i).toFixed(1);
      const cy = yAt1(Number(p[primaryKey] || 0)).toFixed(1);
      const label = `${options.primaryLabel || 'WPM'}: ${p[primaryKey]}${showSecondary ? ` | ${options.secondaryLabel || 'Acc'}: ${p[secondaryKey]}%` : ''} (${formatDateShort(p.date)})`;
      return `<circle cx="${cx}" cy="${cy}" r="4" fill="#22F3E5" stroke="#0B0D10" stroke-width="1.5"><title>${escapeHtml(label)}</title></circle>`;
    }).join('');

    container.innerHTML = `
      <svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" style="overflow:visible;">
        <defs>
          <linearGradient id="kfAreaCyan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#22F3E5" stop-opacity="0.3"/>
            <stop offset="100%" stop-color="#22F3E5" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${area1}" fill="url(#kfAreaCyan)" />
        <path d="${path1}" fill="none" stroke="#22F3E5" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        ${showSecondary ? `<path d="${path2}" fill="none" stroke="#94A3B8" stroke-width="1.8" stroke-dasharray="4 4" />` : ''}
        ${dots}
        <text x="${padL}" y="${height - 6}" fill="#64748B" font-size="11">${points.length > 1 ? formatDateShort(points[0].date) : 'Session 1'}</text>
        <text x="${width - padR}" y="${height - 6}" fill="#64748B" font-size="11" text-anchor="end">${points.length > 1 ? formatDateShort(points[points.length - 1].date) : ''}</text>
      </svg>
    `;
  }

  window.KEYFLOW.ui = {
    AVATARS,
    brandLogoSVG,
    avatarHTML,
    escapeHtml,
    toast,
    showModal,
    formatDateShort,
    renderNavbar,
    renderTrendChart,
  };
})();
