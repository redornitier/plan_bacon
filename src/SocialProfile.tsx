import { PageHeading } from './PageHeading';
import { useEffect, useState } from 'react';
import type { Profile, ProfileLikes, PublicProfile } from '../shared/domain';
import { api } from './api';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { PringueAvatar } from './PringueAvatar';
import { ColeccionPublica, FirmaTitulo } from './Titulos';

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';

function Portrait({ data }: { data: PublicProfile }) {
  const [large, setLarge] = useState(false);
  const url = data.perfil.foto_url ?? data.perfil.avatar_url;
  const avatar = <PringueAvatar nivel={data.nivel_pringue?.numero}>
    <Avatar describePhoto person={{ ...data.perfil, avatar_url: url }}/>
  </PringueAvatar>;
  return url ? <button className="public-portrait" aria-expanded={large} onClick={() => setLarge(!large)}
    aria-label={(large ? 'Reducir' : 'Ampliar') + ' foto de perfil de ' + data.perfil.nombre_visible}>
    {avatar}<Icon name={large ? 'minus' : 'plus'} size={18}/>
  </button> : <div className="public-portrait">{avatar}</div>;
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
      <Icon name="back"/>{dishOrigin ? 'Volver al plato' : 'Volver a los platos'}
    </a>
    {!data && <PageHeading className="sr-only">Perfil público</PageHeading>}
    {loadError ? <div className="error" role="alert"><p>{loadError}</p>
      <button className="text-button" onClick={() => { setLoadError(''); setRevision(value => value + 1); }}>Reintentar</button></div>
      : !data ? <p className="loading" role="status">Cargando el perfil…</p>
      : <div className="social-profile-details">
        <div className="public-identity">
          <Portrait data={data}/>
          <div>
            <PageHeading>{data.perfil.nombre_visible}</PageHeading>
            <FirmaTitulo titulo={data.firma} nivel={data.nivel_pringue}/>
          </div>
        </div>
        {viewer?.id === id ? <a className="secondary" href="#/mi-perfil">Ir a mi perfil privado</a> : <>
          {viewer ? <button type="button" className="social-like" aria-pressed={data.me_gusta} disabled={saving} onClick={toggleLike}>
            <Icon name="heart"/>Me gusta
          </button> : <button type="button" className="social-like" onClick={onLogin}><Icon name="heart"/>Entrar para dar me gusta</button>}
          <p className="social-like-hint">Solo {data.perfil.nombre_visible} puede ver quién ha dado «Me gusta».</p>
          {saveError && <p className="field-error" role="alert">{saveError}</p>}
        </>}
        {data.titulos && <ColeccionPublica ganados={data.titulos} firma={data.firma}/>}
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
    <button className="text-button" onClick={() => { setError(''); setRevision(n => n + 1); }}>Reintentar</button></div>;
  if (!people) return <p role="status">Cargando…</p>;
  if (!people.length) return <p>Todavía no has recibido ningún «Me gusta».</p>;
  return <ul className="profile-likers">{people.map(person => <li key={person.id}>{person.nombre_visible}</li>)}</ul>;
}

export function ReceivedLikes({ ownerId, initiallyOpen = false }: { ownerId: string; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  useEffect(() => {
    if (initiallyOpen) {
      const title = document.getElementById('received-likes-title');
      title?.focus({ preventScroll: true });
      title?.scrollIntoView?.({ block: 'center' });
    }
  }, [initiallyOpen]);
  useEffect(() => {
    const hide = () => { if (document.hidden) setOpen(false); };
    const pageHide = () => setOpen(false);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', pageHide);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', pageHide); };
  }, []);
  return <section className="received-likes" aria-labelledby="received-likes-title">
    <h2 id="received-likes-title" tabIndex={-1}><Icon name="heart"/>Me gusta recibidos</h2>
    <p className="social-like-hint">Solo tú puedes ver esta lista.</p>
    <button type="button" className="text-button" aria-expanded={open} aria-controls="received-likes-list"
      onClick={() => setOpen(value => !value)}>{open ? 'Ocultar lista' : 'Ver quién ha dado me gusta'}</button>
    <div id="received-likes-list">{open && <LikersList ownerId={ownerId}/>}</div>
  </section>;
}
