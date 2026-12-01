import type { Env } from './env';
import { HttpError } from './errors';
import { groupScope } from './group';
import { encodePhoto, validatePhoto } from './photos';

const mediaPrefix = '/media/perfiles/';
const maxPortraitBytes = 48 * 1024;
export const portraitUrlColumn = `'${mediaPrefix}' || g.version || '/grande.jpg' AS foto_url`;
export const avatarUrlColumn = `'${mediaPrefix}' || f.version || '.jpg' AS avatar_url`;

export async function saveAvatar(env: Env, memberId: string, file: File) {
  await validatePhoto(file);
  const jpeg = await encodePhoto(file, env, 192, 'cover');
  let portrait = await encodePhoto(file, env, 512, 'cover', 78);
  if (portrait.byteLength > maxPortraitBytes) portrait = await encodePhoto(file, env, 320, 'cover', 66);
  const version = crypto.randomUUID();
  // D1 SQL exports encode blobs as hex. Limit each row independently so the
  // exported INSERTs remain within the statement size limit on restore.
  const previewWrite = env.DB.prepare(`INSERT INTO fotos_perfil(perfil_id, version, jpeg) VALUES (?, ?, ?)
    ON CONFLICT(perfil_id) DO UPDATE SET version=excluded.version, jpeg=excluded.jpeg`)
    .bind(memberId, version, jpeg);
  if (portrait.byteLength <= maxPortraitBytes) {
    const portraitWrite = env.DB.prepare('INSERT INTO fotos_perfil_grandes(version, jpeg) VALUES (?, ?)')
      .bind(version, portrait);
    await env.DB.batch([previewWrite, portraitWrite]);
  } else {
    await previewWrite.run();
  }
  return `${mediaPrefix}${version}.jpg`;
}

export async function readAvatar(request: Request, env: Env, version: string, large: boolean) {
  const joinPortrait = large ? 'JOIN fotos_perfil_grandes g ON g.version=f.version' : '';
  const row = await env.DB.prepare(`SELECT ${large ? 'g.jpeg' : 'f.jpeg'} AS jpeg FROM fotos_perfil f ${joinPortrait}
    JOIN perfiles p ON p.id = f.perfil_id
    WHERE f.version = ? AND p.grupo_id = ${groupScope}`).bind(version, env.RESTAURANT_ID).first<{ jpeg: number[] | ArrayBuffer }>();
  if (!row) throw new HttpError(404, 'No encontramos la foto de perfil.');
  return new Response(request.method === 'HEAD' ? null : new Uint8Array(row.jpeg), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
