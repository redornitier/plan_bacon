// The legacy restaurant ID identifies this installation even after the venue is removed.
export const groupScope = '(SELECT grupo_id FROM grupos_app WHERE restaurante_base = ?)';
