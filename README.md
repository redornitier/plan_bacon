# Plan Bacon

Plan Bacon v0.12 permite consultar y valorar platos de varios restaurantes y añadir el menú del día manualmente. La web usa React, TypeScript y Vite en un Worker de Cloudflare, con D1 para los datos y R2 Standard para las fotos. **[Abrir Plan Bacon](https://plan-bacon.plan-bacon.workers.dev)**

**[Empezar un chat de Plan Bacon](docs/CONTEXTO.md)** · El documento de contexto reúne las decisiones de producto y diseño, las ideas abiertas y una guía del código y las pruebas.

## Continuar desde GitHub u otro ordenador

Repositorio: [redornitier/plan_bacon](https://github.com/redornitier/plan_bacon), rama `main`. La raíz del repositorio es esta carpeta `plan-bacon`. Lee [la guía de dos ordenadores](docs/DOS_ORDENADORES.md) y [el estado actual](docs/ESTADO.md) antes de continuar. `AGENTS.md` contiene las reglas para nuevos chats de Codex.

Se versionan código, migraciones, semilla, pruebas, documentación, versiones de herramientas y `wrangler.production.example.json`. El ejemplo contiene solo identificadores de los recursos ya publicados, no credenciales. La configuración activa de producción, las sesiones, las bases locales y las copias quedan excluidas. GitHub Actions ejecutará las comprobaciones al subir cambios; el despliegue sigue siendo manual.

## Arrancar en local

Requisitos: Node.js 22.12 o posterior y pnpm 11.25 o posterior. La versión usada aquí fue Node 22.22.1 y pnpm 11.25.0. Se incluye `pnpm-lock.yaml`; no hace falta una cuenta de Cloudflare para trabajar en local.

Desde este directorio:

```sh
pnpm install --frozen-lockfile
pnpm setup
pnpm dev
```

Abrir <http://127.0.0.1:5173>. El catálogo, los platos, las valoraciones y las fotos se pueden consultar directamente. Para añadir un plato o publicar una opinión, elige tu perfil e introduce tu PIN. Después de entrar se abre la acción que pediste. La opción «Recordarme» conserva la sesión durante 90 días. En un dispositivo compartido, desmárcala o usa «Cerrar sesión» en el menú de tu avatar.

`pnpm setup` aplica las migraciones de `migrations/` y `scripts/seed.sql`. La migración `0002_multiple_opinions.sql` conserva las opiniones anteriores y elimina el límite de una opinión por perfil y plato. La carga inicial se puede repetir: no borra ni sustituye los datos existentes. El grupo es `plan-bacon`, el restaurante `el-volante`. Los platos y las opiniones no forman parte de la carga inicial.

Para la prueba de fotos, con el servidor arrancado, ejecutar en otra terminal:

```sh
pnpm demo
```

El script crea «Prueba local de fotos», guarda dos imágenes **de muestra local**, firma como Alexandre y Manoel con 60 y 80, vuelve a pedir la ficha y recupera las fotos desde R2. En un plato de prueba sin otras opiniones, la media es 70 y el total 2. Recupera las dos opiniones de muestra por su ID. Las imágenes son ilustraciones de prueba, no fotos de comida real. Los archivos se generan en `test-output/fixtures/`. El script rechaza destinos que no sean localhost. Repetirlo recupera las mismas opiniones de demostración, sin duplicarlas; usar solo en un entorno de prueba.

D1 y R2 locales viven en `.wrangler/state/`. No se suben a Cloudflare ni se incluyen en el código entregado. Reiniciar `pnpm dev` conserva esos datos. Para comenzar una prueba desde cero, parar el servidor y **mover** `.wrangler/state` a una copia fuera de esa carpeta antes de repetir `pnpm setup`. No tocar esa carpeta con el servidor en marcha.

## Verificar

```sh
pnpm check
pnpm test
pnpm build
```

Las pruebas usan bases D1 y buckets R2 efímeros de Miniflare, aislados de los datos de desarrollo. Procesan imágenes reales JPEG, PNG y WebP. Los errores que aparecen en el registro durante los casos de fallo son intencionados. La entrada que inyecta fallos está en `tests/test-worker.ts` y **no forma parte del Worker publicado**.

Para comprobar la compilación servida, parar `pnpm dev` y ejecutar `pnpm preview`. Vite mostrará la dirección. El informe de aceptación, sus límites y el guion de prueba en móviles están en [docs/VERIFICACION.md](docs/VERIFICACION.md).

## Qué incluye

**[Bacon Lab y sus agentes](BACON_LAB.md)** · La [web principal](https://plan-bacon.plan-bacon.workers.dev/#/bacon-lab) incorpora preparación de prompts para Codex, informes y un registro de hallazgos con decisiones. Para actualizar una instalación local existente, aplicar `pnpm db:migrate` antes de arrancar. Las migraciones 0018 y 0019 conservan los permisos del grupo y no activan servicios externos.

La [auditoría y guía de interfaz](docs/REDISENO.md) describe la navegación, las decisiones de diseño y la validación de la versión local.

- **Títulos y Pringue.** En «Mi perfil → Mis títulos y firma» cada persona elige cómo firmar sus valoraciones. El ajuste «Administrar la mesa → Pringue» controla la visibilidad de los puntos, niveles, marcos y guía. Con Pringue desactivado se siguen desbloqueando títulos.
- Menú del día por restaurante. Desde el catálogo, abre «Añadir» y elige «Añadir menú de hoy» o «Editar menú de hoy». Escribe el primer plato o búscalo en el catálogo del restaurante, y usa «Añadir al menú» para completar la lista. Puedes corregir o quitar cualquier plato antes de publicar el menú. Cuando un nombre se parece a una ficha, se puede vincular a esa ficha o crear un plato. Los borradores conservan los nombres y los vínculos en el dispositivo.
- «Publicar menú de hoy» guarda los nombres nuevos en el catálogo, incluso si siguen sin opiniones. Las equivalencias confirmadas se recuerdan en ese local. La etiqueta «En el menú de hoy» y el filtro «Solo menú de hoy» usan la fecha de Madrid. Al corregir el menú o cambiar de día, los platos conservan su ficha y sus valoraciones.
- Notificaciones privadas desde la campana, el menú del avatar o «Mi perfil». La campana muestra el número de entradas sin leer. La bandeja permite filtrarlas y marcarlas como leídas hasta el momento de la consulta. La bandeja muestra los «Me gusta» recibidos, las nuevas valoraciones en platos que ya has valorado y las respuestas de otras personas a tus valoraciones o a hilos donde ya has escrito. Cada aviso de respuesta abre y resalta el mensaje concreto. Puedes silenciar y reactivar los avisos de un plato.
- En **Notificaciones → Avisos en este móvil** puedes activar Web Push, elegir respuestas, valoraciones agrupadas por plato y «Me gusta», enviar una prueba o desactivarlo. Al activarlo se seleccionan las respuestas. En Chrome para Android, toca el botón y permite los avisos. En iPhone, desde iOS 16.4, usa **Compartir → Añadir a pantalla de inicio** en Chrome o Safari y activa el permiso desde el icono de Plan Bacon.
- Perfiles con PIN de tres cifras que cada persona puede cambiar en **Mi perfil**. El servidor identifica al autor mediante una cookie HttpOnly y comprueba que cada edición corresponde a una opinión propia.
- Portada de platos de todo el grupo. Cada tarjeta muestra el restaurante, la foto de la última opinión, la media y el número de opiniones. La búsqueda por nombre conserva la ñ e ignora las tildes de las vocales. El directorio público `#/restaurantes` da prioridad a los locales con menú de hoy y permite entrar en la carta o en el menú. Tanto el directorio como el selector incluyen los locales activos que todavía están vacíos.
- El orden inicial sigue la fecha de la última opinión publicada. Si dos publicaciones coinciden en el tiempo, su ID decide el orden. Los platos sin opiniones quedan al final por nombre. La búsqueda y el orden se conservan al filtrar por restaurante y al volver de una ficha.
- «Añadir plato» pide primero el nombre y después un restaurante. Desde un catálogo filtrado, el local aparece seleccionado y se puede cambiar. Las coincidencias se buscan solo en el restaurante elegido. Si el nombre o un alias coincide exactamente, se ofrecen enlaces para ver el plato o valorarlo.
- El catálogo ofrece cuadrícula y lista compacta. La pestaña recuerda la vista. Con texto normal se ven dos columnas en móvil, tres desde 704 px y cuatro desde 1060 px. Con texto ampliado la cuadrícula puede bajar a una columna. El buscador y «Solo menú de hoy» están a la vista. «Filtros» reúne el restaurante y el orden hasta que caben directamente en la barra (1072 px). Una búsqueda, un restaurante concreto o el menú de hoy dejan paso a los resultados y ocultan el carrusel. Las notas van junto al texto, fuera de las fotos. En «La mesa opina» se muestra la nota de la visita y en la cuadrícula y la lista, la media. El fondo es oscuro por debajo de 90 y dorado a partir de 90, antes de redondear. «De lo mejor» se reserva a los platos con media real de al menos 90. También se puede ordenar por número de opiniones, con empates por media y nombre.
- Alta con sugerencias y resolución de altas simultáneas: un conflicto devuelve HTTP 409 y la ficha existente.
- Varias opiniones por perfil y plato, cada una con foto, puntuación explícita de 1 a 100 y comentario obligatorios. El comentario admite hasta 500 caracteres. Se puede editar y reintentar el envío.
- Formulario dedicado en `#/platos/ID/valorar` y edición en `#/platos/ID/opiniones/ID/editar`. Al crear un plato se abre directamente su primera valoración. Borradores locales por plato, perfil y opinión: nota, comentario, archivo completo de foto y clave de envío. Se pueden continuar o descartar con confirmación desde la ficha.
- El slider tiene una pista de 32 px con esmalte de pimentón y un reflejo breve al soltarlo. El borde dorado del plato gana brillo con cada punto. Admite teclado y movimiento reducido, y mantiene el repertorio de frases durante cada gesto. Una nueva opinión empieza sin nota elegida. Tras elegirla se puede afinar de punto en punto con los botones de restar y sumar.
- Fichas con selector de orden por fecha de publicación (más recientes primero, por defecto) o puntuación (mayor primero, con empates por fecha); una edición cambia `actualizada_en` y conserva `creada_en`. El identificador incremental resuelve publicaciones en el mismo milisegundo. La miniatura corresponde a la última opinión publicada, aunque se edite una anterior.
- La ficha comienza en «Fotos y lista» y recuerda la vista elegida en ese navegador por separado para cada perfil y para visitantes. «Tarjetas» reúne cada foto con su valoración. Los enlaces a opiniones y respuestas abren «Tarjetas» y enfocan su destino sin sobrescribir la elección. Al cambiar de vista se conservan el orden, los hilos y las respuestas en curso. La cabecera reúne la media, el total y «Valorar plato». Con una foto ampliada se recorre la galería con los botones, las flechas del teclado o un gesto horizontal. Atrás cierra el visor en un solo paso.
- «Radiografía del plato» distribuye todas las valoraciones de 1 a 100 en cuatro tramos con límites inferiores inclusivos en 1, 50, 70 y 90. Dentro de cada grupo se respeta el orden elegido. La nota oficial cuenta cada visita. Solo el consenso da el mismo peso a cada persona, usando su media sin redondear. Con menos de tres personas no hay conclusión. Con tres o cuatro se indican «Primeras impresiones».
- El plato se considera polarizante con una desviación típica poblacional de al menos 20 puntos y al menos el 30 % de las personas en cada extremo (menos de 50 y desde 70). Una desviación de hasta 12 puntos indica consenso, positivo desde 70 de media entre personas, negativo por debajo de 50 e intermedio en los demás casos. El resto de distribuciones se consideran mixtas.
- La firma bajo el nombre enlaza con la [guía pública de títulos](https://plan-bacon.plan-bacon.workers.dev/#/titulos). `GET /api/titulos` solo devuelve la clave, el nombre y la regla de cada título. La gestión de la firma y el progreso individual siguen en «Mis títulos y firma».
- Cada valoración original tiene un hilo público. «Responder» abre la conversación en la ficha y cada tarjeta del carrusel de portada abre el hilo de esa valoración. Con sesión se pueden publicar respuestas de hasta 500 caracteres y votar. Cada 👍 aporta un punto de Pringue a quien firmó la valoración y cada 👎 resta uno, con el mínimo habitual de cero. Cambiar o retirar un voto actualiza su efecto. Solo las valoraciones originales puntúan y cuentan en el total del plato.
- Estados de catálogo vacío, búsqueda sin resultados, plato sin opiniones, carga y error. Controles de cámara y galería separados; diseño revisado a 360 px.

## Arquitectura y fotos

El menú del día se introduce manualmente. El editor admite nombres nuevos y fichas del catálogo, conserva borradores por perfil, restaurante y fecha, y solo publica al confirmar. La lectura automática de imágenes queda aplazada; el motor OCR y sus recursos ya no forman parte de la aplicación. El alcance pendiente está registrado en [el estado del proyecto](docs/ESTADO.md#pendiente-lectura-automática-de-menús).

La migración `0004_menu_del_dia.sql` añade las tablas de menús, sus líneas y los nombres alternativos. Ejecutar `pnpm db:migrate` para actualizar una instalación local. Al publicar esta versión, aplicar la migración al entorno de destino antes de desplegar el Worker. La confirmación guarda los cambios juntos y comprueba la versión que abrió cada persona, para que dos ediciones simultáneas se puedan revisar.

```text
src/             Interfaz React y llamadas a la API
shared/          Tipos, normalización, filtros y ordenación compartidos
worker/          API, validación, procesamiento y almacenamiento de fotos
migrations/      Esquema D1 y restricciones
scripts/         Semilla, demostración, mantenimiento y publicación
tests/           Integración con D1/R2/Images locales y pruebas del formulario
docs/            Verificación y captura de pantalla
```

El nombre normalizado conserva la `ñ`, incluso si llega como caracteres Unicode separados. Se recortan los extremos, se compactan los espacios y se eliminan los acentos de las vocales. La misma función sirve para buscar, detectar duplicados y renombrar mediante mantenimiento. D1 exige unicidad de `(restaurante_id, nombre_normalizado)` y del identificador de solicitud de cada alta de opinión, puntuaciones enteras de 1 a 100, foto no vacía, claves foráneas y límites de texto. La API comprueba además que el perfil pertenece al grupo del restaurante.

**Dependencia adicional: Cloudflare Images, solo para transformar.** El binding `IMAGES` valida la decodificación y genera JPEG de hasta 1600 px y miniatura de hasta 400 px por el lado mayor. No se almacena nada en el producto Images: los dos resultados viven en R2. Se comprueba el MIME y la firma binaria; se rechazan los archivos corruptos y los de más de 10 MiB (10 × 1024² bytes, mostrados como 10 MB en la interfaz). El cuerpo tiene un límite efectivo incluso sin `Content-Length`. Después de recodificar se retiran los segmentos EXIF/GPS, XMP, ICC y comentarios; el original nunca se guarda.

Se ha seguido el [binding oficial de Images](https://developers.cloudflare.com/images/optimization/binding/), que tiene una simulación local sin consumo remoto. Esa simulación no reproduce todas las transformaciones de producción: la orientación de fotos de cámara y la fidelidad final deben comprobarse en CA-11.

Cada subida de foto de una opinión obtiene una clave aleatoria e inmutable con `full.jpg` y `thumb.jpg`. Solo cuando ambos objetos están guardados se actualiza D1. Cada nueva opinión se inserta de forma independiente. El formulario genera una clave de solicitud que conserva al reintentar: la base solo impide duplicar ese mismo envío; una nueva valoración recibe otra clave. La edición usa el ID de la opinión, el plato y el perfil activo; puede conservar o sustituir la foto y no modifica las demás opiniones del autor. Dos ediciones simultáneas de la misma opinión conservan la foto vigente si no se envía una nueva; en puntuación y comentario prevalece la última escritura confirmada. La media y el total cuentan todas las opiniones, aunque sean del mismo perfil.

No existe una transacción distribuida entre R2 y D1. Por eso **no se borran fotos durante un guardado**, tampoco cuando D1 devuelve un error: podría haberse confirmado la escritura antes de perderse la respuesta. El reintento conserva foto, puntuación y comentario mientras el formulario siga abierto. Una respuesta perdida después de confirmar D1 puede dejar ya visible la nueva opinión; reintentar confirma ese mismo envío sin duplicarlo. Si ya se confirmó, se recupera lo guardado en ese envío; para modificarlo después se utiliza «Editar mi valoración». La limpieza periódica de objetos no referenciados se describe abajo. Los borradores se guardan automáticamente en IndexedDB, incluida la foto original como Blob; sobreviven a recargas y cierres en el mismo navegador y dispositivo, mientras este conserve sus datos. La foto y los campos se confirman en una misma transacción y solo se reescribe el archivo al cambiarlo, no en cada movimiento del slider. El borrador conserva la clave de solicitud y se retira después de confirmar la publicación. Las ediciones tienen borradores propios, separados de las nuevas opiniones. Si el almacenamiento falla, se muestra el error, se ofrece reintentar y se advierte antes de salir; nunca se anuncia como guardado. No hay sincronización de borradores entre dispositivos ni garantía ante limpieza de datos, navegación privada, falta de espacio o expulsión de almacenamiento por el navegador. No se promete arranque o publicación sin conexión.

Las consultas calculan las medias desde las opiniones guardadas. El cliente carga el catálogo completo del grupo y aplica la búsqueda, el filtro y el orden en memoria. La API usa `no-store`; las fotos inmutables usan caché larga. La aplicación sirve DM Sans variable desde su propio dominio, en redonda y cursiva.

## Publicar y mantener la web existente

Estos pasos quedan documentados para repetir el despliegue o recuperarlo. En esta instalación ya se han creado los recursos, aplicado ambas migraciones y publicado el Worker; el usuario ha confirmado el aviso de gasto de 1 USD. La configuración local usa un UUID D1 de relleno; `pnpm deploy` se detiene si falta una configuración de producción válida.

1. Iniciar sesión en Cloudflare, activar R2 y configurar su método de pago. Verificar la disponibilidad del binding Images y sus condiciones en esa cuenta. No contratar planes automáticamente. El binding de producción y el tratamiento de fotos deben verificarse antes de dar la web al equipo.
2. Para un despliegue nuevo en otra cuenta, autenticar Wrangler y crear recursos propios. **Si estás preparando otro ordenador para la web ya publicada, sigue la guía de dos ordenadores y reutiliza los recursos existentes; no repitas estos comandos de creación.**

   ```sh
   pnpm exec wrangler login --scopes account:read user:read workers:write workers_scripts:write d1:write
   pnpm exec wrangler d1 create plan-bacon
   pnpm exec wrangler r2 bucket create plan-bacon-photos
   ```

   Crear el bucket en **Standard**, sin acceso público directo ni reglas de caducidad global. Si ese nombre no está disponible, elegir otro y usarlo en el paso siguiente.

3. Con el `database_id` devuelto por Cloudflare:

   ```sh
   pnpm configure:production UUID_D1_REAL plan-bacon-photos
   ```

   Se crea `wrangler.production.json` y se mantiene intacta la configuración local. El script no sobrescribe un archivo existente. Si la cuenta requiere `account_id`, añadirlo a esa configuración. Los identificadores no son secretos; no poner tokens en el archivo ni en el repositorio.

4. Preparar **solo** la base remota con la semilla del restaurante y los cuatro perfiles:

   ```sh
   pnpm exec wrangler d1 migrations apply DB --remote --config wrangler.production.json
   pnpm exec wrangler d1 execute DB --remote --config wrangler.production.json --file scripts/seed.sql
   pnpm accesos --remote
   ```

   No copiar `.wrangler/state`, las pruebas ni `test-output` a producción. Los flags `remote: false` del archivo controlan la emulación de desarrollo, no anulan los comandos explícitos `--remote` ni los recursos vinculados al desplegar.

5. Configurar el aviso de gasto antes de publicar. En la cuenta: **Manage Account → Billing → Billable Usage → Create budget alert**. Nombrarlo «Plan Bacon / R2», elegir con el responsable un umbral y comprobar el correo destinatario. Según la [documentación de alertas de presupuesto](https://developers.cloudflare.com/billing/manage/budget-alerts/), la alerta se aplica al gasto variable de **toda la cuenta**, no solo a ese bucket, y no es un tope de gasto. Revisar también las métricas de R2 y de Images. Este paso requiere la cuenta y queda pendiente.

6. Verificar y publicar:

   ```sh
   pnpm test
   pnpm deploy:dry
   pnpm deploy
   ```

   `deploy:dry` compila con los identificadores de producción y prepara el Worker sin publicarlo. `deploy` hace la misma compilación y publica los assets y la API. La dirección inicial será la `workers.dev` que devuelva Wrangler. El script usa `dist/plan_bacon/wrangler.json`, generado por Vite con los bindings correctos. Una compilación local posterior vuelve a usar la configuración local; no desplegar manualmente un `dist` local.

7. Desde la dirección publicada, repetir la prueba con dos móviles, revisar orientación y metadatos de las fotos, puntuaciones y firmas después de recargar. Completar CA-11 y registrar resultado y dispositivos en `docs/VERIFICACION.md`.

La integración React/Vite y la separación de recursos siguen las guías de [React en Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/) y [desarrollo local](https://developers.cloudflare.com/workers/local-development/).

### Dimensionamiento del piloto

Ejemplo de presupuesto de uso, no medición de tráfico real: 4 personas × 8 comidas/mes × 2 fotos = 64 subidas al mes. Dos versiones por subida son aproximadamente 128 transformaciones y 128 escrituras R2. Incluso estimando 1 MB por pareja de imágenes serían unos 64 MB nuevos/mes antes de limpiar las sustituciones. Las consultas sirven las versiones ya guardadas; no vuelven a transformar la imagen.

En la documentación consultada el 10 de noviembre de 2026, [R2 Standard](https://developers.cloudflare.com/r2/pricing/) incluye 10 GB-mes, un millón de operaciones A y diez millones B; [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) incluye cinco millones de filas leídas y 100.000 escritas al día; [Images Free](https://developers.cloudflare.com/images/pricing/) anuncia 5.000 transformaciones únicas al mes. Son cupos compartidos por la cuenta, no una garantía de coste cero. La guía de subida de Images aún menciona una suscripción Paid como prerrequisito: **confirmar la habilitación real del binding en la cuenta antes de publicar**. El código no activa suscripciones. La limpieza evita acumular indefinidamente las fotos sustituidas.

## Administrar la mesa

El panel se abre desde el menú del avatar o desde **Mi perfil → Administrar la mesa**. El servidor comprueba los permisos para cada operación.

- **Personas.** Archivar cierra las sesiones y conserva el nombre y las aportaciones. Restaurar entrega un PIN nuevo. Al eliminar una persona desaparecen su acceso y su foto de perfil. Sus platos y opiniones se conservan con la firma «Persona eliminada».
- **Platos.** Se puede corregir el nombre, archivar, restaurar, eliminar o unir dos fichas del mismo restaurante. La fusión conserva las opiniones, fotos, nombres alternativos y apariciones en los menús. El borrado definitivo muestra el recuento de opiniones que se eliminarán.
- **Valoraciones.** Abre la ficha directamente o desde **Platos → Gestionar → Ver valoraciones**. Solo la administración de la mesa ve la papelera junto a la nota de cada visita, también en fichas archivadas. Comprueba el plato, la firma, la fecha, la nota y el comentario antes de pulsar «Sí, borrar». Si la opinión ha cambiado, actualiza la ficha y vuelve a revisarla.
  - El borrado es definitivo. Desaparecen esa visita, sus respuestas, votos, avisos y el movimiento de Pringue asociado. Los títulos ganados se conservan. Se actualizan la media, el recuento y la foto de portada. La ficha se conserva aunque se quede sin valoraciones.
  - `POST /api/admin/opiniones/:id/eliminar` requiere una sesión de administración y comprueba el grupo, `plato_id`, `autor_id` y `actualizada_en` en la misma transacción del borrado. Las fotos sin referencias dejan de servirse desde el Worker. Los archivos de R2 se retiran en la limpieza de mantenimiento habitual.
- **Restaurantes.** Se pueden añadir, renombrar, archivar, restaurar o eliminar. Al archivar un local se conserva su historial y se cierran las nuevas aportaciones. Al restaurarlo, los platos archivados individualmente siguen archivados. El borrado definitivo incluye sus platos, opiniones y menús.

En instalaciones existentes, aplicar las migraciones 0006 y 0007 antes de desplegar el panel. La limpieza de objetos de fotos sin referencias sigue el procedimiento de mantenimiento de R2.

El panel está publicado en Plan Bacon desde el 25 de noviembre de 2026; las dos migraciones ya están aplicadas en producción.

## Mantenimiento fuera de la app

Hacer una copia antes de modificar producción y usar explícitamente `--local` o `--remote`. La herramienta se niega a ejecutar sin uno de esos flags. El modo remoto requiere `wrangler.production.json` y las credenciales de Wrangler.

### Varios restaurantes

El identificador de El Volante sigue siendo el destino de las rutas antiguas. La migración 0006 conserva la asociación de la instalación con el grupo aunque el administrador elimine ese restaurante.

El catálogo general usa `#/` y `GET /api/catalogo` para leer solo platos del grupo. El alta general usa `#/anadir-plato`. La navegación por restaurante usa `#/restaurantes/ID` y `#/restaurantes/ID/nuevo`. Los enlaces guardados `#/platos/ID` siguen funcionando y la ficha resuelve su restaurante; `#/nuevo` se mantiene como acceso antiguo al alta en El Volante. La API ofrece `GET /api/restaurantes`, `GET /api/restaurantes/ID` y `GET/POST /api/restaurantes/ID/platos`. `/api/platos` sigue limitado a El Volante por compatibilidad. Las rutas de opiniones conservan sus IDs y verifican el restaurante y el grupo antes de leer o escribir.

También se puede añadir un restaurante mediante el procedimiento de mantenimiento.

```sh
pnpm maintain --local add-restaurant "Nombre del restaurante"
# Solo cuando esté autorizado añadirlo a la web compartida:
pnpm maintain --remote add-restaurant "Nombre del restaurante"
```

Se crea un restaurante vacío en `plan-bacon`, con un ID nuevo. El comando no es idempotente: ejecutarlo una sola vez y conservar el ID devuelto. Aparece en el filtro y en el formulario de alta al recargar. No crea platos ni modifica los demás locales. `rename-dish` también funciona con platos de cualquier restaurante del grupo.

### Gestionar personas y PIN

Cada persona puede abrir **su avatar → Mi perfil → Cambiar mi PIN**, introducir su PIN actual y elegir tres cifras, incluidos los ceros iniciales. Al guardarlo conserva la sesión de ese dispositivo y se cierran las demás. Quien aún tenga un PIN de seis cifras puede elegir **Tengo un PIN de 6 cifras** al entrar y sustituirlo por el nuevo en ese momento. Una sesión que ya estaba abierta también permite hacerlo desde el perfil.

En **Mi perfil** puedes subir, cambiar o quitar tu foto. Al tocar el nombre o el avatar de una valoración se abre el perfil público de su autor con la foto ampliada o su inicial. Las personas que han iniciado sesión pueden dar o retirar un «Me gusta» al perfil. Solo su titular puede consultar los nombres en **Mi perfil → Me gusta recibidos**. El perfil público muestra a cada visitante únicamente el estado de su propio corazón.

Las migraciones `0005_fotos_de_perfil.sql` y `0008_me_gusta_perfil.sql` habilitan la foto y los «Me gusta» privados. D1 guarda la miniatura y, desde la versión social, una imagen de mayor resolución al subir o cambiar la foto. Los perfiles con fotos anteriores siguen usando su miniatura. Los «Me gusta» pertenecen al perfil y se conservan al cambiar la foto.

Alexandre puede abrir **Mi perfil → Administrar la mesa → Personas** para añadir a alguien, cambiar su nombre, generar un PIN o archivar su acceso. La pantalla muestra el PIN recién emitido una sola vez para entregárselo a su titular en privado. Generar un nuevo PIN o desactivar una cuenta revoca las sesiones de esa persona. Sus platos, autoría y opiniones se conservan. Una cuenta desactivada se puede reactivar con un nuevo PIN.

La migración 0003 añade las tablas de accesos y sesiones. `pnpm setup` prepara los cuatro perfiles iniciales en local. Para producción, después de aplicar las migraciones, `pnpm accesos --remote` prepara solo los accesos que falten. Estos comandos conservan los PIN ya asignados. Guardan el PIN inicial de cada perfil en un archivo privado independiente en `~/.config/plan-bacon/accesos/local/` o `~/.config/plan-bacon/accesos/produccion/`. Los PIN que se restablecen desde la web sustituyen al inicial. Los archivos de entrega quedan fuera del proyecto y del sitio publicado.

Los nuevos archivos de entrega se llaman `<perfil>-3.txt`. Si cambiaste los PIN locales de Alexandre o Manoel, `pnpm demo` acepta sus valores actuales mediante las variables privadas `PLAN_BACON_DEMO_PIN_ALEXANDRE` y `PLAN_BACON_DEMO_PIN_MANOEL`.

Los accesos usan un verificador PBKDF2 por perfil y un límite de cinco intentos por ventana de quince minutos. La cookie de sesión es Secure, HttpOnly y SameSite=Lax. Sin «Recordarme», la cookie dura la sesión del navegador y el servidor la admite durante un máximo de un día. Cerrar sesión revoca esa sesión en el servidor.

### Revisar o corregir un plato

Obtener el ID de la URL de su ficha (`#/platos/ID`). Revisar primero sus opiniones:

```sh
pnpm maintain --local inspect-dish ID_DEL_PLATO
pnpm maintain --local rename-dish ID_DEL_PLATO "Croquetas caseras de jamón"
```

Para producción, cambiar `--local` por `--remote`. El renombrado actualiza nombre y nombre normalizado mediante la función compartida. Mantiene el ID y todas las opiniones. Si el nombre normalizado coincide con otro plato, D1 rechaza la corrección y conserva el anterior. Los nombres con apóstrofos se escapan de forma segura; no se interpolan en comandos de terminal.

### Resolver duplicados con opiniones

No hay fusión ni borrado automático. Las coincidencias aproximadas pueden ser platos distintos. Procedimiento:

1. Parar temporalmente las escrituras del equipo y exportar D1; anotar las dos fichas y las claves de foto. Revisar ambas con `inspect-dish`.
2. Si solo es un nombre incorrecto, renombrar la ficha correcta sin mover sus opiniones.
3. Si son realmente el mismo plato del mismo restaurante, elegir el ID a conservar y revisar todas sus opiniones, nombres alternativos y apariciones en menús. Se pueden conservar varias opiniones del mismo perfil.
4. Con ambos IDs revisados, preparar un archivo SQL de mantenimiento para mover todas las opiniones y retirar la ficha duplicada:

   ```sql
   UPDATE opiniones SET plato_id = 'ID_DESTINO' WHERE plato_id = 'ID_ORIGEN';
   UPDATE menu_platos SET plato_id = 'ID_DESTINO' WHERE plato_id = 'ID_ORIGEN';
   UPDATE platos_alias SET plato_id = 'ID_DESTINO' WHERE plato_id = 'ID_ORIGEN';
   DELETE FROM platos WHERE id = 'ID_ORIGEN';
   ```

   Ejecutar el archivo revisado con `wrangler d1 execute DB --file archivo.sql` y el entorno explícito; en remoto, añadir `--config wrangler.production.json`. Si el primer paso falla, detenerse e inspeccionar antes de continuar. La clave foránea impide eliminar una ficha que siga teniendo opiniones. Los IDs y las claves de solicitud de las opiniones se conservan.
5. Volver a consultar la ficha conservada, sus firmas, sus fotos y el resumen. Las fechas de publicación y las claves de foto no se cambian en el movimiento. Reanudar el uso.

### Copias y recuperación

```sh
mkdir -p backups
pnpm exec wrangler d1 export DB --local --output backups/d1-local.sql
pnpm exec wrangler d1 export DB --remote --config wrangler.production.json --output backups/d1-production.sql
```

Dar nombres fechados a las copias para no sobrescribir la última buena. Para restaurar, probar primero el SQL exportado en una base nueva y vacía, sin aplicar antes la migración (la exportación ya contiene el esquema). Comparar recuentos y abrir las fichas antes de sustituir la base utilizada por el Worker. D1 tiene opciones de Time Travel según plan; comprobar su ventana en la cuenta. La exportación de D1 incluye las fotos de perfil y los «Me gusta» privados. Para respaldar las fotos de las opiniones, copiar también los objetos de R2 mediante el dashboard o una herramienta S3 autorizada. Conservar sus claves y comprobar una restauración de ambos conjuntos. Para las copias locales, parar el servidor y copiar `.wrangler/state` completo.

Después de la migración 0006, revisar también el orden del SQL exportado. La exportación comprobada el 25 de noviembre coloca `CREATE VIEW admin_comprobacion` y `CREATE VIEW platos_archivados` después de los triggers, y la restauración directa falla porque `admin_comprobar` necesita su vista. Conservar el archivo original y, en una copia para restaurar, mover los dos bloques completos `CREATE VIEW` delante del primer `CREATE TRIGGER`, sin cambiar los datos ni las demás sentencias. Probar esa copia en una base aislada y comprobar `PRAGMA integrity_check` y `PRAGMA foreign_key_check` antes de usarla para recuperar datos.

### Fotos antiguas y subidas incompletas

Mensualmente, o si crece el almacenamiento:

1. Exportar D1 y respaldar R2. Pausar nuevas escrituras durante la revisión y limpieza.
2. Obtener las claves en uso:

   ```sql
   SELECT DISTINCT foto_clave FROM opiniones ORDER BY foto_clave;
   ```

3. Compararlas con los prefijos UUID del bucket. Cada clave activa debe conservar **ambos** objetos, `UUID/full.jpg` y `UUID/thumb.jpg`.
4. Revisar únicamente objetos que tengan más de 7 días y cuyo UUID **no esté referenciado** en D1. Volver a verificar la ausencia inmediatamente antes de borrarlos; conservar las copias. Una subida fallida puede tener solo uno de los dos archivos.
5. Borrar exclusivamente los objetos revisados mediante el dashboard R2 o `wrangler r2 object delete BUCKET/UUID/full.jpg --remote` y su miniatura. No aplicar una regla de caducidad a todo el bucket: también borraría fotos vigentes. En local, usar el bucket local y `--local`.

La limpieza es intencionadamente externa y revisada. No se expone una ruta pública que borre objetos ni se programan tareas de administración dentro del MVP.

### Actualizaciones

Antes de actualizar dependencias, guardar el lockfile actual; instalar, ejecutar `pnpm check`, `pnpm test` y `pnpm build`, y repetir una subida/edición en local. Las migraciones nuevas son archivos adicionales; no modificar una migración ya aplicada en producción. Revisar periódicamente el aviso de gasto, las cuotas compartidas y los errores de subida. Las incidencias del servidor se etiquetan `photo_processing_failed`, `photo_upload_failed`, `opinion_save_failed` y `request_failed`; no se registran los comentarios ni el contenido de las fotos.


## Actualización a varias valoraciones por perfil

Antes de arrancar esta versión sobre una instalación anterior, parar el servidor y hacer una copia. Ejecutar `pnpm db:migrate` y volver a arrancar `pnpm dev`. No editar la migración inicial ni borrar la base: la migración 0002 copia los registros, sus IDs, fotos, puntuaciones, comentarios y fechas. Las opiniones existentes siguen siendo editables desde su tarjeta.

La ficha permite valorar de nuevo aunque el perfil ya tenga opiniones. El lápiz «Editar mi valoración» está en la cabecera de cada opinión propia si el plato y el restaurante están activos. El selector «Ordenar valoraciones» cambia entre fecha y puntuación sin alterar el cálculo del resumen ni la miniatura del catálogo. La media cuenta cada valoración por igual.

Las rutas de opiniones son `POST /api/platos/:plato/opiniones` para crear (campo `solicitud_id` UUID obligatorio) y `PUT /api/platos/:plato/opiniones/:opinion` para editar. Los clientes de la versión anterior deben recargar la web antes de guardar. En producción, cuando se publique, aplicar también la migración 0002 con `--remote --config wrangler.production.json` antes de desplegar esta versión.

## Entrega de avisos móviles

La migración `0015_avisos_movil.sql` asocia las suscripciones a la sesión del dispositivo y crea la cola de envíos. El Worker procesa los pendientes cada minuto. Leer o silenciar elimina las entregas pendientes correspondientes y cerrar sesión desvincula el dispositivo. Para comprobar un móvil concreto se puede enviar una prueba desde la bandeja.

El secreto de Worker `PUSH_VAPID` contiene un objeto JSON con `subject` (URL de contacto), `publicKey` y `privateKey` (par P-256 en base64url). La API autenticada entrega la clave pública al navegador. Mantén el mismo par en los siguientes despliegues para conservar las suscripciones. Para desarrollo local se puede usar un par exclusivo de desarrollo en `.dev.vars`. Las pruebas de integración generan sus claves y descifran la entrega con un destinatario de prueba.
