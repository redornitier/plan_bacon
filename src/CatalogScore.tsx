import { score } from './catalogDisplay';

export const isOutstanding = (value: number | null) => value !== null && value >= 90;

export function CatalogScore({ value, kind }: { value: number; kind: 'review' | 'average' }) {
  const review = kind === 'review';
  return <span className={isOutstanding(value) ? 'catalog-score outstanding' : 'catalog-score'}
    aria-label={review ? `Nota: ${value} de 100` : undefined}>
    {!review && <span className="sr-only">Nota media: </span>}
    {score(value)}{review ? <small>/100</small> : <span className="sr-only"> de 100</span>}
  </span>;
}
