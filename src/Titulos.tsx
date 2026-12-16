import { PageHeading } from './PageHeading';
import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import type { FirmaElegida, MisTitulos, TituloGanado, TituloPublico } from '../shared/titulos';
import type { TituloPringue } from '../shared/pringue';
import { api } from './api';
import { FirmaPringue } from './Pringue';
import { useLoad } from './useLoad';

const endpoint = '/api/mi-perfil/titulos';

function nombrePublico(nombre: string) {
  return nombre.replace('de [restaurante]', 'del restaurante').replace('[plato]', 'plato');
}

function guardar(perfil: string, firma: FirmaElegida) {
  return api<{firma: FirmaElegida}>(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({perfil_id:perfil,firma})});
}

export function FirmaTitulo({ titulo,nivel }: { titulo?: TituloGanado|null; nivel?: TituloPringue }) {
  if (titulo === undefined) return nivel ? <FirmaPringue nivel={nivel}/> : null;
  if (!titulo) return null;
  return <details className="firma-titulo"><summary>{titulo.titulo}</summary>
    <p>{titulo.regla}{titulo.lugar && <> · <strong>{titulo.lugar}</strong></>}</p></details>;
}

export function GuiaTitulos({ params }: { params: URLSearchParams }) {
  const { data, error, retry } = useLoad<{ catalogo: TituloPublico[] }>('/api/titulos');
  const dish = params.get('plato');
  const fromDish = dish && /^[\w-]+$/.test(dish);
  const selected = params.get('titulo');
  const target = useRef<HTMLLIElement>(null);
  useEffect(() => {
    target.current?.focus({ preventScroll: true });
    target.current?.scrollIntoView?.({ block: 'center' });
  }, [selected, data]);
  return <section className="gestion-titulos guia-titulos">
    <a className="back-link" href={fromDish ? '#/platos/' + dish : '#/'}><Icon name="back"/>{fromDish ? 'Volver al plato' : 'Volver a los platos'}</a>
    <PageHeading>Títulos de la mesa</PageHeading>
    <p>Así se gana cada título de Plan Bacon. Una vez conseguido, es tuyo para siempre.</p>
    {error ? <div role="alert">{error} <button className="text-button" onClick={retry}>Reintentar</button></div>
      : !data ? <p role="status">Cargando títulos…</p>
      : <ul className="lista-titulos">{data.catalogo.map(item =>
        <li key={item.clave} ref={item.clave === selected ? target : null}
          className={item.clave === selected ? 'titulo-destacado' : undefined} tabIndex={item.clave === selected ? -1 : undefined}>
          <strong>{nombrePublico(item.nombre)}</strong>
          <p>{item.regla}</p>
          {item.nombre.includes('[restaurante]') && <small>Lleva el nombre del restaurante.</small>}
          {item.nombre.includes('[plato]') && <small>Lleva el nombre del plato.</small>}
        </li>)}</ul>}
  </section>;
}

function Distincion({titulo}: {titulo: TituloGanado}) {
  return <li><strong>{titulo.titulo}</strong>{titulo.lugar && <small>{titulo.lugar}</small>}
    <p>{titulo.regla}</p></li>;
}

export function ColeccionPublica({ganados,firma}: {ganados: TituloGanado[]; firma?: TituloGanado|null}) {
  const [todos,setTodos] = useState(false);
  const resumen = ganados.filter(g=>g.id!==firma?.id).slice(0,2);
  return <section className="coleccion-publica"><h2>Títulos conseguidos · {ganados.length}</h2>
    {(todos || resumen.length>0) && <ul className="lista-titulos">{(todos ? ganados : resumen).map(g=><Distincion key={g.id} titulo={g}/>)}</ul>}
    {(ganados.length>resumen.length) && <button type="button" className="text-button" aria-expanded={todos}
      onClick={()=>setTodos(!todos)}>{todos ? 'Ver resumen' : ganados.length===1 ? 'Ver el título' : `Ver los ${ganados.length} títulos`}</button>}
    <a className="text-button" href="#/titulos">Cómo conseguir los títulos <Icon name="arrow" size={18}/></a>
  </section>;
}

function CatalogoPrivado({ data }: { data: MisTitulos }) {
  const [filtro, setFiltro] = useState('todos');
  const claves = new Set(data.ganados.map(t => t.clave));
  const visibles = data.catalogo.filter(r => filtro === 'todos' || claves.has(r.clave) === (filtro === 'ganados'));
  return <section className="catalogo-titulos">
    <div className="filtro-titulos">
      <h2>Catálogo de títulos</h2>
      <select aria-label="Mostrar títulos" value={filtro} onChange={event => setFiltro(event.target.value)}>
        <option value="todos">Todos</option>
        <option value="pendientes">Por conseguir</option>
        <option value="ganados">Conseguidos</option>
      </select>
    </div>
    <p className="hint" role="status">{visibles.length ? `${visibles.length} de ${data.catalogo.length} · Tu progreso es privado.`
      : filtro === 'pendientes' ? '¡Ya has conseguido todos los títulos!' : 'Todavía no tienes títulos en tu colección.'}</p>
    <ul className="lista-titulos">{visibles.map(r => <li key={r.clave}>
      <strong>{nombrePublico(r.nombre)}</strong>
      <p>{r.regla}</p>
      {claves.has(r.clave) ? <small className="titulo-conseguido"><Icon name="check" size={18}/>Conseguido</small> : <>
        {r.lugar && <small>{r.lugar}</small>}
        {r.progreso.map(p => <div className="titulo-progreso" key={p.unidad}>
          <progress aria-label={nombrePublico(r.nombre) + ' · ' + p.unidad} value={p.actual} max={p.meta}/>
          <small>{p.actual}/{p.meta} {p.unidad}</small>
        </div>)}
      </>}
    </li>)}</ul>
  </section>;
}

export function TitulosPrivados({perfil,nivel,onChange}: {perfil:string; nivel?:TituloPringue; onChange:()=>void}) {
  const coleccion = useLoad<MisTitulos>(endpoint+'?perfil='+encodeURIComponent(perfil));
  const [busy,setBusy] = useState(false), [notice,setNotice] = useState(''), [error,setError] = useState('');
  async function elegir(firma: FirmaElegida) {
    setBusy(true);setError('');setNotice('');
    try {
      const saved = await guardar(perfil,firma);
      coleccion.updateData(data=>({...data,firma:saved.firma}));
      setNotice('Firma actualizada en tus valoraciones.'); onChange();
    } catch (e) {setError(e instanceof Error ? e.message : 'No se pudo guardar la firma.');}
    finally {setBusy(false);}
  }
  const data = coleccion.data;
  return <section className="gestion-titulos"><a className="back-link" href="#/mi-perfil"><Icon name="back"/>Mi perfil</a>
    <PageHeading>Mis títulos y firma</PageHeading>
    {coleccion.error && <div role="alert">{coleccion.error} <button className="text-button" onClick={coleccion.retry}>Reintentar</button></div>}
    {!data && !coleccion.error && <p role="status">Cargando títulos…</p>}
    {data && <div className="titulos-privados"><div className="firma-privada">
      <h2>Firma de valoraciones</h2>
      <label htmlFor="firma-elegida">Mostrar junto a mi nombre</label>
      <select id="firma-elegida" disabled={busy} value={data.firma}
        onChange={e=>{const v=e.currentTarget.value;void elegir(v==='nombre'||v==='pringue' ? v : Number(v));}}>
        {data.pringue_activo && <option value="pringue">{nivel ? 'Pringue · '+nivel.titulo : 'Mi nivel de Pringue'}</option>}
        <option value="nombre">Solo mi nombre</option>
        {data.ganados.map(g=><option key={g.id} value={g.id}>{g.titulo}{g.lugar ? ' · '+g.lugar : ''}</option>)}
      </select>
      {busy && <p role="status">Guardando firma…</p>}
      {notice && <p className="notice" role="status">{notice}</p>}{error && <p className="field-error" role="alert">{error}</p>}
      <h2>Mi colección · {data.ganados.length}</h2>
      {data.ganados.length ? <ul className="lista-titulos">{data.ganados.map(g=><Distincion key={g.id} titulo={g}/>)}</ul> : <p>Aquí aparecerán los títulos que consigas.</p>}
      </div>
      <CatalogoPrivado data={data}/>
    </div>}
  </section>;
}

export function AvisoTitulo({perfil,titulo,onChange}: {perfil:string;titulo:TituloGanado;onChange:()=>void}) {
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const [done,setDone] = useState(false);
  async function actuar(usar:boolean) {
    setBusy(true);setError('');
    try {
      if (usar) await guardar(perfil,titulo.id);
      else await api(endpoint+'/visto',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({perfil_id:perfil,id:titulo.id})});
      setDone(true);onChange();
    } catch(e) {setError(e instanceof Error ? e.message : 'Vuelve a intentarlo.');}
    finally {setBusy(false);}
  }
  if (done) return null;
  return <aside className="aviso-titulo"><p>Te has ganado el título <strong>{titulo.titulo}</strong>.</p>
    <button className="secondary" disabled={busy} onClick={()=>actuar(true)}>Usar en mi firma</button>
    <button className="text-button" disabled={busy} onClick={()=>actuar(false)}>Ahora no</button>
    {error && <p role="alert">{error}</p>}</aside>;
}
