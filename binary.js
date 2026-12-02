import html2canvas from './assets/vendor/html2canvas.esm.js';

// The source is a still rendering of the invitation. Playing video frames are
// drawn over it before the visible strip is translated into 0s and 1s.
export async function startBinarySweep() {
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
  if (!output || !sampleContext) {
    overlay.remove();
    return;
  }

  let source;
  let width = 0;
  let height = 0;
  let captureVersion = 0;
  let frame = 0;
  let lastPaint = 0;
  let dirty = true;
  let resizeTimer;

  function resizeCanvas() {
    const rect = art.getBoundingClientRect();
    const nextWidth = Math.round(rect.width);
    const widthChanged = nextWidth !== width;
    width = nextWidth;
    height = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    overlay.style.left = `${rect.left}px`;
    overlay.style.width = `${width}px`;
    overlay.style.height = `${height}px`;
    overlay.width = Math.round(width * pixelRatio);
    overlay.height = Math.round(height * pixelRatio);
    output.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    sample.width = width;
    sample.height = height;
    return widthChanged;
  }

  function hash(column, row) {
    return (Math.imul(column + 1, 73856093) ^ Math.imul(row + 1, 19349663)) >>> 0;
  }

  function paint() {
    // The portrait reaches the top in the supplied reference. Keep the code
    // within a shallow upper band even after the visitor scrolls farther down.
    const bandHeight = height * .10;
    const depth = Math.min(bandHeight, Math.max(0, 32 - portrait.getBoundingClientRect().top));
    if (!source || depth <= 0) {
      overlay.style.display = 'none';
      return false;
    }

    const artRect = art.getBoundingClientRect();
    const sourceY = -artRect.top;
    const bend = Math.min(22, depth * .30);
    const now = performance.now();
    const wavePhase = 2 * Math.PI * now / 5000;
    const edgeAt = (x) => depth - bend + bend * Math.sin(2 * Math.PI * x / width - wavePhase);
    const feather = Math.min(18, depth * .45);
    overlay.style.left = `${artRect.left}px`;
    overlay.style.display = 'block';
    output.clearRect(0, 0, width, height);
    output.save();
    output.beginPath();
    output.moveTo(0, 0);
    output.lineTo(width, 0);
    for (let x = width; x >= 0; x -= 4) output.lineTo(x, edgeAt(x));
    output.lineTo(0, edgeAt(0));
    output.closePath();
    output.clip();
    output.fillStyle = '#fff';
    output.fillRect(0, 0, width, depth);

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
        const darkness = darkest * .7 + (sum / ((x1 - x0) * (y1 - y0))) * .3;
        if (darkness < .06) continue;
        const random = hash(column, row) / 4294967296;
        const density = Math.min(1, darkness * 1.35);
        if (random > density) continue;
        const strength = Math.min(.95, .18 + darkness * .82);
        const fontSize = Math.round(pitch * (.62 + darkness * .48));
        // Keep full glyphs clear of the moving edge; clipped glyphs look like dots.
        if (y + fontSize * .6 >= edgeAt(x) - feather * .5) continue;
        output.fillStyle = `rgba(15, 15, 15, ${strength})`;
        output.font = `${fontSize}px "Share Tech Mono", monospace`;
        const bit = (hash(column + 11, row) & 1)
          ^ Number(hash(column + phase * 13, row + phase * 17) % 5 === 0);
        output.fillText(bit ? '1' : '0', x, y);
      }
    }
    // Fade along the same curved boundary so the transition does not flatten out.
    output.globalCompositeOperation = 'destination-out';
    for (let x = 0; x < width; x++) {
      const edge = edgeAt(x + .5);
      const fade = output.createLinearGradient(0, Math.max(0, edge - feather), 0, edge);
      fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
      fade.addColorStop(1, 'rgba(0, 0, 0, 1)');
      output.fillStyle = fade;
      output.fillRect(x, Math.max(0, edge - feather), 1, Math.min(feather, edge));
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
      const images = [...art.querySelectorAll('img')];
      images.forEach((image) => { image.loading = 'eager'; });
      await Promise.all([document.fonts.ready, ...images.map((image) => image.decode().catch(() => {}))]);
      const captured = await html2canvas(art, {
        backgroundColor: '#fff',
        scale: 1,
        useCORS: true,
        logging: false,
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
