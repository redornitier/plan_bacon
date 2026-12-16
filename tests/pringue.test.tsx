import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Pringue } from '../src/Pringue';
import { progreso } from '../worker/pringue';

const umbrales = [0,2,6,10,16,22,30,38,46,54,64,74,86,98,110,124,138,152,168,184,202,220,240,260];

test('Los 24 niveles corresponden al saldo actual en ambos lados de cada umbral', () => {
  for (const [i,minimo] of umbrales.entries()) {
    const { nivel,siguiente } = progreso(minimo);
    assert.equal(nivel.numero,i+1);
    assert.equal(nivel.minimo,minimo);
    assert.equal(siguiente,umbrales[i+1] ?? null);
    if (i>0) assert.equal(progreso(minimo-1).nivel.numero,i);
  }
  assert.equal(progreso(16).nivel.titulo,'Espátula en prácticas');
  assert.equal(progreso(999).nivel.titulo,'Maestre del Bacon');
  assert.equal(progreso(999).siguiente,null);
});

test('La guía pública enseña todos los importes y solo los títulos del primer tramo', () => {
  const pagina = renderToStaticMarkup(<Pringue entrar={() => {}}/>);
  for (const minimo of umbrales) assert.equal(pagina.includes(progreso(minimo).nivel.titulo),minimo<=10);
  for (const texto of ['+1','2 + N','+2','−1','Recibir un 👍','Recibir un 👎','Nombre de plato incorrecto','Valoración no válida','4 puntos en total','Hay 24 niveles']) {
    assert.ok(pagina.includes(texto),texto);
  }
});
