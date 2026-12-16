import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { agents, currentState, findingKey, manualPrompt, modes, states } from '../shared/labAgents';
import type { Agent, Cycle, Decision, Finding, Mode } from '../shared/labAgents';
import type { LabPost } from '../shared/baconLab';
import { serviceDate } from '../shared/menu';
import { Icon } from './Icon';
import { ApiError } from './api';

const profiles = Object.keys(agents) as Agent[];
const actions: Record<Decision, string> = {
  aceptada: 'Aceptar', rechazada: 'Rechazar', aplazada: 'Aplazar', solicitada: 'Solicitar implementación',
  resuelta: 'Marcar como resuelta', pendiente: 'Volver a pendientes',
};
const labels = Object.keys(states) as Decision[];
const date = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'Europe/Madrid' });
const display = (value: string) => date.format(new Date(value));
const icons = { destructor: 'search', inventor: 'lab', perfeccionista: 'filters' } as const;

interface Props {
  data: Cycle;
  admin: boolean;
  busy: boolean;
  posts: LabPost[];
  open: (post: LabPost) => void;
  save: (path: string, values: object) => Promise<void>;
  children?: ReactNode;
}

function ModeSelect({ admin, mode, onChange }: { admin: boolean; mode: Mode; onChange: (mode: Mode) => void }) {
  return <label>Modo<select name="modo" value={mode} onChange={event => onChange(event.target.value as Mode)}>
    {(Object.keys(modes) as Mode[]).filter(key => key !== 'ejecutivo' || admin).map(key =>
      <option key={key} value={key}>{modes[key].label}</option>)}
  </select></label>;
}

function Brief({ agent, admin, posts, data, open, busy, save }: Props & { agent: Agent }) {
  const [mode, setMode] = useState<Mode>('auditoria');
  const [scope, setScope] = useState('Plan Bacon y Bacon Lab');
  const [instructions, setInstructions] = useState<string>(agents[agent].prompt);
  const [preset, setPreset] = useState('');
  const [feedback, setFeedback] = useState('');
  const prompts = posts.filter(p => p.tipo === 'prompt');
  const prompt = prompts.find(p => p.id === preset);
  const preview = useRef<HTMLTextAreaElement>(null);
  const ready = !!instructions.trim() && !!scope.trim();
  const result = manualPrompt(agent, mode, scope, instructions, data.hallazgos);
  const edited = instructions.trim() !== (prompt?.contenido ?? agents[agent].prompt).trim();
  return <div className="lab-fields" onChange={() => setFeedback('')}>
    <div className="lab-columns">
      <ModeSelect {...{ admin, mode }} onChange={setMode}/>
      <label>Alcance<input maxLength={300} value={scope} onChange={e => setScope(e.target.value)}/></label>
    </div>
    <p className="hint">{modes[mode].rule}</p>
    <label>Prompt de partida<select value={preset} onChange={event => {
      const value = event.target.value;
      setPreset(value);
      setInstructions(prompts.find(p => p.id === value)?.contenido ?? agents[agent].prompt);
    }}>
      <option value="">Plantilla · {agents[agent].name}</option>
      {prompts.map(p => <option key={p.id} value={p.id}>{p.titulo} · {p.autor}</option>)}
    </select></label>
    <label>Instrucciones<textarea rows={4} maxLength={50000} value={instructions} onChange={e => setInstructions(e.target.value)}/></label>
    {prompt && <button className="text-button" disabled={busy} onClick={() => open(prompt)}>Abrir en Prompts</button>}
    {edited && <RecordForm save={save} path="" busy={busy} label="Guardar en Prompts" values={{ tipo: 'prompt', contenido: instructions }}
      done={id => { setPreset(id); setFeedback('Guardado en Prompts.'); }}>
      <label>Nombre del nuevo prompt<input name="titulo" required maxLength={160} defaultValue={agents[agent].name + ' · ' + scope.slice(0, 120)}/></label>
    </RecordForm>}
    <details><summary>Revisar el texto completo</summary>
      <textarea ref={preview} readOnly aria-label="Prompt para Codex" rows={10} value={result}/>
    </details>
    <div className="lab-actions"><button className="primary" disabled={!ready || busy} onClick={async () => {
      try { await navigator.clipboard.writeText(result); setFeedback('Prompt copiado.'); }
      catch {
        const area = preview.current;
        if (!area) return;
        area.closest('details')!.open = true;
        area.focus(); area.select();
        setFeedback('Copia el texto seleccionado.');
      }
    }}>Copiar para Codex</button>
    <small role="status">{feedback}</small></div>
    <p className="hint">Ejecución manual. Revisa el texto antes de pegarlo en Codex. Incluye los títulos del registro privado.</p>
  </div>;
}

function RecordForm({ path, values, busy, save, children, label, done }: {
  path: string; values: object; busy: boolean; save: Props['save']; children: ReactNode;
  label: string; done?: (id: string) => void;
}) {
  const id = useRef<string | null>(null);
  const pending = useRef(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending.current) return;
    pending.current = true;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    try {
      id.current ??= crypto.randomUUID();
      await save(path, { ...values, ...fields, solicitud_id: id.current,
        ...(fields.tokens ? { tokens: Number(fields.tokens) } : { tokens: undefined }),
        ...(fields.idea_id === '' ? { idea_id: null } : {}) });
      done?.(id.current);
      id.current = null;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      if (e instanceof ApiError && e.status === 409) id.current = null;
    } finally { pending.current = false; }
  }
  return <form onSubmit={submit}><fieldset disabled={busy} className="lab-fields">
    {children}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="secondary">{busy && pending.current ? 'Guardando…' : label}</button>
  </fieldset></form>;
}

function ReportForm({ agent, done, admin, busy, save }: Props & { agent: Agent; done: () => void }) {
  const [mode, setMode] = useState<Mode>('auditoria');
  return <RecordForm path="informes" values={{ agente: agent }} label="Guardar informe" {...{ done, busy, save }}>
    <div className="lab-columns">
      <ModeSelect {...{ admin, mode }} onChange={setMode}/>
      <label>Fecha de intervención<input type="date" name="fecha" max={serviceDate()} defaultValue={serviceDate()} required/></label>
      <label>Tokens, si se midieron<input type="number" min="0" name="tokens" placeholder="Sin medir"/></label>
    </div>
    <label>Resultados, cambios y pruebas<textarea name="contenido" maxLength={20000} rows={6} required/></label>
    <p className="hint">Registra solo trabajo realizado. El historial es compartido y conserva cada informe.</p>
  </RecordForm>;
}

function DiscoveryForm({ agent, done, posts, busy, save, data }: Props & { agent: Agent; done: () => void }) {
  const [title, setTitle] = useState('');
  const duplicate = data.hallazgos.find(h => findingKey(h.titulo) === findingKey(title));
  return <RecordForm path="hallazgos" values={{ agente: agent }} label="Guardar hallazgo" {...{ done, busy, save }}>
    <label>Título del hallazgo<input name="titulo" required maxLength={160} value={title} onChange={e => setTitle(e.target.value)}/></label>
    {duplicate && <p className="hint" role="status">Ya figura en el registro como «{duplicate.titulo}».</p>}
    <label>Descripción<textarea name="descripcion" rows={2} maxLength={4000} required/></label>
    <div className="lab-columns"><label>Categoría<input required name="categoria" maxLength={60}/></label>
      <label>Idea relacionada<select name="idea_id"><option value="">Sin vincular</option>
        {posts.filter(p => p.tipo === 'idea').map(p => <option value={p.id} key={p.id}>{p.titulo}</option>)}</select></label>
    </div>
    <div className="lab-columns">{['Prioridad', 'Impacto', 'Complejidad'].map(name => {
      const options = name === 'Impacto' ? ['alto', 'medio', 'bajo'] : ['alta', 'media', 'baja'];
      return <label key={name}>{name}<select name={name.toLowerCase()} defaultValue={options[1]}>
        {options.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
      </select></label>;
    })}</div>
    <label>Evidencias o pasos para reproducirlo<textarea name="evidencias" rows={2} maxLength={4000} required/></label>
    <label>Solución propuesta<textarea name="propuesta" rows={2} maxLength={4000} required/></label>
  </RecordForm>;
}

function FindingRow({ item, posts, busy, save, admin, open }: Props & { item: Finding }) {
  const [editing, setEditing] = useState<number>();
  const idea = posts.find(p => p.id === item.idea_id && p.tipo === 'idea');
  const status = currentState(item);
  const revision = item.historial.at(-1)?.revision ?? 0;
  return <details className="lab-row">
    <summary><span><strong>{item.titulo}</strong>
      <small>{agents[item.agente].name} · {item.categoria} · Prioridad {item.prioridad}</small></span>
      <span className="lab-state" data-state={status}>{states[status]}</span><Icon name="down" size={18}/></summary>
    <div className="lab-fields">
      <p className="lab-meta">{item.autor} · {display(item.creado_en)} · Impacto {item.impacto} · Complejidad {item.complejidad}</p>
      <p>{item.descripcion}</p>
      <p><b>Evidencias</b><br/>{item.evidencias}</p>
      <p><b>Propuesta</b><br/>{item.propuesta}</p>
      {idea && <button className="text-button" disabled={busy} onClick={() => open(idea)}>Idea · {idea.titulo}<Icon name="arrow"/></button>}
      {item.historial.length > 0 && <ol className="lab-log">{item.historial.map(a => <li key={a.id}>
        <strong>{states[a.estado]}</strong> · {a.autor} · {display(a.creado_en)}{a.nota && <p>{a.nota}</p>}
      </li>)}</ol>}
      {admin && (editing === undefined
        ? <button className="secondary" disabled={busy} onClick={() => setEditing(revision)}>Cambiar estado</button>
        : <>
          {editing === revision ? <RecordForm path={'hallazgos/' + item.id + '/estado'} values={{ revision }} label="Guardar decisión"
            {...{ busy, save }} done={() => setEditing(undefined)}>
            <label>Decisión<select required name="estado" defaultValue=""><option disabled value="">Elige una acción</option>
              {labels.filter(key => key !== status).map(key => <option key={key} value={key}>{actions[key]}</option>)}
            </select></label>
            <label>Motivo o cambio realizado<textarea rows={2} name="nota" maxLength={1000}/></label>
            <p className="hint">Solicitar una implementación deja constancia en el historial. El código y la web siguen igual.</p>
          </RecordForm> : <p role="alert">La decisión ha cambiado. Revisa el historial antes de continuar.</p>}
          <button className="text-button" disabled={busy} onClick={() => setEditing(undefined)}>Cancelar</button>
        </>)}
    </div>
  </details>;
}

export function LabAgents(props: Props) {
  const { data, busy, children } = props;
  const [agent, setAgent] = useState<Agent>('destructor');
  const [panel, setPanel] = useState<'brief' | 'report' | 'finding' | 'try' | null>(null);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [who, setWho] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const close = () => {
    setPanel(null);
    opener.current?.focus();
  };
  const reports = data.informes.filter(r => r.agente === agent);
  const findings = data.hallazgos.filter(h => (!filter || currentState(h) === filter) && (!who || h.agente === who)
    && (!search || findingKey([h.titulo, h.categoria, h.descripcion, h.evidencias, h.propuesta].join(' ')).includes(findingKey(search))));
  const clear = () => { setFilter(''); setWho(''); setSearch(''); };
  return <section className="lab-agents" aria-label="Agentes de mejora continua">
    <div className="lab-agents-list" role="group" aria-label="Elegir agente">
      {profiles.map(key => <button key={key} aria-pressed={key === agent} disabled={busy}
        onClick={() => { if (agent !== key) { setAgent(key); setPanel(null); } }}>
        <span className={'lab-avatar ' + key}><Icon name={icons[key]} size={23}/></span>
        <span><strong>{agents[key].name}</strong><small>{agents[key].focus}</small></span>
      </button>)}
    </div>
    <div className="lab-workspace">
      <p className="lab-meta">{reports.length ? 'Último informe · ' + display(reports[0].fecha) : 'Sin intervenciones registradas'} · Uso manual</p>
      <div className="lab-actions">{([['brief', 'Preparar prompt'], ['report', 'Registrar informe'], ['finding', 'Nuevo hallazgo'], ['try', 'Prototipos']] as const)
        .filter(([id]) => id !== 'try' || (agent === 'inventor' && children)).map(([id, label]) =>
          <button key={id} disabled={busy} className={(panel ?? 'brief') === id ? 'primary' : 'text-button'}
            aria-expanded={panel === id} onClick={e => {
              opener.current = e.currentTarget;
              setPanel(panel === id ? null : id);
            }}>{label}</button>)}</div>
      {panel && <div className="lab-panel" onKeyDown={event => {
        if (event.key === 'Escape' && !busy && panel === 'try') close();
      }}>
        {panel === 'brief' ? <Brief {...props} agent={agent}/> : panel === 'report' ? <ReportForm {...props} agent={agent} done={close}/>
          : panel === 'finding' ? <DiscoveryForm {...props} agent={agent} done={() => { close(); clear(); }}/> : children}
        <button className="text-button" disabled={busy} onClick={close}>Cerrar</button>
      </div>}
      {reports.length > 0 && <details className="lab-reports" key={agent}><summary>Informes · {agents[agent].name} ({reports.length})</summary>
        {reports.map(r => <article key={r.id}><h3>{modes[r.modo].label} · {display(r.fecha)}</h3>
          <small>{r.autor} · {r.tokens === null ? 'Consumo sin medir' : r.tokens + ' tokens'}</small>
          <p className="lab-content">{r.contenido}</p></article>)}
      </details>}
    </div>
    <h2>Descubrimientos <span className="lab-meta" role="status">{findings.length} de {data.hallazgos.length}</span></h2>
    <div className="lab-columns">
      <label className="lab-search"><Icon name="search" size={18}/><input aria-label="Buscar hallazgos" type="search" placeholder="Buscar hallazgos"
        value={search} onChange={event => setSearch(event.target.value)}/></label>
      <select aria-label="Filtrar por agente" value={who} onChange={e => setWho(e.target.value)}><option value="">Agente · Todos</option>
        {profiles.map(key => <option key={key} value={key}>{agents[key].name}</option>)}</select>
      <select aria-label="Filtrar por estado" value={filter} onChange={e => setFilter(e.target.value)}><option value="">Estado · Todos</option>
        {labels.map(key => <option key={key} value={key}>{states[key]}</option>)}</select>
    </div>
    {findings.map(item => <FindingRow {...props} item={item} key={item.id}/>)}
    {!findings.length && (who || filter || search ? <button className="text-button" onClick={clear}>Quitar filtros</button>
      : <p className="lab-empty">Aún no hay hallazgos. Elige un agente para registrar el primero.</p>)}
  </section>;
}
