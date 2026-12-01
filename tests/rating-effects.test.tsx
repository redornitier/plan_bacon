import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
const { render, fireEvent, cleanup } = await import('@testing-library/react');
const { RatingSlider } = await import('../src/RatingSlider');
const props = { dishName: 'Croquetas', onChange: () => {}, disabled: false, invalid: false };
afterEach(cleanup);

test('An unchosen score has no gesture hint and shows the required-field error only after validation', () => {
  const view = render(<RatingSlider {...props} dedicated value={null}/>);
  const slider = view.getByRole('slider', { name: /puntuación obligatoria/ });
  assert.equal(view.queryByText('Toca o arrastra para puntuar'), null);
  assert.equal(slider.getAttribute('aria-describedby'), null);
  assert.equal(view.queryByRole('alert'), null);
  assert.equal(view.container.querySelector('.bacon-phrase'), null);
  view.rerender(<RatingSlider {...props} dedicated value={null} invalid/>);
  const error = view.getByRole('alert');
  assert.equal(error.textContent, 'Elige una puntuación entre 1 y 100.');
  assert.equal(error.id, slider.getAttribute('aria-describedby'));
  view.rerender(<RatingSlider {...props} dedicated value={82}/>);
  assert.equal(view.queryByText('Toca o arrastra para puntuar'), null);
  assert.equal(view.queryByRole('alert'), null);
  assert.ok(view.container.querySelector('.bacon-phrase')?.textContent);
  assert.equal(slider.getAttribute('aria-describedby'), null);
});

test('The plate rim follows the selected or restored score in both directions', () => {
  const view = render(<RatingSlider {...props} value={null}/>);
  const card = view.container.querySelector<HTMLElement>('.bacon-rating')!;
  const light = () => Number(card.style.getPropertyValue('--b-rim-light'));
  assert.equal(light(), 0);
  assert.equal(view.container.querySelector('canvas'), null);
  let previous = light();
  for (const value of [1, 2, 50, 51, 99, 100]) {
    view.rerender(<RatingSlider {...props} value={value}/>);
    assert.ok(light() > previous);
    previous = light();
  }
  assert.equal(light(), 1);
  view.rerender(<RatingSlider {...props} value={1}/>);
  assert.ok(light() > 0 && light() < previous);
  view.rerender(<RatingSlider {...props} value={null}/>);
  assert.equal(light(), 0);
  assert.equal(view.container.querySelector('.bacon-glint'), null);
});

test('The enamel glint plays once at the end of pointer and keyboard gestures', () => {
  const view = render(<RatingSlider {...props} value={70}/>);
  const input = view.getByRole('slider');
  const glint = () => view.container.querySelector('.bacon-glint');
  fireEvent.pointerDown(input);
  view.rerender(<RatingSlider {...props} value={71}/>);
  assert.equal(glint(), null);
  fireEvent.pointerUp(input);
  const first = glint();
  assert.ok(first);
  fireEvent.keyDown(input, { key: 'ArrowRight' });
  fireEvent.keyDown(input, { key: 'ArrowRight', repeat: true });
  view.rerender(<RatingSlider {...props} value={73}/>);
  assert.equal(glint(), first);
  fireEvent.keyUp(input, { key: 'ArrowRight' });
  const second = glint();
  assert.ok(second);
  assert.notEqual(second, first);
  fireEvent.keyUp(input, { key: 'Tab' });
  view.rerender(<RatingSlider {...props} value={73} disabled/>);
  fireEvent.pointerUp(input);
  fireEvent.keyUp(input, { key: 'ArrowRight' });
  assert.equal(glint(), second);
});

test('Each changed slider step requests one short pulse, including when reversing direction', t => {
  const pulses: number[] = [];
  Object.defineProperty(window.navigator, 'vibrate', {
    configurable: true,
    value: (duration: number) => { pulses.push(duration); return true; },
  });
  t.after(() => { Reflect.deleteProperty(window.navigator, 'vibrate'); });

  const view = render(<RatingSlider {...props} value={null}/>);
  const slider = view.getByRole('slider');
  fireEvent.pointerDown(slider);
  fireEvent.pointerUp(slider);
  view.rerender(<RatingSlider {...props} value={72}/>);
  fireEvent.pointerDown(slider);
  assert.deepEqual(pulses, []);
  for (const value of [73, 74, 73]) {
    fireEvent.input(slider, { target: { value: String(value) } });
    view.rerender(<RatingSlider {...props} value={value}/>);
  }
  fireEvent.pointerUp(slider);
  assert.deepEqual(pulses, [5, 5, 5]);
});
