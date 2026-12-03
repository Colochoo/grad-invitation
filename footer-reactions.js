// Footer likes and the one-time sound reminder share the footer's visibility lifecycle.
import { track } from './supabase.js';

const REACTION_OUTLINES = {
  heart: 'M50 85C43 77 10 56 10 32C10 8 39 4 50 25C61 4 90 8 90 32C90 56 57 77 50 85Z',
  like: 'M24 44H34L48 24L52 8Q53 3 59 7Q69 14 63 35H81Q92 35 90 46L80 78Q78 86 68 86H38L30 81H24ZM10 44H20V86H10Z',
};

export function createFooterReactions({ intro, audio, soundButton, likeButton, heartRow, soundHint, reduceMotion }) {
  let visible = false;
  let reminderRemaining = 10000;
  let reminderStarted = 0;
  let reminderTimer = null;
  let hintTimer = null;
  let reminderShown = false;
  let reminderCanceled = false;
  let pulse = null;
  const bursts = new Map();
  const outlines = new Map();

  function outlinePoints(shape) {
    if (!outlines.has(shape)) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', REACTION_OUTLINES[shape]);
      const length = path.getTotalLength();
      outlines.set(shape, Array.from({ length: 64 }, (_, i) => path.getPointAtLength(i / 64 * length)));
    }
    return outlines.get(shape);
  }

  function hideHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    soundHint.hidden = true;
  }

  function pauseReminder() {
    if (reminderTimer === null) return;
    clearTimeout(reminderTimer);
    reminderTimer = null;
    reminderRemaining = Math.max(0, reminderRemaining - (performance.now() - reminderStarted));
  }

  function cancelReminder() {
    reminderCanceled = true;
    pauseReminder();
    hideHint();
  }

  function removeBurst(burst) {
    clearTimeout(bursts.get(burst));
    bursts.delete(burst);
    burst.remove();
  }

  function syncVisibility() {
    if (!visible || document.hidden) {
      pauseReminder();
      hideHint();
      for (const burst of bursts.keys()) removeBurst(burst);
      return;
    }
    if (reduceMotion) likeButton.hidden = false;
    if (reminderCanceled || reminderShown || reminderTimer !== null) return;
    reminderStarted = performance.now();
    reminderTimer = setTimeout(() => {
      reminderTimer = null;
      reminderRemaining = 0;
      reminderShown = true;
      soundHint.hidden = false;
      hintTimer = setTimeout(hideHint, 4000);
    }, reminderRemaining);
  }

  function launchReaction() {
    const width = heartRow.clientWidth;
    const height = heartRow.clientHeight;
    if (width <= 16 || height <= 16) return;
    if (bursts.size >= 8) removeBurst(bursts.keys().next().value);

    const svgNS = 'http://www.w3.org/2000/svg';
    const burst = document.createElementNS(svgNS, 'svg');
    const shape = Math.random() < .5 ? 'heart' : 'like';
    const rotation = Math.random() * 70 - 35;
    const radians = rotation * Math.PI / 180;
    const rotationScale = Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians));
    const footprint = Math.min(width - 16, height - 16, 114) * (.85 + Math.random() * .15);
    const size = footprint / rotationScale;
    const inset = footprint / 2 + 8;
    const x = inset + Math.random() * Math.max(0, width - inset * 2);
    burst.setAttribute('viewBox', '0 0 100 100');
    burst.setAttribute('class', 'heart-burst');
    burst.setAttribute('data-shape', shape);
    burst.style.width = `${size}px`;
    burst.style.height = `${size}px`;
    burst.style.left = `${x / width * 100}%`;
    burst.style.top = `${inset + Math.random() * Math.max(0, height - inset * 2)}px`;
    burst.style.setProperty('--burst-rotation', `${rotation}deg`);

    for (const [i, point] of outlinePoints(shape).entries()) {
      const dx = point.x - 50;
      const dy = point.y - 45;
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', point.x);
      dot.setAttribute('cy', point.y);
      dot.setAttribute('r', 1.5 + Math.random() * .4);
      dot.setAttribute('class', 'heart-dot');
      dot.style.setProperty('--from-x', `${-dx}px`);
      dot.style.setProperty('--from-y', `${-dy}px`);
      dot.style.setProperty('--spark-color', i % 2 ? '#ffd15c' : '#ff16ad');
      burst.appendChild(dot);
    }

    heartRow.appendChild(burst);
    bursts.set(burst, setTimeout(() => removeBurst(burst), reduceMotion ? 700 : 1800));
  }

  intro.addEventListener('ended', () => { likeButton.hidden = false; }, { once: true });
  soundButton.addEventListener('click', cancelReminder, { once: true });
  audio.addEventListener('playing', cancelReminder, { once: true });
  audio.addEventListener('error', cancelReminder, { once: true });
  document.addEventListener('visibilitychange', syncVisibility);
  // Keep repeated taps on this control from opening a browser menu or double-click action.
  for (const event of ['contextmenu', 'dblclick']) {
    likeButton.addEventListener(event, event => event.preventDefault());
  }
  likeButton.addEventListener('click', () => {
    track('footer_like');
    const wasLiked = likeButton.getAttribute('aria-pressed') === 'true';
    likeButton.setAttribute('aria-pressed', 'true');
    if (!reduceMotion) {
      pulse?.cancel();
      pulse = likeButton.querySelector('svg').animate([
        { transform: 'scale(1)', fill: wasLiked ? '#fff' : 'transparent' },
        { transform: 'scale(1.22)', fill: '#ff16ad', offset: .4 },
        { transform: 'scale(1)', fill: '#fff' },
      ], { duration: 450, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
    launchReaction();
  });

  return {
    setVisible(value) {
      visible = value;
      syncVisibility();
    },
  };
}
