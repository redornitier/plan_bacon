import { nombreTitulo, type FirmaElegida, type MisTitulos, type TituloGanado, type TituloPublico } from '../shared/titulos';
import { HttpError } from './errors';

type Award = Omit<TituloGanado,'titulo'> & { nombre: string };
const columns = 'g.id,g.clave,g.lugar,g.concedido_en,c.nombre,c.regla';
const awardFrom = 'FROM titulos_ganados g JOIN titulos_catalogo c USING(clave)';

export async function catalogoTitulos(db: D1Database) {
  const { results } = await db.prepare('SELECT clave, nombre, regla FROM titulos_catalogo ORDER BY rowid').all<TituloPublico>();
  return results;
}

function format({nombre,...g}: Award): TituloGanado {
  return {...g, titulo: nombreTitulo(nombre,g.lugar)};
}

export async function ganados(db: D1Database, perfil: string) {
  const {results} = await db.prepare(`SELECT ${columns} ${awardFrom} WHERE g.perfil_id=? ORDER BY g.id DESC`).bind(perfil).all<Award>();
  return results.map(format);
}

export async function nuevoTitulo(db: D1Database, perfil: string) {
  const row = await db.prepare(`SELECT ${columns} ${awardFrom} WHERE g.perfil_id=? AND g.visto=0 ORDER BY g.id DESC LIMIT 1`).bind(perfil).first<Award>();
  return row ? format(row) : undefined;
}

// Missing map entry = current Pringue rank. An explicit null means name alone.
export async function firmas(db: D1Database, perfiles: string[]) {
  const map = new Map<string,TituloGanado|null>();
  if (!perfiles.length) return map;
  const {results} = await db.prepare(`SELECT f.perfil_id,${columns} FROM titulos_firma f
    LEFT JOIN titulos_ganados g ON g.id=f.ganado AND g.perfil_id=f.perfil_id
    LEFT JOIN titulos_catalogo c ON c.clave=g.clave WHERE f.perfil_id IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify([...new Set(perfiles)])).all<Award & {perfil_id: string}>();
  for (const {perfil_id,...row} of results) map.set(perfil_id,row.id ? format(row) : null);
  return map;
}

interface Metric {
  clave: string; nombre: string; regla: string; lugar: string|null;
  unidad: string; unidad2: string; unidad3: string; meta: number; meta2: number; meta3: number;
  n: number|null; m: number|null; k: number|null;
}
export async function misTitulos(db: D1Database, perfil: string): Promise<MisTitulos> {
  const [awards, preference, rows] = await Promise.all([ganados(db,perfil), firmas(db,[perfil]),
    db.prepare(`SELECT c.*,p.n,p.m,p.k,p.lugar FROM titulos_catalogo c LEFT JOIN titulos_progreso p
      ON p.clave=c.clave AND p.perfil_id=? ORDER BY c.rowid,p.contexto`).bind(perfil).all<Metric>()]);
  const best = new Map<string,{score: number; item: MisTitulos['catalogo'][number]}>();
  for (const row of rows.results) {
    const metric = (unidad: string, value: number|null, meta: number) => ({
      unidad, actual: Math.min(value ?? 0, meta), meta,
    });
    const progreso = [
      metric(row.unidad, row.n, row.meta),
      metric(row.unidad2, row.m, row.meta2),
      metric(row.unidad3, row.k, row.meta3),
    ].filter(x => x.meta > 0);
    const score = progreso.reduce((total,x) => total+x.actual/x.meta,0);
    if (!best.has(row.clave) || score>best.get(row.clave)!.score) best.set(row.clave,{score,
      item:{clave:row.clave,nombre:row.nombre,regla:row.regla,lugar:row.lugar ?? '',progreso}});
  }
  return {perfil_id:perfil, firma:preference.has(perfil) ? preference.get(perfil)?.id ?? 'nombre' : 'pringue',
    ganados:awards,catalogo:[...best.values()].map(x=>x.item)};
}

export async function elegirFirma(db: D1Database, perfil: string, firma: unknown): Promise<FirmaElegida> {
  if (firma==='pringue') {
    await db.prepare('DELETE FROM titulos_firma WHERE perfil_id=?').bind(perfil).run();
    return firma;
  }
  if (firma!=='nombre' && (typeof firma!=='number' || !Number.isSafeInteger(firma) || firma<=0)) throw new HttpError(400,'Elige un título de tu colección.');
  const id = firma==='nombre' ? null : firma;
  const result = await db.batch([db.prepare(`INSERT INTO titulos_firma(perfil_id,ganado) SELECT ?1,?2
    WHERE ?2 IS NULL OR EXISTS (SELECT 1 FROM titulos_ganados WHERE perfil_id=?1 AND id=?2)
    ON CONFLICT(perfil_id) DO UPDATE SET ganado=excluded.ganado`).bind(perfil,id),
    db.prepare('UPDATE titulos_ganados SET visto=1 WHERE perfil_id=? AND id=?').bind(perfil,id)]);
  if (!result[0].meta.changes) throw new HttpError(400,'Solo puedes usar títulos que hayas conseguido.');
  return firma;
}
