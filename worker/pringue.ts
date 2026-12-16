import { primerosNiveles, type CuentaPringue, type Incidencia, type TituloPringue } from '../shared/pringue';
import type { Env } from './env';
import { groupScope, pringueActivo } from './group';
import { HttpError } from './errors';

const niveles = [...primerosNiveles, ...([
  [16, 'Espátula en prácticas'], [22, 'Voltealonchas'], [30, 'Oído de plancha'], [38, 'Planchista de oficio'],
  [46, 'Planchista de guardia'], [54, 'Espátula de hora punta'], [64, 'Salvatandas'], [74, 'Primera espátula'],
  [86, 'Capitán de tanda'], [98, 'Jefe de plancha'], [110, 'Jefe del pase'], [124, 'Mandamás de fogones'],
  [138, 'Espátula de autor'], [152, 'Maestro del crujiente'], [168, 'Maestro de espátulas'], [184, 'Maestro de maestros'],
  [202, 'Firma de la casa'], [220, 'Leyenda del barrio'], [240, 'Leyenda de la plancha'], [260, 'Maestre del Bacon'],
] as const).map(([minimo,titulo], i) => ({ numero: primerosNiveles.length+i+1, minimo, titulo }))];

export function progreso(saldo: number) {
  const proximo = niveles.find(n => n.minimo > saldo);
  return { nivel: proximo ? niveles[proximo.numero-2] : niveles[niveles.length-1], siguiente: proximo?.minimo ?? null };
}

// A deduction at zero creates no debt. A revised outcome replaces the original
// at the same position in that person's history.
function saldos(perfiles: string) {
  return `WITH elegidos(perfil_id) AS (${perfiles}), movimientos AS (
    SELECT p.perfil_id,p.puntos,p.id posicion,-1 orden FROM pringue p JOIN elegidos e ON e.perfil_id=p.perfil_id
    UNION ALL
    SELECT o.perfil_id,v.voto,v.tras_pringue,v.orden_voto FROM elegidos e
      JOIN opiniones o ON o.perfil_id=e.perfil_id JOIN votos_opinion v ON v.opinion_id=o.id
  ), historial AS (
    SELECT perfil_id,puntos,SUM(puntos) OVER (PARTITION BY perfil_id ORDER BY posicion,orden) parcial FROM movimientos
  ) SELECT e.perfil_id,COALESCE(SUM(h.puntos)-MIN(0,MIN(h.parcial)),0) saldo
    FROM elegidos e LEFT JOIN historial h ON h.perfil_id=e.perfil_id GROUP BY e.perfil_id`;
}

const saldosDePerfiles = saldos('SELECT value FROM json_each(?)');

export function saldoAutorValoracion(db: D1Database, opinion: string, plato: string) {
  return db.prepare(saldos(`SELECT o.perfil_id FROM opiniones o JOIN accesos a ON a.perfil_id=o.perfil_id
    JOIN perfiles p ON p.id=o.perfil_id JOIN ajustes_grupo g ON g.grupo_id=p.grupo_id AND g.pringue_activo=1
    WHERE o.id=? AND o.plato_id=?`)).bind(opinion, plato);
}

export async function titulosPublicos(env: Env, perfiles: string[]) {
  const ids = [...new Set(perfiles)];
  const titulos = new Map<string,TituloPringue>();
  if (!ids.length || !await pringueActivo(env)) return titulos;
  const { results } = await env.DB.prepare(saldosDePerfiles).bind(JSON.stringify(ids)).all<{perfil_id: string; saldo: number}>();
  const porPerfil = new Map(results.map(row => [row.perfil_id,row.saldo]));
  for (const id of ids) {
    const { numero, titulo } = progreso(porPerfil.get(id) ?? 0).nivel;
    titulos.set(id, { numero, titulo });
  }
  return titulos;
}

export async function leerPringue(db: D1Database, perfil: string): Promise<CuentaPringue> {
  const [balance, incidents] = await db.batch([
    db.prepare(saldosDePerfiles).bind(JSON.stringify([perfil])),
    db.prepare('SELECT id,version,tipo,detalle,motivo,revision FROM pringue WHERE perfil_id=? AND puntos=-1 ORDER BY id DESC').bind(perfil),
  ]);
  const saldo = (balance.results[0] as { saldo: number } | undefined)?.saldo ?? 0;
  return { perfil_id: perfil, saldo, ...progreso(saldo), incidencias: incidents.results as unknown as Incidencia[] };
}

export async function pedirRevision(db: D1Database, perfil: string, id: number, vista: unknown) {
  const version = versionEsperada(vista);
  const result = await db.prepare(`UPDATE pringue SET revision=CASE WHEN revision='' THEN 'solicitada' ELSE revision END
    WHERE id=? AND perfil_id=? AND puntos=-1 AND version=?`).bind(id, perfil, version).run();
  if (!result.meta.changes) throw new HttpError(404, 'Esa incidencia ya no está disponible.');
}

const enGrupo = `perfil_id IN (SELECT id FROM perfiles WHERE grupo_id=${groupScope})`;

export async function incidenciasAdmin(env: Env) {
  const {results} = await env.DB.prepare(`SELECT a.id,a.version,a.tipo,a.detalle,a.motivo,a.revision,p.nombre_visible,
    o.plato_id,o.id opinion_id FROM pringue a JOIN perfiles p ON a.perfil_id=p.id
    LEFT JOIN opiniones o ON a.tipo='valoracion' AND o.id=CAST(a.origen AS INTEGER)
    WHERE p.grupo_id=${groupScope} AND a.puntos=-1
    ORDER BY (a.revision='solicitada') DESC, a.id DESC`).bind(env.RESTAURANT_ID).all();
  return { incidencias: results };
}

function versionEsperada(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value<0) throw new HttpError(400, 'Vuelve a abrir la revisión.');
  return value;
}
const cambio = () => new HttpError(409, 'El dictamen ha cambiado. Actualiza la revisión antes de continuar.');

export async function resolverIncidencia(env: Env, id: number, decision: unknown, vista: unknown) {
  const version = versionEsperada(vista);
  if (decision !== 'rectificar' && decision !== 'mantener') throw new HttpError(400, 'Elige una resolución.');
  const result = await env.DB.prepare(`UPDATE pringue SET puntos=CASE WHEN ?='rectificar' THEN base ELSE puntos END,
    revision=CASE WHEN ?='rectificar' THEN '' ELSE 'confirmada' END, version=version+1
    WHERE id=? AND ${enGrupo} AND version=? AND puntos=-1 AND (?='rectificar' OR revision='solicitada')`)
    .bind(decision, decision, id, env.RESTAURANT_ID, version, decision).run();
  if (result.meta.changes) return;
  const actual = await env.DB.prepare(`SELECT version,puntos,revision FROM pringue WHERE id=? AND ${enGrupo}`)
    .bind(id,env.RESTAURANT_ID).first<{version:number; puntos:number; revision:string}>();
  if (!actual) throw new HttpError(404, 'Esa incidencia ya no está disponible.');
  if (actual.version!==version+1 || !(decision==='rectificar' ? actual.puntos>=0 : actual.revision==='confirmada')) throw cambio();
}

const opinionEnGrupo = `FROM opiniones o JOIN platos d ON d.id=o.plato_id JOIN restaurantes r ON r.id=d.restaurante_id
  JOIN perfiles p ON p.id=o.perfil_id LEFT JOIN pringue a ON a.tipo='valoracion' AND a.origen=CAST(o.id AS TEXT)
  WHERE o.id=? AND r.grupo_id=${groupScope} AND p.anonimo=0`;

export async function estadoValoracion(env: Env, id: number) {
  const actual = await env.DB.prepare(`SELECT a.puntos IS -1 invalida, a.motivo, COALESCE(a.version,0) version ${opinionEnGrupo}`)
    .bind(id,env.RESTAURANT_ID).first<{invalida:number; motivo:string | null; version:number}>();
  if (!actual) throw new HttpError(404, 'No encontramos esa valoración con autor en la mesa.');
  return actual;
}

export async function invalidarValoracion(env: Env, id: number, motivo: unknown, vista: unknown) {
  const version = versionEsperada(vista);
  if (typeof motivo !== 'string' || !motivo.trim() || Array.from(motivo.trim()).length > 250)
    throw new HttpError(400, 'Indica el motivo de la incidencia (hasta 250 caracteres).');
  // A pre-launch opinion can receive a new incident. Rectification then restores zero.
  const result = await env.DB.prepare(`INSERT INTO pringue(perfil_id,tipo,origen,detalle,base,puntos,motivo,version)
    SELECT o.perfil_id,'valoracion',CAST(o.id AS TEXT),d.nombre,0,-1,?,1 ${opinionEnGrupo}
    AND COALESCE(a.version,0)=? AND a.puntos IS NOT -1
    ON CONFLICT(tipo,origen) DO UPDATE SET puntos=-1,motivo=excluded.motivo,revision='',version=pringue.version+1`)
    .bind(motivo.trim(),id,env.RESTAURANT_ID,version).run();
  if (result.meta.changes) return;
  const actual = await estadoValoracion(env,id);
  if (!actual.invalida || actual.version!==version+1 || actual.motivo!==motivo.trim()) throw cambio();
}
