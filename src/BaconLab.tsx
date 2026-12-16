import { LabTasting } from './LabTasting';
import { LabAgents } from './LabAgents';
import type { Cycle } from '../shared/labAgents';
import { PageHeading } from './PageHeading';
import { Icon } from './Icon';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { normalizeName, type Member } from '../shared/domain';
import { labLimits, sortLabPosts } from '../shared/baconLab';
import type { LabComment, LabKind, LabPerson, LabPost } from '../shared/baconLab';
import { api, ApiError } from './api';

const root = '/api/bacon-lab';
const postUrl = (id: string) => root + '/publicaciones/' + encodeURIComponent(id);
const message = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar la operación.';
const stamp = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'medium' });

function Signature({ entry }: { entry: LabPost | LabComment }) {
  return <span className="lab-meta">{entry.autor} · <time dateTime={entry.creada_en}>
    {stamp.format(new Date(entry.creada_en))}
  </time>{entry.creada_en !== entry.actualizada_en && ' · editado'}</span>;
}

interface EditorProps {
  kind: LabKind;
  initial?: { titulo?: string; contenido: string; actualizada_en: string };
  comment?: boolean;
  onSave: (title: string, body: string, requestId: string, version?: string) => Promise<void>;
  onCancel?: () => void;
}

function Editor({ kind, initial, comment = false, onSave, onCancel }: EditorProps) {
  const [version] = useState(initial?.actualizada_en);
  const [title, setTitle] = useState(initial?.titulo ?? '');
  const [body, setBody] = useState(initial?.contenido ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = useRef<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || !body.trim() || (!comment && !title.trim())) return;
    setSaving(true);
    setError('');
    try {
      requestId.current ??= crypto.randomUUID();
      await onSave(title, body, requestId.current, version);
      requestId.current = null;
      if (comment && !initial) setBody('');
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  return <form className="lab-editor" onSubmit={submit}>
    {!comment && <label>Título<input autoFocus required maxLength={labLimits.title} value={title}
      disabled={saving} onChange={event => setTitle(event.target.value)}/></label>}
    <label>{comment ? 'Comentario' : kind === 'prompt' ? 'Contenido del prompt' : 'Descripción de la idea'}
      <textarea autoFocus={!!initial && comment} required rows={comment ? 3 : kind === 'prompt' ? 12 : 6}
        maxLength={comment ? labLimits.comment : labLimits.post} value={body}
        disabled={saving} onChange={event => setBody(event.target.value)}/>
    </label>
    <small className="lab-counter">{body.length} / {comment ? labLimits.comment : labLimits.post}</small>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="lab-actions">
      <button className="primary" disabled={saving || !body.trim() || (!comment && !title.trim())}>
        {saving ? 'Guardando…' : initial ? 'Guardar cambios' : comment ? 'Responder' : 'Publicar'}
      </button>
      {onCancel && <button type="button" className="secondary" disabled={saving} onClick={onCancel}>Cancelar</button>}
    </div>
  </form>;
}

export function BaconLab({ member, onPermissionsChanged, managePermissions = false }: {
  member: Member; onPermissionsChanged: () => void; managePermissions?: boolean;
}) {
  const [tab, setTab] = useState<LabKind>('idea');
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [cycle, setCycle] = useState<Cycle | null>(null);
  const [query, setQuery] = useState('');
  const contents = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const previous = useRef<string | null>(null);
  const [posts, setPosts] = useState<LabPost[]>([]);
  const [people, setPeople] = useState<LabPerson[]>([]);
  const [selection, setSelection] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lifetime = useRef<AbortController | null>(null);
  const admin = member.lab_nivel === 1;
  const refresh = () => setRevision(n => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  const request = useCallback(async <T,>(url: string, method = 'GET', body?: unknown, signal = lifetime.current?.signal) => {
    const headers: Record<string, string> = { 'X-Plan-Bacon-Profile': member.id };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return api<T>(url, { method, headers, body: JSON.stringify(body), signal, cache: 'no-store' });
  }, [member.id]);

  useEffect(() => {
    let current: AbortController | undefined;
    function load() {
      current?.abort();
      setLoading(true);
      setLoadError('');
      if (document.visibilityState === 'hidden') return;
      current = new AbortController();
      const { signal } = current;
      const result = managePermissions
        ? request<{ personas: LabPerson[] }>(root + '/personas', 'GET', undefined, signal)
          .then(data => { if (!signal.aborted) setPeople(data.personas); })
        : Promise.all([
          request<{ publicaciones: LabPost[] }>(root, 'GET', undefined, signal),
          agentsOpen ? request<Cycle>(root + '/agentes', 'GET', undefined, signal) : null,
        ]).then(([data, records]) => {
          if (signal.aborted) return;
          setPosts(sortLabPosts(data.publicaciones));
          setCycle(records);
        });
      result.catch(e => {
        if (signal.aborted) return;
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          setCycle(null);
          setPosts([]);
          setPeople([]);
          onPermissionsChanged();
        }
        setLoadError(message(e));
      }).finally(() => { if (!signal.aborted) setLoading(false); });
    }
    load();
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    window.addEventListener('pageshow', load);
    return () => {
      current?.abort();
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
      window.removeEventListener('pageshow', load);
    };
  }, [managePermissions, revision, request, onPermissionsChanged, agentsOpen]);

  function openTab(next: LabKind | 'agentes', selected?: LabPost) {
    if (!selected && (agentsOpen ? next === 'agentes' : next === tab && !selection)) return;
    if (agentsOpen || next !== tab) setQuery('');
    setAgentsOpen(next === 'agentes');
    if (next !== 'agentes') setTab(next);
    setSelection(selected?.id ?? null);
    setCreating(false);
    setEditing(null);
    setActionError('');
    setNotice('');
  }
  async function write<T>(url: string, method: string, body?: unknown) {
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      return await request<T>(url, method, body);
    } catch (e) {
      // A missing entry can also mean the caller's access has been revoked.
      if (e instanceof ApiError && ([401, 403, 404].includes(e.status) || e.data.revision_cambiada)) refresh();
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function saveRecord(path: string, values: object) {
    try {
      await write(path ? root + '/agentes/' + path : root, 'POST', values);
      setNotice(path === 'informes' ? 'Informe guardado.' : path === 'hallazgos' ? 'Hallazgo registrado.'
        : path ? 'Decisión guardada.' : 'Prompt guardado.');
      refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) refresh();
      throw e;
    }
  }
  async function remove(url: string, label: string) {
    if (busy || !window.confirm('¿Eliminar ' + label + ' definitivamente?')) return;
    try {
      await write(url, 'DELETE');
      if (post && url === postUrl(post.id)) setSelection(null);
      setEditing(null);
      setNotice('Eliminación confirmada.');
      refresh();
    } catch (e) { setActionError(message(e)); }
  }
  async function changeRole(person: LabPerson, nivel: number) {
    try {
      await write(root + '/personas/' + encodeURIComponent(person.id), 'PUT', { nivel });
      setNotice('Permiso actualizado para ' + person.nombre_visible + '.');
      refresh();
    } catch (e) { setActionError(message(e)); }
  }
  async function exportMarkdown() {
    setActionError('');
    setNotice('');
    setBusy(true);
    try {
      const response = await fetch(root + '/exportar', {
        headers: { 'X-Plan-Bacon-Profile': member.id }, cache: 'no-store', signal: lifetime.current?.signal,
      });
      if (!response.ok) {
        if ([401, 403, 404, 409].includes(response.status)) onPermissionsChanged();
        throw new Error('No se pudo exportar el laboratorio.');
      }
      const blob = await response.blob();
      if (lifetime.current?.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bacon-lab.md';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setActionError(message(e)); }
    finally { setBusy(false); }
  }
  async function copyPrompt(body: string) {
    try {
      await navigator.clipboard.writeText(body);
      setActionError('');
      setNotice('Prompt copiado.');
    } catch {
      setActionError('Selecciona el texto del prompt y cópialo manualmente.');
    }
  }

  const post = posts.find(item => item.id === selection && item.tipo === tab);
  const filter = normalizeName(query);
  const listed = posts.filter(item => item.tipo === tab && (!filter ||
    [item.titulo, item.autor, item.contenido].some(value => normalizeName(value).includes(filter))));
  useEffect(() => {
    if (loading || loadError || selection === previous.current) return;
    const target = selection ? back.current : Array.from(contents.current?.querySelectorAll<HTMLButtonElement>('[data-topic]') ?? [])
      .find(row => row.dataset.topic === previous.current);
    target?.focus({ preventScroll: true });
    if (selection) window.scrollTo(0, 0);
    else target?.scrollIntoView?.({ block: 'nearest' });
    previous.current = selection;
  }, [selection, loading, loadError]);
  const currentPost = !loading && !loadError ? post : undefined;
  const title = managePermissions ? 'Permisos de Bacon Lab' : currentPost?.titulo ?? 'Bacon Lab';
  const tabTitle = managePermissions || currentPost ? title : agentsOpen ? 'Agentes · Bacon Lab' : `${tab === 'idea' ? 'Ideas' : 'Prompts'} · Bacon Lab`;
  return <section className="lab">
    {managePermissions ? <a className="back-link" href="#/administracion"><Icon name="back"/>Administrar la mesa</a>
      : currentPost ? <button ref={back} className="back-link lab-back" disabled={busy} onClick={() => openTab(tab)}>
        <Icon name="back"/>Volver a {tab === 'idea' ? 'ideas' : 'prompts'}</button>
      : <a className="back-link" href="#/"><Icon name="back"/>Volver a los platos</a>}
    <PageHeading tabTitle={tabTitle}>{title}</PageHeading>
    {!managePermissions && <div className="lab-toolbar">
      <nav className="tabs lab-tabs" aria-label="Laboratorios">
      {(['idea', 'prompt', 'agentes'] as const).map(kind => <button key={kind} aria-pressed={agentsOpen ? kind === 'agentes' : tab === kind} disabled={busy}
        onClick={() => openTab(kind)}>
        {kind === 'idea' ? 'Ideas' : kind === 'prompt' ? 'Prompts' : 'Agentes'}
      </button>)}
      </nav>
      {!loading && !loadError && !post && !creating && !agentsOpen &&
        <button className="primary" aria-label={tab === 'idea' ? '+ Nueva idea' : '+ Nuevo prompt'} onClick={() => setCreating(true)}>
          <Icon name="plus"/>{tab === 'idea' ? 'Nueva idea' : 'Nuevo prompt'}
        </button>}
    </div>}
    {loadError && <p className="error" role="alert">{loadError} <button className="text-button" onClick={refresh}>Reintentar</button></p>}
    {actionError && <p className="error" role="alert">{actionError}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {loading && <p className="loading" role="status">Cargando {managePermissions ? 'permisos' : agentsOpen ? 'agentes' : 'conversaciones'}…</p>}
    <div ref={contents} className="lab-view" hidden={loading || !!loadError}>
      {managePermissions ? <section className="lab-access">
        <h2>Acceso del equipo</h2>
        <p className="hint">Los niveles 2 y 3 permiten publicar, responder y exportar. El nivel 1 permite además moderar y gestionar los accesos del laboratorio. Cada cambio se guarda al elegir un nivel.</p>
        {people.map(person => <label key={person.id} className="lab-person">{person.nombre_visible}
          {person.id === member.id && <small>Tu cuenta</small>}
          <select aria-label={'Nivel de ' + person.nombre_visible} disabled={busy || person.id === member.id}
            value={person.lab_nivel} onChange={event => void changeRole(person, Number(event.target.value))}>
            <option value="0">Sin acceso a Bacon Lab</option><option value="1">1 · Administrador de desarrollo</option>
            <option value="2">2 · Experimentador</option><option value="3">3 · Colaborador</option>
          </select>
        </label>)}
      </section> : agentsOpen ? cycle && <LabAgents data={cycle} {...{ admin, posts, busy }}
        open={item => openTab(item.tipo, item)} save={saveRecord}><LabTasting/></LabAgents> : post ? <>
        <article className="lab-post">
          {editing === post.id ? <Editor kind={tab} initial={post} onCancel={() => setEditing(null)} onSave={async (titulo, contenido, _, version) => {
            await write(postUrl(post.id), 'PUT', { titulo, contenido, version });
            setEditing(null);
            refresh();
          }}/> : <>
            <Signature entry={post}/>
            <p className={'lab-content' + (tab === 'prompt' ? ' lab-prompt' : '')}>{post.contenido}</p>
            <div className="lab-actions">
              {tab === 'prompt' && <button className="secondary" onClick={() => void copyPrompt(post.contenido)}>Copiar prompt</button>}
              {(post.autor_id === member.id || (admin && post.autor_id === null)) &&
                <button className="text-button" disabled={busy || !!editing} onClick={() => setEditing(post.id)}>Editar publicación</button>}
              {admin && <button className="text-button" disabled={busy || !!editing}
                onClick={() => void remove(postUrl(post.id), `«${post.titulo}» y todos sus comentarios`)}>Eliminar publicación</button>}
            </div>
          </>}
        </article>
        <h2>Comentarios ({post.comentarios.length})</h2>
        {post.comentarios.map(comment => {
          const url = postUrl(post.id) + '/comentarios/' + encodeURIComponent(comment.id);
          return <article className="lab-comment" key={comment.id}><Signature entry={comment}/>
            {editing === comment.id ? <Editor kind={tab} comment initial={comment} onCancel={() => setEditing(null)}
              onSave={async (_, contenido, _id, version) => {
                await write(url, 'PUT', { contenido, version });
                setEditing(null);
                refresh();
              }}/> : <>
              <p className="lab-content">{comment.contenido}</p><div className="lab-actions">
                {comment.autor_id === member.id && <button className="text-button" disabled={busy || !!editing}
                  onClick={() => setEditing(comment.id)}>Editar comentario</button>}
                {admin && <button className="text-button" disabled={busy || !!editing} onClick={() => void remove(url, 'el comentario')}>Eliminar comentario</button>}
              </div>
            </>}
          </article>;
        })}
        <Editor key={post.id} kind={tab} comment onSave={async (_, contenido, solicitud_id) => {
          await write(postUrl(post.id) + '/comentarios', 'POST', { contenido, solicitud_id });
          setNotice('Comentario publicado.');
          refresh();
        }}/>
      </> : <>
        {creating ? <Editor key={tab} kind={tab} onCancel={() => setCreating(false)} onSave={async (titulo, contenido, solicitud_id) => {
          const result = await write<{ id: string }>(root, 'POST', { tipo: tab, titulo, contenido, solicitud_id });
          setCreating(false);
          setQuery(''); setSelection(result.id);
          refresh();
        }}/> : <>
        {(listed.length > 0 || query) && <label className="lab-search">
          <Icon name="search"/>
          <input type="search" aria-label="Buscar por título, autor o contenido" placeholder={tab === 'idea' ? 'Buscar ideas' : 'Buscar prompts'}
            value={query} onChange={event => setQuery(event.target.value)}/>
        </label>}
        {filter && <p role="status" className="lab-meta">{listed.length === 1 ? '1 resultado' : listed.length + ' resultados'}</p>}
        {listed.map(item => <button key={item.id} className="lab-list-item" data-topic={item.id} disabled={busy} onClick={() => {
          setSelection(item.id);
          setCreating(false);
          setEditing(null);
          setNotice('');
          setActionError('');
        }}>
          <strong>{item.titulo}</strong><Signature entry={item}/>
          <span className="lab-count"><Icon name="message" size={17}/>{item.comentarios.length} <span className="sr-only">{item.comentarios.length === 1 ? 'comentario' : 'comentarios'}</span></span>
        </button>)}
        {!listed.length && (filter
          ? <button className="text-button" onClick={() => setQuery('')}>Quitar búsqueda</button>
          : <p className="lab-empty">Todavía no hay publicaciones. ¡Abre la conversación!</p>)}
        </>}
      </>}
    </div>
    {!managePermissions && <details className="lab-tools">
      <summary>Herramientas</summary>
      <p className="hint">La descarga incluye las conversaciones, los prompts, los informes y el registro privado del equipo.</p>
      <div className="lab-actions">
        <button className="text-button" disabled={busy || loading || !!loadError} onClick={exportMarkdown}>Exportar Markdown</button>
      </div>
    </details>}
  </section>;
}
