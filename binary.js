import html2canvas from './assets/vendor/html2canvas.esm.js';

// Absolutely positioned and invisible at capture time, so skipping it cannot shift the layout.
const SKIP_CAPTURE = '.footer-fireworks';

// The source is a still rendering of the invitation. Playing video frames are
// drawn over it before the visible strip is translated into 0s and 1s.
export async function startBinarySweep() {
  const minBand = .09;
  const maxBand = .14;
  // Some iPhone in-app browsers start fixed elements below the status bar /
  // Dynamic Island while the page still draws behind it. The canvas reaches this
  // far above the viewport (off-screen elsewhere) so the band always covers it.
  const overscan = 96;
  const art = document.getElementById('invitation-art');
  const portrait = document.querySelector('#hero .fade-b');
  const videos = [document.getElementById('grad-video'), document.getElementById('gift-video')];
  const overlay = document.createElement('canvas');
  overlay.className = 'binary-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);

  const output = overlay.getContext('2d');
  const sample = document.createElement('canvas');
  const sampleContext = sample.getContext('2d', { willReadFrequently: true });
  const veilCanvas = document.createElement('canvas');
  const veilContext = veilCanvas.getContext('2d');
  if (!output || !sampleContext || !veilContext) {
    overlay.remove();
    return;
  }

  let source;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let captureVersion = 0;
  let frame = 0;
  let lastPaint = 0;
  let dirty = true;
  let resizeTimer;
  // Reused every frame (sized in resizeCanvas) so scrolling allocates nothing.
  let veil;
  let veilPixels;
  let veilEdges;

  function resizeCanvas() {
    const rect = art.getBoundingClientRect();
    const nextWidth = Math.round(rect.width);
    const widthChanged = nextWidth !== width;
    width = nextWidth;
    height = window.innerHeight;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${-overscan}px`;
    overlay.style.width = `${width}px`;
    overlay.style.height = `${height + overscan}px`;
    overlay.width = Math.round(width * pixelRatio);
    overlay.height = Math.round((height + overscan) * pixelRatio);
    // Drawing coordinates keep y = 0 at the viewport top; the overscan is y < 0.
    output.setTransform(pixelRatio, 0, 0, pixelRatio, 0, overscan * pixelRatio);
    sample.width = width;
    sample.height = height;
    veilCanvas.width = overlay.width;
    veilCanvas.height = Math.ceil((height * maxBand + overscan) * pixelRatio);
    veil = veilContext.createImageData(veilCanvas.width, veilCanvas.height);
    veilPixels = new Uint32Array(veil.data.buffer);
    veilEdges = new Float64Array(veilCanvas.width);
    return widthChanged;
  }

  function hash(column, row) {
    return (Math.imul(column + 1, 73856093) ^ Math.imul(row + 1, 19349663)) >>> 0;
  }

  function waveLimit(time) {
    const progress = (1 + Math.sin(2 * Math.PI * time / 6000)) / 2;
    return height * (minBand + (maxBand - minBand) * progress);
  }

  function paint() {
    // The portrait reaches the top in the supplied reference. Keep the code
    // within a shallow upper band even after the visitor scrolls farther down.
    const now = performance.now();
    const depth = Math.min(waveLimit(now), Math.max(0, 32 - portrait.getBoundingClientRect().top));
    if (!source || depth <= 0) {
      overlay.style.display = 'none';
      return false;
    }

    const artRect = art.getBoundingClientRect();
    const sourceY = -artRect.top;
    const bend = Math.min(22, depth * .30);
    const wavePhase = 2 * Math.PI * now / 5000;
    const edgeAt = (x) => depth - bend + bend * Math.sin(2 * Math.PI * x / width - wavePhase);
    const feather = Math.min(46, depth * .65);
    overlay.style.left = `${artRect.left}px`;
    overlay.style.display = 'block';
    output.clearRect(0, -overscan, width, height + overscan);
    output.save();

    // Fade the white paper away before the wave ends. The digits are drawn
    // separately below so they remain visible over the exposed artwork.
    // Row by row (memory order); fully covered pixels are written as one opaque white word.
    const data = veil.data;
    const veilWidth = veilCanvas.width;
    for (let px = 0; px < veilWidth; px++) veilEdges[px] = edgeAt((px + .5) / pixelRatio) - 1;
    for (let py = 0, index = 0; py < veilCanvas.height; py++) {
      const y = (py + .5) / pixelRatio - overscan;
      for (let px = 0; px < veilWidth; px++, index++) {
        const t = (veilEdges[px] - y) / feather;
        if (t >= 1) veilPixels[index] = 0xFFFFFFFF;
        else if (t <= 0) veilPixels[index] = 0;
        else {
          const byte = index * 4;
          data[byte] = data[byte + 1] = data[byte + 2] = 255;
          data[byte + 3] = Math.round(255 * t * t * (3 - 2 * t));
        }
      }
    }
    veilContext.putImageData(veil, 0, 0);
    output.drawImage(veilCanvas, 0, 0, veilCanvas.width, veilCanvas.height,
      0, -overscan, width, veilCanvas.height / pixelRatio);

    sampleContext.fillStyle = '#fff';
    sampleContext.fillRect(0, 0, width, height);
    const cropTop = Math.max(0, sourceY);
    const destTop = Math.max(0, -sourceY);
    const cropHeight = Math.min(height - destTop, source.height - cropTop);
    if (cropHeight > 0) {
      sampleContext.drawImage(source, 0, cropTop, source.width, cropHeight,
        0, destTop, width, cropHeight);
    }

    for (const video of videos) {
      if (video.paused || video.readyState < 2) continue;
      if (video === videos[1] && !video.parentElement.classList.contains('is-playing')) continue;
      const rect = video.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= depth) continue;
      sampleContext.save();
      if (video === videos[0]) {
        const clip = video.parentElement.getBoundingClientRect();
        sampleContext.beginPath();
        sampleContext.rect(clip.left - artRect.left, clip.top, clip.width, clip.height);
        sampleContext.clip();
      }
      try {
        sampleContext.drawImage(video, rect.left - artRect.left, rect.top, rect.width, rect.height);
      } catch (_) {
        // A video frame may not yet be available; the captured poster remains.
      }
      sampleContext.restore();
    }

    const pixels = sampleContext.getImageData(0, 0, width, Math.ceil(depth)).data;
    const pitch = Math.max(6, width / 55);
    const firstRow = Math.floor(sourceY / pitch);
    const lastRow = Math.ceil((sourceY + depth) / pitch);
    const phase = Math.floor(now / 150);
    output.textAlign = 'center';
    output.textBaseline = 'middle';
    for (let row = firstRow; row <= lastRow; row++) {
      const y = (row + .5) * pitch - sourceY;
      if (y < 0 || y >= depth) continue;
      for (let column = 0; column < Math.ceil(width / pitch); column++) {
        const x = (column + .5) * pitch;
        const x0 = Math.max(0, Math.floor(column * pitch));
        const x1 = Math.min(width, Math.ceil((column + 1) * pitch));
        const y0 = Math.max(0, Math.floor(row * pitch - sourceY));
        const y1 = Math.min(Math.ceil(depth), Math.ceil((row + 1) * pitch - sourceY));
        let sum = 0;
        let darkest = 0;
        for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
          const index = (py * width + px) * 4;
          const value = 1 - (pixels[index] * .2126 + pixels[index + 1] * .7152 + pixels[index + 2] * .0722) / 255;
          sum += value;
          if (value > darkest) darkest = value;
        }
        const averageDarkness = sum / ((x1 - x0) * (y1 - y0));
        const darkness = darkest * .7 + averageDarkness * .3;
        // Keep a bit in every cell so pale artwork cannot become an empty
        // white patch. Its sampled tone controls the weight of the glyph.
        const strength = Math.min(.95, .18 + darkness * .77);
        const fontSize = Math.round(pitch * (.65 + darkness * .45));
        // Keep full glyphs clear of the moving edge; clipped glyphs look like dots.
        const distanceToEdge = edgeAt(x) - y;
        if (distanceToEdge <= fontSize * .5) continue;
        const veilT = Math.max(0, Math.min(1, distanceToEdge / feather));
        const veilOpacity = veilT * veilT * (3 - 2 * veilT);
        const visibleLuminance = veilOpacity + (1 - veilOpacity) * (1 - averageDarkness);
        const ink = visibleLuminance < .5 ? 255 : 15;
        // Each cell has its own timing offset. A few dark digits briefly
        // flash the invitation's gold, then return to their sampled ink.
        const goldTick = Math.floor(now / 900 + hash(column, row) / 4294967296);
        const isGold = ink === 15 && hash(column + goldTick * 37, row + goldTick * 53) / 4294967296 < .04;
        output.fillStyle = isGold
          ? `rgba(209, 169, 64, ${Math.max(strength, .72)})`
          : `rgba(${ink}, ${ink}, ${ink}, ${strength})`;
        output.font = `${fontSize}px "Share Tech Mono", monospace`;
        const bit = (hash(column + 11, row) & 1)
          ^ Number(hash(column + phase * 13, row + phase * 17) % 5 === 0);
        output.fillText(bit ? '1' : '0', x, y);
      }
    }
    output.restore();
    return document.visibilityState === 'visible';
  }

  function schedule() {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(time) {
    frame = 0;
    if (dirty || time - lastPaint >= 50) {
      dirty = false;
      lastPaint = time;
      if (paint()) frame = requestAnimationFrame(tick);
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  async function capture() {
    const version = ++captureVersion;
    overlay.style.display = 'none';
    source = undefined;
    resizeCanvas();
    try {
      // The footer fireworks are hidden until the guest reaches the footer, so they are left
      // out of the still; capturing them would download the large animation right away.
      const images = [...art.querySelectorAll('img')].filter((image) => !image.closest(SKIP_CAPTURE));
      images.forEach((image) => { image.loading = 'eager'; });
      const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
      const imageReady = (image) => {
        if (image.decode) return image.decode().catch(() => {});
        if (image.complete) return Promise.resolve();
        return new Promise((resolve) => {
          image.addEventListener('load', resolve, { once: true });
          image.addEventListener('error', resolve, { once: true });
        });
      };
      await Promise.all([fontsReady, ...images.map(imageReady)]);
      const captured = await html2canvas(art, {
        backgroundColor: '#fff',
        scale: 1,
        useCORS: true,
        logging: false,
        ignoreElements: (element) => element.matches(SKIP_CAPTURE),
        onclone(clone) {
          clone.documentElement.classList.remove('js');
          const clonedArt = clone.getElementById('invitation-art');
          clonedArt.querySelectorAll('[data-trigger]').forEach((target) => target.classList.add('is-in'));
          const hero = clone.getElementById('grad-video');
          const poster = clone.createElement('img');
          poster.className = 'a fx-up';
          poster.style.cssText = videos[0].style.cssText;
          poster.src = videos[0].poster;
          poster.alt = '';
          if (hero) hero.replaceWith(poster);
          else clonedArt.querySelector('#hero .clip').append(poster);
          const gift = clone.getElementById('gift-video');
          if (gift) gift.style.display = 'none';
          const style = clone.createElement('style');
          style.textContent = `
            .invitation-art *, .invitation-art *::before, .invitation-art *::after {
              animation: none !important; transition: none !important;
            }
            .invitation-art .fx-grow, .invitation-art .fx-rise,
            .invitation-art .fx-drift, .invitation-art .fx-up,
            .invitation-art .ch, .invitation-art .tw {
              opacity: 1 !important; transform: none !important; filter: none !important;
            }
            .invitation-art .fx-wipe { clip-path: none !important; }
            .invitation-art .f-name path {
              fill: currentColor !important; stroke-dashoffset: 0 !important;
            }
          `;
          clone.head.append(style);
        },
      });
      if (version !== captureVersion) return;
      source = captured;
      schedule();
    } catch (error) {
      console.warn('Binary artwork could not be rendered.', error);
    }
  }

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', () => {
    const changed = resizeCanvas();
    if (changed) {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(capture, 180);
    } else schedule();
  }, { passive: true });
  document.addEventListener('visibilitychange', schedule);
  videos.forEach((video) => video.addEventListener('playing', schedule));
  await capture();
}
