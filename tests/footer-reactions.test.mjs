import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFooterReactions } from '../footer-reactions.js';

class Element extends EventTarget {
  hidden = true;
  children = [];
  attrs = new Map();
  style = {
    values: new Map(),
    setProperty(key, value) { this.values.set(key, value); },
    getPropertyValue(key) { return this.values.get(key); },
  };
  clientWidth = 375;
  clientHeight = 80;
  animations = [];
  setAttribute(key, value) { this.attrs.set(key, String(value)); }
  getAttribute(key) { return this.attrs.get(key) ?? null; }
  appendChild(child) { child.parent = this; this.children.push(child); }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  querySelector() { return this.children[0]; }
  // SVG path geometry is supplied by the browser; exercise both outlines in the browser check.
  getTotalLength() { return 100; }
  getPointAtLength() { return { x: 50, y: 45 }; }
  animate() {
    const animation = { canceled: false, cancel() { this.canceled = true; } };
    this.animations.push(animation);
    return animation;
  }
}

function setup(t, reduceMotion = false) {
  const oldDocument = globalThis.document;
  const oldStorage = globalThis.localStorage;
  const store = new Map();
  const calls = [];
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init });
    return { ok: true, text: async () => '' };
  });
  const document = new EventTarget();
  document.hidden = false;
  document.createElementNS = () => new Element();
  globalThis.document = document;
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const elements = Object.fromEntries(
    ['intro', 'audio', 'soundButton', 'likeButton', 'heartRow', 'soundHint'].map(key => [key, new Element()])
  );
  const icon = new Element();
  elements.likeButton.appendChild(icon);
  const reactions = createFooterReactions({ ...elements, reduceMotion });
  return {
    ...elements, icon, document, reactions, calls, store,
    advance(ms) { now += ms; t.mock.timers.tick(ms); },
    click(element) { element.dispatchEvent(new Event('click')); },
  };
}

test('heart appears after the intro and remains liked through later taps and scrolling', t => {
  const h = setup(t);
  h.reactions.setVisible(true);
  assert.equal(h.likeButton.hidden, true);
  h.intro.dispatchEvent(new Event('ended'));
  assert.equal(h.likeButton.hidden, false);
  h.click(h.likeButton);
  assert.equal(h.likeButton.getAttribute('aria-pressed'), 'true');
  assert.equal(h.heartRow.children.length, 1);
  assert.equal(h.heartRow.children[0].children.length, 64);
  h.click(h.likeButton);
  assert.equal(h.heartRow.children.length, 2);
  assert.equal(h.icon.animations[0].canceled, true);
  h.reactions.setVisible(false);
  assert.equal(h.heartRow.children.length, 0);
  h.reactions.setVisible(true);
  assert.equal(h.likeButton.hidden, false);
  assert.equal(h.likeButton.getAttribute('aria-pressed'), 'true');
});

test('bursts choose either outline, mix pink and gold, and vary position and rotation', t => {
  const h = setup(t);
  let random = .2;
  t.mock.method(Math, 'random', () => random);
  h.click(h.likeButton);
  random = .8;
  h.click(h.likeButton);
  const [heart, like] = h.heartRow.children;
  assert.equal(heart.getAttribute('data-shape'), 'heart');
  assert.equal(like.getAttribute('data-shape'), 'like');
  assert.notEqual(heart.style.left, like.style.left);
  assert.notEqual(heart.style.top, like.style.top);
  assert.notEqual(heart.style.getPropertyValue('--burst-rotation'), like.style.getPropertyValue('--burst-rotation'));
  for (const burst of [heart, like]) {
    assert.equal(burst.children.length, 64);
    assert.deepEqual(new Set(burst.children.map(dot => dot.style.getPropertyValue('--spark-color'))),
      new Set(['#ff16ad', '#ffd15c']));
  }
});

test('every tap posts one video-like event and reuses the visitor id', t => {
  const h = setup(t);
  for (let i = 0; i < 12; i++) h.click(h.likeButton);
  assert.equal(h.calls.length, 12);
  const rows = h.calls.map(call => JSON.parse(call.init.body));
  assert.ok(rows.every(row => row.type === 'footer_like'));
  assert.equal(new Set(rows.map(row => row.visitor_id)).size, 1);
  assert.ok(h.calls.every(call => call.init.keepalive));
});

test('browser menus and double-click defaults are suppressed without swallowing repeated likes', t => {
  const h = setup(t);
  for (const type of ['contextmenu', 'dblclick']) {
    const event = new Event(type, { cancelable: true });
    assert.equal(h.likeButton.dispatchEvent(event), false);
    assert.equal(event.defaultPrevented, true);
  }
  assert.equal(h.calls.length, 0);
  h.click(h.likeButton);
  h.click(h.likeButton);
  h.click(h.likeButton);
  assert.equal(h.calls.length, 3);
  assert.equal(h.heartRow.children.length, 3);
});

test('admin tracking exclusion still permits the local reaction animation', t => {
  const h = setup(t);
  h.store.set('no-track', '1');
  h.click(h.likeButton);
  assert.equal(h.calls.length, 0);
  assert.equal(h.heartRow.children.length, 1);
});

test('each tap creates a burst, evicts the oldest at eight, and removes completed bursts', t => {
  const h = setup(t);
  h.click(h.likeButton);
  const first = h.heartRow.children[0];
  for (let i = 0; i < 10; i++) h.click(h.likeButton);
  assert.equal(h.heartRow.children.length, 8);
  assert.equal(h.heartRow.children.includes(first), false);
  h.advance(1800);
  assert.equal(h.heartRow.children.length, 0);
});

test('reminder uses ten visible seconds, appears before intro completion, and lasts four seconds once', t => {
  const h = setup(t);
  h.reactions.setVisible(true);
  h.advance(6000);
  h.reactions.setVisible(false);
  h.advance(20000);
  assert.equal(h.soundHint.hidden, true);
  h.reactions.setVisible(true);
  h.advance(3999);
  assert.equal(h.soundHint.hidden, true);
  h.advance(1);
  assert.equal(h.soundHint.hidden, false);
  assert.equal(h.likeButton.hidden, true);
  h.advance(4000);
  assert.equal(h.soundHint.hidden, true);
  h.reactions.setVisible(false);
  h.reactions.setVisible(true);
  h.advance(20000);
  assert.equal(h.soundHint.hidden, true);
});

test('hidden tabs pause the reminder, clear bursts, and dismiss a displayed hint', t => {
  const h = setup(t);
  h.reactions.setVisible(true);
  h.advance(3000);
  h.click(h.likeButton);
  h.document.hidden = true;
  h.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(h.heartRow.children.length, 0);
  h.advance(20000);
  assert.equal(h.soundHint.hidden, true);
  h.document.hidden = false;
  h.document.dispatchEvent(new Event('visibilitychange'));
  h.advance(7000);
  assert.equal(h.soundHint.hidden, false);
  h.document.hidden = true;
  h.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(h.soundHint.hidden, true);
});

for (const trigger of ['sound tap', 'sound playback', 'audio error']) {
  test(`${trigger} cancels the reminder permanently`, t => {
    const h = setup(t);
    h.reactions.setVisible(true);
    h.advance(10000);
    assert.equal(h.soundHint.hidden, false);
    if (trigger === 'sound tap') h.click(h.soundButton);
    else h.audio.dispatchEvent(new Event(trigger === 'sound playback' ? 'playing' : 'error'));
    assert.equal(h.soundHint.hidden, true);
    h.reactions.setVisible(false);
    h.reactions.setVisible(true);
    h.advance(20000);
    assert.equal(h.soundHint.hidden, true);
  });
}

test('heart taps do not cancel the sound reminder', t => {
  const h = setup(t);
  h.reactions.setVisible(true);
  h.click(h.likeButton);
  h.advance(10000);
  assert.equal(h.soundHint.hidden, false);
});

test('reduced motion exposes the button without playing the intro and skips its pulse', t => {
  const h = setup(t, true);
  h.reactions.setVisible(true);
  assert.equal(h.likeButton.hidden, false);
  h.click(h.likeButton);
  assert.equal(h.likeButton.getAttribute('aria-pressed'), 'true');
  assert.equal(h.icon.animations.length, 0);
  assert.equal(h.heartRow.children.length, 1);
  h.advance(700);
  assert.equal(h.heartRow.children.length, 0);
});
