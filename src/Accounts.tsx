import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Member, Profile } from '../shared/domain';
import { MAX_PHOTO_BYTES, normalizeName, PHOTO_TYPES } from '../shared/domain';
import { api } from './api';
import { Avatar } from './Avatar';
import { ReceivedLikes } from './SocialProfile';

const errorText = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';
function post(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function PinField({ id, label, value, onChange, length = 3, current = false }: {
  id: string; label: string; value: string; onChange: (value: string) => void; length?: 3 | 6; current?: boolean;
}) {
  return <><label htmlFor={id}>{label}</label>
    <input id={id} type="password" inputMode="numeric" autoComplete={current ? 'current-password' : 'new-password'}
      pattern={`[0-9]{${length}}`} maxLength={length} value={value} onChange={e => onChange(e.target.value)} required/></>;
}

function NewPinFields({ pin, confirm, setPin, setConfirm }: {
  pin: string; confirm: string; setPin: (value: string) => void; setConfirm: (value: string) => void;
}) {
  return <>
    <PinField id="new-pin" label="Nuevo PIN de 3 cifras" value={pin} onChange={setPin}/>
    <PinField id="confirm-pin" label="Repite el nuevo PIN" value={confirm} onChange={setConfirm}/>
    {confirm.length === 3 && pin !== confirm && <p role="alert" className="field-error">Los dos PIN deben coincidir.</p>}
  </>;
}

export function Login({ profiles, onSuccess, onCancel }: { profiles: Profile[]; onSuccess: () => void; onCancel: () => void }) {
  const [id, setId] = useState(''), [pin, setPin] = useState('');
  const [legacy, setLegacy] = useState(false);
  const [chosen, setChosen] = useState(''), [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function enter(e: FormEvent) {
    e.preventDefault();
    if (busy || (legacy && chosen !== confirm)) return;
    setBusy(true); setError('');
    try { await api('/api/sesion', post({ perfil_id: id, pin, recordar: remember, pin_nuevo: legacy ? chosen : undefined })); onSuccess(); }
    catch (e) { setError(errorText(e)); setPin(''); }
    finally { setBusy(false); }
  }
  return <section className="narrow account-page">
    <button className="text-button back-link" onClick={onCancel}>← Volver</button>
    <h1>Entrar a la mesa</h1><p className="intro">Usa tu perfil para añadir platos y firmar tus opiniones.</p>
    <form onSubmit={enter}>
      <label htmlFor="login-profile">Tu nombre</label>
      <select id="login-profile" value={id} onChange={e => setId(e.target.value)} required><option value="" disabled>Elige tu perfil</option>{profiles.map(p => <option value={p.id} key={p.id}>{p.nombre_visible}</option>)}</select>
      <PinField id="login-pin" label={legacy ? 'PIN anterior de 6 cifras' : 'PIN de 3 cifras'} length={legacy ? 6 : 3} current value={pin} onChange={setPin}/>
      {legacy && <NewPinFields pin={chosen} confirm={confirm} setPin={setChosen} setConfirm={setConfirm}/>}
      <button className="text-button pin-mode" type="button" disabled={busy} onClick={() => {
        setLegacy(!legacy); setPin(''); setChosen(''); setConfirm(''); setError('');
      }}>{legacy ? 'Ya tengo un PIN de 3 cifras' : 'Tengo un PIN de 6 cifras'}</button>
      <label className="remember-login"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/>Recordarme en este dispositivo durante 90 días</label>
      {error && <p role="alert" className="field-error">{error}</p>}
      <button className="primary wide" disabled={busy || !id || pin.length !== (legacy ? 6 : 3) || (legacy && (chosen.length !== 3 || chosen !== confirm))}>{busy ? 'Entrando…' : legacy ? 'Guardar PIN y entrar' : 'Entrar'}</button>
      <p className="hint">Si necesitas un PIN, pídeselo a quien gestiona el grupo.</p>
    </form>
  </section>;
}

function ProfilePhoto({ member, onSaved }: { member: Member; onSaved: (url: string | null) => void }) {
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
    <h2 id="profile-photo-title">Foto de perfil</h2>
    <p className="hint" id="profile-photo-hint">Tu foto es opcional. Se verá en tu perfil público y junto a tus opiniones. JPG, PNG o WebP, hasta 10 MB.</p>
    <div className="profile-photo-controls">
      <Avatar person={selection ? { ...member, avatar_url: selection.url } : member}/>
      <label className="secondary file-button">{member.avatar_url || selection ? 'Cambiar foto' : 'Subir foto'}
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
    {error && <p className="field-error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
  </section>;
}

export function MyProfile({ member, saved, onSaved, onPhotoSaved }: {
  member: Member; saved: boolean; onSaved: () => void; onPhotoSaved: (url: string | null) => void;
}) {
  const [current, setCurrent] = useState(''), [chosen, setChosen] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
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
  return <section className="narrow account-page">
    <a className="back-link" href="#/">← Volver a los platos</a>
    <h1>Mi perfil</h1><p className="intro">{member.nombre_visible}</p>
    {member.administrador && <a href="#/administracion" className="secondary">Administrar la mesa</a>}
    <ProfilePhoto member={member} onSaved={onPhotoSaved}/>
    <ReceivedLikes key={member.id} ownerId={member.id}/>
    {saved && !current && <p className="notice" role="status">Tu PIN está guardado. Ya puedes entrar con él.</p>}
    <h2>Cambiar mi PIN</h2>
    <form onSubmit={change}>
      <PinField id="current-pin" label={member.pin_antiguo ? 'PIN anterior de 6 cifras' : 'PIN actual'} length={length} current value={current} onChange={setCurrent}/>
      <NewPinFields pin={chosen} confirm={confirm} setPin={setChosen} setConfirm={setConfirm}/>
      <p className="hint">Seguirás dentro en este dispositivo. En los demás tendrás que entrar con tu nuevo PIN.</p>
      {error && <p role="alert" className="field-error">{error}</p>}
      <button className="primary wide" disabled={busy || current.length !== length || chosen.length !== 3 || chosen !== confirm}>{busy ? 'Guardando…' : 'Guardar PIN'}</button>
    </form>
  </section>;
}

type Person = Profile & { activo: number; opiniones: number };
type PersonAction = 'nombre' | 'pin' | 'archivar' | 'restaurar' | 'eliminar';
type PersonChange = { person: Person; action: PersonAction };

const actionNames: Record<PersonAction, string> = {
  nombre: 'Cambiar nombre', pin: 'Generar nuevo PIN', archivar: 'Archivar',
  restaurar: 'Restaurar con un nuevo PIN', eliminar: 'Eliminar persona',
};

function PersonConfirmation({ change, busy, onCancel, onSubmit }: {
  change: PersonChange; busy: boolean; onCancel: () => void; onSubmit: (value?: string) => void;
}) {
  const { person, action } = change;
  const [name, setName] = useState(person.nombre_visible);
  const descriptions = {
    nombre: 'El nuevo nombre aparecerá también en sus opiniones anteriores.',
    pin: 'Se cerrarán sus sesiones abiertas. Podrás entregarle su nuevo PIN en privado.',
    archivar: 'Se cerrarán sus sesiones y perderá el acceso. Sus opiniones conservarán su firma.',
    restaurar: 'Recuperará el acceso a su perfil y a sus opiniones con un PIN nuevo.',
    eliminar: 'Se eliminarán su cuenta y su foto de perfil de forma definitiva. Sus platos y opiniones se conservarán con la firma «Persona eliminada».',
  };
  return <form className="account-confirm" onSubmit={event => { event.preventDefault(); onSubmit(name); }}>
    <h3>{actionNames[action]}</h3>
    <p>{descriptions[action]}</p>
    {action === 'nombre' && <>
      <label htmlFor="person-rename">Nombre visible</label>
      <input id="person-rename" autoFocus required maxLength={80} value={name} onChange={event => setName(event.target.value)}/>
    </>}
    <div className="person-buttons">
      <button type="submit" className={action === 'eliminar' ? 'primary' : 'secondary'} disabled={busy || (action === 'nombre' && !name.trim())}>
        {action === 'nombre' ? 'Guardar nombre' : action === 'eliminar' ? 'Eliminar definitivamente' : actionNames[action]}
      </button>
      <button type="button" className="text-button" disabled={busy} onClick={onCancel}>Cancelar</button>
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
      if (!target) setName('');
      setPending(null);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  function finishPin() {
    if (issued?.self) onSelfReset();
    else { onChanged?.(); setRevision(value => value + 1); }
    setIssued(null);
  }

  const visible = people.filter(person => normalizeName(person.nombre_visible).includes(normalizeName(query)));
  return <section className="narrow account-page admin-people">
    <a className="back-link" href="#/administracion">← Administración</a>
    <h1>Personas</h1>
    {notice && <p role="status" className="notice">{notice}</p>}
    {issued ? <div className="account-confirm" role="status">
      <h2>PIN de {issued.name}</h2><strong className="issued-pin">{issued.pin}</strong>
      <p>Guárdalo y entrégalo en privado. Solo se muestra esta vez.</p>
      <button className="secondary" onClick={finishPin}>Ya lo he guardado</button>
    </div> : <>
      <form onSubmit={event => { event.preventDefault(); void save(null); }}>
        <label htmlFor="new-person">Nombre de la nueva persona</label>
        <input id="new-person" required maxLength={80} value={name} onChange={event => setName(event.target.value)}/>
        <button className="primary" disabled={busy || !name.trim()}>Añadir persona</button>
      </form>
      {error && <p role="alert" className="field-error">{error}</p>}
      <label htmlFor="people-query">Buscar persona</label>
      <input id="people-query" type="search" value={query} onChange={event => { setQuery(event.target.value); setPending(null); }}/>
      {loading && <p role="status">Cargando personas…</p>}
      {loadError && <p role="alert" className="field-error">{loadError} <button className="text-button" onClick={() => setRevision(value => value + 1)}>Reintentar</button></p>}
      {!loading && !loadError && !visible.length && <p>No hay personas que coincidan con la búsqueda.</p>}
      <ul className="people-list">{visible.map(person => {
        const self = person.id === member.id;
        const actions: PersonAction[] = ['nombre', person.activo ? 'pin' : 'restaurar'];
        if (!self && person.activo) actions.push('archivar');
        if (!self) actions.push('eliminar');
        return <li key={person.id}>
          <strong>{person.nombre_visible}</strong>
          <small>{self ? 'Tu perfil · Administración' : person.activo ? 'Activo' : 'Archivado'} · {person.opiniones} {person.opiniones === 1 ? 'opinión' : 'opiniones'}</small>
          {pending?.person.id === person.id ?
            <PersonConfirmation key={person.id + pending.action} change={pending} busy={busy} onCancel={() => { setPending(null); setError(''); }}
              onSubmit={value => void save(pending, value)}/> :
            <details className="person-actions">
              <summary>Gestionar <span className="sr-only">a {person.nombre_visible}</span></summary>
              <div className="person-buttons">{actions.map(action => <button key={action} className="text-button" disabled={busy}
                onClick={() => { setError(''); setNotice(''); setPending({ person, action }); }}>{actionNames[action]}</button>)}</div>
            </details>}
        </li>;
      })}</ul>
    </>}
  </section>;
}
