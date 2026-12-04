/* KEYFLOW — Interactive Virtual Keyboard, Finger-Position Guide & Error Heatmap */

window.KEYFLOW = window.KEYFLOW || {};

(function () {
  const ROWS = [
    [
      { code: '`', label: '`' }, { code: '1', label: '1' }, { code: '2', label: '2' }, { code: '3', label: '3' },
      { code: '4', label: '4' }, { code: '5', label: '5' }, { code: '6', label: '6' }, { code: '7', label: '7' },
      { code: '8', label: '8' }, { code: '9', label: '9' }, { code: '0', label: '0' }, { code: '-', label: '-' },
      { code: '=', label: '=' }, { code: 'backspace', label: 'Bksp', cls: 'wide-1' }
    ],
    [
      { code: 'tab', label: 'Tab', cls: 'wide-1' }, { code: 'q', label: 'Q' }, { code: 'w', label: 'W' },
      { code: 'e', label: 'E' }, { code: 'r', label: 'R' }, { code: 't', label: 'T' }, { code: 'y', label: 'Y' },
      { code: 'u', label: 'U' }, { code: 'i', label: 'I' }, { code: 'o', label: 'O' }, { code: 'p', label: 'P' },
      { code: '[', label: '[' }, { code: ']', label: ']' }, { code: '\\', label: '\\' }
    ],
    [
      { code: 'caps', label: 'Caps', cls: 'wide-2' }, { code: 'a', label: 'A' }, { code: 's', label: 'S' },
      { code: 'd', label: 'D' }, { code: 'f', label: 'F', home: true }, { code: 'g', label: 'G' }, { code: 'h', label: 'H' },
      { code: 'j', label: 'J', home: true }, { code: 'k', label: 'K' }, { code: 'l', label: 'L' }, { code: ';', label: ';' },
      { code: "'", label: "'" }, { code: 'enter', label: 'Enter', cls: 'wide-2' }
    ],
    [
      { code: 'shift', label: 'Shift', cls: 'wide-2' }, { code: 'z', label: 'Z' }, { code: 'x', label: 'X' },
      { code: 'c', label: 'C' }, { code: 'v', label: 'V' }, { code: 'b', label: 'B' }, { code: 'n', label: 'N' },
      { code: 'm', label: 'M' }, { code: ',', label: ',' }, { code: '.', label: '.' }, { code: '/', label: '/' },
      { code: 'rshift', label: 'Shift', cls: 'wide-2' }
    ],
    [
      { code: 'space', label: 'Space', cls: 'space' }
    ]
  ];

  const FINGERS = {
    lp: { name: 'Left Pinky', color: '#F472B6', keys: ['`', '1', 'q', 'a', 'z', 'tab', 'caps', 'shift'] },
    lr: { name: 'Left Ring', color: '#A78BFA', keys: ['2', 'w', 's', 'x'] },
    lm: { name: 'Left Middle', color: '#38BDF8', keys: ['3', 'e', 'd', 'c'] },
    li: { name: 'Left Index', color: '#22F3E5', keys: ['4', '5', 'r', 't', 'f', 'g', 'v', 'b'] },
    th: { name: 'Thumbs', color: '#94A3B8', keys: ['space'] },
    ri: { name: 'Right Index', color: '#34D399', keys: ['6', '7', 'y', 'u', 'h', 'j', 'n', 'm'] },
    rm: { name: 'Right Middle', color: '#FBBF24', keys: ['8', 'i', 'k', ','] },
    rr: { name: 'Right Ring', color: '#FB923C', keys: ['9', 'o', 'l', '.'] },
    rp: { name: 'Right Pinky', color: '#FF4D6D', keys: ['0', '-', '=', 'p', '[', ']', '\\', ';', "'", '/', 'backspace', 'enter', 'rshift'] },
  };

  const KEY_TO_FINGER = {};
  for (const [fid, meta] of Object.entries(FINGERS)) {
    for (const k of meta.keys) KEY_TO_FINGER[k] = { id: fid, ...meta };
  }

  // Shift symbols mapped back to base key
  const SHIFT_MAP = {
    '~': '`', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0',
    '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/'
  };

  function normalizeKey(ch) {
    if (!ch) return null;
    if (ch === ' ') return 'space';
    if (ch === '\n') return 'enter';
    const low = ch.toLowerCase();
    return SHIFT_MAP[ch] || low;
  }

  class VirtualKeyboard {
    constructor(container, options = {}) {
      this.container = container;
      this.mode = options.mode || 'practice'; // 'practice' | 'heatmap'
      this.showFingerGuide = options.showFingerGuide !== false;
      this.onKeyInspect = options.onKeyInspect || null;
      this.keyEls = {};
      this.render();
    }

    render() {
      this.keyEls = {};
      this.container.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'vk-wrapper';

      if (this.mode === 'practice') {
        this.guideBanner = document.createElement('div');
        this.guideBanner.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:0.84rem;color:var(--text-secondary);flex-wrap:wrap;gap:8px;';
        this.guideBanner.innerHTML = `<span id="vk-finger-prompt">Start typing to see finger guidance</span><span class="kf-pill kf-pill-muted">Tab = Quick Restart</span>`;
        wrap.appendChild(this.guideBanner);
      }

      const rowsEl = document.createElement('div');
      rowsEl.className = 'vk-rows';

      for (const row of ROWS) {
        const rEl = document.createElement('div');
        rEl.className = 'vk-row';
        for (const key of row) {
          const kEl = document.createElement('div');
          kEl.className = `vk-key ${key.cls || ''} ${key.home ? 'home-bump' : ''}`;
          kEl.dataset.key = key.code;

          const lbl = document.createElement('span');
          lbl.textContent = key.label;
          kEl.appendChild(lbl);

          if (this.showFingerGuide && this.mode === 'practice' && KEY_TO_FINGER[key.code]) {
            const dot = document.createElement('span');
            dot.className = 'vk-finger-dot';
            dot.style.background = KEY_TO_FINGER[key.code].color;
            kEl.appendChild(dot);
          }

          if (this.mode === 'heatmap') {
            kEl.style.cursor = 'pointer';
            kEl.addEventListener('click', () => {
              if (this.onKeyInspect) this.onKeyInspect(key.code);
            });
          }

          this.keyEls[key.code] = kEl;
          rEl.appendChild(kEl);
        }
        rowsEl.appendChild(rEl);
      }

      wrap.appendChild(rowsEl);

      if (this.mode === 'practice' && this.showFingerGuide) {
        const legend = document.createElement('div');
        legend.className = 'finger-legend';
        legend.innerHTML = Object.values(FINGERS)
          .map((f) => `<span class="finger-chip"><span class="finger-swatch" style="background:${f.color}"></span>${f.name}</span>`)
          .join('');
        wrap.appendChild(legend);
      }

      this.container.appendChild(wrap);
    }

    setShowFingerGuide(enabled) {
      this.showFingerGuide = enabled;
      this.render();
    }

    highlightTarget(expectedChar) {
      for (const el of Object.values(this.keyEls)) {
        el.classList.remove('target');
      }
      const norm = normalizeKey(expectedChar);
      if (norm && this.keyEls[norm]) {
        this.keyEls[norm].classList.add('target');
      }
      const needsShift = expectedChar && expectedChar.length === 1 && (/[A-Z]/.test(expectedChar) || SHIFT_MAP[expectedChar]);
      if (needsShift) {
        this.keyEls['shift']?.classList.add('target');
        this.keyEls['rshift']?.classList.add('target');
      }
      if (this.guideBanner) {
        const promptEl = this.guideBanner.querySelector('#vk-finger-prompt');
        if (promptEl && norm) {
          const finger = KEY_TO_FINGER[norm];
          const disp = expectedChar === ' ' ? 'SPACE' : expectedChar === '\n' ? 'ENTER' : expectedChar;
          promptEl.innerHTML = finger
            ? `Next Key: <strong style="color:#22F3E5;font-family:var(--font-mono);">${disp}</strong> &nbsp;•&nbsp; Finger: <strong style="color:${finger.color}">${finger.name}</strong>${needsShift ? ' + Shift' : ''}`
            : `Next Key: <strong style="color:#22F3E5;">${disp}</strong>`;
        }
      }
    }

    flashKey(typedChar, isCorrect) {
      const norm = normalizeKey(typedChar);
      if (!norm || !this.keyEls[norm]) return;
      const el = this.keyEls[norm];
      const cls = isCorrect ? 'hit-flash' : 'miss-flash';
      el.classList.remove('hit-flash', 'miss-flash');
      void el.offsetWidth;
      el.classList.add(cls);
      setTimeout(() => el.classList.remove(cls), 160);
    }

    applyHeatmap(heatmapData = {}) {
      for (const [code, el] of Object.entries(this.keyEls)) {
        const stat = heatmapData[code];
        // Clean existing rate badge
        el.querySelector('.hm-rate')?.remove();
        if (!stat || stat.total === 0) {
          el.style.background = '#151920';
          el.style.borderColor = 'rgba(255,255,255,0.08)';
          el.style.color = '#64748B';
          el.title = `${code.toUpperCase()}: No data yet`;
          continue;
        }
        const err = Number(stat.error_rate || 0); // percentage 0..100
        let bg, border, txt;
        if (err <= 1.5) {
          bg = 'rgba(0, 229, 212, 0.16)';
          border = 'rgba(34, 243, 229, 0.55)';
          txt = '#22F3E5';
        } else if (err <= 5) {
          bg = 'rgba(16, 185, 129, 0.2)';
          border = 'rgba(52, 211, 153, 0.55)';
          txt = '#6EE7B7';
        } else if (err <= 11) {
          bg = 'rgba(245, 158, 11, 0.24)';
          border = 'rgba(245, 158, 11, 0.7)';
          txt = '#FCD34D';
        } else {
          bg = 'rgba(255, 77, 109, 0.28)';
          border = '#FF4D6D';
          txt = '#FF8FA3';
        }
        el.style.background = bg;
        el.style.borderColor = border;
        el.style.color = txt;
        el.title = `${code.toUpperCase()} — ${err}% error rate (${stat.misses} misses / ${stat.total} hits)`;

        const rateEl = document.createElement('span');
        rateEl.className = 'hm-rate';
        rateEl.style.cssText = 'font-size:0.62rem;opacity:0.9;line-height:1;';
        rateEl.textContent = `${err}%`;
        el.appendChild(rateEl);
      }
    }
  }

  window.KEYFLOW.VirtualKeyboard = VirtualKeyboard;
})();
