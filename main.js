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
    document.getElementById('hero').classList.add('is-in');
    startObserving();
  }

  /* ---------- Opening screen ---------- */
  const cover = document.getElementById('cover');
  const openBtn = document.getElementById('open-invite');
  root.classList.add('cover-open');

  // Show the cover once its fonts are in (or after 2.5 s, whichever first).
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  Promise.race([fontsReady, new Promise((r) => setTimeout(r, 2500))])
    .then(() => root.classList.add('fonts-ready'));

  function closeCover() {
    root.classList.remove('cover-open');
    cover.remove();
  }

  openBtn.addEventListener('click', () => {
    openBtn.disabled = true;
    if (reduceMotion) {
      closeCover();
      revealInvitation();
      return;
    }
    // seal pops (0–450 ms) → flap opens (300–1200) → letter rises (1150–1900)
    // → cover fades out (1900–2600) while the hero starts animating.
    cover.classList.add('is-opening');
    setTimeout(() => cover.classList.add('is-flap-open'), 750);
    setTimeout(() => {
      cover.classList.add('is-closing');
      revealInvitation();
    }, 1900);
    setTimeout(closeCover, 2650);
  }, { once: true });
})();
