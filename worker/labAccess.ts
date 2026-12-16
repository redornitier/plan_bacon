import { charLength } from '../shared/domain';
import { HttpError } from './errors';
import { groupScope } from './group';

export const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export const reply = (data: unknown, status = 200) => Response.json(data, { headers, status });
export const missing = () => new HttpError(404, 'No encontramos esta página.');

// Read/write permissions are part of each SQL statement. A concurrent logout, account
// suspension or role change also applies to a request that was waiting for its body.
export const actor = `WITH actor AS (
  SELECT p.id,p.grupo_id,a.lab_nivel FROM sesiones s
  JOIN accesos a ON a.perfil_id=s.perfil_id JOIN perfiles p ON p.id=a.perfil_id
  WHERE s.huella=? AND s.vence>unixepoch() AND a.activo=1 AND a.lab_nivel IN (1,2,3)
    AND p.grupo_id=${groupScope}
)`;
export const actorGroup = '(SELECT grupo_id FROM actor)';
export const actorId = '(SELECT id FROM actor)';
export const isAdmin = 'EXISTS (SELECT 1 FROM actor WHERE lab_nivel=1)';
export type Query = (sql: string, ...args: unknown[]) => D1PreparedStatement;

export function content(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') || charLength(value) > limit) {
    throw new HttpError(400, `Introduce un texto válido de hasta ${limit} caracteres.`);
  }
  return value;
}

export function submissionId(value: unknown) {
  if (value === undefined) return crypto.randomUUID();
  if (typeof value !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) {
    throw new HttpError(400, 'Identificador de envío no válido.');
  }
  return value.toLowerCase();
}
