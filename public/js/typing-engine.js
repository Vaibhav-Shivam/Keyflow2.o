/* KEYFLOW — Core Real-Time Typing Engine & Error Analytics Tracker */

window.KEYFLOW = window.KEYFLOW || {};

(function () {
  class TypingEngine {
    constructor(options) {
      this.container = options.container;
      this.passage = options.passage || '';
      this.durationSec = options.durationSec ?? 30; // 0 = untimed (finish when passage complete)
      this.onTick = options.onTick || (() => {});
      this.onKey = options.onKey || (() => {});
      this.onComplete = options.onComplete || (() => {});
      this.onRestart = options.onRestart || (() => {});

      this.chars = [];
      this.typedStates = []; // null | 'correct' | 'incorrect'
      this.cursor = 0;
      this.started = false;
      this.finished = false;
      this.startTime = 0;
      this.elapsedSec = 0;
      this.timerId = null;
      this._blurTimer = null;

      // Analytics counters
      this.totalKeystrokes = 0;
      this.correctCount = 0;
      this.incorrectCount = 0;
      this.totalErrors = 0;
      this.currentStreak = 0;
      this.longestStreak = 0;
      this.keyErrors = {};
      this.confusedPairs = {};
      this.weakBigrams = {};
      this.wpmSamples = [];
      this.lastSampleSec = 0;

      this._buildDOM();
    }

    _buildDOM() {
      this.container.innerHTML = '';
      this.container.classList.add('typing-box');
      this.container.setAttribute('tabindex', '0');

      // Hidden input for mobile/IME compatibility
      this.hiddenInput = document.createElement('input');
      this.hiddenInput.type = 'text';
      this.hiddenInput.className = 'typing-hidden-input';
      this.hiddenInput.autocomplete = 'off';
      this.hiddenInput.autocapitalize = 'off';
      this.hiddenInput.spellcheck = false;
      this.hiddenInput.setAttribute('aria-label', 'Typing input');

      this.passageEl = document.createElement('div');
      this.passageEl.className = 'typing-passage';

      this.caretEl = document.createElement('div');
      this.caretEl.className = 'live-caret';

      this.focusOverlay = document.createElement('div');
      this.focusOverlay.className = 'typing-focus-overlay';
      this.focusOverlay.innerHTML = `<span>Click here or start typing</span>`;

      this.container.appendChild(this.hiddenInput);
      this.container.appendChild(this.passageEl);
      this.passageEl.appendChild(this.caretEl);
      this.container.appendChild(this.focusOverlay);

      this._bindEvents();
      this.setPassage(this.passage);
    }

    setPassage(text) {
      this.passage = String(text || '').replace(/\r\n/g, '\n');
      this.chars = Array.from(this.passage);
      this.typedStates = new Array(this.chars.length).fill(null);
      this.resetStats();

      this.passageEl.innerHTML = '';
      this.passageEl.appendChild(this.caretEl);
      this.spanEls = [];

      const frag = document.createDocumentFragment();
      for (let i = 0; i < this.chars.length; i++) {
        const sp = document.createElement('span');
        sp.className = 't-char';
        sp.textContent = this.chars[i];
        this.spanEls.push(sp);
        frag.appendChild(sp);
      }
      this.passageEl.appendChild(frag);
      this.container.scrollTop = 0;
      this.updateCaret();
      this.onKey(this.getExpectedChar(), null, true, this.getSnapshot());
    }

    resetStats() {
      if (this.timerId) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
      this.cursor = 0;
      this.started = false;
      this.finished = false;
      this.startTime = 0;
      this.elapsedSec = 0;
      this.totalKeystrokes = 0;
      this.correctCount = 0;
      this.incorrectCount = 0;
      this.totalErrors = 0;
      this.currentStreak = 0;
      this.longestStreak = 0;
      this.keyErrors = {};
      this.confusedPairs = {};
      this.weakBigrams = {};
      this.wpmSamples = [];
      this.lastSampleSec = 0;
      if (this.spanEls) {
        for (const sp of this.spanEls) {
          sp.className = 't-char';
        }
      }
      this.onTick(this.getSnapshot());
    }

    focus() {
      clearTimeout(this._blurTimer);
      this.container.classList.add('focused');
      this.focusOverlay.style.display = 'none';
      this.hiddenInput.focus({ preventScroll: true });
      this.updateCaret();
    }

    _bindEvents() {
      this._onContainerMouseDown = (e) => {
        e.preventDefault();
        this.focus();
      };
      this._onContainerFocus = () => {
        this.focus();
      };
      this._onFocus = () => {
        clearTimeout(this._blurTimer);
        this.container.classList.add('focused');
        this.focusOverlay.style.display = 'none';
      };
      this._onBlur = () => {
        this._blurTimer = setTimeout(() => {
          if (document.activeElement !== this.hiddenInput) {
            this.container.classList.remove('focused');
            if (!this.finished) {
              this.focusOverlay.style.display = 'flex';
            }
          }
        }, 80);
      };

      // Attach keydown ONLY on container so hiddenInput events bubble once (no double firing!)
      this._onKeyDown = (e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          this.onRestart();
          return;
        }
        if (this.finished) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (e.key === 'Backspace') {
          e.preventDefault();
          this.handleBackspace();
          return;
        }

        if (e.key === 'Enter') {
          if (this.getExpectedChar() === '\n') {
            e.preventDefault();
            this.handleChar('\n');
          }
          return;
        }

        if (e.key && e.key.length === 1) {
          e.preventDefault();
          this.handleChar(e.key);
        }
      };

      // Mobile / virtual IME fallback
      this._onInput = () => {
        const val = this.hiddenInput.value;
        this.hiddenInput.value = '';
        if (!val || this.finished) return;
        for (const ch of val) {
          this.handleChar(ch);
        }
      };

      this._onResize = () => this.updateCaret();

      this.container.addEventListener('mousedown', this._onContainerMouseDown);
      this.container.addEventListener('focus', this._onContainerFocus);
      this.hiddenInput.addEventListener('focus', this._onFocus);
      this.hiddenInput.addEventListener('blur', this._onBlur);
      this.container.addEventListener('keydown', this._onKeyDown);
      this.hiddenInput.addEventListener('input', this._onInput);
      window.addEventListener('resize', this._onResize);
    }

    destroy() {
      if (this.timerId) clearInterval(this.timerId);
      clearTimeout(this._blurTimer);
      clearTimeout(this._caretIdleTimer);
      this.container.removeEventListener('mousedown', this._onContainerMouseDown);
      this.container.removeEventListener('focus', this._onContainerFocus);
      this.hiddenInput.removeEventListener('focus', this._onFocus);
      this.hiddenInput.removeEventListener('blur', this._onBlur);
      this.container.removeEventListener('keydown', this._onKeyDown);
      this.hiddenInput.removeEventListener('input', this._onInput);
      window.removeEventListener('resize', this._onResize);
    }

    getExpectedChar() {
      return this.cursor < this.chars.length ? this.chars[this.cursor] : null;
    }

    _startTimer() {
      if (this.started) return;
      this.started = true;
      this.startTime = performance.now();
      this.timerId = setInterval(() => {
        if (this.finished) return;
        this.elapsedSec = (performance.now() - this.startTime) / 1000;
        const secFloor = Math.floor(this.elapsedSec);
        if (secFloor > this.lastSampleSec) {
          this.lastSampleSec = secFloor;
          this.wpmSamples.push(this.getSnapshot().netWpm);
        }
        const snap = this.getSnapshot();
        this.onTick(snap);

        if (this.durationSec > 0 && this.elapsedSec >= this.durationSec) {
          this.finish();
        }
      }, 100);
    }

    handleBackspace() {
      if (!this.started || this.cursor === 0 || this.finished) return;
      this.cursor--;
      const prevState = this.typedStates[this.cursor];
      if (prevState === 'correct') this.correctCount = Math.max(0, this.correctCount - 1);
      if (prevState === 'incorrect') this.incorrectCount = Math.max(0, this.incorrectCount - 1);
      this.typedStates[this.cursor] = null;
      this.spanEls[this.cursor].className = 't-char';
      this.updateCaret();
      const snap = this.getSnapshot();
      this.onKey(this.getExpectedChar(), 'Backspace', true, snap);
      this.onTick(snap);
    }

    handleChar(typed) {
      if (this.finished || this.cursor >= this.chars.length) return;
      this._startTimer();

      const expected = this.chars[this.cursor];
      const isCorrect = typed === expected;
      this.totalKeystrokes++;

      const expKey = expected === ' ' ? 'space' : expected.toLowerCase();
      const gotKey = typed === ' ' ? 'space' : typed.toLowerCase();
      if (!this.keyErrors[expKey]) this.keyErrors[expKey] = { hits: 0, misses: 0 };

      const sp = this.spanEls[this.cursor];
      if (isCorrect) {
        this.typedStates[this.cursor] = 'correct';
        sp.className = 't-char correct';
        this.correctCount++;
        this.currentStreak++;
        if (this.currentStreak > this.longestStreak) this.longestStreak = this.currentStreak;
        this.keyErrors[expKey].hits++;
      } else {
        this.typedStates[this.cursor] = 'incorrect';
        sp.className = 't-char incorrect' + (expected === ' ' ? ' space-err' : '');
        this.incorrectCount++;
        this.totalErrors++;
        this.currentStreak = 0;
        this.keyErrors[expKey].misses++;

        if (expKey !== gotKey) {
          const pair = `${expKey}->${gotKey}`;
          this.confusedPairs[pair] = (this.confusedPairs[pair] || 0) + 1;
        }
        if (this.cursor > 0 && this.chars[this.cursor - 1] !== ' ' && expected !== ' ') {
          const bigram = (this.chars[this.cursor - 1] + expected).toLowerCase();
          if (/^[a-z]{2}$/.test(bigram)) {
            this.weakBigrams[bigram] = (this.weakBigrams[bigram] || 0) + 1;
          }
        }
      }

      this.cursor++;
      this.caretEl.classList.add('typing');
      clearTimeout(this._caretIdleTimer);
      this._caretIdleTimer = setTimeout(() => this.caretEl.classList.remove('typing'), 450);

      this.updateCaret();
      const snap = this.getSnapshot();
      this.onKey(this.getExpectedChar(), typed, isCorrect, snap);
      this.onTick(snap);

      if (this.cursor >= this.chars.length) {
        this.finish();
      }
    }

    updateCaret() {
      if (!this.spanEls || this.spanEls.length === 0) return;
      const targetEl = this.spanEls[Math.min(this.cursor, this.spanEls.length - 1)];
      let x = targetEl.offsetLeft;
      const y = targetEl.offsetTop;
      if (this.cursor >= this.spanEls.length) {
        x += targetEl.offsetWidth;
      }
      this.caretEl.style.transform = `translate3d(${x}px, ${y + 3}px, 0)`;

      const boxRect = this.container.getBoundingClientRect();
      if (boxRect.height > 0) {
        const caretTop = y - this.container.scrollTop;
        if (caretTop > boxRect.height - 60) {
          this.container.scrollTop = Math.max(0, y - 40);
        }
      }
    }

    getSnapshot() {
      const elapsed = this.started ? Math.max(0.5, (performance.now() - this.startTime) / 1000) : 0;
      const minutes = elapsed / 60;
      const grossWpm = minutes > 0 ? ((this.correctCount + this.incorrectCount) / 5) / minutes : 0;
      const netWpm = minutes > 0 ? Math.max(0, (this.correctCount / 5) / minutes - (this.incorrectCount / minutes) * 0.5) : 0;
      const totalTyped = this.correctCount + this.incorrectCount;
      const accuracy = this.totalKeystrokes > 0
        ? Math.max(0, ((this.totalKeystrokes - this.totalErrors) / this.totalKeystrokes) * 100)
        : 100;

      let consistency = 100;
      if (this.wpmSamples.length >= 2) {
        const mean = this.wpmSamples.reduce((a, b) => a + b, 0) / this.wpmSamples.length;
        if (mean > 0) {
          const variance = this.wpmSamples.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / this.wpmSamples.length;
          const cv = Math.sqrt(variance) / mean;
          consistency = Math.max(0, Math.min(100, (1 - cv) * 100));
        }
      }

      const remainingSec = this.durationSec > 0 ? Math.max(0, Math.ceil(this.durationSec - elapsed)) : Math.floor(elapsed);
      const progress = this.chars.length > 0 ? Math.min(100, (this.cursor / this.chars.length) * 100) : 0;

      return {
        started: this.started,
        finished: this.finished,
        durationSec: this.durationSec,
        elapsedSec: Number(elapsed.toFixed(1)),
        remainingSec,
        progress: Number(progress.toFixed(1)),
        grossWpm: Number(grossWpm.toFixed(1)),
        netWpm: Number(netWpm.toFixed(1)),
        accuracy: Number(accuracy.toFixed(1)),
        consistency: Number(consistency.toFixed(1)),
        longestStreak: this.longestStreak,
        currentStreak: this.currentStreak,
        correctChars: this.correctCount,
        incorrectChars: this.incorrectCount,
        totalErrors: this.totalErrors,
        totalTyped,
        keyErrors: this.keyErrors,
        confusedPairs: this.confusedPairs,
        weakBigrams: this.weakBigrams,
      };
    }

    finish() {
      if (this.finished) return;
      this.finished = true;
      if (this.timerId) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
      this.elapsedSec = this.started ? Math.max(1, (performance.now() - this.startTime) / 1000) : 1;
      const snap = this.getSnapshot();
      snap.durationSec = this.durationSec > 0 ? this.durationSec : Math.round(this.elapsedSec);
      this.onTick(snap);
      this.onComplete(snap);
    }
  }

  window.KEYFLOW.TypingEngine = TypingEngine;
})();
