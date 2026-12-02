// Background music: looping parts that cross-fade as the guest scrolls.
// Web Audio (not <audio>) so loops are gapless and fades also work on iOS,
// where HTMLMediaElement.volume is read-only.
const FADE = 1.8;   // seconds, for both fade-in and fade-out
const LEVEL = 0.6;  // peak gain

export function createMusic(urls) {
  let ctx = null;
  const buffers = [];
  let voice = null;       // { src, gain } of the part currently sounding
  let wanted = -1;        // part the page position calls for
  let ducked = false;     // true while something else (footer video) has the sound
  let muted = false;      // true when the guest turned the music off
  let applied = -1;       // part last handed to sync()
  let epoch = 0;          // discards stale awaits when the target changes quickly

  function fadeOut({ src, gain }) {
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE);
    src.stop(now + FADE + 0.05);
  }

  function fadeIn(buffer) {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(LEVEL, now + FADE);
    src.connect(gain).connect(ctx.destination);
    src.start();
    return { src, gain };
  }

  function load(index) {
    if (!buffers[index]) {
      buffers[index] = fetch(urls[index])
        .then((response) => {
          if (!response.ok) throw new Error(`Music failed to load: ${response.status}`);
          return response.arrayBuffer();
        })
        .then((data) => new Promise((resolve, reject) => {
          ctx.decodeAudioData(data, resolve, reject);
        }))
        .catch(() => null);
    }
    return buffers[index];
  }

  async function sync() {
    const target = ducked || muted ? -1 : wanted;
    if (!ctx || target === applied) return;
    applied = target;
    const mine = ++epoch;
    if (target < 0) {
      if (voice) fadeOut(voice);
      voice = null;
      return;
    }
    const buffer = await load(target);
    if (mine !== epoch) return;
    if (voice) fadeOut(voice);
    voice = buffer ? fadeIn(buffer) : null;
    if (buffer && target + 1 < urls.length) load(target + 1);
  }

  return {
    // Call from a user gesture so the browser allows playback.
    unlock() {
      if (ctx) return true;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      try { ctx = new AudioContextClass(); }
      catch (_) { return false; }
      ctx.resume().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) ctx.suspend().catch(() => {});
        else ctx.resume().catch(() => {});
      });
      sync();
      return true;
    },
    select(index) {
      wanted = index;
      sync();
    },
    setDucked(value) {
      ducked = value;
      sync();
    },
    setMuted(value) {
      muted = value;
      sync();
    },
  };
}
