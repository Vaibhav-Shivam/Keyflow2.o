/* KEYFLOW — Landing Page Interactive Mini Typing Demo */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui, TypingEngine } = window.KEYFLOW;
  const logoMount = document.getElementById('landing-logo');
  if (logoMount) logoMount.innerHTML = ui.brandLogoSVG(34);

  const user = await api.initSession();
  if (user) {
    const topBtn = document.getElementById('landing-guest-top');
    if (topBtn) {
      topBtn.textContent = 'Open Dashboard';
      topBtn.href = '/dashboard';
    }
  }

  document.getElementById('landing-try-guest')?.addEventListener('click', () => {
    api.enableGuestMode();
    window.location.href = '/practice';
  });

  const demoText = "find your rhythm and master every key with real time error analytics";
  const box = document.getElementById('mini-typing-container');
  const wpmEl = document.getElementById('mini-wpm');
  const accEl = document.getElementById('mini-acc');
  const statusEl = document.getElementById('mini-status');

  const engine = new TypingEngine({
    container: box,
    passage: demoText,
    durationSec: 0,
    onTick: (snap) => {
      wpmEl.textContent = Math.round(snap.netWpm);
      accEl.textContent = `${snap.accuracy}%`;
    },
    onComplete: (snap) => {
      statusEl.innerHTML = `<span class="text-cyan">Demo complete! ${snap.netWpm} WPM • ${snap.accuracy}% accuracy • ${snap.longestStreak} streak</span>`;
      api.saveAttempt({
        mode: 'timed',
        difficulty: 'beginner',
        duration_sec: snap.durationSec || 15,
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
        passage_title: 'Landing Mini Demo',
      });
    },
    onRestart: () => {
      engine.setPassage(demoText);
      statusEl.textContent = 'Tracks live WPM, accuracy & mistyped keys';
      engine.focus();
    },
  });

  document.getElementById('mini-restart')?.addEventListener('click', () => {
    engine.setPassage(demoText);
    statusEl.textContent = 'Tracks live WPM, accuracy & mistyped keys';
    engine.focus();
  });
});
