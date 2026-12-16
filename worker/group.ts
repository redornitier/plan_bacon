// The legacy restaurant ID identifies this installation even after the venue is removed.
export const groupScope = '(SELECT grupo_id FROM grupos_app WHERE restaurante_base = ?)';

export async function pringueActivo(env: import('./env').Env): Promise<boolean> {
  const activo = await env.DB.prepare(`SELECT pringue_activo FROM ajustes_grupo WHERE grupo_id=${groupScope}`)
    .bind(env.RESTAURANT_ID).first<number>('pringue_activo');
  return activo === 1;
}
