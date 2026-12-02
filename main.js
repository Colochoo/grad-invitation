// Grad invitation — opening screen, text splitting and scroll-triggered animations.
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

  function revealInvitation() {
    window.scrollTo(0, 0);
    heroVideo.currentTime = 0;
    document.getElementById('hero').classList.add('is-in');
    startObserving();
  }

  /* ---------- Videos ----------
     Play only while visible. The gift image stays in place until its video
     is actually playing, and returns if playback stalls. */
  const heroVideo = document.getElementById('grad-video');
  const giftVideo = document.getElementById('gift-video');
  const footerVideo = document.getElementById('footer-video');
  const giftEnvelope = giftVideo.parentElement;
  giftVideo.addEventListener('playing', () => giftEnvelope.classList.add('is-playing'));
  for (const event of ['waiting', 'error']) {
    giftVideo.addEventListener(event, () => giftEnvelope.classList.remove('is-playing'));
  }
  if (reduceMotion) {
    heroVideo.removeAttribute('autoplay');
    heroVideo.pause();
    giftVideo.pause();
  } else if ('IntersectionObserver' in window) {
    const videoObserver = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (isIntersecting) target.play().catch(() => {});
        else {
          target.pause();
          if (target === giftVideo) giftEnvelope.classList.remove('is-playing');
        }
      });
    }, { threshold: 0.25 });
    videoObserver.observe(heroVideo);
    videoObserver.observe(giftVideo);
    videoObserver.observe(footerVideo);
  } else {
    giftVideo.play().catch(() => {});
    footerVideo.play().catch(() => {});
  }

  /* Footer sound: the video autoplays muted; this button (a user gesture) unmutes it. */
  const soundBtn = document.getElementById('footer-sound');
  soundBtn.addEventListener('click', () => {
    footerVideo.muted = !footerVideo.muted;
    if (!footerVideo.muted) footerVideo.play().catch(() => {});
    soundBtn.setAttribute('aria-pressed', String(!footerVideo.muted));
    soundBtn.setAttribute('aria-label', footerVideo.muted ? 'Activar sonido' : 'Silenciar');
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

  // Show the cover once its fonts are in (or after 2.5 s, whichever first).
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  Promise.race([fontsReady, new Promise((r) => setTimeout(r, 2500))])
    .then(() => root.classList.add('fonts-ready'));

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
