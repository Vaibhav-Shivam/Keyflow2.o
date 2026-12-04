/* KEYFLOW — API Client, Guest LocalStore & Realtime SSE Bridge */

window.KEYFLOW = window.KEYFLOW || {};

(function () {
  const GUEST_FLAG_KEY = 'kf_guest_mode';
  const GUEST_ATTEMPTS_KEY = 'kf_guest_attempts';

  let currentUser = null;
  let sseSource = null;
  const sseListeners = new Set();

  async function request(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
      ...opts,
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function isGuest() {
    return !currentUser && localStorage.getItem(GUEST_FLAG_KEY) === '1';
  }

  function enableGuestMode() {
    localStorage.setItem(GUEST_FLAG_KEY, '1');
  }

  function clearGuestMode() {
    localStorage.removeItem(GUEST_FLAG_KEY);
  }

  function getGuestAttempts() {
    try {
      return JSON.parse(localStorage.getItem(GUEST_ATTEMPTS_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function saveGuestAttempt(attempt) {
    const list = getGuestAttempts();
    const item = {
      id: 'guest_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      created_at: new Date().toISOString(),
      ...attempt,
    };
    list.unshift(item);
    localStorage.setItem(GUEST_ATTEMPTS_KEY, JSON.stringify(list.slice(0, 100)));
    return { attempt_id: item.id, guest: true, xp_gained: 0, newly_awarded: [] };
  }

  function buildGuestAnalytics() {
    const attempts = getGuestAttempts();
    const keyMap = {};
    const confusedTotals = {};
    const bigramTotals = {};
    const trend = [];

    for (const a of [...attempts].reverse()) {
      for (const [k, st] of Object.entries(a.key_errors || {})) {
        if (!keyMap[k]) keyMap[k] = { key: k, hits: 0, misses: 0, confused: {} };
        keyMap[k].hits += st.hits || 0;
        keyMap[k].misses += st.misses || 0;
      }
      for (const [pair, cnt] of Object.entries(a.confused_pairs || {})) {
        confusedTotals[pair] = (confusedTotals[pair] || 0) + cnt;
        const [exp, got] = pair.split('->');
        if (exp && got && keyMap[exp]) {
          keyMap[exp].confused[got] = (keyMap[exp].confused[got] || 0) + cnt;
        }
      }
      for (const [bg, cnt] of Object.entries(a.weak_bigrams || {})) {
        bigramTotals[bg] = (bigramTotals[bg] || 0) + cnt;
      }
      trend.push({
        id: a.id,
        date: a.created_at,
        mode: a.mode,
        wpm: Number(a.net_wpm || 0),
        gross_wpm: Number(a.gross_wpm || 0),
        accuracy: Number(a.accuracy || 0),
        consistency: Number(a.consistency || 0),
      });
    }

    const heatmap = {};
    const topWeak = [];
    for (const [k, st] of Object.entries(keyMap)) {
      const total = st.hits + st.misses;
      const errRate = total > 0 ? Number(((st.misses / total) * 100).toFixed(1)) : 0;
      const topConf = Object.entries(st.confused)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([typed, count]) => ({ typed, count }));
      const item = { key: k, hits: st.hits, misses: st.misses, total, error_rate: errRate, top_confused: topConf };
      heatmap[k] = item;
      if (st.misses > 0) topWeak.push(item);
    }
    topWeak.sort((a, b) => b.misses - a.misses || b.error_rate - a.error_rate);

    const confusedPairs = Object.entries(confusedTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([pair, count]) => {
        const [expected, typed] = pair.split('->');
        return { pair, expected, typed, count };
      });

    const weakBigrams = Object.entries(bigramTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([bigram, errors]) => ({ bigram, errors }));

    const tips = [];
    if (topWeak.length) {
      tips.push(`Your highest-friction key is '${topWeak[0].key.toUpperCase()}' (${topWeak[0].error_rate}% error rate). Run a Weak-Key Drill!`);
    }
    if (confusedPairs.length) {
      tips.push(`Frequent substitution: typing '${confusedPairs[0].typed.toUpperCase()}' instead of '${confusedPairs[0].expected.toUpperCase()}' (${confusedPairs[0].count}x).`);
    }
    if (!tips.length) {
      tips.push('Complete a practice test or game to unlock live key-level diagnostics.');
    }

    return {
      heatmap,
      top_weak_keys: topWeak.slice(0, 10),
      confused_pairs: confusedPairs,
      weak_bigrams: weakBigrams,
      trend,
      weak_key_trend: [],
      coaching_tips: tips,
      total_attempts: attempts.length,
    };
  }

  async function initSession() {
    try {
      const res = await request('/api/auth/me');
      if (res.authenticated && res.user) {
        currentUser = res.user;
        currentUser._unread = res.unread_notifications || 0;
        connectSSE();
        // Auto-migrate guest attempts if user had local sessions before signing up
        const guestAtt = getGuestAttempts();
        if (guestAtt.length > 0) {
          try {
            const mig = await request('/api/guest/migrate', {
              method: 'POST',
              body: JSON.stringify({ attempts: guestAtt }),
            });
            localStorage.removeItem(GUEST_ATTEMPTS_KEY);
            if (mig.user) currentUser = mig.user;
          } catch {
            // ignore migration retry later
          }
        }
        clearGuestMode();
        return currentUser;
      }
    } catch {
      // offline or unauthenticated
    }
    currentUser = null;
    return null;
  }

  function closeSSE() {
    if (sseSource) {
      try { sseSource.close(); } catch {}
      sseSource = null;
    }
  }

  window.addEventListener('pagehide', closeSSE);
  window.addEventListener('beforeunload', closeSSE);

  function connectSSE() {
    if (sseSource || !currentUser) return;
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      // On serverless deployments (e.g. Vercel), avoid holding persistent SSE sockets
      return;
    }
    try {
      sseSource = new EventSource('/api/events');
      const forward = (type) => (ev) => {
        let data = {};
        try { data = JSON.parse(ev.data); } catch {}
        sseListeners.forEach((fn) => fn(type, data));
      };
      sseSource.addEventListener('notification', forward('notification'));
      sseSource.addEventListener('chat_message', forward('chat_message'));
      sseSource.onerror = () => {
        closeSSE();
        setTimeout(() => { if (currentUser && !document.hidden) connectSSE(); }, 5000);
      };
    } catch {
      // ignore
    }
  }

  function onRealtimeEvent(cb) {
    sseListeners.add(cb);
    return () => sseListeners.delete(cb);
  }

  async function saveAttempt(attemptPayload) {
    if (currentUser) {
      const res = await request('/api/attempts', {
        method: 'POST',
        body: JSON.stringify(attemptPayload),
      });
      if (res.user) currentUser = res.user;
      return res;
    }
    enableGuestMode();
    return saveGuestAttempt(attemptPayload);
  }

  async function getAttempts(params = {}) {
    if (currentUser) {
      const qs = new URLSearchParams(params).toString();
      return request('/api/attempts' + (qs ? '?' + qs : ''));
    }
    let list = getGuestAttempts();
    if (params.mode) list = list.filter((a) => a.mode === params.mode);
    if (params.difficulty) list = list.filter((a) => a.difficulty === params.difficulty);
    if (params.q) {
      const q = params.q.toLowerCase();
      list = list.filter((a) => `${a.mode} ${a.difficulty} ${a.passage_title || ''}`.toLowerCase().includes(q));
    }
    return { attempts: list.slice(0, Number(params.limit || 50)) };
  }

  async function getAnalytics() {
    if (currentUser) {
      return request('/api/analytics');
    }
    return buildGuestAnalytics();
  }

  async function logout() {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } catch {}
    currentUser = null;
    clearGuestMode();
    if (sseSource) {
      sseSource.close();
      sseSource = null;
    }
    window.location.href = '/login';
  }

  window.KEYFLOW.api = {
    request,
    initSession,
    getUser: () => currentUser,
    setUser: (u) => { currentUser = u; },
    isGuest,
    enableGuestMode,
    clearGuestMode,
    getGuestAttempts,
    saveAttempt,
    getAttempts,
    getAnalytics,
    logout,
    onRealtimeEvent,
  };
})();
