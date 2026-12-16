# Plan Bacon: guía para trabajar en el repositorio

## Al iniciar cada chat

- Lee primero el [contexto de Plan Bacon](docs/CONTEXTO.md) y las entradas más recientes de [ESTADO.md](docs/ESTADO.md). Distingue lo que ya funciona de las propuestas pendientes antes de continuar con el encargo.
- Si cambia una decisión duradera o se resuelve una propuesta recogida en el contexto, actualiza `docs/CONTEXTO.md` en el mismo trabajo. Mantén el detalle de las publicaciones y pruebas en `docs/ESTADO.md`.

## Antes de cambiar código

- Lee `README.md`, `docs/ESTADO.md` y `docs/DOS_ORDENADORES.md`.
- La raíz de este repositorio es esta carpeta `plan-bacon`, no la carpeta superior del proyecto de ChatGPT.
- Consulta `git status` y respeta los cambios existentes. No sobrescribas trabajo del usuario ni restablezcas archivos ajenos al encargo.
- No dependas del historial de un chat: registra las decisiones y pendientes que afecten al siguiente trabajo en `docs/ESTADO.md`.

## Autorización y ejecución

- Una autorización del usuario basta para completar el encargo. No exigir una segunda confirmación ni detenerse entre pasos que ya están autorizados.
- Cuando el encargo incluya publicar, completar la implementación, las verificaciones y el despliegue sin volver a pedir permiso para publicarlo. Conservar el alcance solicitado y las preferencias registradas.
- Pedir aclaración solo cuando falte información imprescindible o se necesite ampliar el alcance. Los requisitos obligatorios de las herramientas siguen aplicándose; no añadir aprobaciones propias por rutina.

## Reglas del producto vigentes

- Un grupo con varios restaurantes. El catálogo, las fichas y las fotos son públicos. La portada muestra los platos del grupo por última opinión publicada, con el restaurante en cada tarjeta y un filtro opcional de local. No añadir restaurantes ficticios.
- `RESTAURANT_ID` identifica El Volante como referencia del grupo y destino de la API antigua. El catálogo general se acota al grupo y cada alta al restaurante elegido. Las fichas y opiniones comprueban la pertenencia al grupo.
- Las altas de platos y las valoraciones requieren una sesión validada por el servidor. Alexandre administra las personas y sus accesos. Mantener las credenciales fuera del repositorio.
- Cada perfil puede publicar tantas valoraciones como quiera por plato. La media cuenta todas las opiniones.
- Se edita cada opinión por su ID, plato y perfil. Nunca volver al límite de una opinión por persona.
- La ficha ordena por publicación más reciente o puntuación descendente; los empates de puntuación van por publicación.
- El catálogo usa la foto de la última opinión publicada, aunque se edite una anterior.
- Mantener la selección explícita de puntuación, la foto y el comentario obligatorios al publicar o editar, la normalización que conserva ñ y los reintentos sin duplicar envíos.

## Entornos y datos

- `pnpm setup` y `pnpm dev` usan D1/R2 locales. La semilla no contiene platos ni fotos de prueba.
- `wrangler.production.example.json` contiene identificadores de los recursos existentes de Plan Bacon, no credenciales.
- La copia activa `wrangler.production.json`, `.wrangler`, exportaciones, fotos de prueba y credenciales no se versionan.
- No crear nuevos recursos remotos al preparar otro ordenador. No publicar, ejecutar migraciones remotas ni modificar datos de producción salvo que el encargo lo autorice.
- No editar migraciones ya aplicadas: añadir una nueva y conservar los datos existentes.
- No guardar tokens, contraseñas, archivos de sesión o claves en Git ni copiarlos al otro ordenador.

## Verificación y entrega

- Usar Node y pnpm indicados en `.nvmrc` y `package.json`; conservar `pnpm-lock.yaml`.
- Para cambios de lógica: `pnpm check`, `pnpm test` y `pnpm build`. Para cambios de documentación, comprobar enlaces e instrucciones relevantes.
- Las pruebas de integración usan almacenamiento efímero. No hacer pruebas destructivas contra la web publicada.
- No cambiar acceso, añadir despliegue automático o crear un remoto GitHub sin un encargo que lo autorice.
- Actualizar `docs/ESTADO.md` al cerrar un cambio funcional o dejar un pendiente material.
