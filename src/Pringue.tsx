import { PageHeading } from './PageHeading';
import { Icon } from './Icon';
import { useRef, useState } from 'react';
import { primerosNiveles, type CuentaPringue, type Incidencia, type TituloPringue } from '../shared/pringue';
import { api } from './api';
import { useLoad } from './useLoad';

const acciones = [
  ['+1', 'Crear un plato', 'Una ficha nueva en el restaurante suma un punto a quien la crea.'],
  ['2 + N', 'Publicar el menú', 'Dos por el primer menú del día en ese local, más uno por cada ficha nueva que crees. Si editas el menú, solo cuentan tus altas nuevas.'],
  ['+2', 'Valorar tu ración', 'Publica foto, nota y comentario. Otra visita puede tener su propia valoración. Editar o reenviar la misma conserva su puntuación de pringue.'],
  ['+1', 'Recibir un 👍', 'Cada voto a favor suma un punto a quien escribió la valoración original.'],
  ['−1', 'Recibir un 👎', 'Cada voto en contra resta un punto a su autor. Si alguien cambia o retira su voto, el saldo se recalcula.'],
  ['−1', 'Nombre de plato incorrecto', 'Si la administración corrige un error, pierde un punto quien escribió ese nombre. Un cambio de carta del restaurante vale cero.'],
  ['−1', 'Valoración no válida', 'Cuando la administración confirma una incidencia, el −1 sustituye al resultado anterior. Una mala nota bien explicada es válida.'],
] as const;

const frases = [
  'Te queda largo. Ya le harás el dobladillo.',
  'Que la salsa llegue y encuentre pan.',
  'Tres mesas piden a la vez. Te acuerdas de las tres.',
  'Hoy te dejan el cuchillo que sí corta.',
];

export function FirmaPringue({ nivel }: { nivel: TituloPringue }) {
  return <a className="pringue-signature" href="#/pringue" aria-label={`Pringue de nivel ${nivel.numero}. ${nivel.titulo}. Ver cómo funciona.`}>
    <span>Nivel {nivel.numero}</span> {nivel.titulo}
  </a>;
}

function MiCuenta({ perfil }: { perfil: string }) {
  const cuenta = useLoad<CuentaPringue>('/api/mi-perfil/pringue?perfil='+encodeURIComponent(perfil));
  const [pendiente, setPendiente] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [mostrarDescuentos, setMostrarDescuentos] = useState(false);
  async function reclamar({ id, version }: Incidencia) {
    setPendiente(id);
    setError('');
    try {
      await api('/api/mi-perfil/pringue/'+id+'/revision', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ perfil_id: perfil, version }),
      });
      cuenta.retry();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo pedir la revisión.'); cuenta.retry(); }
    finally { setPendiente(null); }
  }
  if (cuenta.error) return <div role="alert">{cuenta.error} <button className="text-button" onClick={cuenta.retry}>Reintentar</button></div>;
  if (!cuenta.data || cuenta.data.perfil_id !== perfil) return <p role="status">Consultando tu pringue…</p>;
  const { nivel, saldo, siguiente, incidencias } = cuenta.data;
  return <>
    <section className="pringue-balance" aria-label="Mi pringue">
      <div><small>Nivel {nivel.numero} de 24</small><h2>{nivel.titulo}</h2></div>
      <strong className="pringue-points">{saldo} <small>{saldo === 1 ? 'punto' : 'puntos'}</small></strong>
      {siguiente !== null ? <div className="pringue-progress">
        <progress aria-label="Progreso hasta el próximo nivel" value={saldo-nivel.minimo} max={siguiente-nivel.minimo}/>
        <p>Te {siguiente-saldo === 1 ? 'falta 1 punto' : 'faltan '+(siguiente-saldo)+' puntos'} para el próximo nivel.</p>
      </div> : <p>Has alcanzado el último nivel.</p>}
    </section>
    {incidencias.length > 0 && <details className="pringue-incidents" open={mostrarDescuentos}
      onToggle={e => setMostrarDescuentos(e.currentTarget.open)}><summary>Mis descuentos ({incidencias.length})</summary>
      <ul>{incidencias.map(i => <li key={i.id}><strong>{i.detalle}</strong><p>{i.motivo}</p>
        {i.revision ? <small role="status">{i.revision === 'solicitada' ? 'Revisión solicitada' : 'Descuento confirmado tras revisión'}</small>
          : <button className="text-button" disabled={pendiente !== null} onClick={() => reclamar(i)}>Pedir rectificación</button>}
      </li>)}</ul>{error && <p role="alert">{error}</p>}</details>}
  </>;
}

export function Pringue({ perfil, entrar }: { perfil?: string; entrar: () => void }) {
  const reglas = useRef<HTMLHeadingElement>(null);
  return <section className="pringue-page">
    <a className="back-link" href="#/"><Icon name="back"/>Volver a los platos</a>
    <header className="pringue-heading"><div><PageHeading>Pringue</PageHeading>
      <p>Completa la carta, cuenta qué tal estaba tu ración y gánate un nombre en esta cocina.</p></div>
      <img src="/brand/loncha.svg" alt="" width="68" height="68"/></header>
    <div className="pringue-access">
      {!perfil && <button className="secondary" onClick={entrar}>Entrar para ver mi pringue</button>}
      <button className="text-button" onClick={() => reglas.current?.focus()}>Ver qué suma y qué resta<Icon name="down"/></button>
    </div>
    {perfil && <MiCuenta key={perfil} perfil={perfil}/>}
    <div className="pringue-guide">
    <section aria-labelledby="pringue-niveles"><h2 id="pringue-niveles">Los primeros niveles</h2>
      <ol className="pringue-levels">{primerosNiveles.map(n => <li key={n.numero}>
        <div className="pringue-example">
          <img loading="lazy" src={`/pringue/marcos/${n.numero}.webp`} width="54" height="54" alt=""/>
          <span><span className="sr-only">Nivel </span>{n.numero}</span>
        </div>
        <div><small>{n.minimo} puntos</small><strong>{n.titulo}</strong><p>{frases[n.numero-1]}</p></div>
      </li>)}</ol>
      <p className="hint">Hay 24 niveles. Descubrirás el nombre de cada nivel al alcanzarlo.</p>
    </section>
    <section aria-labelledby="pringue-reglas"><h2 id="pringue-reglas" tabIndex={-1} ref={reglas}>Qué suma y qué resta</h2>
      <dl className="pringue-rules">{acciones.map(([importe, titulo, texto]) => <div key={titulo} className={importe==='−1' ? 'resta' : 'suma'}>
        <dt><b>{importe}</b> {titulo}</dt><dd>{texto}</dd></div>)}</dl>
      <p className="hint">Un menú con cuatro platos, dos de ellos nuevos, suma 4 puntos en total. Tu saldo mínimo es cero y tu nivel depende del saldo actual.</p>
    </section>
    </div>
  </section>;
}
