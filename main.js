// Grad invitation — opening screen, text splitting, scroll-triggered animations and music.
import { createMusic } from './music.js';

(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Text splitting ----------
     data-split="blur": each character fades in from blur(0.2em), in random order.
     data-split="type": characters pop in one after another (typewriter).
     Words stay unbroken; <br> line breaks are preserved; a hidden copy keeps
     the sentence readable for screen readers. */
  function splitText(el) {
    const mode = el.dataset.split;
    const base = Number(el.dataset.base || 0);
    const spread = Number(el.dataset.spread || 0);
    const dur = Number(el.dataset.dur || 0);
    const step = Number(el.dataset.step || 0);

    const lines = [''];
    el.childNodes.forEach((node) => {
      if (node.nodeName === 'BR') lines.push('');
      else lines[lines.length - 1] += node.textContent;
    });
    for (let i = 0; i < lines.length; i++) lines[i] = lines[i].replace(/\s+/g, ' ').trim();

    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = lines.join(' ');

    const visual = document.createElement('span');
    visual.setAttribute('aria-hidden', 'true');

    let index = 0;
    lines.forEach((line, li) => {
      if (li > 0) visual.appendChild(document.createElement('br'));
      line.split(' ').forEach((word, wi, words) => {
        const w = document.createElement('span');
        w.className = 'word';
        for (const char of word) {
          const c = document.createElement('span');
          c.textContent = char;
          if (mode === 'blur') {
            c.className = 'ch';
            c.style.setProperty('--cdl', `${Math.round(base + Math.random() * spread)}ms`);
            c.style.setProperty('--cd', `${Math.round(dur * (0.8 + Math.random() * 0.4))}ms`);
          } else if (mode === 'matrix') {
            c.className = 'mx';
            c.dataset.d = base + index * step;
          } else {
            c.className = 'tw';
            c.style.setProperty('--cdl', `${base + index * step}ms`);
          }
          w.appendChild(c);
          index++;
        }
        visual.appendChild(w);
        if (wi < words.length - 1) {
          visual.appendChild(document.createTextNode(' '));
          index++;
        }
      });
    });

    el.replaceChildren(sr, visual);
  }
  document.querySelectorAll('[data-split]').forEach(splitText);

  /* ---------- Scroll triggers ---------- */
  function startObserving() {
    const targets = document.querySelectorAll('[data-trigger]');
    if (!('IntersectionObserver' in window)) {
      targets.forEach((t) => t.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.2 });
    targets.forEach((t) => io.observe(t));
  }

  /* Matrix reveal: each [data-split="matrix"] character appears as a glowing 0/1 that flickers
     and cools while the next characters light up behind it (the trail), then settles into the real letter. */
  function runMatrix(root) {
    const chars = [...root.querySelectorAll('.mx')];
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      chars.forEach((c) => c.classList.add('is-done'));
      return;
    }
    const trail = 600, flicker = 60;
    const t0 = performance.now();
    const tick = (now) => {
      let pending = false;
      for (const c of chars) {
        if (c.classList.contains('is-done')) continue;
        const t = now - t0 - Number(c.dataset.d);
        if (t < 0) { pending = true; continue; }
        if (t >= trail) { c.classList.remove('is-live'); c.classList.add('is-done'); continue; }
        pending = true;
        if (!c.classList.contains('is-live')) { c.dataset.g = '1'; c.classList.add('is-live'); }
        else if (now - (c._g || 0) >= flicker) { c._g = now; c.dataset.g = Math.random() < .5 ? '0' : '1'; }
      }
      if (pending) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* The celebration details reveal when the middle of the campus tree reaches the top of the screen. */
  function startTreeTrigger() {
    const target = document.querySelector('[data-trigger-tree-mid]');
    const tree = document.querySelector('.campus .tree');
    if (!target || !tree) return;
    const check = () => {
      const r = tree.getBoundingClientRect();
      if (r.top + r.height / 2 > 0) return;
      target.classList.add('is-in');
      runMatrix(target);
      window.removeEventListener('scroll', check);
    };
    window.addEventListener('scroll', check, { passive: true });
    check();
  }

  /* ---------- Music ----------
     Part 1 starts when the invitation is opened (the open button is the play
     button) and loops over the hero; part 2 once the "Tengo el honor…" text has
     scrolled off the top; part 3 once "¡Será un gusto…" reaches the top.
     Each change cross-fades (see music.js). */
  const music = createMusic([
    'assets/music/part1-song-loop.mp3',
    'assets/music/part2-song-loop.mp3',
    'assets/music/part3-song-loop.mp3',
  ]);
  const cueHonor = document.getElementById('cue-honor');
  const cueThanks = document.getElementById('cue-thanks');
  const musicPart = () => (
    cueThanks.getBoundingClientRect().top <= 0 ? 2
      : cueHonor.getBoundingClientRect().bottom <= 0 ? 1 : 0
  );

  /* Mute button: follows scroll direction until the footer video is fully in view. */
  const musicBtn = document.getElementById('music-toggle');
  const footerVideo = document.getElementById('footer-video');
  const fireworkRows = document.querySelectorAll('.footer-firework');
  let fireworksReached = false;
  let fireworkTimers = [];
  /* Restart the 3, 5, and 7 second reveals each time the full footer is reached. */
  function syncFireworks(reached) {
    if (reached === fireworksReached) return;
    fireworksReached = reached;
    fireworkTimers.forEach(clearTimeout);
    fireworkTimers = [];
    if (!reached) {
      fireworkRows.forEach((row) => row.classList.remove('is-visible'));
      return;
    }
    [3000, 5000, 7000].forEach((delay, index) => {
      fireworkTimers.push(setTimeout(() => fireworkRows[index].classList.add('is-visible'), delay));
    });
  }
  musicBtn.addEventListener('click', () => {
    const on = musicBtn.getAttribute('aria-pressed') !== 'true';
    music.setMuted(!on);
    musicBtn.setAttribute('aria-pressed', String(on));
    musicBtn.setAttribute('aria-label', on ? 'Silenciar música' : 'Activar música');
  });

  function followScroll() {
    let queued = false;
    let lastY = window.scrollY;
    musicBtn.classList.remove('is-away');
    const update = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        music.select(musicPart());
        const y = window.scrollY;
        const footerRect = footerVideo.getBoundingClientRect();
        const footerReached = footerRect.top <= Math.max(0, window.innerHeight - footerRect.height) + 1;
        syncFireworks(footerReached);
        musicBtn.classList.toggle('is-footer', footerReached);
        if (footerReached || y <= 0) musicBtn.classList.remove('is-away');
        else if (Math.abs(y - lastY) >= 4) musicBtn.classList.toggle('is-away', y > lastY);
        if (Math.abs(y - lastY) >= 4) lastY = y;
      });
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  function revealInvitation() {
    window.scrollTo(0, 0);
    document.getElementById('hero').classList.add('is-in');
    startObserving();
    startTreeTrigger();
    followScroll();
    startVideos();
  }

  /* ---------- Videos ----------
     Play only while visible. The gift image stays in place until its video
     is actually playing, and returns if playback stalls. */
  const heroVideo = document.getElementById('grad-video');
  const giftVideo = document.getElementById('gift-video');
  const giftEnvelope = giftVideo.parentElement;
  giftVideo.addEventListener('playing', () => giftEnvelope.classList.add('is-playing'));
  for (const event of ['waiting', 'error']) {
    giftVideo.addEventListener(event, () => giftEnvelope.classList.remove('is-playing'));
  }
  let videosStarted = false;
  function startVideos() {
    if (videosStarted || reduceMotion) return;
    videosStarted = true;
    const videos = [heroVideo, giftVideo, footerVideo];
    const setPlayback = (video, visible) => {
      if (visible && video.paused) video.play().catch(() => {});
      else {
        video.pause();
        if (video === giftVideo) giftEnvelope.classList.remove('is-playing');
      }
    };
    if ('IntersectionObserver' in window) {
      const videoObserver = new IntersectionObserver((entries) => {
        entries.forEach(({ target, isIntersecting }) => setPlayback(target, isIntersecting));
      }, { threshold: 0.25 });
      videos.forEach((video) => videoObserver.observe(video));
    } else {
      const updatePlayback = () => videos.forEach((video) => {
        const rect = video.getBoundingClientRect();
        setPlayback(video, rect.bottom > 0 && rect.top < window.innerHeight);
      });
      window.addEventListener('scroll', updatePlayback, { passive: true });
      window.addEventListener('resize', updatePlayback);
      updatePlayback();
    }
  }

  /* Footer sound: duck music only while the unmuted video is actually playing. */
  const soundBtn = document.getElementById('footer-sound');
  let footerVideoPlaying = false;
  function syncFooterSound() {
    const on = !footerVideo.muted;
    music.setDucked(on && footerVideoPlaying);
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Silenciar' : 'Activar sonido');
  }
  footerVideo.addEventListener('playing', () => {
    footerVideoPlaying = true;
    syncFooterSound();
  });
  for (const event of ['pause', 'waiting', 'error']) {
    footerVideo.addEventListener(event, () => {
      footerVideoPlaying = false;
      syncFooterSound();
    });
  }
  footerVideo.addEventListener('error', () => { soundBtn.hidden = true; });
  soundBtn.addEventListener('click', () => {
    footerVideo.muted = !footerVideo.muted;
    if (!footerVideo.muted) footerVideo.play().catch(() => {
      footerVideo.muted = true;
      syncFooterSound();
    });
    syncFooterSound();
  });

  /* ---------- Opening screen ---------- */
  const cover = document.getElementById('cover');
  const openBtn = document.getElementById('open-invite');
  const paper = cover.querySelector('.env-paper');
  const invitation = document.getElementById('invitation');
  root.classList.add('cover-open');

  if (!reduceMotion) {
    const confetti = document.getElementById('falling-confetti');
    const pieces = document.createDocumentFragment();
    for (let i = 0; i < 54; i++) {
      const piece = document.createElement('span');
      const size = 3 + Math.random() * 5;
      const duration = 4 + Math.random() * 4;
      piece.className = 'confetti-particle';
      if (i % 4 === 0) piece.classList.add('confetti-particle--black');
      else if (i % 4 === 1) piece.classList.add('confetti-particle--yellow');
      if (i % 5 === 0) piece.classList.add('confetti-particle--round');
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.width = `${size}px`;
      piece.style.height = `${i % 5 === 0 ? size : size * (1.5 + Math.random())}px`;
      piece.style.animationDuration = `${duration}s`;
      piece.style.animationDelay = `${-Math.random() * duration}s`;
      piece.style.setProperty('--sway', `${(Math.random() - .5) * 60}px`);
      piece.style.setProperty('--drift', `${(Math.random() - .5) * 90}px`);
      pieces.append(piece);
    }
    confetti.append(pieces);
  }

  function closeCover() {
    root.classList.remove('cover-open');
    cover.remove();
    invitation.focus({ preventScroll: true });
    if (!reduceMotion) {
      import('./binary.js').then(({ startBinarySweep }) => startBinarySweep()).catch(() => {
        // The original invitation remains visible if binary rendering is unavailable.
      });
    }
  }

  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function flipPaper() {
    const rect = paper.getBoundingClientRect();
    const sheet = document.createElement('div');
    sheet.className = 'paper-transition';
    sheet.setAttribute('aria-hidden', 'true');
    sheet.style.left = `${rect.left}px`;
    sheet.style.top = `${rect.top}px`;
    sheet.style.width = `${rect.width}px`;
    sheet.style.height = `${rect.height}px`;
    sheet.innerHTML = '<span class="paper-transition-face"></span><span class="paper-transition-face paper-transition-face--back"></span>';
    cover.append(sheet);
    cover.classList.add('is-flipping');

    const dx = window.innerWidth / 2 - (rect.left + rect.width / 2);
    const dy = window.innerHeight / 2 - (rect.top + rect.height / 2);
    const scale = Math.max((window.innerWidth + 64) / rect.width, (window.innerHeight + 64) / rect.height);
    try {
      if (sheet.animate) {
        await sheet.animate([
          { transform: 'translate3d(0, 0, 0) perspective(1200px) rotateX(0deg) scale(1)' },
          { transform: `translate3d(${dx}px, ${dy}px, 0) perspective(1200px) rotateX(180deg) scale(${scale})` }
        ], { duration: 1100, easing: 'cubic-bezier(.32, .02, .2, 1)', fill: 'forwards' }).finished;
      }
    } catch (_) {
      // If the animation is interrupted, the white scene can still continue.
    } finally {
      cover.classList.add('is-white');
      sheet.remove();
    }
  }

  openBtn.addEventListener('click', async () => {
    openBtn.disabled = true;
    // The open button is the play button: inside the click the browser allows
    // audio, and part 1 starts fading in right away.
    if (music.unlock()) music.select(0);
    else musicBtn.hidden = true;
    if (reduceMotion) {
      revealInvitation();
      closeCover();
      return;
    }
    // seal pops (0–450 ms) → flap opens (300–1200) → letter rises (1150–1900)
    // → letter flips forward to white → invitation.
    cover.classList.add('is-opening');
    setTimeout(() => cover.classList.add('is-flap-open'), 750);
    await pause(1900);
    await flipPaper();
    await pause(260);
    revealInvitation();
    cover.classList.add('is-closing');
    await pause(700);
    closeCover();
  }, { once: true });
})();
