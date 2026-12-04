/* KEYFLOW — 4 Typing Games Controller (Word Rain, Space Typist, Word Puzzle, Zen Mode) */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui, TypingEngine, passages } = window.KEYFLOW;
  await ui.renderNavbar('/games');

  const GAME_WORDS = [
    'cyber', 'rhythm', 'focus', 'matrix', 'pulse', 'vector', 'signal', 'beacon', 'syntax', 'kernel',
    'stream', 'neon', 'quartz', 'velocity', 'cascade', 'circuit', 'binary', 'photon', 'sprint', 'streak',
    'engine', 'packet', 'cipher', 'horizon', 'dynamic', 'zenith', 'eclipse', 'anchor', 'fusion', 'chrome',
    'mirror', 'prism', 'module', 'vertex', 'ignite', 'ripple', 'orbit', 'static', 'spark', 'fluent'
  ];

  let activeGame = 'word_rain';
  const tabs = document.querySelectorAll('.game-tab');
  function switchGame(name) {
    activeGame = name;
    tabs.forEach((b) => {
      b.className = `kf-btn kf-btn-sm game-tab ${b.dataset.game === name ? 'kf-btn-primary' : 'kf-btn-ghost'}`;
    });
    ['word_rain', 'space_typist', 'word_puzzle', 'zen'].forEach((g) => {
      const panel = document.getElementById(`panel-${g}`);
      if (panel) panel.style.display = g === name ? 'block' : 'none';
    });
    if (name === 'zen' && !zenEngine) initZen();
    if (name === 'space_typist') drawSpaceIdle();
  }
  tabs.forEach((b) => b.addEventListener('click', () => switchGame(b.dataset.game)));

  /* =========================================================
     GAME 1: WORD RAIN
     ========================================================= */
  const rainStage = document.getElementById('rain-stage');
  const rainOverlay = document.getElementById('rain-overlay');
  const rainScoreEl = document.getElementById('rain-score');
  const rainComboEl = document.getElementById('rain-combo');
  const rainLivesEl = document.getElementById('rain-lives');
  const rainWpmEl = document.getElementById('rain-wpm');
  const rainBufferEl = document.getElementById('rain-buffer');
  const rainMsgEl = document.getElementById('rain-msg');

  const rainState = {
    running: false,
    words: [],
    buffer: '',
    score: 0,
    combo: 0,
    lives: 5,
    hits: 0,
    misses: 0,
    startTime: 0,
    rafId: null,
    spawnTimer: null,
    keyErrors: {},
  };

  function endRain() {
    rainState.running = false;
    cancelAnimationFrame(rainState.rafId);
    clearInterval(rainState.spawnTimer);
    const elapsed = Math.max(1, (performance.now() - rainState.startTime) / 1000);
    const wpm = Number((((rainState.hits / 5) / (elapsed / 60))).toFixed(1));
    const acc = rainState.hits + rainState.misses > 0
      ? Number(((rainState.hits / (rainState.hits + rainState.misses)) * 100).toFixed(1))
      : 100;
    rainOverlay.style.display = 'flex';
    rainOverlay.innerHTML = `<div style="text-align:center;">
      <div class="font-display text-cyan" style="font-size:1.4rem;margin-bottom:6px;">Game Over — Score ${rainState.score}</div>
      <div class="text-muted">${wpm} WPM • ${acc}% Accuracy</div>
    </div>`;
    rainMsgEl.textContent = `Saved! Final Score: ${rainState.score} (${wpm} WPM)`;
    if (rainState.hits >= 5) {
      api.saveAttempt({
        mode: 'word_rain',
        difficulty: 'intermediate',
        duration_sec: Math.round(elapsed),
        gross_wpm: wpm,
        net_wpm: wpm,
        accuracy: acc,
        consistency: 88,
        longest_streak: rainState.combo,
        correct_chars: rainState.hits,
        incorrect_chars: rainState.misses,
        total_errors: rainState.misses,
        key_errors: rainState.keyErrors,
        passage_title: `Word Rain (Score ${rainState.score})`,
      });
    }
  }

  function spawnRainWord() {
    if (!rainState.running) return;
    const text = GAME_WORDS[Math.floor(Math.random() * GAME_WORDS.length)];
    const el = document.createElement('div');
    el.className = 'rain-word';
    const x = 24 + Math.random() * Math.max(120, rainStage.clientWidth - 180);
    el.style.left = `${x}px`;
    el.style.top = '-34px';
    el.innerHTML = `<span class="rain-rest">${text}</span>`;
    rainStage.appendChild(el);
    rainState.words.push({
      text,
      el,
      y: -34,
      speed: 44 + Math.min(85, rainState.score * 0.12) + Math.random() * 18,
    });
  }

  function renderRainWords() {
    for (const w of rainState.words) {
      if (rainState.buffer && w.text.startsWith(rainState.buffer)) {
        w.el.classList.add('locked');
        const typed = w.text.slice(0, rainState.buffer.length);
        const rest = w.text.slice(rainState.buffer.length);
        w.el.innerHTML = `<span class="rain-typed">${typed}</span><span class="rain-rest">${rest}</span>`;
      } else {
        w.el.classList.remove('locked');
        w.el.innerHTML = `<span class="rain-rest">${w.text}</span>`;
      }
    }
  }

  function startRain() {
    document.activeElement?.blur?.();
    rainStage.querySelectorAll('.rain-word').forEach((n) => n.remove());
    rainState.running = true;
    rainState.words = [];
    rainState.buffer = '';
    rainState.score = 0;
    rainState.combo = 0;
    rainState.lives = 5;
    rainState.hits = 0;
    rainState.misses = 0;
    rainState.keyErrors = {};
    rainState.startTime = performance.now();
    rainOverlay.style.display = 'none';
    rainScoreEl.textContent = '0';
    rainComboEl.textContent = '0x';
    rainLivesEl.textContent = '5';
    rainBufferEl.textContent = '—';
    rainMsgEl.textContent = 'Catch falling words by typing!';

    spawnRainWord();
    clearInterval(rainState.spawnTimer);
    rainState.spawnTimer = setInterval(spawnRainWord, 1550);

    let last = performance.now();
    function frame(now) {
      if (!rainState.running) return;
      const dt = (now - last) / 1000;
      last = now;
      const maxH = rainStage.clientHeight - 28;
      for (let i = rainState.words.length - 1; i >= 0; i--) {
        const w = rainState.words[i];
        w.y += w.speed * dt;
        w.el.style.top = `${w.y}px`;
        if (w.y >= maxH) {
          w.el.remove();
          rainState.words.splice(i, 1);
          rainState.lives--;
          rainState.combo = 0;
          rainLivesEl.textContent = rainState.lives;
          rainComboEl.textContent = '0x';
          if (rainState.lives <= 0) {
            endRain();
            return;
          }
        }
      }
      const elapsedMin = Math.max(0.05, (now - rainState.startTime) / 60000);
      rainWpmEl.textContent = Math.round((rainState.hits / 5) / elapsedMin);
      rainState.rafId = requestAnimationFrame(frame);
    }
    rainState.rafId = requestAnimationFrame(frame);
  }

  document.getElementById('rain-start-btn').addEventListener('click', startRain);
  rainOverlay.addEventListener('click', startRain);

  /* =========================================================
     GAME 2: SPACE TYPIST (CANVAS SHOOTER)
     ========================================================= */
  const spaceCanvas = document.getElementById('space-canvas');
  const sctx = spaceCanvas.getContext('2d');
  const spaceState = {
    running: false,
    ships: [],
    lasers: [],
    particles: [],
    lockedShip: null,
    score: 0,
    wave: 1,
    shields: 4,
    hits: 0,
    misses: 0,
    startTime: 0,
    lastSpawn: 0,
    rafId: null,
    keyErrors: {},
  };

  function resizeSpaceCanvas() {
    const rect = spaceCanvas.parentElement.getBoundingClientRect();
    if (rect.width > 0) {
      spaceCanvas.width = rect.width;
      spaceCanvas.height = 440;
    }
  }

  function drawSpaceIdle() {
    resizeSpaceCanvas();
    const W = spaceCanvas.width, H = spaceCanvas.height;
    sctx.fillStyle = '#090B0F';
    sctx.fillRect(0, 0, W, H);
    sctx.fillStyle = '#22F3E5';
    sctx.font = '700 22px Montserrat, sans-serif';
    sctx.textAlign = 'center';
    sctx.fillText('SPACE TYPIST — PRESS LAUNCH FIGHTER', W / 2, H / 2);
  }

  function spawnSpaceShip() {
    const word = GAME_WORDS[Math.floor(Math.random() * GAME_WORDS.length)];
    spaceState.ships.push({
      word,
      typedIdx: 0,
      x: 70 + Math.random() * (spaceCanvas.width - 140),
      y: -25,
      speed: 26 + spaceState.wave * 7 + Math.random() * 14,
    });
  }

  function fireLaser(targetShip) {
    const sx = spaceCanvas.width / 2;
    const sy = spaceCanvas.height - 34;
    spaceState.lasers.push({ x1: sx, y1: sy, x2: targetShip.x, y2: targetShip.y + 10, life: 1.0 });
  }

  function explodeAt(x, y, color = '#22F3E5') {
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 130;
      spaceState.particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1.0, color });
    }
  }

  function endSpace() {
    spaceState.running = false;
    cancelAnimationFrame(spaceState.rafId);
    const elapsed = Math.max(1, (performance.now() - spaceState.startTime) / 1000);
    const wpm = Number((((spaceState.hits / 5) / (elapsed / 60))).toFixed(1));
    const acc = spaceState.hits + spaceState.misses > 0
      ? Number(((spaceState.hits / (spaceState.hits + spaceState.misses)) * 100).toFixed(1))
      : 100;
    document.getElementById('space-msg').textContent = `Mission Over! Score ${spaceState.score} • ${wpm} WPM • ${acc}% Acc`;
    if (spaceState.hits >= 5) {
      api.saveAttempt({
        mode: 'space_typist',
        difficulty: 'intermediate',
        duration_sec: Math.round(elapsed),
        gross_wpm: wpm,
        net_wpm: wpm,
        accuracy: acc,
        consistency: 89,
        longest_streak: spaceState.hits,
        correct_chars: spaceState.hits,
        incorrect_chars: spaceState.misses,
        total_errors: spaceState.misses,
        key_errors: spaceState.keyErrors,
        passage_title: `Space Typist (Wave ${spaceState.wave})`,
      });
    }
  }

  function startSpace() {
    document.activeElement?.blur?.();
    resizeSpaceCanvas();
    spaceState.running = true;
    spaceState.ships = [];
    spaceState.lasers = [];
    spaceState.particles = [];
    spaceState.lockedShip = null;
    spaceState.score = 0;
    spaceState.wave = 1;
    spaceState.shields = 4;
    spaceState.hits = 0;
    spaceState.misses = 0;
    spaceState.keyErrors = {};
    spaceState.startTime = performance.now();
    spaceState.lastSpawn = 0;
    document.getElementById('space-score').textContent = '0';
    document.getElementById('space-wave').textContent = '1';
    document.getElementById('space-shields').textContent = '4';
    document.getElementById('space-acc').textContent = '100%';
    document.getElementById('space-lock').textContent = 'None';
    document.getElementById('space-msg').textContent = 'Type callsigns to destroy enemy craft!';
    spawnSpaceShip();

    let prev = performance.now();
    function loop(now) {
      if (!spaceState.running) return;
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const W = spaceCanvas.width, H = spaceCanvas.height;

      if (now - spaceState.lastSpawn > Math.max(950, 2200 - spaceState.wave * 180)) {
        spawnSpaceShip();
        spaceState.lastSpawn = now;
      }

      // Draw space background
      sctx.fillStyle = '#090C10';
      sctx.fillRect(0, 0, W, H);
      sctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i < 30; i++) {
        const sx = (i * 197) % W;
        const sy = ((i * 89 + now * 0.03) % H);
        sctx.fillRect(sx, sy, 2, 2);
      }

      // Draw player cyan fighter
      const px = W / 2, py = H - 28;
      sctx.save();
      sctx.strokeStyle = '#22F3E5';
      sctx.fillStyle = 'rgba(0,229,212,0.2)';
      sctx.lineWidth = 2;
      sctx.beginPath();
      sctx.moveTo(px, py - 18);
      sctx.lineTo(px + 18, py + 12);
      sctx.lineTo(px, py + 4);
      sctx.lineTo(px - 18, py + 12);
      sctx.closePath();
      sctx.fill();
      sctx.stroke();
      sctx.restore();

      // Lasers
      for (let i = spaceState.lasers.length - 1; i >= 0; i--) {
        const l = spaceState.lasers[i];
        sctx.strokeStyle = `rgba(34,243,229,${l.life})`;
        sctx.lineWidth = 2.5;
        sctx.beginPath();
        sctx.moveTo(l.x1, l.y1);
        sctx.lineTo(l.x2, l.y2);
        sctx.stroke();
        l.life -= dt * 5;
        if (l.life <= 0) spaceState.lasers.splice(i, 1);
      }

      // Ships
      for (let i = spaceState.ships.length - 1; i >= 0; i--) {
        const sh = spaceState.ships[i];
        sh.y += sh.speed * dt;
        const isLocked = spaceState.lockedShip === sh;

        // Ship diamond body
        sctx.strokeStyle = isLocked ? '#22F3E5' : '#FF4D6D';
        sctx.fillStyle = isLocked ? 'rgba(0,229,212,0.16)' : 'rgba(255,77,109,0.14)';
        sctx.lineWidth = 1.8;
        sctx.beginPath();
        sctx.moveTo(sh.x, sh.y - 12);
        sctx.lineTo(sh.x + 14, sh.y);
        sctx.lineTo(sh.x, sh.y + 12);
        sctx.lineTo(sh.x - 14, sh.y);
        sctx.closePath();
        sctx.fill();
        sctx.stroke();

        // Word tag
        sctx.font = '600 14px "JetBrains Mono", monospace';
        const typedPart = sh.word.slice(0, sh.typedIdx);
        const restPart = sh.word.slice(sh.typedIdx);
        const totalW = sctx.measureText(sh.word).width;
        const startX = sh.x - totalW / 2;
        sctx.textAlign = 'left';
        sctx.fillStyle = '#22F3E5';
        sctx.fillText(typedPart, startX, sh.y + 28);
        const typedW = sctx.measureText(typedPart).width;
        sctx.fillStyle = '#FFFFFF';
        sctx.fillText(restPart, startX + typedW, sh.y + 28);

        if (sh.y >= H - 36) {
          explodeAt(sh.x, sh.y, '#FF4D6D');
          if (spaceState.lockedShip === sh) spaceState.lockedShip = null;
          spaceState.ships.splice(i, 1);
          spaceState.shields--;
          document.getElementById('space-shields').textContent = spaceState.shields;
          if (spaceState.shields <= 0) {
            endSpace();
            return;
          }
        }
      }

      // Particles
      for (let i = spaceState.particles.length - 1; i >= 0; i--) {
        const pt = spaceState.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt * 2.2;
        sctx.fillStyle = pt.color;
        sctx.globalAlpha = Math.max(0, pt.life);
        sctx.fillRect(pt.x, pt.y, 3, 3);
        sctx.globalAlpha = 1;
        if (pt.life <= 0) spaceState.particles.splice(i, 1);
      }

      spaceState.rafId = requestAnimationFrame(loop);
    }
    spaceState.rafId = requestAnimationFrame(loop);
  }

  document.getElementById('space-start-btn').addEventListener('click', startSpace);

  // Shared keyboard handler for Word Rain & Space Typist
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (activeGame === 'word_rain' && rainState.running) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        rainState.buffer = rainState.buffer.slice(0, -1);
        rainBufferEl.textContent = rainState.buffer || '—';
        renderRainWords();
        return;
      }
      if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
        e.preventDefault();
        const ch = e.key.toLowerCase();
        const candidate = rainState.buffer + ch;
        const match = rainState.words.find((w) => w.text.startsWith(candidate));
        if (match) {
          rainState.hits++;
          rainState.keyErrors[ch] = rainState.keyErrors[ch] || { hits: 0, misses: 0 };
          rainState.keyErrors[ch].hits++;
          rainState.buffer = candidate;
          if (match.text === candidate) {
            match.el.remove();
            rainState.words = rainState.words.filter((w) => w !== match);
            rainState.combo++;
            rainState.score += match.text.length * 10 + rainState.combo * 5;
            rainState.buffer = '';
            rainScoreEl.textContent = rainState.score;
            rainComboEl.textContent = `${rainState.combo}x`;
          }
        } else {
          rainState.misses++;
          rainState.combo = 0;
          rainState.keyErrors[ch] = rainState.keyErrors[ch] || { hits: 0, misses: 0 };
          rainState.keyErrors[ch].misses++;
          rainComboEl.textContent = '0x';
        }
        rainBufferEl.textContent = rainState.buffer || '—';
        renderRainWords();
      }
    } else if (activeGame === 'space_typist' && spaceState.running) {
      if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
        e.preventDefault();
        const ch = e.key.toLowerCase();
        if (!spaceState.lockedShip) {
          const found = spaceState.ships
            .filter((s) => s.word[0] === ch)
            .sort((a, b) => b.y - a.y)[0];
          if (found) {
            spaceState.lockedShip = found;
          }
        }
        const ship = spaceState.lockedShip;
        spaceState.keyErrors[ch] = spaceState.keyErrors[ch] || { hits: 0, misses: 0 };
        if (ship && ship.word[ship.typedIdx] === ch) {
          spaceState.hits++;
          spaceState.keyErrors[ch].hits++;
          ship.typedIdx++;
          fireLaser(ship);
          document.getElementById('space-lock').textContent = ship.word;
          if (ship.typedIdx >= ship.word.length) {
            explodeAt(ship.x, ship.y, '#22F3E5');
            spaceState.ships = spaceState.ships.filter((s) => s !== ship);
            spaceState.lockedShip = null;
            spaceState.score += ship.word.length * 15;
            spaceState.wave = 1 + Math.floor(spaceState.score / 220);
            document.getElementById('space-score').textContent = spaceState.score;
            document.getElementById('space-wave').textContent = spaceState.wave;
            document.getElementById('space-lock').textContent = 'None';
          }
        } else {
          spaceState.misses++;
          spaceState.keyErrors[ch].misses++;
        }
        const total = spaceState.hits + spaceState.misses;
        document.getElementById('space-acc').textContent = total ? `${((spaceState.hits / total) * 100).toFixed(1)}%` : '100%';
      }
    }
  });

  /* =========================================================
     GAME 3: WORD PUZZLE BLITZ
     ========================================================= */
  const PUZZLES = [
    { word: 'keyboard', clue: 'Input Hardware' },
    { word: 'velocity', clue: 'Speed & Motion' },
    { word: 'electric', clue: 'KEYFLOW Cyan' },
    { word: 'precision', clue: 'Accuracy Focus' },
    { word: 'database', clue: 'Relational Store' },
    { word: 'algorithm', clue: 'Problem Solving' },
    { word: 'terminal', clue: 'Command Interface' },
    { word: 'rhythm', clue: 'Typing Flow' },
    { word: 'telemetry', clue: 'Live Metrics' },
    { word: 'champion', clue: 'Race Winner' },
    { word: 'gradient', clue: 'Visual Blend' },
    { word: 'diamond', clue: 'KEYFLOW Emblem' }
  ];

  const puzState = { running: false, current: null, solved: 0, streak: 0, timeLeft: 60, timer: null, charsTyped: 0 };
  const puzInput = document.getElementById('puz-input');
  const puzScrambled = document.getElementById('puz-scrambled');
  const puzClue = document.getElementById('puz-clue');

  function scrambleWord(w) {
    const arr = w.split('');
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.join('') === w ? arr.reverse().join('') : arr.join('');
  }

  function nextPuzzle() {
    const item = PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
    puzState.current = item;
    puzClue.textContent = `Category: ${item.clue}`;
    puzScrambled.textContent = scrambleWord(item.word).toUpperCase();
    puzInput.value = '';
    puzInput.focus();
  }

  function endPuzzle() {
    puzState.running = false;
    clearInterval(puzState.timer);
    puzInput.disabled = true;
    document.getElementById('puz-hint-btn').disabled = true;
    document.getElementById('puz-skip-btn').disabled = true;
    const wpm = Number((puzState.charsTyped / 5).toFixed(1));
    document.getElementById('puz-status').textContent = `Time's up! Solved ${puzState.solved} words (${wpm} WPM)`;
    if (puzState.charsTyped >= 5) {
      api.saveAttempt({
        mode: 'word_puzzle',
        difficulty: 'intermediate',
        duration_sec: 60,
        gross_wpm: wpm,
        net_wpm: wpm,
        accuracy: 96,
        consistency: 90,
        longest_streak: puzState.streak,
        correct_chars: puzState.charsTyped,
        incorrect_chars: 0,
        total_errors: 0,
        passage_title: `Word Puzzle (${puzState.solved} solved)`,
      });
    }
  }

  document.getElementById('puz-start-btn').addEventListener('click', () => {
    clearInterval(puzState.timer);
    puzState.running = true;
    puzState.solved = 0;
    puzState.streak = 0;
    puzState.timeLeft = 60;
    puzState.charsTyped = 0;
    document.getElementById('puz-solved').textContent = '0';
    document.getElementById('puz-streak').textContent = '0';
    document.getElementById('puz-time').textContent = '60s';
    document.getElementById('puz-status').textContent = '';
    puzInput.disabled = false;
    document.getElementById('puz-hint-btn').disabled = false;
    document.getElementById('puz-skip-btn').disabled = false;
    nextPuzzle();
    puzState.timer = setInterval(() => {
      puzState.timeLeft--;
      document.getElementById('puz-time').textContent = `${puzState.timeLeft}s`;
      if (puzState.timeLeft <= 0) endPuzzle();
    }, 1000);
  });

  puzInput.addEventListener('input', () => {
    if (!puzState.running || !puzState.current) return;
    if (puzInput.value.trim().toLowerCase() === puzState.current.word) {
      puzState.solved++;
      puzState.streak++;
      puzState.charsTyped += puzState.current.word.length;
      document.getElementById('puz-solved').textContent = puzState.solved;
      document.getElementById('puz-streak').textContent = puzState.streak;
      nextPuzzle();
    }
  });

  document.getElementById('puz-hint-btn').addEventListener('click', () => {
    if (puzState.current) {
      puzInput.value = puzState.current.word[0];
      puzInput.focus();
    }
  });
  document.getElementById('puz-skip-btn').addEventListener('click', () => {
    puzState.streak = 0;
    document.getElementById('puz-streak').textContent = '0';
    nextPuzzle();
  });

  /* =========================================================
     GAME 4: ZEN MODE (Soft Chimes + Untimed Ambient Flow)
     ========================================================= */
  let zenEngine = null;
  let audioCtx = null;
  function playZenChime(ok) {
    if (!document.getElementById('zen-sound').checked) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = ok ? 520 + Math.random() * 120 : 210;
      gain.gain.setValueAtTime(0.035, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.085);
    } catch {}
  }

  function initZen() {
    if (zenEngine) {
      zenEngine.destroy();
      zenEngine = null;
    }
    const zenText = `${passages.getPassage('beginner')} ${passages.getPassage('intermediate')}`;
    zenEngine = new TypingEngine({
      container: document.getElementById('zen-typing-box'),
      passage: zenText,
      durationSec: 0,
      onTick: (snap) => {
        document.getElementById('zen-wpm').textContent = Math.round(snap.netWpm);
        document.getElementById('zen-chars').textContent = snap.correctChars;
      },
      onKey: (_exp, typed, isCorrect) => {
        if (typed && typed !== 'Backspace') playZenChime(isCorrect);
      },
      onComplete: async (snap) => {
        await api.saveAttempt({
          mode: 'zen',
          difficulty: 'beginner',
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
          passage_title: 'Zen Flow Session',
        });
        ui.toast('Zen session saved!');
        initZen();
      },
      onRestart: () => initZen(),
    });
  }

  document.getElementById('zen-save-btn').addEventListener('click', () => {
    if (zenEngine && zenEngine.totalKeystrokes > 0) {
      zenEngine.finish();
    } else {
      ui.toast('Type a few words first before saving Zen mode.', 'error');
    }
  });
});
