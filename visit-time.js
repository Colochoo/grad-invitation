import { track } from './supabase.js';

// Report foreground time every 15 seconds and flush the remainder when leaving the page.
export function startVisitTimer() {
  let startedAt = null;
  let timer = null;

  function flush() {
    if (startedAt === null) return;
    const elapsed = Math.floor(performance.now() - startedAt);
    if (elapsed <= 0) return;
    startedAt += elapsed;
    track('time_spent', elapsed);
  }

  function pause() {
    flush();
    startedAt = null;
    clearInterval(timer);
    timer = null;
  }

  function resume() {
    if (document.hidden || startedAt !== null) return;
    startedAt = performance.now();
    timer = setInterval(flush, 15000);
  }

  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', resume);
  resume();
}
