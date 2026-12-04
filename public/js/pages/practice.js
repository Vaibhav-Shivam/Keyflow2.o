/* KEYFLOW — Practice Page Controller (Timed, Weak-Key, Guided Lessons, Custom) */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui, TypingEngine, VirtualKeyboard, passages } = window.KEYFLOW;
  await ui.renderNavbar('/practice');

  const params = new URLSearchParams(window.location.search);
  let mode = params.get('mode') || 'timed';
  let difficulty = 'intermediate';
  let durationSec = 30;
  let currentTitle = 'Timed Practice';
  let targetWeakKeys = params.get('keys') ? params.get('keys').split(',').filter(Boolean) : [];
  let targetBigrams = [];
  let previousAttempt = null;

  // Fetch analytics for weak-key mode & comparison
  const [analytics, recentRes] = await Promise.all([
    api.getAnalytics(),
    api.getAttempts({ limit: 1 }),
  ]);
  if (recentRes.attempts && recentRes.attempts.length) {
    previousAttempt = recentRes.attempts[0];
  }
  if (!targetWeakKeys.length && analytics.top_weak_keys?.length) {
    targetWeakKeys = analytics.top_weak_keys.slice(0, 5).map((x) => x.key);
  }
  if (analytics.weak_bigrams?.length) {
    targetBigrams = analytics.weak_bigrams.slice(0, 4).map((x) => x.bigram);
  }

  // Populate lessons dropdown
  const lessonSelect = document.getElementById('lesson-select');
  const lessonDesc = document.getElementById('lesson-desc');
  passages.LESSONS.forEach((ls) => {
    const opt = document.createElement('option');
    opt.value = ls.id;
    opt.textContent = ls.title;
    lessonSelect.appendChild(opt);
  });

  // Initialize Virtual Keyboard
  const kbMount = document.getElementById('practice-virtual-kb');
  const vk = new VirtualKeyboard(kbMount, { mode: 'practice', showFingerGuide: true });

  // Initialize Typing Engine
  const boxEl = document.getElementById('practice-typing-box');
  const resultCard = document.getElementById('practice-result-card');

  const hudNet = document.getElementById('hud-net-wpm');
  const hudGross = document.getElementById('hud-gross-wpm');
  const hudAcc = document.getElementById('hud-acc');
  const hudStreak = document.getElementById('hud-streak');
  const hudTime = document.getElementById('hud-time');
  const hudTimeLbl = document.getElementById('hud-time-label');

  const engine = new TypingEngine({
    container: boxEl,
    passage: passages.getPassage(difficulty),
    durationSec,
    onTick: (snap) => {
      hudNet.textContent = Math.round(snap.netWpm);
      hudGross.textContent = Math.round(snap.grossWpm);
      hudAcc.textContent = `${snap.accuracy}%`;
      hudStreak.textContent = snap.currentStreak;
      hudTimeLbl.textContent = snap.durationSec > 0 ? 'Time Left' : 'Elapsed';
      hudTime.textContent = `${snap.remainingSec}s`;
    },
    onKey: (expectedChar, typedChar, isCorrect) => {
      if (typedChar && typedChar !== 'Backspace') {
        vk.flashKey(typedChar, isCorrect);
      }
      vk.highlightTarget(expectedChar);
    },
    onRestart: () => {
      resultCard.style.display = 'none';
      loadModePassage(false);
    },
    onComplete: async (snap) => {
      await handleAttemptComplete(snap);
    },
  });

  function renderWeakKeyBadges() {
    const wrap = document.getElementById('weak-keys-badges');
    if (!targetWeakKeys.length) {
      wrap.innerHTML = `<span class="kf-pill kf-pill-muted">No errors recorded yet — using balanced starter keys</span>`;
      return;
    }
    wrap.innerHTML = targetWeakKeys
      .map((k) => `<span class="kf-pill kf-pill-error" style="font-family:var(--font-mono);">${ui.escapeHtml(k.toUpperCase())}</span>`)
      .join('');
  }

  function loadModePassage(generateNew = true) {
    resultCard.style.display = 'none';
    document.getElementById('weak-key-panel').style.display = mode === 'weak_key' ? 'block' : 'none';
    document.getElementById('lesson-panel').style.display = mode === 'lesson' ? 'block' : 'none';
    document.getElementById('custom-panel').style.display = mode === 'custom' ? 'block' : 'none';
    document.getElementById('timed-controls').style.display = mode === 'timed' ? 'flex' : 'none';

    let text = engine.passage;
    if (mode === 'timed') {
      engine.durationSec = durationSec;
      currentTitle = `Timed (${difficulty})`;
      if (generateNew || !text) text = passages.getPassage(difficulty);
    } else if (mode === 'weak_key') {
      engine.durationSec = 45;
      currentTitle = 'Weak-Key Drill';
      renderWeakKeyBadges();
      if (generateNew) text = passages.generateWeakKeyDrill(targetWeakKeys, targetBigrams, 34);
    } else if (mode === 'lesson') {
      const ls = passages.LESSONS.find((x) => x.id === lessonSelect.value) || passages.LESSONS[0];
      lessonDesc.textContent = `${ls.subtitle} (Target: ${ls.targetWpm} WPM / ${ls.targetAcc}% Acc)`;
      engine.durationSec = 0;
      currentTitle = ls.title;
      text = ls.text;
    } else if (mode === 'custom') {
      const raw = document.getElementById('custom-passage-input').value.trim();
      const customDur = parseInt(document.getElementById('custom-duration-input').value || '0', 10);
      engine.durationSec = Math.max(0, Math.min(300, isNaN(customDur) ? 0 : customDur));
      currentTitle = 'Custom Passage';
      text = raw || 'paste your own custom paragraph or code snippet above and click load custom passage to start practicing';
    }

    engine.setPassage(text);
    engine.focus();
  }

  async function handleAttemptComplete(snap) {
    const payload = {
      mode,
      difficulty,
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
      passage_title: currentTitle,
    };

    let saveRes = {};
    try {
      saveRes = await api.saveAttempt(payload);
    } catch (err) {
      ui.toast(err.message, 'error');
    }

    const wpmDelta = previousAttempt ? (snap.netWpm - Number(previousAttempt.net_wpm)).toFixed(1) : null;
    const accDelta = previousAttempt ? (snap.accuracy - Number(previousAttempt.accuracy)).toFixed(1) : null;
    previousAttempt = { net_wpm: snap.netWpm, accuracy: snap.accuracy };

    const mistypedPairs = Object.entries(snap.confusedPairs || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const weakKeysThisRun = Object.entries(snap.keyErrors || {})
      .filter(([, st]) => st.misses > 0)
      .sort((a, b) => b[1].misses - a[1].misses)
      .slice(0, 4)
      .map(([k]) => k);

    const badgeNotice = (saveRes.newly_awarded || []).length
      ? `<div style="margin-bottom:14px;padding:10px 14px;border-radius:10px;background:rgba(0,229,212,0.12);border:1px solid rgba(0,229,212,0.4);">
           <strong>New Badge Unlocked:</strong> ${saveRes.newly_awarded.map((b) => `${ui.escapeHtml(b.name)} (+${b.xp} XP)`).join(', ')}
         </div>`
      : '';

    resultCard.style.display = 'block';
    resultCard.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
        <div>
          <h2 class="font-display" style="font-size:1.3rem;font-weight:800;">Session Complete</h2>
          <p class="text-muted" style="font-size:0.84rem;">${ui.escapeHtml(currentTitle)} ${saveRes.xp_gained ? `• +${saveRes.xp_gained} XP earned` : '• Saved locally (Guest Mode)'}</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          ${weakKeysThisRun.length ? `<button id="res-drill-weak" class="kf-btn kf-btn-outline kf-btn-sm">Drill Weak Keys (${weakKeysThisRun.map((k) => k.toUpperCase()).join(', ')})</button>` : ''}
          <button id="res-retry" class="kf-btn kf-btn-primary kf-btn-sm">Practice Again</button>
          <a href="/analytics" class="kf-btn kf-btn-ghost kf-btn-sm">View Heatmap →</a>
        </div>
      </div>
      ${badgeNotice}
      <div class="kf-grid-4" style="margin-bottom:16px;">
        <div class="hud-stat">
          <div class="hud-label">Net WPM</div>
          <div class="hud-value text-cyan">${snap.netWpm}</div>
          ${wpmDelta !== null ? `<div style="font-size:0.75rem;color:${Number(wpmDelta) >= 0 ? '#34D399' : '#FF4D6D'};">${Number(wpmDelta) >= 0 ? '+' : ''}${wpmDelta} vs prev</div>` : ''}
        </div>
        <div class="hud-stat">
          <div class="hud-label">Accuracy</div>
          <div class="hud-value">${snap.accuracy}%</div>
          ${accDelta !== null ? `<div style="font-size:0.75rem;color:${Number(accDelta) >= 0 ? '#34D399' : '#FF4D6D'};">${Number(accDelta) >= 0 ? '+' : ''}${accDelta}% vs prev</div>` : ''}
        </div>
        <div class="hud-stat">
          <div class="hud-label">Consistency</div>
          <div class="hud-value">${snap.consistency}%</div>
          <div class="text-muted" style="font-size:0.75rem;">Gross: ${snap.grossWpm} WPM</div>
        </div>
        <div class="hud-stat">
          <div class="hud-label">Characters / Streak</div>
          <div class="hud-value">${snap.correctChars}<span style="font-size:0.9rem;color:var(--error-coral);">/${snap.incorrectChars}</span></div>
          <div class="text-muted" style="font-size:0.75rem;">Best streak: ${snap.longestStreak}</div>
        </div>
      </div>
      <div>
        <strong style="font-size:0.86rem;">Confused Substitutions This Session:</strong>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
          ${mistypedPairs.length
            ? mistypedPairs.map(([pair, cnt]) => `<span class="kf-pill kf-pill-error" style="font-family:var(--font-mono);">${ui.escapeHtml(pair)} (${cnt}x)</span>`).join('')
            : '<span class="kf-pill">Zero substitutions — spotless accuracy!</span>'}
        </div>
      </div>
    `;

    document.getElementById('res-retry')?.addEventListener('click', () => loadModePassage(true));
    document.getElementById('res-drill-weak')?.addEventListener('click', () => {
      targetWeakKeys = weakKeysThisRun;
      setActiveMode('weak_key');
    });

    if (saveRes.newly_awarded?.length) {
      ui.toast(`Unlocked ${saveRes.newly_awarded[0].name}!`);
    }
  }

  function setActiveMode(newMode) {
    mode = newMode;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      const active = b.dataset.mode === mode;
      b.className = `kf-btn kf-btn-sm mode-btn ${active ? 'kf-btn-primary' : 'kf-btn-ghost'}`;
    });
    loadModePassage(true);
  }

  // Event bindings
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveMode(btn.dataset.mode));
  });

  document.getElementById('difficulty-select').addEventListener('change', (e) => {
    difficulty = e.target.value;
    loadModePassage(true);
  });

  document.querySelectorAll('.dur-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      durationSec = parseInt(btn.dataset.dur, 10);
      document.querySelectorAll('.dur-btn').forEach((b) => {
        b.className = `kf-btn kf-btn-sm dur-btn ${b === btn ? 'kf-btn-outline active' : 'kf-btn-ghost'}`;
      });
      loadModePassage(false);
    });
  });

  lessonSelect.addEventListener('change', () => loadModePassage(true));
  document.getElementById('btn-regen-weak').addEventListener('click', () => loadModePassage(true));
  document.getElementById('btn-apply-custom').addEventListener('click', () => loadModePassage(true));
  document.getElementById('btn-restart').addEventListener('click', () => loadModePassage(false));
  document.getElementById('btn-new-passage').addEventListener('click', () => loadModePassage(true));

  document.getElementById('toggle-keyboard').addEventListener('change', (e) => {
    kbMount.style.display = e.target.checked ? 'block' : 'none';
  });
  document.getElementById('toggle-fingers').addEventListener('change', (e) => {
    vk.setShowFingerGuide(e.target.checked);
    vk.highlightTarget(engine.getExpectedChar());
  });

  // Start initial mode
  setActiveMode(mode);

  // Auto-focus typing box if user starts typing anywhere on the page outside form inputs
  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!engine.finished && document.activeElement !== engine.hiddenInput) {
      if (e.key === 'Tab') {
        e.preventDefault();
        resultCard.style.display = 'none';
        loadModePassage(false);
        return;
      }
      if (e.key.length === 1) {
        engine.focus();
        e.preventDefault();
        engine.handleChar(e.key);
      }
    }
  });
});
