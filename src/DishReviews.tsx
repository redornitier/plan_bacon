import { useState, type ReactNode } from 'react';
import { photoUrl, sortOpinions, type Dish, type Opinion, type Profile } from '../shared/domain';
import type { TituloPringue } from '../shared/pringue';
import { Avatar } from './Avatar';
import { go, openReviewPhoto } from './catalogNavigation';
import { Icon } from './Icon';
import { usePringueActivo } from './PringueActivo';
import { PringueAvatar } from './PringueAvatar';
import { RevisarOpinion } from './PringueModeracion';
import { ReviewDeletion } from './ReviewDeletion';
import { ReviewPhotoViewer } from './ReviewPhotoViewer';
import { consensus, groupReviews } from './reviewStats';
import { reviewDate, ReviewText, ReviewTime } from './ReviewText';
import { ReviewThread } from './ReviewThread';
import { FirmaTitulo } from './Titulos';

const views = [
  { id: 'separate', label: 'Fotos y lista', icon: 'gallery' },
  { id: 'cards', label: 'Tarjetas', icon: 'cards' },
  { id: 'analysis', label: 'Radiografía del plato', icon: 'chart' },
] as const;
type View = typeof views[number]['id'];
const memory = new Map<string, View>();

function readView(key: string): View {
  const local = memory.get(key);
  if (local) return local;
  try {
    const stored = window.localStorage.getItem(key);
    return views.find(view => view.id === stored)?.id ?? 'separate';
  } catch { return 'separate'; }
}

function Photo({ review, dish, gallery = false, lead = false }: { review: Opinion; dish: string; gallery?: boolean; lead?: boolean }) {
  const [useThumbnail, setUseThumbnail] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!review.foto_clave) return null;
  return <a className="review-photo" href={photoUrl(review.foto_clave)} aria-haspopup="dialog"
    aria-label={`Ampliar la foto de ${review.nombre_visible}, ${reviewDate(review.creada_en)}`}
    onClick={event => openReviewPhoto(event, review.id)}>
    {failed ? <span className="photo-fallback"><Icon name="image"/>Ver foto</span> :
      <picture>
        {lead && !useThumbnail && <source media="(min-width: 900px)" srcSet={photoUrl(review.foto_clave)}/>}
        <img src={photoUrl(review.foto_clave, true)} alt={`Ración de ${dish} de ${review.nombre_visible}`}
          width={400} height={400} loading="lazy" decoding="async" onError={event => {
            if (lead && !useThumbnail && event.currentTarget.currentSrc.endsWith('/full.jpg')) setUseThumbnail(true);
            else setFailed(true);
          }}/>
      </picture>}
    {gallery && <span className="photo-author"><span>{review.nombre_visible}</span><b>{review.valoracion}</b></span>}
  </a>;
}

const percent = new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 1 });
function Analysis({ groups, reviews }: { groups: ReturnType<typeof groupReviews>; reviews: Opinion[] }) {
  const result = consensus(reviews);
  return <div className="dish-analysis">
    <div className="analysis-verdict">
      <h2>Radiografía del plato</h2>
      <details>
        <summary>
          <span>
            <span className="analysis-size">{result.early && 'Primeras impresiones · '}{result.people} {result.people === 1 ? 'persona' : 'personas'}</span>
            <strong>{result.label ?? 'Aún faltan opiniones para valorar el consenso'}</strong>
          </span>
          <Icon name="info" size={18}/><span className="sr-only">Cómo se calcula el consenso</span>
        </summary>
        <p>La media del plato y las barras cuentan todas las visitas. Para el consenso usamos la media de cada persona.
          Hacen falta tres personas. Hasta que opinen cinco, son primeras impresiones.</p>
        <p>Si las notas están cerca, hay consenso. Es positivo desde 70, negativo por debajo de 50 e intermedio en el resto.
          Si se concentran en extremos opuestos, el plato polariza. En los demás casos hay opiniones mixtas.</p>
      </details>
    </div>
    <ul className="score-bars" aria-label="Distribución de las puntuaciones">
      {groups.map(group => {
        const part = group.reviews.length / reviews.length;
        return <li key={group.min}>
          <span>{group.range}</span>
          <span className="bar-track" aria-hidden="true"><span style={{ width: part * 100 + '%' }}/></span>
          <b>{group.reviews.length}<span className="sr-only"> {group.reviews.length === 1 ? 'valoración' : 'valoraciones'}</span></b>
          <span>{percent.format(part)}</span>
        </li>;
      })}
    </ul>
  </div>;
}

function Signature({ review, dishId, own }: { review: Opinion; dishId: string; own: boolean }) {
  const name = <strong>{review.nombre_visible}{own && <span className="you">Tú</span>}</strong>;
  return <div className="opinion-author">
    {review.perfil_disponible === false ? <><Avatar person={review}/>{name}</> :
      <a className="review-author-link" href={`#/perfiles/${encodeURIComponent(review.perfil_id)}?plato=${encodeURIComponent(dishId)}`}
        aria-label={`Ver perfil de ${review.nombre_visible}`}>
        <PringueAvatar nivel={review.nivel_pringue?.numero}><Avatar person={review}/></PringueAvatar>
        {name}
      </a>}
    {review.firma ? <a className="review-title" href={`#/titulos?titulo=${encodeURIComponent(review.firma.clave)}&plato=${encodeURIComponent(dishId)}`}>
      {review.firma.titulo}<span className="sr-only"> · Ver guía de títulos</span>
    </a> : review.firma === undefined && <FirmaTitulo nivel={review.nivel_pringue}/>}
  </div>;
}

interface ReviewProps {
  dish: Dish;
  profile: (Profile & { administrador?: boolean }) | null;
  archived: boolean;
  targetOpinion?: number;
  targetReply?: number;
  fromThread?: boolean;
  onEdit: (id: number) => void;
  onRemove: (review: Opinion) => void;
  draftFor: (id: number) => ReactNode;
  onAuthorLevel: (author: string, level: TituloPringue) => void;
}

function Review({ review, view, hidden, dish, profile, archived, targetOpinion, targetReply, fromThread,
  onEdit, onRemove, draftFor, onAuthorLevel }: ReviewProps & { review: Opinion; view: View; hidden: boolean }) {
  const pringue = usePringueActivo();
  const target = targetOpinion === review.id;
  const replyId = target ? targetReply : undefined;
  const own = profile?.id === review.perfil_id;
  const editable = own && !archived;
  const [expanded, setExpanded] = useState(target);
  const tile = view === 'analysis' && !expanded;
  const contentId = 'review-body-' + review.id;
  const score = <span className="rating-number">{review.valoracion}<small>/100</small></span>;
  const photo = <Photo review={review} dish={dish.nombre}/>;
  return <article id={`opinion-${review.id}`} tabIndex={target ? -1 : undefined} hidden={hidden}
    className={`opinion${target ? ' notification-target' : ''}${tile ? ' review-tile' : ''}`}>
    {tile && photo}
    {view === 'analysis' && <button className="tile-toggle" type="button" aria-expanded={expanded} aria-controls={contentId}
      aria-label={`${tile ? 'Leer' : 'Cerrar'} valoración de ${review.nombre_visible}, ${review.valoracion} puntos, ${reviewDate(review.creada_en)}`}
      onClick={() => setExpanded(!expanded)}>
      {tile ? <><span>{review.nombre_visible}</span>{score}</> : 'Cerrar valoración'}<Icon name="down" size={16}/>
    </button>}
    <div className="opinion-body" id={contentId} hidden={tile}>
      <div className="opinion-top">
        <Signature review={review} dishId={dish.id} own={own}/>
        {score}
        {(editable || profile?.administrador) && <div className="review-actions">
          {editable && <button className="edit-review" type="button" onClick={() => onEdit(review.id)}
            title="Editar mi valoración" aria-label={`Editar mi valoración de ${review.valoracion} puntos, ${reviewDate(review.creada_en)}`}>
            <Icon name="pencil" size={18}/>
          </button>}
          {profile?.administrador && <button className="delete-review" type="button" onClick={() => onRemove(review)}
            title="Borrar valoración" aria-haspopup="dialog"
            aria-label={`Borrar valoración de ${review.nombre_visible}, ${review.valoracion} puntos, ${reviewDate(review.creada_en)}`}>
            <Icon name="trash" size={18}/>
          </button>}
        </div>}
      </div>
      <div className="review-content">
        {view !== 'separate' && !tile && photo}
        {review.comentario && <ReviewText text={review.comentario} highlighted={target}/>}
      </div>
      {editable && draftFor(review.id)}
      {pringue && profile?.administrador && review.perfil_disponible !== false && <RevisarOpinion id={review.id}/>}
      <ReviewThread dishId={dish.id} reviewId={review.id} profileId={profile?.id} interaction={review.interaccion}
        metadata={<span className="date"><ReviewTime value={review.creada_en} label="Publicada"/>
          {review.actualizada_en !== review.creada_en && <span>Editada <ReviewTime value={review.actualizada_en} label="Última edición"/></span>}
        </span>}
        archived={archived} initiallyOpen={!!fromThread && target} targetReply={replyId}
        onOpen={() => setExpanded(true)} onAuthorLevel={level => onAuthorLevel(review.perfil_id, level)}
        onLogin={() => go(`/platos/${dish.id}/opiniones/${review.id}/hilo${replyId ? '/respuestas/' + replyId : ''}/entrar`)}/>
    </div>
  </article>;
}

export function DishReviews({ reviews, onRefresh, ...props }: Omit<ReviewProps, 'onRemove'> & {
  reviews: Opinion[]; onRefresh: (deleted: boolean) => void;
}) {
  const [removing, setRemoving] = useState<Opinion | null>(null);
  const storageKey = 'plan-bacon:detail-view:1:' + (props.profile ? 'profile:' + props.profile.id : 'guest');
  // A direct link always opens its conversation without overwriting the user's choice.
  const [view, setView] = useState<View>(() => props.targetOpinion ? 'cards' : readView(storageKey));
  const [sort, setSort] = useState('date');
  const [closed, setClosed] = useState<number[]>([]);
  function select(next: View) {
    setView(next);
    try {
      window.localStorage.setItem(storageKey, next);
      memory.delete(storageKey);
    } catch { memory.set(storageKey, next); }
  }
  const sorted = sortOpinions(reviews, sort);
  const photos = view === 'separate' ? sorted.filter(review => review.foto_clave) : [];
  const groups = view === 'analysis' ? groupReviews(sorted) : null;
  // Keep a single list of keyed siblings. Moving a review never remounts its thread or draft.
  const row = (review: Opinion, hidden: boolean) =>
    <Review key={review.id} {...props} review={review} view={view} hidden={hidden} onRemove={setRemoving}/>;
  const rows = groups ? groups.flatMap(group => {
    const expanded = !closed.includes(group.min);
    const count = group.reviews.length;
    const label = <><span>{group.name}</span><small>{group.range}</small><b>{count}</b></>;
    return [
      <h3 className="band-heading" key={'band-' + group.min}>
        {count ? <button type="button" aria-expanded={expanded}
          aria-controls={group.reviews.map(item => 'opinion-' + item.id).join(' ')}
          onClick={() => setClosed(expanded ? [...closed, group.min] : closed.filter(id => id !== group.min))}>
          {label}<Icon name="down" size={18}/>
        </button> : <span>{label}</span>}
      </h3>,
      ...group.reviews.map(review => row(review, !expanded)),
    ];
  }) : sorted.map(review => row(review, false));

  return <>
    <div className="detail-tools">
      <div className="detail-view tabs" role="group" aria-label="Vista del contenido">
        {views.map(item => <button key={item.id} type="button" aria-pressed={view === item.id}
          aria-label={item.label} title={item.label} onClick={() => select(item.id)}>
          <Icon name={item.icon} size={18}/><span>
            {item.id === 'separate' ? <><span className="view-extra">Fotos y </span>lista</> :
              item.id === 'analysis' ? <>Radiografía<span className="view-extra"> del plato</span></> : item.label}
          </span>
        </button>)}
      </div>
      <div className="opinion-sort"><label className="sr-only" htmlFor="opinion-sort">Ordenar valoraciones</label>
        <select id="opinion-sort" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="date">Recientes</option><option value="rating">Mejor nota</option>
        </select>
      </div>
    </div>
    <div className={`detail-content${photos.length ? ' detail-content-separated' : ''}`}>
      {photos.length > 0 && <section className="dish-gallery" aria-labelledby="dish-photos-title">
        <h2 id="dish-photos-title">Fotos <span>{photos.length}</span></h2>
        <div className="dish-photos">{photos.map((review, index) => <Photo key={review.id} review={review} dish={props.dish.nombre} gallery lead={index === 0}/>)}</div>
      </section>}
      <section className="dish-reviews" aria-labelledby="dish-reviews-title">
        <h2 className={groups ? 'sr-only' : undefined} id="dish-reviews-title">Valoraciones</h2>
        {groups && <Analysis groups={groups} reviews={reviews}/>}
        <div className={`opinions opinions-${view}`}>{rows}</div>
      </section>
    </div>
    <ReviewPhotoViewer dish={props.dish.nombre} reviews={groups ? groups.flatMap(group => group.reviews) : sorted}/>
    {props.profile?.administrador && removing && <ReviewDeletion review={removing} dish={props.dish.nombre}
      onCancel={() => setRemoving(null)} onRefresh={deleted => { setRemoving(null); onRefresh(deleted); }}/>}
  </>;
}
