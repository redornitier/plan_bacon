import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { nombreTitulo } from '../shared/titulos';

function mesa() {
  const db = new DatabaseSync(':memory:');
  for (const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()) db.exec(readFileSync('migrations/'+file,'utf8'));
  db.exec(readFileSync('scripts/seed.sql','utf8'));
  db.exec("INSERT INTO accesos(perfil_id,verificador) SELECT id,'prueba' FROM perfiles");
  function local(id:string) { db.prepare("INSERT INTO restaurantes(id,grupo_id,nombre) VALUES(?,'plan-bacon',?)").run(id,id); }
  function plato(id:string,r='el-volante') {
    db.prepare("INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES(?,?,?,?,'alexandre')").run(id,r,id,id);
  }
  function valorar(id:string,dia='2025-01-01',autor='alexandre',nota=80) {
    return Number(db.prepare(`INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,comentario,solicitud_id,creada_en)
      VALUES(?,?,'foto',?,'Excelente',?,?)`).run(id,autor,nota,crypto.randomUUID(),dia+'T12:00:00Z').lastInsertRowid);
  }
  function tiene(clave:string,contexto='') {
    return !!db.prepare("SELECT 1 FROM titulos_ganados WHERE perfil_id='alexandre' AND clave=? AND contexto=?").get(clave,contexto);
  }
  function voto(id:number,autor:string) {
    db.prepare('INSERT INTO votos_opinion(opinion_id,perfil_id,voto) VALUES(?,?,1) ON CONFLICT(opinion_id,perfil_id) DO UPDATE SET voto=1').run(id,autor);
  }
  function respuesta(id:number,autor:string) {
    db.prepare("INSERT INTO respuestas_opinion(opinion_id,perfil_id,texto,solicitud_id) VALUES(?,?,'Sí',?)").run(id,autor,crypto.randomUUID());
  }
  return {db,local,plato,valorar,tiene,voto,respuesta};
}

test('Paladar, Memoria, La Voz, Cronista, Cátedra y Leyenda distinguen fechas, locales y votos propios',()=>{
  const {db,plato,valorar,tiene,voto}=mesa();
  const r='el-volante';
  const opinions:number[]=[];
  for(let i=0;i<15;i++) {plato('p'+i);opinions.push(valorar('p'+i));}
  assert.equal(tiene('paladar',r),false);
  valorar('p0','2025-03-31');
  assert.equal(tiene('paladar',r),false);
  valorar('p0','2025-04-01');
  assert.ok(tiene('paladar',r));
  valorar('p1','2025-04-01');
  assert.equal(tiene('cronista',r),false);
  valorar('p2','2025-04-01');
  assert.ok(tiene('cronista',r));
  valorar('p0','2025-06-30'); valorar('p0','2025-06-30');
  assert.equal(tiene('catedra','p0'),false);
  valorar('p0','2025-07-01');
  assert.ok(tiene('catedra','p0'));
  assert.equal(tiene('memoria',r),false);
  valorar('p0','2025-10-01');
  assert.ok(tiene('memoria',r));
  for(const id of opinions.slice(0,4)) voto(id,'jorge');
  voto(opinions[4],'alexandre');
  assert.equal(tiene('voz',r),false);assert.equal(tiene('leyenda',r),false);
  voto(opinions[4],'jorge');
  assert.ok(tiene('voz',r));assert.ok(tiene('leyenda',r));
  db.exec('DELETE FROM votos_opinion');
  assert.ok(tiene('voz',r));assert.ok(tiene('leyenda',r));
  db.close();
});

test('Primeras valoraciones, ediciones, conversaciones y reconocimiento de personas distintas',()=>{
  const {db,plato,valorar,tiene,voto,respuesta}=mesa();
  for(let i=1;i<=8;i++) {
    const p='p'+i; plato(p);const id=valorar(p);
    valorar(p,'2025-01-02','jorge',88);
    const second=valorar(p,'2025-01-03','manoel',84);
    if(i===5) assert.equal(tiene('lengua'),false);
    db.prepare('UPDATE opiniones SET valoracion=85 WHERE id=?').run(second);
    if(i===5) assert.ok(tiene('lengua'));
    respuesta(id,'gabriel');respuesta(id,'gabriel');respuesta(id,'alexandre');
    if(i===5) assert.equal(tiene('maestre'),false);
    respuesta(id,'jorge');
    if(i===5) assert.ok(tiene('maestre'));
    voto(id,'jorge');voto(id,'manoel');
    if(i===7) assert.equal(tiene('espada','el-volante'),false);
    if(i===8) {
      assert.ok(tiene('espada','el-volante'));
      assert.equal(tiene('firma'),false);
      voto(id,'gabriel');voto(id,'gabriel');
      assert.ok(tiene('firma'));
    }
  }
  db.close();
});

test('Corresponsal, Cartógrafo, Gran Tenedor y menús exigen todas las dimensiones',()=>{
  const {db,local,plato,valorar,tiene}=mesa();
  for(let r=1;r<=5;r++) {
    const loc='r'+r;local(loc);
    for(let i=1;i<=6;i++) {
      const p=loc+'p'+i;plato(p,loc);valorar(p);valorar(p,'2025-01-02','jorge');
      if(r===2 && i===6) assert.equal(tiene('cartografo'),false);
      if(r===3 && i===1) assert.ok(tiene('cartografo'));
      if(r===4 && i===2) assert.equal(tiene('corresponsal'),false);
      if(r===4 && i===3) assert.ok(tiene('corresponsal'));
    }
  }
  assert.equal(tiene('tenedor'),false);valorar('r1p1','2025-07-01');assert.ok(tiene('tenedor'));
  for(let i=0;i<30;i++) {
    const fecha='2025-0'+(Math.floor(i/10)+1)+'-'+String(i%10+1).padStart(2,'0');
    db.prepare("INSERT INTO pringue(perfil_id,tipo,origen,detalle,base,puntos) VALUES('alexandre','menu',?,'Menú',2,2)").run('r1/'+fecha);
    assert.equal(tiene('menu','r1'),i===29);
  }
  db.close();
});

test('Madrid incluye el domingo 31 en el cambio de hora y las plantillas conservan el nombre del plato',()=>{
  const {db,plato,valorar}=mesa();plato('p');
  const id=valorar('p');
  for(const [stamp,day] of [['2024-03-30T22:30:00Z','2024-03-30'],['2024-03-31T22:30:00Z','2024-04-01'],
    ['2024-10-26T22:30:00Z','2024-10-27'],['2024-10-27T22:30:00Z','2024-10-27']]) {
    db.prepare('UPDATE opiniones SET creada_en=? WHERE id=?').run(stamp,id);
    assert.equal(db.prepare('SELECT dia FROM titulos_opiniones WHERE id=?').get(id)?.dia,day);
  }
  assert.equal(nombreTitulo('La Cátedra del [plato]','Cachopo'),'La Cátedra del Cachopo');
  assert.equal(nombreTitulo('La Voz de [restaurante]','Restaurante El Volante'),'La Voz de El Volante');
  db.close();
});
