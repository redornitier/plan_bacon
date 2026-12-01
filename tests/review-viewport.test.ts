import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { watchReviewViewport } from '../src/reviewViewport';

function reviewPage(t: TestContext) {
  const dom = new JSDOM('<form><textarea></textarea><div class="review-save-actions"><button>Guardar</button></div></form>', { pretendToBeVisual: true });
  const win = dom.window;
  Object.assign(globalThis, { window: win, document: win.document });
  const form = win.document.forms[0];
  const comment = form.querySelector('textarea')!;
  const actions = form.querySelector<HTMLElement>('.review-save-actions')!;
  const viewport = Object.assign(new win.EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  Object.defineProperty(win, 'visualViewport', { value: viewport });
  Object.defineProperty(win, 'matchMedia', { value: () => ({ matches: true }) });
  Object.defineProperty(win.document.documentElement, 'clientHeight', { value: 800 });

  // The action bounds include the touch target and the space below it.
  let scrollY = 200;
  comment.getBoundingClientRect = () => new win.DOMRect(16, 800 - scrollY, 328, 82);
  actions.getBoundingClientRect = () => new win.DOMRect(16, 912 - scrollY, 328, 60);
  Object.defineProperty(win, 'scrollBy', { value: (_x: number, y: number) => { scrollY += y; } });
  const dispose = watchReviewViewport(form)!;
  t.after(() => { dispose(); win.close(); });

  const frame = () => new Promise<void>(resolve => win.requestAnimationFrame(() => resolve()));
  function resize(height: number, offsetTop = 0, scale = 1) {
    Object.assign(viewport, { height, offsetTop, scale });
    viewport.dispatchEvent(new win.Event('resize'));
  }
  return { win, comment, actions, viewport, frame, resize, dispose,
    inset: () => form.style.getPropertyValue('--review-covered-bottom') };
}

test('Save action stays fully visible through keyboard opening, panning and dismissal', async t => {
  const { win, comment, actions, viewport, frame, resize, inset } = reviewPage(t);
  comment.focus();
  resize(400, 32);
  await frame();
  assert.equal(inset(), '368px');
  assert.equal(actions.getBoundingClientRect().bottom, 432);
  assert.ok(comment.getBoundingClientRect().top >= 32);
  assert.equal(win.document.activeElement, comment);

  viewport.offsetTop = 12;
  viewport.dispatchEvent(new win.Event('scroll'));
  await frame();
  assert.equal(actions.getBoundingClientRect().bottom, 412);

  // A browser can restore a slightly earlier scroll position as the keyboard closes.
  comment.blur();
  win.scrollBy(0, -420);
  resize(800);
  await frame();
  assert.equal(inset(), '0px');
  assert.equal(actions.getBoundingClientRect().bottom, 800);
});

test('Very short visible area keeps the focused comment readable', async t => {
  const { comment, actions, frame, resize } = reviewPage(t);
  comment.focus();
  resize(130, 70);
  await frame();
  const field = comment.getBoundingClientRect();
  assert.ok(field.top >= 70 && field.bottom <= 200);
  assert.ok(actions.getBoundingClientRect().bottom > 200);
});

test('Scrolling and pinch zoom respect the chosen view and teardown cancels pending work', async t => {
  const { win, comment, actions, frame, resize, inset, dispose } = reviewPage(t);
  comment.focus();
  await frame();
  for (const event of ['touchmove', 'wheel']) {
    comment.dispatchEvent(new win.Event('input'));
    win.dispatchEvent(new win.Event(event));
    const before = actions.getBoundingClientRect().bottom;
    resize(400);
    await frame();
    assert.equal(actions.getBoundingClientRect().bottom, before);
  }
  comment.dispatchEvent(new win.Event('input'));
  resize(350, 28, 2);
  await frame();
  assert.equal(inset(), '');
  assert.equal(actions.getBoundingClientRect().bottom, 772);

  resize(350);
  dispose();
  comment.dispatchEvent(new win.Event('input'));
  win.dispatchEvent(new win.Event('resize'));
  await frame();
  assert.equal(inset(), '');
  assert.equal(actions.getBoundingClientRect().bottom, 772);
});
