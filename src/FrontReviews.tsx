import { useLayoutEffect, useRef, useState } from 'react';
import type { FrontReview } from '../shared/domain';
import { entry, openDish } from './catalogNavigation';
import { FoodPhoto } from './FoodPhoto';
import { CatalogScore } from './CatalogScore';
import { restaurantName } from './catalogDisplay';
import { Icon } from './Icon';

export function FrontReviews({ reviews, hidden }: { reviews: FrontReview[]; hidden?: boolean }) {
  const railRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  function measure() {
    const rail = railRef.current;
    if (!rail) return;
    const start = rail.scrollLeft <= 2;
    const end = rail.scrollWidth - rail.scrollLeft - rail.clientWidth <= 2;
    setEdges(old => old.start === start && old.end === end ? old : { start, end });
  }
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail || hidden) return;
    const reviewId = entry().position?.reviewId;
    const index = reviews.findIndex(review => review.id === reviewId);
    const card = rail.children[index] as HTMLElement | undefined;
    rail.scrollLeft = card?.offsetLeft ?? 0;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [reviews, hidden]);

  function move(direction: number) {
    const rail = railRef.current;
    if (!rail) return;
    const step = (rail.children[1] as HTMLElement)?.offsetLeft || rail.clientWidth;
    rail.scrollBy({ left: direction * step, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  return <section className="front-reviews" hidden={hidden} aria-roledescription="carrusel" aria-labelledby="front-reviews-title">
    <div className="front-heading">
      <h2 id="front-reviews-title">La mesa opina</h2>
      {(!edges.start || !edges.end) && <div className="front-arrows">
        <button className="icon-button" type="button" aria-label="Valoración anterior" aria-controls="front-rail"
          aria-disabled={edges.start} onClick={() => !edges.start && move(-1)}><Icon name="back"/></button>
        <button className="icon-button" type="button" aria-label="Siguiente valoración" aria-controls="front-rail"
          aria-disabled={edges.end} onClick={() => !edges.end && move(1)}><Icon name="arrow"/></button>
      </div>}
    </div>
    <div id="front-rail" className="front-rail" ref={railRef} onScroll={measure}>
      {reviews.map((review, i) => <a key={review.id} className="front-story"
        href={`#/platos/${review.plato_id}/opiniones/${review.id}/hilo`} data-review-id={review.id}
        aria-label={`Conversación ${i + 1} de ${reviews.length} sobre ${review.plato_nombre}, ${review.restaurante_nombre}, ${review.valoracion} de 100`}
        aria-describedby={review.comentario ? 'excerpt-' + review.id : undefined}
        onFocus={e => {
          if (e.currentTarget.matches(':focus-visible') && railRef.current) {
            railRef.current.scrollLeft = e.currentTarget.offsetLeft;
          }
        }}
        onClick={e => openDish(e, review.plato_id, i, review.id)}>
        <div className="front-photo">
          <FoodPhoto photo={review.foto_clave} name={review.plato_nombre} eager={i === 0}/>
        </div>
        <div className="front-copy">
          <h3>{review.plato_nombre}</h3>
          <p className="front-place">
            <span>{restaurantName(review.restaurante_nombre)}</span>
            <CatalogScore kind="review" value={review.valoracion}/>
          </p>
          {review.comentario && <blockquote id={'excerpt-' + review.id}>«{review.comentario}»</blockquote>}
        </div>
      </a>)}
    </div>
  </section>;
}
