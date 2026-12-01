import { useEffect, useState } from 'react';
import type { Profile, ProfileLikes, PublicProfile } from '../shared/domain';
import { api } from './api';
import { Avatar } from './Avatar';

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';

function Heart({ filled }: { filled: boolean }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"
    fill={filled ? 'currentColor' : 'none'} strokeLinejoin="round">
    <path d="M20.7 4.7a5.1 5.1 0 0 0-7.2 0L12 6.2l-1.5-1.5a5.1 5.1 0 0 0-7.2 7.2L12 20.6l8.7-8.7a5.1 5.1 0 0 0 0-7.2z"/>
  </svg>;
}

export function PublicProfilePage({ id, viewer, dishOrigin, onLogin }: {
  id: string; viewer: Profile | null; dishOrigin: string | null; onLogin: () => void;
}) {
  const [data, setData] = useState<PublicProfile | null>(null);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const endpoint = `/api/perfiles/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    api<PublicProfile>(endpoint, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorMessage(error)); });
    return () => controller.abort();
  }, [endpoint, revision]);

  async function toggleLike() {
    if (!data || !viewer || saving || viewer.id === id) return;
    setSaving(true);
    setSaveError('');
    try {
      const { me_gusta } = await api<{ me_gusta: boolean }>(endpoint + '/me-gusta', {
        method: data.me_gusta ? 'DELETE' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perfil_id: viewer.id }),
      });
      setData(previous => previous && { ...previous, me_gusta });
    } catch (error) { setSaveError(errorMessage(error)); }
    finally { setSaving(false); }
  }

  return <section className="narrow social-profile">
    <a className="back-link" href={dishOrigin ? `#/platos/${encodeURIComponent(dishOrigin)}` : '#/'}>
      ← {dishOrigin ? 'Volver al plato' : 'Volver a los platos'}
    </a>
    {loadError ? <div className="error" role="alert"><p>{loadError}</p>
      <button className="text-button" onClick={() => { setLoadError(''); setRevision(value => value + 1); }}>Volver a intentar</button></div>
      : !data ? <p className="loading" role="status">Cargando el perfil…</p>
      : <div className="social-profile-details">
        <Avatar describePhoto person={{ ...data.perfil, avatar_url: data.perfil.foto_url ?? data.perfil.avatar_url }}/>
        <h1>{data.perfil.nombre_visible}</h1>
        {viewer?.id === id ? <a className="secondary" href="#/mi-perfil">Ir a mi perfil privado</a> : <>
          {viewer ? <button type="button" className="social-like" aria-pressed={data.me_gusta} disabled={saving} onClick={toggleLike}>
            <Heart filled={data.me_gusta}/>Me gusta
          </button> : <button type="button" className="social-like" onClick={onLogin}><Heart filled={false}/>Entrar para dar me gusta</button>}
          <p className="social-like-hint">Solo {data.perfil.nombre_visible} puede ver quién ha dado «Me gusta».</p>
          {saveError && <p className="field-error" role="alert">{saveError}</p>}
        </>}
      </div>}
  </section>;
}

function LikersList({ ownerId }: { ownerId: string }) {
  const [people, setPeople] = useState<ProfileLikes['personas'] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<ProfileLikes>('/api/mi-perfil/me-gusta', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      if (data.perfil_id !== ownerId) {
        window.dispatchEvent(new window.Event('plan-bacon-session'));
        return;
      }
      setPeople(data.personas);
    }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [ownerId, revision]);
  if (error) return <div role="alert"><p className="field-error">{error}</p>
    <button className="text-button" onClick={() => { setError(''); setRevision(n => n + 1); }}>Volver a intentar</button></div>;
  if (!people) return <p role="status">Cargando…</p>;
  if (!people.length) return <p>Todavía no has recibido ningún «Me gusta».</p>;
  return <ul className="profile-likers">{people.map(person => <li key={person.id}>{person.nombre_visible}</li>)}</ul>;
}

export function ReceivedLikes({ ownerId }: { ownerId: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const hide = () => { if (document.hidden) setOpen(false); };
    const pageHide = () => setOpen(false);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', pageHide);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', pageHide); };
  }, []);
  return <section className="received-likes" aria-labelledby="received-likes-title">
    <h2 id="received-likes-title">Me gusta recibidos</h2>
    <p className="social-like-hint">Solo tú puedes ver esta lista.</p>
    <button type="button" className="text-button" aria-expanded={open} aria-controls="received-likes-list"
      onClick={() => setOpen(value => !value)}>{open ? 'Ocultar lista' : 'Ver quién ha dado me gusta'}</button>
    <div id="received-likes-list">{open && <LikersList ownerId={ownerId}/>}</div>
  </section>;
}
