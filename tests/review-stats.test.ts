import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Opinion } from '../shared/domain';
import { consensus, groupReviews } from '../src/reviewStats';

function reviews(...scores: number[]): Opinion[] {
  return scores.map((valoracion, id) => ({
    id, valoracion, plato_id: 'p', perfil_id: String(id), nombre_visible: 'Autor', comentario: null,
    foto_clave: '', creada_en: '', actualizada_en: '',
  }));
}

test('Los tramos incluyen cada nota original una vez, sin redondear ni alterar el orden', () => {
  const values = reviews(70, 50, 1, 90, 100, 89.99, 69.99, 49.99, 99.5);
  const groups = groupReviews(values);
  assert.deepEqual(groups.map(g => g.reviews.map(r => r.valoracion)), [[90, 100, 99.5], [70, 89.99], [50, 69.99], [1, 49.99]]);
  assert.equal(new Set(groups.flatMap(g => g.reviews)).size, values.length);
  assert.deepEqual(groupReviews([]).map(g => g.reviews.length), [0, 0, 0, 0]);
  assert.equal(values[0].valoracion, 70);
});

test('El consenso solo se anuncia desde tres personas y se matiza hasta cuatro', () => {
  for (let n = 0; n <= 6; n++) {
    assert.deepEqual(consensus(reviews(...Array(n).fill(85))), {
      people: n, early: n === 3 || n === 4, label: n < 3 ? null : 'Consenso positivo',
    });
  }
});

test('El consenso pondera por persona mientras el gráfico conserva todas sus visitas', () => {
  const many = Array.from({length: 80}, (_, id) => ({...reviews(95)[0], id: id + 4}));
  assert.equal(consensus(many).label, null);
  const all = [...many, ...reviews(95, 10, 5)];
  assert.deepEqual(consensus(all), {people: 3, early: true, label: 'Plato polarizante'});
  assert.equal(groupReviews(all)[0].reviews.length, 81);
  assert.equal(consensus([...reviews(100, 50, 50), ...reviews(1)]).label, 'Consenso intermedio');
});

test('El consenso distingue dispersión, extremos y límites del promedio', () => {
  const label = (...values: number[]) => consensus(reviews(...values)).label;
  assert.equal(label(49, 48, 47), 'Consenso negativo');
  assert.equal(label(49, 50, 51), 'Consenso intermedio');
  assert.equal(label(69, 70, 71), 'Consenso positivo');
  assert.equal(label(58, 82, 58, 82), 'Consenso positivo');
  assert.equal(label(57, 83, 57, 83), 'Opiniones mixtas');
  assert.equal(label(40, 40, 80, 80), 'Plato polarizante');
  assert.equal(label(40, 41, 79, 80), 'Opiniones mixtas');
  assert.equal(label(5, 95, 95, 95), 'Opiniones mixtas');
  assert.equal(label(5, 5, 5, 60, 60, 60, 60, 95, 95, 95), 'Plato polarizante');
});
