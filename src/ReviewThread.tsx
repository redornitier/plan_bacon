import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { charLength } from '../shared/domain';
import { MAX_REPLY_LENGTH } from '../shared/reviewThread';
import type { ReviewInteraction, ReviewThreadData, ReviewVote, ReviewVotes, SavedReply, SavedReviewVote } from '../shared/reviewThread';
import type { TituloPringue } from '../shared/pringue';
import { api } from './api';
import { useLoad } from './useLoad';
import { Icon } from './Icon';
import { ReviewText, ReviewTime } from './ReviewText';

const emptyInteraction: ReviewInteraction = { positivos: 0, negativos: 0, mi_voto: 0, total_respuestas: 0 };

interface ThreadProps {
  dishId: string;
  reviewId: number;
  profileId?: string;
  interaction?: ReviewInteraction;
  archived: boolean;
  initiallyOpen: boolean;
  targetReply?: number;
  onAuthorLevel: (level: TituloPringue) => void;
  onLogin: () => void;
  metadata: ReactNode;
  onOpen: () => void;
}

export function ReviewThread({ dishId, reviewId, profileId, interaction = emptyInteraction, archived, initiallyOpen, targetReply, onAuthorLevel, onLogin, metadata, onOpen }: ThreadProps) {
  const endpoint = `/api/platos/${encodeURIComponent(dishId)}/opiniones/${reviewId}`;
  const threadId = `hilo-${reviewId}`;
  const [open, setOpen] = useState(initiallyOpen);
  const [votes, setVotes] = useState<ReviewVotes>(interaction);
  const [replyCount, setReplyCount] = useState(interaction.total_respuestas);
  const [savingVote, setSavingVote] = useState(false);
  const [voteError, setVoteError] = useState('');
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState('');
  const [posted, setPosted] = useState(false);
  const submission = useRef<{ id: string; text: string } | null>(null);
  const thread = useLoad<ReviewThreadData>(open ? endpoint + '/respuestas' : null);
  const focusedReply = useRef<number | null>(null);
  useEffect(() => {
    if (thread.data) setReplyCount(thread.data.total_respuestas);
  }, [thread.data]);
  useEffect(() => {
    if (!targetReply || !thread.data || focusedReply.current === targetReply) return;
    const reply = document.getElementById(`respuesta-${targetReply}`);
    if (reply) {
      reply.focus({ preventScroll: true });
      reply.scrollIntoView?.({ block: 'center' });
      focusedReply.current = targetReply;
    }
  }, [targetReply, thread.data]);

  async function vote(direction: 1 | -1) {
    if (archived || savingVote) return;
    if (!profileId) { onLogin(); return; }
    const next: ReviewVote = votes.mi_voto === direction ? 0 : direction;
    setSavingVote(true);
    setVoteError('');
    try {
      const saved = await api<SavedReviewVote>(endpoint + '/voto', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perfil_id: profileId, voto: next }),
      });
      setVotes(saved);
      if (saved.nivel_autor) onAuthorLevel(saved.nivel_autor);
    } catch (error) {
      setVoteError(error instanceof Error ? error.message : 'No se pudo guardar tu voto. Vuelve a intentarlo.');
    } finally { setSavingVote(false); }
  }

  const length = charLength(draft.trim());
  const excess = length - MAX_REPLY_LENGTH;
  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!profileId || archived || posting || !length || length > MAX_REPLY_LENGTH || !thread.data) return;
    const text = draft.trim();
    setPosting(true);
    setPostError('');
    setPosted(false);
    try {
      if (submission.current?.text !== text) submission.current = { id: crypto.randomUUID(), text };
      const saved = await api<SavedReply>(endpoint + '/respuestas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perfil_id: profileId, texto: text, solicitud_id: submission.current.id }),
      });
      const known = thread.data.respuestas.some(item => item.id === saved.respuesta.id);
      if (saved.total_respuestas !== thread.data.respuestas.length + Number(!known)) {
        thread.retry();
      } else {
        thread.updateData(data => ({
          respuestas: known ? data.respuestas : [...data.respuestas, saved.respuesta],
          total_respuestas: saved.total_respuestas,
        }));
      }
      setReplyCount(saved.total_respuestas);
      setDraft('');
      submission.current = null;
      setPosted(true);
    } catch (error) {
      setPostError(error instanceof Error ? error.message : 'No se pudo publicar tu respuesta. Vuelve a intentarlo.');
    } finally { setPosting(false); }
  }

  function voteButton(direction: 1 | -1) {
    const up = direction === 1;
    const count = up ? votes.positivos : votes.negativos;
    const label = up ? 'Voto a favor' : 'Voto en contra';
    return <button type="button" className="thread-vote" aria-label={`${label}, ${count}`}
      title={label} aria-pressed={votes.mi_voto === direction} disabled={archived || savingVote}
      onClick={() => vote(direction)}><Icon name={up ? 'thumbUp' : 'thumbDown'} size={18}/>{count}</button>;
  }

  const action = open ? 'Cerrar conversación' : replyCount ? `Ver ${replyCount} ${replyCount === 1 ? 'respuesta' : 'respuestas'}` : archived ? 'Ver conversación' : 'Responder';
  return <div className="review-thread">
    <div className="thread-actions">
      {metadata}
      <div className="thread-votes" role="group" aria-label="Votos a la valoración original">{voteButton(1)}{voteButton(-1)}</div>
      <button type="button" className="thread-toggle" aria-expanded={open} aria-controls={threadId} disabled={posting}
        aria-label={action} title={action}
        onClick={() => { if (!open) { thread.retry(); onOpen(); } setOpen(value => !value); }}>
        <Icon name={open ? 'close' : 'message'} size={18}/><span>{open ? 'Cerrar' : action}</span>
      </button>
    </div>
    {voteError && <p className="field-error" role="alert">{voteError}</p>}
    <div id={threadId} hidden={!open}>{open && <div className="thread-discussion">
      <h3>Conversación</h3>
      {thread.loading ? <p className="thread-note" role="status">Cargando respuestas…</p>
        : thread.error ? <div className="field-error" role="alert">{thread.error} <button type="button" className="text-button" onClick={thread.retry}>Reintentar</button></div>
        : thread.data && (thread.data.respuestas.length > 0
          ? <ol className="thread-replies">{thread.data.respuestas.map(item => <li key={item.id} id={`respuesta-${item.id}`}
              className={item.id === targetReply ? 'thread-reply-target' : undefined} tabIndex={item.id === targetReply ? -1 : undefined}>
              {item.id === targetReply && <span className="thread-target-label">Respuesta de la notificación</span>}
              <div className="reply-author"><strong>{item.nombre_visible}</strong><ReviewTime label="Publicada" value={item.creada_en}/></div>
              <ReviewText text={item.texto} highlighted={item.id === targetReply}/>
            </li>)}</ol>
          : <p className="thread-note">Todavía no hay respuestas.</p>)}
      {targetReply && thread.data && !thread.data.respuestas.some(item => item.id === targetReply) &&
        <p className="thread-note" role="status">La respuesta de esta notificación ya no está disponible.</p>}
      {!archived && (profileId ? <form onSubmit={reply}>
        <label htmlFor={threadId + '-texto'}>Tu respuesta</label>
        <textarea id={threadId + '-texto'} rows={2} value={draft} disabled={posting}
          aria-describedby={threadId + '-limite'} aria-invalid={excess > 0}
          onChange={event => { setDraft(event.target.value); setPostError(''); setPosted(false); }}/>
        <div className="thread-submit">
          <small id={threadId + '-limite'}>
            {length} / {MAX_REPLY_LENGTH} caracteres
            {excess > 0 && <span className="field-error" role="alert">Acorta tu respuesta en {excess} {excess === 1 ? 'carácter' : 'caracteres'}.</span>}
          </small>
          <button type="submit" className="primary" disabled={posting || !length || length > MAX_REPLY_LENGTH || !thread.data}>
            {posting ? 'Publicando…' : 'Publicar respuesta'}
          </button></div>
        {postError && <p className="field-error" role="alert">{postError}</p>}
        {posted && <p className="thread-note" role="status">Respuesta publicada.</p>}
      </form> : <button type="button" className="text-button" onClick={onLogin}>Entrar para responder</button>)}
    </div>}</div>
  </div>;
}
