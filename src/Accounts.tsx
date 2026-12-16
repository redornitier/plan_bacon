import { PageHeading } from './PageHeading';
import { AdminHeading, AdminResults } from './AdminCatalog';
import { usePringueActivo } from './PringueActivo';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Member, Profile, PublicProfile } from '../shared/domain';
import { MAX_PHOTO_BYTES, normalizeName, PHOTO_TYPES } from '../shared/domain';
import { api } from './api';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { PringueAvatar } from './PringueAvatar';
import { ReceivedLikes } from './SocialProfile';
import { useLoad } from './useLoad';

const errorText = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';
function post(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function PinField({ id, label, value, onChange, length = 3, current = false, invalid = false }: {
  id: string; label: string; value: string; onChange: (value: string) => void; length?: 3 | 6; current?: boolean;
  invalid?: boolean;
}) {
  return <div className="pin-field"><label htmlFor={id}>{label}</label>
    <input id={id} type="password" inputMode="numeric" autoComplete={current ? 'current-password' : 'new-password'}
      aria-invalid={invalid || undefined} aria-describedby={invalid ? 'pin-mismatch' : undefined}
      pattern={`[0-9]{${length}}`} maxLength={length} value={value} onChange={e => onChange(e.target.value)} required/>
  </div>;
}

function NewPinFields({ pin, confirm, setPin, setConfirm }: {
  pin: string; confirm: string; setPin: (value: string) => void; setConfirm: (value: string) => void;
}) {
  const mismatch = confirm.length === 3 && pin !== confirm;
  return <div className="new-pin-fields">
    <PinField id="new-pin" label="Nuevo PIN de 3 cifras" value={pin} onChange={setPin}/>
    <PinField id="confirm-pin" label="Repite el nuevo PIN" value={confirm} onChange={setConfirm} invalid={mismatch}/>
    {mismatch && <p id="pin-mismatch" role="alert" className="field-error">Los dos PIN deben coincidir.</p>}
  </div>;
}

export function Login({ profiles, onSuccess, onCancel }: { profiles: Profile[]; onSuccess: () => void; onCancel: () => void }) {
  const [id, setId] = useState(''), [pin, setPin] = useState('');
  const [legacy, setLegacy] = useState(false);
  const [chosen, setChosen] = useState(''), [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const selected = profiles.find(p => p.id === id);
  function focusPin() {
    form.current?.querySelector<HTMLInputElement>('#login-pin')?.focus();
  }
  async function enter(e: FormEvent) {
    e.preventDefault();
    if (busy || (legacy && chosen !== confirm)) return;
    setBusy(true); setError('');
    try { await api('/api/sesion', post({ perfil_id: id, pin, recordar: remember, pin_nuevo: legacy ? chosen : undefined })); onSuccess(); }
    catch (e) { setError(errorText(e)); setPin(''); focusPin(); }
    finally { setBusy(false); }
  }
  return <section className="narrow login-page">
    <button className="text-button back-link" aria-label="← Volver" onClick={onCancel}><Icon name="back"/>Volver</button>
    <PageHeading>Entrar</PageHeading>
    {!profiles.length ? <p role="status">No hay perfiles disponibles. Pide a quien gestiona el grupo que te dé acceso.</p> :
    <form onSubmit={enter} ref={form}>
      <div>
        <label htmlFor="login-profile">Tu nombre</label>
        <div className="login-identity">
          {selected ? <Avatar person={selected}/> : <Icon name="user"/>}
          <select id="login-profile" value={id} autoComplete="username" disabled={busy} onChange={e => {
            setId(e.target.value); setPin(''); setChosen(''); setConfirm(''); setError('');
          }} required><option value="" disabled>Elige tu perfil</option>{profiles.map(p => <option value={p.id} key={p.id}>{p.nombre_visible}</option>)}</select>
        </div>
      </div>
      <PinField id="login-pin" label={legacy ? 'PIN anterior de 6 cifras' : 'PIN de 3 cifras'} length={legacy ? 6 : 3} current value={pin} onChange={setPin}/>
      {legacy && <NewPinFields pin={chosen} confirm={confirm} setPin={setChosen} setConfirm={setConfirm}/>}
      <button className="text-button pin-mode" type="button" disabled={busy} onClick={() => {
        setLegacy(!legacy); setPin(''); setChosen(''); setConfirm(''); setError(''); focusPin();
      }}>{legacy ? 'Ya tengo un PIN de 3 cifras' : 'Tengo un PIN de 6 cifras'}</button>
      <label className="remember-login"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/>Recordarme en este dispositivo durante 90 días</label>
      {error && <p role="alert" className="field-error">{error}</p>}
      <button className="primary wide" disabled={busy || !id || pin.length !== (legacy ? 6 : 3) || (legacy && (chosen.length !== 3 || chosen !== confirm))}>{busy ? 'Entrando…' : legacy ? 'Guardar PIN y entrar' : 'Entrar'}</button>
      <p className="hint">Si necesitas un PIN, pídeselo a quien gestiona el grupo.</p>
    </form>}
  </section>;
}

function ProfilePhoto({ member, nivel, onSaved }: { member: Member; nivel?: number; onSaved: (url: string | null) => void }) {
  const [selection, setSelection] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => () => { if (selection) URL.revokeObjectURL(selection.url); }, [selection]);

  function selectPhoto(file: File) {
    setError(''); setNotice('');
    if (!file.size || !PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES) {
      setSelection(null);
      setError('Elige una foto JPG, PNG o WebP de hasta 10 MB.');
      return;
    }
    setSelection({ file, url: URL.createObjectURL(file) });
  }

  async function savePhoto() {
    if (busy || (!selection && !member.avatar_url)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      let options: RequestInit;
      if (selection) {
        const form = new FormData();
        form.set('foto', selection.file);
        form.set('perfil_id', member.id);
        options = { method: 'PUT', body: form };
      } else {
        options = { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ perfil_id: member.id }) };
      }
      const result = await api<{ avatar_url: string | null }>('/api/mi-perfil/foto', options);
      onSaved(result.avatar_url);
      setSelection(null);
      setNotice(result.avatar_url ? 'Foto de perfil guardada.' : 'Foto de perfil eliminada.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return <section className="profile-photo" aria-labelledby="profile-photo-title">
    <div className="profile-identity">
      <PringueAvatar nivel={nivel}>
        <Avatar person={selection ? { ...member, avatar_url: selection.url } : member}/>
      </PringueAvatar>
      <div>
        <h2 id="profile-photo-title">{member.nombre_visible}</h2>
        <a className="text-button" href={'#/perfiles/' + encodeURIComponent(member.id)}>Ver mi perfil público <Icon name="arrow" size={17}/></a>
      </div>
    </div>
    <div className="profile-photo-controls">
      <label className="secondary file-button"><Icon name="camera"/>{member.avatar_url || selection ? 'Cambiar foto' : 'Subir foto'}
        <input type="file" accept={PHOTO_TYPES.join(',')} disabled={busy} aria-describedby="profile-photo-hint" onChange={e => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) selectPhoto(file);
        }}/>
      </label>
      {selection
        ? <><button className="primary" type="button" onClick={savePhoto} disabled={busy}>{busy ? 'Guardando…' : 'Guardar foto'}</button>
          <button className="text-button" type="button" disabled={busy} onClick={() => { setSelection(null); setError(''); }}>Cancelar</button></>
        : member.avatar_url && <button className="text-button" type="button" onClick={savePhoto} disabled={busy}>{busy ? 'Quitando…' : 'Quitar foto'}</button>}
    </div>
    <p className="hint" id="profile-photo-hint">Tu foto es opcional y pública. Aparecerá también en tus valoraciones. JPG, PNG o WebP, hasta 10 MB.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
  </section>;
}

export function MyProfile({ member, saved, onSaved, onPhotoSaved, openLikes = false }: {
  openLikes?: boolean;
  member: Member; saved: boolean; onSaved: () => void; onPhotoSaved: (url: string | null) => void;
}) {
  const [current, setCurrent] = useState(''), [chosen, setChosen] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const { data: publico } = useLoad<PublicProfile>('/api/perfiles/'+encodeURIComponent(member.id));
  const pringueActivo = usePringueActivo();
  const nivel = pringueActivo ? publico?.nivel_pringue : undefined;
  const length = member.pin_antiguo ? 6 : 3;
  async function change(e: FormEvent) {
    e.preventDefault();
    if (busy || chosen !== confirm) return;
    setBusy(true); setError('');
    try {
      await api('/api/mi-perfil/pin', post({ perfil_id: member.id, pin_actual: current, pin_nuevo: chosen }));
      onSaved();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return <section className="personal-page">
    <a className="back-link" href={openLikes ? '#/notificaciones' : '#/'}><Icon name="back"/>{openLikes ? 'Volver a notificaciones' : 'Volver a los platos'}</a>
    <PageHeading tabTitle={openLikes ? 'Me gusta recibidos' : 'Mi perfil'}>Mi perfil</PageHeading>
    <div className="personal-layout">
      <div>
        <ProfilePhoto member={member} nivel={nivel?.numero} onSaved={onPhotoSaved}/>
        <nav className="profile-links" aria-label="Accesos de mi perfil">
          <a href="#/notificaciones"><Icon name="bell"/>Notificaciones<Icon name="arrow"/></a>
          <a href="#/mi-perfil/titulos"><Icon name="trophy"/>Mis títulos y firma<Icon name="arrow"/></a>
          {pringueActivo && <a href="#/pringue"><Icon name="star"/>{nivel ? `Mi pringue · Nivel ${nivel.numero} · ${nivel.titulo}` : 'Mi pringue y mi nivel'}<Icon name="arrow"/></a>}
          {member.lab_nivel && <a href="#/bacon-lab"><Icon name="lab"/>Bacon Lab<Icon name="arrow"/></a>}
          {(member.administrador || member.lab_nivel === 1) && <a href="#/administracion"><Icon name="settings"/>Administrar la mesa<Icon name="arrow"/></a>}
        </nav>
      </div>
      <div>
        <ReceivedLikes key={member.id} ownerId={member.id} initiallyOpen={openLikes}/>
        <section className="change-pin">
          <h2><Icon name="lock"/>Cambiar mi PIN</h2>
          {saved && !current && <p className="notice" role="status">PIN actualizado. Usa el nuevo PIN la próxima vez que entres.</p>}
          <form onSubmit={change}>
            <PinField id="current-pin" label={member.pin_antiguo ? 'PIN anterior de 6 cifras' : 'PIN actual'} length={length} current value={current} onChange={setCurrent}/>
            <NewPinFields pin={chosen} confirm={confirm} setPin={setChosen} setConfirm={setConfirm}/>
            <p className="hint">Seguirás dentro en este dispositivo. En los demás tendrás que entrar con tu nuevo PIN.</p>
            {error && <p role="alert" className="field-error">{error}</p>}
            <button className="primary" disabled={busy || current.length !== length || chosen.length !== 3 || chosen !== confirm}>{busy ? 'Guardando…' : 'Guardar PIN'}</button>
          </form>
        </section>
      </div>
    </div>
  </section>;
}

type Person = Profile & { activo: number; opiniones: number };
type PersonAction = 'nombre' | 'pin' | 'archivar' | 'restaurar' | 'eliminar';
type PersonChange = { person: Person; action: PersonAction };

const actionNames: Record<PersonAction, string> = {
  nombre: 'Cambiar nombre', pin: 'Generar nuevo PIN', archivar: 'Archivar',
  restaurar: 'Restaurar con un nuevo PIN', eliminar: 'Eliminar persona',
};

function PersonConfirmation({ change, busy, error, onCancel, onSubmit }: {
  change: PersonChange; busy: boolean; error: string; onCancel: () => void; onSubmit: (value?: string) => void;
}) {
  const { person, action } = change;
  const [name, setName] = useState(person.nombre_visible);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (action !== 'nombre') heading.current?.focus(); }, [action]);
  const descriptions = {
    nombre: 'El nuevo nombre aparecerá también en sus valoraciones anteriores.',
    pin: 'Se cerrarán sus sesiones abiertas. Podrás entregarle su nuevo PIN en privado.',
    archivar: 'Se cerrarán sus sesiones y perderá el acceso. Sus valoraciones conservarán su firma.',
    restaurar: 'Recuperará el acceso a su perfil y a sus valoraciones con un PIN nuevo.',
    eliminar: 'Se eliminarán su cuenta, su foto de perfil y sus votos. Sus platos, valoraciones y respuestas se conservarán con la firma «Persona eliminada».',
  };
  return <form className="admin-confirm" data-action={action}
    onKeyDown={e => { if (!busy && e.key === 'Escape') onCancel(); }}
    onSubmit={event => { event.preventDefault(); onSubmit(name); }}>
    <h2 ref={heading} tabIndex={-1}>{actionNames[action]} · {change.person.nombre_visible}</h2>
    <p>{descriptions[action]}</p>
    {action === 'nombre' && <>
      <label htmlFor="person-rename">Nombre visible</label>
      <input id="person-rename" disabled={busy} autoFocus required maxLength={80} value={name} onChange={event => setName(event.target.value)}/>
    </>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <div className="admin-action-buttons">
      <button type="submit" className="primary" disabled={busy || (action === 'nombre' && !name.trim())}>
        {busy ? 'Guardando…' : action === 'nombre' ? 'Guardar nombre' : action === 'eliminar' ? 'Eliminar definitivamente' : actionNames[action]}
      </button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
    </div>
  </form>;
}

export function People({ member, onSelfReset, onChanged }: {
  member: Member; onSelfReset: () => void; onChanged?: () => void;
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [pending, setPending] = useState<PersonChange | null>(null);
  const [issued, setIssued] = useState<{ name: string; pin: string; self: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const create = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const pinRef = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef('');

  useEffect(() => {
    if (issued) pinRef.current?.focus();
    else if (notice) noticeRef.current?.focus();
    else if (!pending && restoreFocus.current) {
      document.getElementById(restoreFocus.current)?.focus();
      restoreFocus.current = '';
    }
  }, [notice, issued, pending]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(''); setLoading(true);
    api<{ personas: Person[] }>('/api/personas', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setPeople(result.personas); })
      .catch(reason => { if (!controller.signal.aborted) setLoadError(errorText(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  async function save(target: PersonChange | null, newName?: string) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      let path = '/api/personas';
      let options = post({ nombre: name });
      if (target) {
        path += '/' + encodeURIComponent(target.person.id);
        if (target.action === 'eliminar') {
          options = { ...post({ nombre_confirmado: target.person.nombre_visible }), method: 'DELETE' };
        } else {
          path += '/' + target.action;
          options = post(target.action === 'nombre' ? { nombre: newName } : {});
        }
      }
      const result = await api<{ pin?: string }>(path, options);
      if (result.pin) {
        setIssued({ name: target?.person.nombre_visible ?? name.trim(), pin: result.pin, self: target?.person.id === member.id });
      } else {
        setNotice(target?.action === 'eliminar' ? 'Persona eliminada.' : target?.action === 'archivar' ? 'Persona archivada.' : 'Nombre guardado.');
        onChanged?.();
        setRevision(value => value + 1);
      }
      if (!target) { setName(''); setCreating(false); }
      setPending(null);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  function finishPin() {
    if (issued?.self) onSelfReset();
    else { restoreFocus.current = 'people-query'; onChanged?.(); setRevision(value => value + 1); }
    setIssued(null);
  }

  const needle = normalizeName(query);
  const visible = people.filter(person => (filter === '' || person.activo === Number(filter)) &&
    normalizeName(person.nombre_visible).includes(needle));

  return <section className="admin-people">
    <AdminHeading section="personas">
      {!issued && <button className="primary" type="button" ref={create} disabled={busy} aria-label="Añadir persona" aria-expanded={creating} onClick={() => {
        setPending(null); setError(''); setNotice(''); setCreating(!creating);
      }}><Icon name="plus"/><span>Añadir<span className="admin-kind"> persona</span></span></button>}
    </AdminHeading>
    {notice && <p role="status" className="notice" ref={noticeRef} tabIndex={-1}>{notice}</p>}
    {issued ? <div className="account-confirm" role="status">
      <h2 tabIndex={-1} ref={pinRef}>PIN de {issued.name}</h2><strong className="issued-pin">{issued.pin}</strong>
      <p>Guárdalo y entrégalo en privado. Solo se muestra esta vez.</p>
      <button className="secondary" onClick={finishPin}>Ya lo he guardado</button>
    </div> : <>
      {creating && <form className="admin-confirm" onSubmit={event => { event.preventDefault(); void save(null); }}>
        <label htmlFor="new-person">Nombre de la nueva persona</label>
        <input id="new-person" autoFocus required maxLength={80} disabled={busy} value={name} onChange={event => setName(event.target.value)}/>
        {error && <p role="alert" className="field-error">{error}</p>}
        <div className="admin-action-buttons">
          <button className="primary" disabled={busy || !name.trim()}>{busy ? 'Guardando…' : 'Crear perfil y generar PIN'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => {
            setCreating(false); setError(''); setName(''); create.current?.focus();
          }}>Cancelar</button>
        </div>
      </form>}
      <fieldset className="admin-filters" disabled={busy}>
        <legend className="sr-only">Filtrar personas</legend>
        <label>Buscar persona<span className="admin-search"><Icon name="search"/>
          <input ref={search} id="people-query" type="search" value={query} onChange={event => { setQuery(event.target.value); setPending(null); }}/>
        </span></label>
        <label>Estado<select value={filter} onChange={event => { setFilter(event.target.value); setPending(null); }}>
          <option value="">Todos</option><option value="1">Activas</option><option value="0">Archivadas</option>
        </select></label>
      </fieldset>
      {loading && <p role="status" className="loading">Cargando personas…</p>}
      {loadError && <p role="alert" className="field-error">{loadError} <button className="text-button" onClick={() => setRevision(value => value + 1)}>Reintentar</button></p>}
      {!loading && !loadError && <AdminResults count={visible.length} total={people.length} clear={query || filter ? () => {
        setQuery(''); setFilter(''); search.current?.focus();
      } : undefined}/>}
      {!loading && !loadError && !visible.length && <p className="admin-no-results">No hay personas que coincidan con los filtros.</p>}
      <ul className="admin-list">{visible.map(person => {
        const self = person.id === member.id;
        const actions: PersonAction[] = ['nombre', person.activo ? 'pin' : 'restaurar'];
        if (!self && person.activo) actions.push('archivar');
        if (!self) actions.push('eliminar');
        const summaryId = 'manage-person-' + person.id;
        const identity = <span className="person-identity"><Avatar person={person}/>
          <span><strong>{person.nombre_visible}</strong>
            <small>{self ? 'Tu perfil · Administración' : person.activo ? 'Activo' : 'Archivado'} · {person.opiniones} {person.opiniones === 1 ? 'valoración' : 'valoraciones'}</small>
          </span>
        </span>;
        return <li key={person.id}>
          {pending?.person.id === person.id ? <>
            {identity}
            <PersonConfirmation key={person.id + pending.action} change={pending} busy={busy} error={error}
              onCancel={() => { restoreFocus.current = summaryId; setPending(null); setError(''); }}
              onSubmit={value => void save(pending, value)}/>
          </> : <details className="person-actions" name="manage-person">
            <summary id={summaryId}>{identity}Gestionar<Icon name="down" size={18}/></summary>
            <div className="admin-action-buttons">{actions.map(action => <button key={action}
              className={action === 'eliminar' ? 'text-button admin-danger' : 'secondary'} disabled={busy}
              onClick={() => { setError(''); setNotice(''); setCreating(false); setPending({ person, action }); }}>{actionNames[action]}</button>)}</div>
          </details>}
        </li>;
      })}</ul>
    </>}
  </section>;
}
