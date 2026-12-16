import { PageHeading } from './PageHeading';
import { Icon } from './Icon';
import { useState, type FormEvent } from 'react';
import type { Incidencia } from '../shared/pringue';
import { api } from './api';
import { useLoad } from './useLoad';

const post = (body: object) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fallo = (e: unknown) => e instanceof Error ? e.message : 'No se pudo guardar la revisión.';

function Decision({ id }: { id: number }) {
  const path = '/api/admin/opiniones/'+id+'/pringue';
  const estado = useLoad<{ invalida: number; motivo: string | null; version: number }>(path);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirmar(event: FormEvent) {
    event.preventDefault();
    if (!motivo.trim() || busy || !estado.data) return;
    setBusy(true); setError('');
    try { await api('/api/admin/opiniones/'+id+'/invalidar',post({ motivo, version:estado.data.version })); estado.retry(); }
    catch (e) { setError(fallo(e)); estado.retry(); }
    finally { setBusy(false); }
  }
  if (estado.error) return <p role="alert">{estado.error} <button className="text-button" onClick={estado.retry}>Reintentar</button></p>;
  if (!estado.data) return <p role="status">Consultando la valoración…</p>;
  if (estado.data.invalida) return <p role="status">Valoración no válida. {estado.data.motivo} <a className="text-button" href="#/administracion/incidencias">Revisar incidencia</a></p>;
  return <form onSubmit={confirmar}>
    <label htmlFor={'motivo-'+id}>Motivo que verá el autor</label>
    <input id={'motivo-'+id} value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={250} required/>
    <p className="hint">El resultado de esta valoración pasará a −1 de pringue.</p>
    <button className="secondary" disabled={busy || !motivo.trim()}>{busy ? 'Guardando…' : 'Confirmar como no válida'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function RevisarOpinion({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  return <details className="pringue-moderation" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Revisar pringue de esta valoración</summary>{open && <Decision id={id}/>}
  </details>;
}

export function IncidenciasPringue() {
  const path = '/api/admin/pringue/incidencias';
  const lista = useLoad<{ incidencias: (Incidencia & { nombre_visible: string; plato_id: string | null; opinion_id: number | null })[] }>(path);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function resolver(incidencia: Incidencia, decision: 'mantener' | 'rectificar') {
    setBusy(true); setFeedback('');
    try {
      await api(path+'/'+incidencia.id,post({ decision, version: incidencia.version }));
      setFeedback(decision === 'rectificar' ? 'Incidencia rectificada. El pringue está actualizado.' : 'Descuento confirmado.');
    } catch (e) { setFeedback(fallo(e)); }
    finally { setBusy(false); lista.retry(); }
  }
  return <section className="narrow pringue-admin"><a className="back-link" href="#/administracion"><Icon name="back"/>Administrar la mesa</a>
    <PageHeading>Incidencias de pringue</PageHeading>
    {feedback && <p role="status">{feedback}</p>}
    {lista.error ? <p role="alert">{lista.error} <button className="text-button" onClick={lista.retry}>Reintentar</button></p> :
      !lista.data ? <p role="status">Consultando incidencias…</p> :
      !lista.data.incidencias.length ? <p className="intro" role="status">No hay descuentos que revisar.</p> :
      <ul className="pringue-admin-list">{lista.data.incidencias.map(i => <li key={i.id}><strong>{i.nombre_visible} · {i.detalle}</strong>
        <p>{i.motivo}</p>
        {i.plato_id && i.opinion_id && <a className="text-button" href={`#/platos/${i.plato_id}/opiniones/${i.opinion_id}?desde=pringue`}>Ver la valoración y la foto</a>}
        <small>{i.revision === 'solicitada' ? 'Rectificación solicitada' : i.revision === 'confirmada' ? 'Revisión confirmada' : 'Descuento aplicado'}</small>
        <div><button className="secondary" disabled={busy} onClick={() => resolver(i,'rectificar')}>Rectificar descuento</button>
        {i.revision === 'solicitada' && <button className="text-button" disabled={busy} onClick={() => resolver(i,'mantener')}>Mantener descuento</button>}</div>
      </li>)}</ul>}
  </section>;
}
