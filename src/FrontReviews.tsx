import { useLayoutEffect, useRef, useState } from 'react';
import { photoUrl } from '../shared/domain';
import type { FrontReview } from '../shared/domain';
import { entry, openDish } from './catalogNavigation';

const covers = { destacada: 'Destacada', bocados: 'Tres bocados', carrusel: 'Carrusel' } as const;
export type CoverMode = keyof typeof covers;
const storageKey = 'plan-bacon.portada';

export function readCover(): CoverMode {
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved && Object.hasOwn(covers, saved)) return saved as CoverMode;
  } catch { /* The preference still works for this visit. */ }
  return 'bocados';
}

export function saveCover(mode: CoverMode) {
  try { window.localStorage.setItem(storageKey, mode); } catch { /* Storage is optional. */ }
}

export function CoverPicker({ mode, onChange }: { mode: CoverMode; onChange: (mode: CoverMode) => void }) {
  return <label className="cover-picker" title={`Cambiar portada · ${covers[mode]}`}>
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M2 8h16M9 8v9"/></svg>
    Portada <span aria-hidden="true">⌄</span>
    <select aria-label="Cambiar diseño de portada" value={mode} onChange={e => onChange(e.target.value as CoverMode)}>
      {Object.entries(covers).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  </label>;
}

export function FrontReviews({ mode, reviews }: { mode: CoverMode; reviews: FrontReview[] }) {
  const railRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const carousel = mode === 'carrusel';
  function moveTo(index: number) {
    const rail = railRef.current;
    const card = rail?.children[index] as HTMLElement | undefined;
    if (rail && card) rail.scrollLeft = card.offsetLeft;
  }
  useLayoutEffect(() => {
    if (!carousel) return;
    const index = reviews.findIndex(review => review.id === entry().position?.reviewId);
    moveTo(index < 0 ? 0 : index);
  }, [carousel, reviews]);

  function updateActive() {
    const rail = railRef.current;
    if (!carousel || !rail) return;
    const max = rail.scrollWidth - rail.clientWidth;
    const distances = Array.from(rail.children, card =>
      Math.abs(Math.min((card as HTMLElement).offsetLeft, max) - rail.scrollLeft));
    setActive(distances.indexOf(Math.min(...distances)));
  }

  return <section className="front-reviews" data-mode={mode} aria-labelledby="front-reviews-title">
    <div className="front-heading"><h2 id="front-reviews-title">La mesa opina</h2>
      <button type="button" onClick={() => document.getElementById('search')?.focus()}>Explorar platos ↓</button></div>
    <div className="front-rail" ref={railRef} onScroll={updateActive}>
      {reviews.map((review, i) => <article key={review.id} className="front-story">
        <div className="front-photo"><img src={photoUrl(review.foto_clave, mode === 'bocados' || (mode === 'destacada' && i > 0))}
          alt={`Ración de ${review.plato_nombre}`} decoding="async"/>
          <span className="front-score" aria-label={`Nota: ${review.valoracion} de 100`}><b>{review.valoracion}</b><small>/100</small></span></div>
        <div className="front-copy"><p className="front-place">{review.restaurante_nombre.replace(/^Restaurante /i, '')}</p>
          <h3><a href={`#/platos/${review.plato_id}`} data-review-id={review.id}
            onClick={e => openDish(e, review.plato_id, i, review.id)}>{review.plato_nombre} <span aria-hidden="true">↗</span></a></h3>
          {review.comentario && <blockquote>«{review.comentario}»</blockquote>}
          <p className="front-author">— {review.nombre_visible}</p></div>
      </article>)}
    </div>
    {carousel && reviews.length > 1 && <div className="front-controls">
      <span aria-live="polite">Opinión {active + 1} de {reviews.length}</span>
      <button type="button" aria-label="Opinión anterior" disabled={active === 0} onClick={() => moveTo(active - 1)}>←</button>
      <button type="button" aria-label="Opinión siguiente" disabled={active >= reviews.length - 1} onClick={() => moveTo(active + 1)}>→</button>
    </div>}
  </section>;
}
