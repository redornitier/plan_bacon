import { useState } from 'react';
import { sortOpinions, type Detail, type Dish } from '../shared/domain';
import { serviceDate } from '../shared/menu';
import { CatalogScore } from './CatalogScore';
import { restaurantName, useServiceDay } from './catalogDisplay';
import { ErrorBox } from './Feedback';
import { FoodPhoto } from './FoodPhoto';
import { useLoad } from './useLoad';

const day = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'Europe/Madrid' });

// Prefer a return visit by the same person. Never combine reviews across dishes.
export function tastingPair({ plato, opiniones }: Detail) {
  const valid = sortOpinions(opiniones.filter(o => o.plato_id === plato.id && o.comentario?.trim()), 'date');
  const latest = valid[0];
  if (!latest || plato.archivado || plato.restaurante_archivado) return [];
  const first = [...valid].reverse().find(o => o.perfil_id === latest.perfil_id && o.perfil_disponible !== false &&
    serviceDate(new Date(o.creada_en)) !== serviceDate(new Date(latest.creada_en)));
  const other = first ?? valid.find(o => o.perfil_id !== latest.perfil_id);
  return other ? [other, latest] : [];
}

function Pair({ id }: { id: string }) {
  const detail = useLoad<Detail>('/api/platos/' + encodeURIComponent(id));
  const [picked, setPicked] = useState<number>();
  if (detail.error) return <ErrorBox message={detail.error} retry={detail.retry}/>;
  if (!detail.data) return <p role="status">Buscando dos raciones…</p>;
  const pair = tastingPair(detail.data);
  if (!pair.length) return <p role="status">Falta otra persona u otro día con comentario. Prueba con otro plato.</p>;
  const [older, newer] = pair;
  const same = older.perfil_id === newer.perfil_id;
  const delta = newer.valoracion - older.valoracion;
  return <>
    <p>¿Con qué ración te quedas? Elige para descubrir las notas. Tu elección queda en esta pantalla.</p>
    <div className="lab-pair">{pair.map((o, index) => {
      const label = index ? 'B' : 'A';
      return <div key={o.id} className="lab-portion" data-picked={picked === o.id}>
        <div className="catalog-photo"><FoodPhoto photo={o.foto_clave} name={detail.data!.plato.nombre}/></div>
        <p>«{o.comentario}»</p>
        <button className="secondary" aria-pressed={picked === o.id} onClick={() => setPicked(o.id)}>
          {picked === o.id ? 'Elegiste ' : 'Ración '}{label}
        </button>
        {picked && <><div className="lab-actions"><CatalogScore value={o.valoracion} kind="review"/>
          <span>{o.nombre_visible}</span></div>
          <time className="lab-meta" dateTime={o.creada_en}>{day.format(new Date(o.creada_en))}</time>
          <a className="text-button" href={`#/platos/${id}/opiniones/${o.id}/hilo`}>Ver conversación {label}</a></>}
      </div>;
    })}</div>
    {picked && <p role="status">{same
      ? `La misma persona, dos días distintos. ${delta ? 'La nota ' + (delta > 0 ? 'subió ' : 'bajó ') + Math.abs(delta) + (Math.abs(delta) === 1 ? ' punto.' : ' puntos.') : 'Repitió nota.'}`
      : 'Dos personas, dos opiniones sobre el mismo plato.'}</p>}
  </>;
}

export function LabTasting() {
  const list = useLoad<{ platos: Dish[] }>('/api/catalogo');
  const [id, setId] = useState('');
  const today = useServiceDay();
  if (list.error) return <ErrorBox message={list.error} retry={list.retry}/>;
  if (!list.data) return <p role="status">Buscando platos…</p>;
  const dishes = list.data.platos.filter(d => d.total >= 2 && !d.archivado && !d.restaurante_archivado);
  const premieres = list.data.platos.filter(d => d.menu_fecha === today && !d.total && !d.archivado && !d.restaurante_archivado);
  return <section className="lab-tasting">
    <h3>Dos raciones a ciegas</h3>
    {dishes.length ? <label>Plato y restaurante
      <select value={id} onChange={event => setId(event.target.value)}>
        <option value="">Elige un plato con varias visitas</option>
        {dishes.map(d => <option key={d.id} value={d.id}>{d.nombre} · {restaurantName(d.restaurante_nombre)}</option>)}
      </select>
    </label> : <p>Aún no hay platos con dos valoraciones.</p>}
    {id && <Pair key={id} id={id}/>}
    <h3>Estrenos del menú</h3>
    {premieres.length ? <><p>Hoy están en el menú y nadie ha enseñado su ración todavía.</p>
      {premieres.map(d => <a className="text-button" href={'#/platos/' + d.id} key={d.id}>
        {d.nombre} · {restaurantName(d.restaurante_nombre)}</a>)}</> :
      <p>Hoy no hay platos de menú pendientes de su primera valoración.</p>}
  </section>;
}
