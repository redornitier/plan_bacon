import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { photoUrl, type Opinion } from '../shared/domain';
import { entry, replaceReviewPhoto, subscribeRoute } from './catalogNavigation';
import { Icon } from './Icon';
import { reviewDate } from './ReviewText';

export function ReviewPhotoViewer({ dish, reviews }: { dish: string; reviews: Opinion[] }) {
  const reviewId = useSyncExternalStore(subscribeRoute, () => entry().photoReviewId);
  if (!reviewId) return null;
  const photos = reviews.filter(item => item.foto_clave);
  const index = photos.findIndex(item => item.id === reviewId);
  return index < 0 ? null : <PhotoDialog dish={dish} photos={photos} index={index}/>;
}

function FullPhoto({ src, alt }: { src: string; alt: string }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  if (status === 'failed') return <div className="viewer-failed">
    <p role="alert">No se pudo cargar la foto.</p>
    <button type="button" onClick={() => setStatus('loading')}>Reintentar</button>
  </div>;
  return <>
    {status === 'loading' && <span className="viewer-loading" role="status">Cargando foto…</span>}
    <img src={src} alt={alt} onLoad={() => setStatus('ready')} onError={() => setStatus('failed')}/>
  </>;
}

function PhotoDialog({ dish, photos, index }: { dish: string; photos: Opinion[]; index: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const review = photos[index];
  useLayoutEffect(() => {
    const viewer = dialog.current!;
    viewer.showModal();
    return () => viewer.close();
  }, []);

  function dismiss() {
    if (closing.current || entry().photoReviewId === undefined) return;
    closing.current = true;
    window.history.back();
  }

  function move(delta: number) {
    if (!closing.current && photos.length > 1) {
      replaceReviewPhoto(photos[(index + delta + photos.length) % photos.length].id);
    }
  }

  return <dialog ref={dialog} className="review-photo-viewer" aria-label="Foto ampliada"
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
    <div className="viewer-heading">
      <strong>{dish}</strong>
      <button type="button" aria-label="Cerrar foto" onClick={dismiss}>Cerrar <Icon name="close"/></button>
    </div>
    <div className="viewer-picture" onClick={event => { if (event.target === event.currentTarget) dismiss(); }}
      onTouchStart={event => {
        const touch = event.touches[0];
        start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { start.current = null; }}
      onTouchEnd={event => {
        const from = start.current;
        start.current = null;
        if (!from || (window.visualViewport?.scale ?? 1) > 1) return;
        const to = event.changedTouches[0];
        const dx = to.clientX - from.x;
        if (Math.abs(dx) > Math.max(50, Math.abs(to.clientY - from.y) * 2)) move(dx > 0 ? -1 : 1);
      }}>
      <FullPhoto key={review.id} src={photoUrl(review.foto_clave)} alt={`Ración de ${dish} de ${review.nombre_visible}`}/>
    </div>
    <div className="viewer-controls">
      {photos.length > 1 && <button type="button" aria-label="Foto anterior" aria-keyshortcuts="ArrowLeft" onClick={() => move(-1)}><Icon name="back"/></button>}
      <div aria-live="polite" aria-atomic="true">
        <strong>{review.nombre_visible} · {review.valoracion}/100</strong>
        <span>{reviewDate(review.creada_en)}</span>
        {photos.length > 1 && <span>{index + 1} de {photos.length}</span>}
      </div>
      {photos.length > 1 && <button type="button" aria-label="Foto siguiente" aria-keyshortcuts="ArrowRight" onClick={() => move(1)}><Icon name="arrow"/></button>}
    </div>
  </dialog>;
}
