import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { nextRepertoire, ratingPhrase } from './ratingCopy';
import { Icon } from './Icon';

const ratingKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' ', 'Enter'];

interface Props {
  dishName: string;
  value: number | null;
  onChange: (value: number) => void;
  invalid: boolean;
  disabled: boolean;
  dedicated?: boolean;
}

export function RatingSlider({ dishName, value, onChange, invalid, disabled, dedicated = false }: Props) {
  const [repertoire, setRepertoire] = useState(() => nextRepertoire());
  const [glint, setGlint] = useState(0);
  const [adjusting, setAdjusting] = useState(false);
  const keyboardAt = useRef<number | null>(null);
  const phrase = value === null ? null : ratingPhrase(value, repertoire);
  const fraction = ((value ?? 50) - 1) / 99;

  function startGesture() {
    if (disabled) return;
    setAdjusting(false);
    setRepertoire(previous => nextRepertoire(previous));
  }
  function choose(next: number) {
    if (disabled) return;
    onChange(next);
    if (next !== (value ?? 50)) window.navigator.vibrate?.(5);
  }
  function showGlint() {
    if (!disabled) setGlint(previous => previous + 1);
  }

  function adjust(delta: 1 | -1) {
    if (value === null || disabled) return;
    setAdjusting(true);
    choose(Math.min(100, Math.max(1, value + delta)));
    showGlint();
  }

  return <section className="rating-slider" aria-label="Tu puntuación del plato">
    <div className="bacon-rating" data-chosen={value !== null} data-perfect={value === 100}
      style={{
        '--b-pos': `calc(20px + (100% - 40px) * ${fraction})`,
        '--b-rim-light': value === null ? 0 : .08 + .92 * fraction,
      } as CSSProperties}>
      {!dedicated && <div className="bacon-dish">{dishName}</div>}
      <label className="bacon-title" htmlFor="rating">
        {dedicated ? '¿Qué tal estaba?' : '1. ¿Qué tal estaba?'}
        <sup className="review-required" aria-hidden="true">*</sup>
        <span className="sr-only"> (puntuación obligatoria)</span>
      </label>
      <div className="bacon-stage">
        <div className="bacon-score">
          <div className="bacon-plate" aria-hidden="true"/>
          <output htmlFor="rating" aria-live={adjusting ? 'polite' : 'off'}>{value ?? '—'}</output>
        </div>
        {dedicated && value !== null && <div className="rating-adjust">
          <button type="button" aria-label="Restar un punto" disabled={disabled || value === 1}
            onClick={() => adjust(-1)}><Icon name="minus"/></button>
          <button type="button" aria-label="Sumar un punto" disabled={disabled || value === 100}
            onClick={() => adjust(1)}><Icon name="plus"/></button>
        </div>}
      </div>
      <div className="bacon-slider-area">
        <div className="bacon-slider-wrap">
          <div className="bacon-track" aria-hidden="true">
            <div className="bacon-fill">{glint > 0 && <span key={glint} className="bacon-glint"/>}</div>
          </div>
          <input id="rating" type="range" min="1" max="100" step="1" value={value ?? 50} disabled={disabled}
            aria-valuetext={value === null ? 'Sin elegir. Selecciona una puntuación del 1 al 100.' : `${value} de 100. ${phrase}`}
            aria-invalid={invalid} aria-describedby={invalid ? 'rating-error' : undefined}
            onPointerDown={startGesture} onChange={event => choose(+event.target.value)}
            onPointerUp={event => { choose(+event.currentTarget.value); showGlint(); }}
            onKeyUp={event => { if (ratingKeys.includes(event.key)) showGlint(); }}
            onKeyDown={event => {
              if (disabled) return;
              if (ratingKeys.includes(event.key)) {
                const now = performance.now();
                if (keyboardAt.current === null || now - keyboardAt.current > 700) startGesture();
                keyboardAt.current = now;
              }
              if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); choose(+event.currentTarget.value); }
            }}/>
        </div>
        <div className="bacon-endpoints"><span>1 · No repetiría</span><span>100 · Otra ración</span></div>
      </div>
      {invalid && <p id="rating-error" className="field-error" role="alert">Elige una puntuación entre 1 y 100.</p>}
      {!invalid && phrase && <div className="bacon-reaction"><span key={phrase} className="bacon-phrase">{phrase}</span></div>}
    </div>
  </section>;
}
