import { useLayoutEffect, useRef, useState } from 'react';
import type { Opinion } from '../shared/domain';
import { api, ApiError } from './api';
import { reviewDate } from './ReviewText';
import { usePringueActivo } from './PringueActivo';

export function ReviewDeletion({ review, dish, onCancel, onRefresh }: {
  review: Opinion; dish: string; onCancel: () => void; onRefresh: (deleted: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const conflict = error instanceof ApiError && error.status === 409;
  const pringue = usePringueActivo();
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // At large text sizes, focusing Cancel would scroll the review out of sight.
    if (element.scrollHeight > element.clientHeight) {
      title.current?.focus({ preventScroll: true });
      element.scrollTop = 0;
    }
    return () => element.close();
  }, []);

  async function remove() {
    if (busy || conflict) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/opiniones/${review.id}/eliminar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plato_id: review.plato_id, autor_id: review.perfil_id, actualizada_en: review.actualizada_en }),
      });
      onRefresh(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo borrar la valoración.'));
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="delete-review-dialog" aria-labelledby="delete-title" aria-describedby="delete-warning"
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="delete-title" ref={title} tabIndex={-1}>¿Borrar esta valoración?</h2>
    <div className="delete-review-preview">
      <strong>{dish} · {review.valoracion}/100</strong>
      <p>{review.nombre_visible} · {reviewDate(review.creada_en)}</p>
      {review.comentario && <p className="clipped">«{review.comentario}»</p>}
    </div>
    <p id="delete-warning">La foto se retirará de la ficha y se borrarán las respuestas y los votos.
      {pringue && ' Se recalculará el Pringue.'} Esta acción no se puede deshacer.</p>
    {error && <p className="field-error" role="alert">{error.message}</p>}
    <div className="admin-action-buttons">
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
      {conflict ? <button type="button" className="primary" onClick={() => onRefresh(false)}>Actualizar ficha</button> :
        <button type="button" className="primary" disabled={busy} onClick={remove}>
          {busy ? 'Borrando…' : 'Sí, borrar'}
        </button>}
    </div>
  </dialog>;
}
