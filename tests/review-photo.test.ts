import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { prepareReviewPhoto } from '../src/reviewPhoto';

const photo = new Blob([Uint8Array.of(0xff, 0xd8, 0xff), new Uint8Array(1024 * 1024)], { type: 'image/jpeg' });
const small = new Blob(['encoded'], { type: 'image/jpeg' });

function browser(t: TestContext) {
  const bitmap = { width: 3000, height: 4000, close: t.mock.fn() };
  const draw = t.mock.fn();
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage: draw }),
    toBlob: (callback: BlobCallback) => callback(small),
  };
  const decode = t.mock.fn(async () => bitmap);
  const original = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, { createImageBitmap: decode, document: { createElement: () => canvas } });
  t.after(() => {
    for (const key of ['createImageBitmap', 'document'] as const) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  return { bitmap, canvas, decode, draw };
}

test('Upload copy: scales oriented dimensions, releases the pixel buffers and keeps the original', async t => {
  const { bitmap, canvas, decode, draw } = browser(t);
  assert.equal(await prepareReviewPhoto(photo), small);
  assert.deepEqual(decode.mock.calls[0].arguments, [photo, { imageOrientation: 'from-image' }]);
  assert.deepEqual(draw.mock.calls[0].arguments, [bitmap, 0, 0, 1200, 1600]);
  assert.equal(bitmap.close.mock.callCount(), 1);
  assert.equal(canvas.width, 0);
  assert.equal(canvas.height, 0);
  assert.equal(photo.size, 1024 * 1024 + 3);
});

test('Upload copy: skips ineligible files and falls back on decode or encode failure', async t => {
  const { bitmap, canvas, decode } = browser(t);
  for (const file of [small, new Blob([photo], { type: 'image/png' }),
    new Blob([new Uint8Array(photo.size)], { type: 'image/jpeg' })]) {
    assert.equal(await prepareReviewPhoto(file), file);
  }
  assert.equal(decode.mock.callCount(), 0);
  bitmap.width = bitmap.height = 1600;
  assert.equal(await prepareReviewPhoto(photo), photo);
  bitmap.width = 4000;
  for (const output of [null, new Blob([], { type: 'image/jpeg' }), new Blob(['png'], { type: 'image/png' }), photo]) {
    canvas.toBlob = callback => callback(output);
    assert.equal(await prepareReviewPhoto(photo), photo);
  }
  decode.mock.mockImplementation(async () => { throw new Error('Unsupported decoder'); });
  assert.equal(await prepareReviewPhoto(photo), photo);
});

test('Upload copy: a late decoder releases its bitmap without encoding or delaying submission', async t => {
  const { bitmap, decode, draw } = browser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let resumeDecode!: (value: typeof bitmap) => void;
  let started!: () => void;
  const decoding = new Promise<void>(resolve => { started = resolve; });
  decode.mock.mockImplementation(() => new Promise(resolve => { resumeDecode = resolve; started(); }));
  const upload = prepareReviewPhoto(photo);
  await decoding;
  t.mock.timers.tick(2000);
  assert.equal(await upload, photo);
  resumeDecode(bitmap);
  await Promise.resolve();
  assert.equal(bitmap.close.mock.callCount(), 1);
  assert.equal(draw.mock.callCount(), 0);
});

test('Upload copy: a stalled encoder frees image memory and falls back within the preparation budget', async t => {
  const { bitmap, canvas } = browser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let started!: () => void;
  const encoding = new Promise<void>(resolve => { started = resolve; });
  canvas.toBlob = () => started();
  const upload = prepareReviewPhoto(photo);
  await encoding;
  assert.equal(bitmap.close.mock.callCount(), 1);
  assert.equal(canvas.width, 0);
  t.mock.timers.tick(2000);
  assert.equal(await upload, photo);
});
