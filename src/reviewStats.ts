import type { Opinion } from '../shared/domain';

// Lower bounds are inclusive. Never round a rating before choosing its band.
const bands = [
  { min: 90, range: '90–100', name: 'Los más entusiastas' },
  { min: 70, range: '70–89', name: 'Los satisfechos' },
  { min: 50, range: '50–69', name: 'Los indiferentes' },
  { min: 1, range: '1–49', name: 'Los detractores' },
] as const;

export function groupReviews(reviews: Opinion[]) {
  const groups = bands.map(band => ({ ...band, reviews: [] as Opinion[] }));
  for (const review of reviews) {
    groups.find(group => review.valoracion >= group.min)!.reviews.push(review);
  }
  return groups;
}

const limits = { minPeople: 3, established: 5, polarizedShare: .30, wide: 20, close: 12 };

function verdict(scores: number[]) {
  if (scores.length < limits.minPeople) return null;
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const deviation = Math.sqrt(scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length);
  const low = scores.filter(score => score < 50).length / scores.length;
  const high = scores.filter(score => score >= 70).length / scores.length;
  if (Math.min(low, high) >= limits.polarizedShare && deviation >= limits.wide) return 'Plato polarizante';
  if (deviation > limits.close) return 'Opiniones mixtas';
  return mean >= 70 ? 'Consenso positivo' : mean < 50 ? 'Consenso negativo' : 'Consenso intermedio';
}

// Only the consensus uses one score per person. All visits count in the chart and dish average.
export function consensus(reviews: Pick<Opinion, 'perfil_id' | 'valoracion'>[]) {
  const people = new Map<string, { sum: number; count: number }>();
  for (const review of reviews) {
    const person = people.get(review.perfil_id) ?? { sum: 0, count: 0 };
    person.sum += review.valoracion;
    person.count++;
    people.set(review.perfil_id, person);
  }
  const scores = Array.from(people.values(), person => person.sum / person.count);
  return {
    people: people.size,
    early: people.size >= limits.minPeople && people.size < limits.established,
    label: verdict(scores),
  };
}
