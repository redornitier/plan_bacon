# Estado del proyecto

Actualizado el 16 de diciembre de 2026. Versión de la aplicación 0.12.0.

**[Contexto para nuevos chats](CONTEXTO.md)** · [AGENTS.md](../AGENTS.md) indica que se lea al iniciar cada chat en el repositorio. Reúne las decisiones vigentes, las ideas abiertas y las referencias al código. Este registro conserva los cambios, las pruebas y las publicaciones por fecha.

El 14 de diciembre, al preparar la guía, el último commit local era `0ca9b30`. Había cambios posteriores en disco, incluidos el carrusel compacto y el visor ya publicados. Antes de continuar desde otra copia, comprobar que contiene esas mejoras.

## Borrado de valoraciones por la administración · 16 de diciembre de 2026

[Plan Bacon](https://plan-bacon.plan-bacon.workers.dev/) sirve al 100 % la versión `90528cde-d89a-4637-942c-4c131bedb7c0`. La anterior era `514a8900-20ce-4b38-b6e9-e80015b94a15`. La papelera aparece junto a cada valoración para la administración de la mesa. Desde [Platos](https://plan-bacon.plan-bacon.workers.dev/#/administracion/platos) se llega con **Gestionar → Ver valoraciones**. La confirmación identifica la visita y permite cancelar.

El servidor comprueba la sesión y el rol. Una transacción comprueba grupo, plato, autor y última edición, retira el movimiento de Pringue y borra la opinión con sus respuestas, votos, avisos y entregas pendientes. El enlace a la foto deja de servirse si ya no quedan referencias. R2 mantiene la limpieza externa habitual. La ficha se vuelve a consultar sin perder el orden ni los hilos de las demás visitas. No hubo migraciones ni borrados reales.

Pasaron `pnpm check`, las 169 pruebas, `pnpm build` y `pnpm deploy:dry`. Se repitieron las 17 pruebas de la ficha tras el ajuste del foco y el texto de confirmación. En Chrome con Miniflare efímero se revisaron las tres vistas, permisos, cancelación, edición simultánea, borrador en otro hilo, vuelta al panel y última valoración. Se probaron 320, 390 y 1280 px y texto al 200 % a 320 px.

En producción coincidieron el HTML y siete recursos. El catálogo mantuvo sus 120 platos, 143 valoraciones, medias, recuentos, fotos y últimas opiniones. Las lecturas administrativas sin sesión devolvieron 401. Chrome a 390 y 1280 px comprobó como visitante búsqueda, ficha sin papelera y vuelta. El parche de esta publicación sobre la copia anterior está en `../output/borrado-valoraciones-20261216/`. Esta revisión de `main` reúne los cambios publicados desde `0ca9b30`, incluidas las migraciones 0009 a 0019. Al actualizar una instalación local existente, ejecuta `pnpm install --frozen-lockfile` y `pnpm db:migrate` antes de arrancar.

## Agentes de mejora continua publicados · 16 de diciembre de 2026

[Plan Bacon](https://plan-bacon.plan-bacon.workers.dev/) sirve al 100 % la versión `514a8900-20ce-4b38-b6e9-e80015b94a15`. La anterior era `f198959d-88d4-4b2f-9656-66fc0b10253e`. Entrar con un perfil autorizado en [Bacon Lab](https://plan-bacon.plan-bacon.workers.dev/#/bacon-lab) y elegir **Agentes**. La preparación de prompts es manual. No se conectó la web al ordenador ni se modificaron los permisos.

Tras la autorización para publicar, se cotejaron 142 archivos con la copia probada, se ensayó la publicación y se verificó la coincidencia del cliente. Se guardó la exportación privada anterior en `backups/antes-agentes-produccion-20261216-0xPAKOjq/D1.sql`. En una restauración en memoria, las 28 tablas de aplicación conservaron todos sus valores tras aplicar 0018 y 0019, con integridad y claves foráneas correctas. Solo esas dos migraciones estaban pendientes en D1 remota. Se aplicaron y se confirmaron tres informes, ocho hallazgos, cinco resueltos y administración de laboratorio activa.

Se desplegó el paquete ensayado. Cloudflare confirmó el reparto de tráfico. Coincidieron el HTML y siete recursos. El catálogo mantuvo las mismas fichas, restaurantes, medias, recuentos, fotos de portada y últimas opiniones de los 119 platos con 137 valoraciones. Las rutas privadas del laboratorio, agentes y exportación devolvieron 404 sin sesión. Chrome a 390 y 1280 px verificó búsqueda larga, ficha, vuelta y privacidad con lecturas públicas. Las pruebas autenticadas se hicieron en Miniflare aislado, sin usar cuentas reales en la web publicada.

## Preparación local de los agentes · 16 de diciembre de 2026

Se ha trabajado sobre la copia existente en disco, conservando el trabajo anterior sin confirmar. En esta fase previa a la publicación se trabajó solo en local. No se han cambiado niveles, contratado servicios ni instalado dependencias.

- **[Bacon Lab → Agentes](../BACON_LAB.md)** prepara encargos manuales de El Destructor, El Inventor y El Perfeccionista. Reutiliza Prompts e Ideas. Los informes y hallazgos tienen autoría y exportación. Solo el nivel 1 decide o prepara el modo ejecutivo. Solicitar implementación registra una decisión. No existe un ejecutor web autorizado.
- **[Primer ciclo](PRIMER_CICLO.md)** en orden. Se corrigieron la navegación tras un alta lenta, el cambio involuntario de editor y la sobrescritura de ediciones simultáneas. Después se evaluaron [siete propuestas](INVENTOR.md) y se probaron Dos raciones a ciegas y Estrenos del menú en el laboratorio. Por último se ajustaron el catálogo sin resultados, el alta con un nombre largo, la selección de ración y la interfaz de agentes.
- **D1 local** estaba en 0010. Se hizo copia privada en `backups/local-antes-agentes-20261216-j_9tncfu/D1.sqlite`, se ensayó la actualización en memoria y se aplicaron 0011 a 0019 con `pnpm db:migrate`. Verificados recuentos y columnas previas de las tablas de aplicación, integridad y claves foráneas. 0018 añade las tablas y 0019 registra tres informes y ocho hallazgos, cinco resueltos y tres pendientes. La 0014 partió de nivel cero para todos los perfiles locales. El primer acceso de desarrollo requiere designación expresa. No se asignó ningún nivel. En otro entorno existente se deben aplicar las migraciones pendientes antes de activar la nueva versión.
- **Pruebas**. Pasaron `pnpm check`, `pnpm test` (165 de 165) y `pnpm build`. En una pasada previa, Atrás podía completarse durante la prueba del directorio. Se corrigió la espera en la prueba anterior para comprobar la URL además del foco. En Chrome con Miniflare aislado se recorrieron los roles, caducidad, reintento, decisiones, vínculos y persistencia. Registro, prompt y alta de hallazgo se comprobaron a 320, 390 y 1280 px al 100 % y al 200 %, sin desbordamiento de página. Se subieron dos imágenes de muestra a R2 efímero y se abrió la conversación de la ración elegida.
- En la carpeta de entrega externa al repositorio, `../output/agentes-20261216/`, quedan capturas, parches por fase e instrucciones de retirada independiente. Para revertir en el futuro, conservar los datos de las tablas del laboratorio. Pendientes las pruebas en dispositivos físicos, lector de pantalla y la evaluación de los prototipos con la mesa.

## Notas legibles en la portada · 15 de diciembre de 2026

[Plan Bacon](https://plan-bacon.plan-bacon.workers.dev/) sirve al 100 % la versión `f198959d-88d4-4b2f-9656-66fc0b10253e`. Sustituye a `cf591f61-e872-40f8-8c03-b8baac7bfe7b`. El Worker compilado coincide con el anterior. Cambiaron tres archivos públicos, sin migraciones ni escrituras sobre los datos.

[CatalogScore](../src/CatalogScore.tsx) muestra las notas fuera de las fotos. En «La mesa opina» aparece la valoración de esa visita junto al restaurante. En la cuadrícula y la lista se usa la media del plato. En ambos casos el fondo es oscuro por debajo de 90 y dorado desde 90, antes del redondeo. La distinción «De lo mejor» sigue dependiendo solo de la media.

Pasaron `pnpm check`, las 154 pruebas, la compilación y el ensayo de publicación. En Chrome se comprobaron 28 combinaciones locales y ocho en la web publicada, incluidas las dos vistas, la búsqueda y el texto al 200 %. Se verificó el acceso a la ficha, la vuelta a la búsqueda y la apertura del hilo al tocar la nota del carrusel. Sin solapamientos ni errores de consola. El catálogo público coincidió antes y después, con 119 platos y siete medias destacadas.

## Rediseño publicado en la web principal · 15 de diciembre de 2026

[Plan Bacon](https://plan-bacon.plan-bacon.workers.dev/) sirve la versión `cf591f61-e872-40f8-8c03-b8baac7bfe7b` al 100 % del tráfico. Sustituye a `30770047-547c-4972-a016-61286ffda492`, disponible para volver atrás. Se usó el paquete probado en el móvil, con el mismo código del Worker y los mismos recursos, sin el alias de prueba. Se verificó la coincidencia del HTML, CSS, JavaScript y la imagen del mantel.

Tras comprobar la web principal se eliminó exclusivamente la versión temporal `0867dea5-73a4-49d9-ae2b-69522120bfb0` y se verificó que el alias `rediseno-15dic` devuelve 404. El catálogo coincidió antes y después de la publicación y tras retirar la prueba. Se conservaron las bases, los objetos de R2 y los permisos.

En Chrome se recorrieron portada, búsqueda, lista, ficha, vuelta, directorio y acceso a 390 × 844, y se comprobó la portada a 1440 × 920. Sin errores de consola ni desbordamientos. Se verificaron 119 platos y siete restaurantes mediante lecturas públicas. No se hicieron escrituras de prueba ni migraciones.

## Vista previa para móvil, retirada · 15 de diciembre de 2026

Antes de activar el rediseño, Cloudflare generó la versión de prueba con `wrangler versions upload` y el alias `rediseno-15dic`. El despliegue principal conservó entonces el 100 % del tráfico en la versión del 14 de diciembre. Las sesiones eran independientes por dominio y los datos eran compartidos. Las comprobaciones remotas se limitaron a lecturas públicas.

El HTML, los estilos, el JavaScript y la imagen del mantel coinciden con la compilación validada. Se comparó el catálogo de ambas direcciones y se recorrieron búsqueda, lista, ficha, vuelta, directorio y acceso en Chrome a 390 × 844. Había 119 platos y siete restaurantes. Sin errores de consola ni desbordamientos en ese recorrido.

## Rediseño integral local · 15 de diciembre de 2026

Se trabajó sobre la copia existente en disco, con cambios anteriores pendientes de versionar. Sin cambios en el Worker, las API, las migraciones, la autenticación, las dependencias ni los datos remotos.

- La [auditoría y guía de interfaz](REDISENO.md) recoge los recorridos, las rutas, las reglas de diseño y los resultados de la segunda revisión. Se separaron la cabecera, el catálogo y el directorio público. La campana abre los avisos directamente. Se conservan las comprobaciones de permisos por separado para la mesa y Bacon Lab.
- La cuadrícula y la lista comparten filtros. Al buscar «tarta» en la misma copia pública, el primer resultado en 390 px subió de 431 a 234 px. Al volver siguen la vista, el foco y la posición. Se revisaron las tres vistas de ficha, la galería, respuestas, edición, borradores y precisión de la nota.
- El menú marca la línea que hay que corregir y anticipa las altas. Intro avanza entre platos. Se actualizaron también perfiles, acceso, avisos, títulos, Pringue, Bacon Lab y las pantallas de administración.
- Pasaron `pnpm check`, `pnpm test` (154/154) y `pnpm build`. En Chrome se verificaron las capturas antes y después, el paquete compilado y las interacciones con Miniflare aislado. La revisión general cubrió 79 estados y 26 análisis con axe, sin incidencias en la última pasada. La pantalla de avisos mostró correctamente el error 503 sin configuración y devolvió 200 al repetir con claves efímeras.
- Pendientes de validación en dispositivos físicos la cámara, el teclado y la entrega Web Push. Las pruebas automáticas de accesibilidad se complementaron con teclado, ampliación de texto y revisión visual. Queda por hacer una comprobación con lectores de pantalla y otros motores de navegador.

## Ficha compacta y Radiografía del plato · 14 de diciembre de 2026

Cloudflare sirve la versión `30770047-547c-4972-a016-61286ffda492` al 100 % del tráfico. Sustituye a `72c146b6-b91d-439a-b269-981e4e331e7a`. Se han mantenido los recursos del Worker, los formularios y la foto única por valoración. Sin migraciones ni escrituras de prueba en producción.

La ficha recuerda la vista por perfil y navegador. La firma de cada valoración enlaza a su regla en la guía pública de 14 títulos. La Radiografía agrupa todas las visitas, mientras el consenso compara las medias individuales desde tres personas. La media oficial se mantiene. Los enlaces a hilos y respuestas tienen prioridad sobre la preferencia guardada.

Pasaron los tipos, las 139 pruebas, la compilación y el ensayo de publicación. En Chrome local se probaron 42 valoraciones simuladas con fotografías ausentes o dañadas, marcos, firmas, textos largos, lápiz de edición, dos respuestas en curso al cambiar de vista, acceso directo a una respuesta, un plato archivado y una ficha vacía. También se verificaron los límites decimales, las visitas repetidas y el navegador sin almacenamiento.

En la web publicada se comprobaron las tres vistas en Chrome a 320, 390 y 1280 px, con texto al 100 % y al 200 %, sin desbordamiento horizontal. A 390 px en Pechuga de pollo, el primer comentario pasó de 711 a 510 px en «Fotos y lista» y de 801 a 376 px en «Tarjetas». La altura total pasó de 2280 a 1612 px y de 3740 a 1861 px, respectivamente. La prueba móvil usó emulación.

Verificados el selector, la ordenación, el visor con Atrás, Adelante y Escape, el teclado, los grupos, el hilo, la guía, el carrusel y la vuelta a la búsqueda. El catálogo público devolvió 113 platos y 134 valoraciones. Las fichas con cero, una y seis valoraciones coincidieron con el catálogo. Se cotejaron el HTML, los recursos de la compilación, la fuente, el logo y el servicio de avisos con los archivos locales.

## Volver desde una foto ampliada · 14 de diciembre de 2026

Cloudflare sirve la versión `72c146b6-b91d-439a-b269-981e4e331e7a` al 100 % del tráfico. En «Fotos y lista» y «Tarjetas», las fotos de las valoraciones se ampliaban en otra ventana sin historial previo. Ahora se abren en un visor dentro de la ficha. Al pulsar «Atrás», «Cerrar» o Escape se cierra el visor y se conservan la vista, el orden, la posición y el hilo abierto. «Adelante» recupera la foto.

Pasaron las 128 pruebas, la comprobación de tipos y la compilación. En la web pública se verificaron los archivos desplegados y la navegación con Chrome a 320, 390 y 1280 px, incluida la entrada directa a la ficha y la vuelta al catálogo filtrado. Se simuló en local una foto que no carga. Las pruebas móviles usaron emulación en Chrome. El servidor compilado coincide con la versión anterior.

## Carrusel compacto en portada · 14 de diciembre de 2026

Cloudflare publicó la versión `18df3f1b-d133-4b71-a561-fef116da9dec` al 100 % del tráfico. En «La mesa opina», la foto y la nota quedan a la izquierda. A la derecha aparecen el plato, el restaurante y hasta dos líneas del comentario. La firma solo se ha retirado del carrusel. Cada tarjeta abre su conversación y conserva la posición al volver. Desde 1060 px caben las tres valoraciones completas.

Con las mismas valoraciones en Chrome a 390 × 844 px, la primera fila de «Platos» subió de 625 a 451 px y la segunda empieza a 779 px. Pasaron la comprobación de tipos, las 127 pruebas y la compilación. Se verificaron los archivos publicados, los tres hilos, el buscador y el diseño a 320, 390 y 1280 px con texto al 100 % y al 200 %. El código compilado del servidor coincide con la versión anterior.

## Jerarquía y textos del sitio · 12 de diciembre de 2026

Cloudflare publicó la versión `33dde75a-db75-46a4-a0fb-41dfdc44f801` al 100 % del tráfico. La portada da más espacio al logo y agrupa el catálogo bajo «Platos». «La mesa opina» conserva el tratamiento editorial. Los títulos de página van en redonda y la pestaña identifica la pantalla o el plato. El nombre del plato, el comentario y los datos de contexto tienen niveles de lectura distintos.

La ficha ofrece «Valorar plato». El formulario distingue «Publicar valoración», «Guardar cambios» y el borrador local. El editor del menú usa «Añadir al menú» y «Publicar menú de hoy». La navegación usa «Mis títulos y firma» y «Notificaciones». «Avisos en este móvil» identifica los ajustes de entrega al dispositivo.

En Chrome se recorrieron 21 pantallas a 320, 390 y 1280 px con tamaño de texto normal y al 200 %. Se verificaron también el acceso sin sesión, el teclado, la recuperación de un borrador con foto, la publicación y edición de una valoración, el menú del día, la respuesta de una notificación y la guía y moderación con Pringue activado. Las pruebas de escritura usaron una base efímera. Pasaron la comprobación de tipos, las 127 pruebas y la compilación. En el dominio público se comprobaron la portada, la búsqueda entre los 110 platos y la apertura de una ficha a 390 y 1280 px. El HTML, el JavaScript y el CSS publicados coinciden con la compilación verificada.

## Valoraciones más compactas · 12 de diciembre de 2026

La versión publicada `29886aeb-a584-4d33-bd55-2f45b4eb7083` elimina el rótulo «Valoración original» y su margen en cada opinión. En «Fotos y lista» y «Tarjetas», el texto de la valoración empieza con el autor y la puntuación. Pasaron las siete pruebas de la ficha. Se comprobaron seis valoraciones en ambas vistas de la web pública a 390 y 1280 píxeles de ancho.

## Pringue desactivado · 12 de diciembre de 2026

El Pringue se puede activar en **Administrar la mesa → Pringue → Mostrar Pringue**. Solo la administración de la mesa puede guardar este ajuste, que se conserva en D1 por grupo. La migración `0017_ajustes_grupo.sql` establece el valor inicial desactivado.

Con el ajuste apagado, la web oculta puntos, niveles, marcos, guía y moderación del Pringue. Las valoraciones y los perfiles muestran el título de la colección que haya elegido el usuario. Quien usaba el rango de Pringue firma solo con su nombre mientras está desactivado. Al reactivarlo vuelve a aparecer el rango correspondiente al saldo actual. Los votos, las aportaciones y el desbloqueo de títulos siguen funcionando en ambos estados.

La versión `594e7eb0-f679-4887-b676-04498baea4b4` está publicada al 100 %. Se verificó en la web pública que el ajuste está apagado, que los siete perfiles y las fichas omiten los niveles, y que se mantienen los títulos ganados, los 110 platos y las 129 valoraciones. En una instalación efímera se probaron ambos estados del interruptor, los permisos, el saldo acumulado durante la pausa y las firmas al reactivar. La copia privada previa está en `backups/antes-de-interruptor-pringue-20261212.sql`.

## Títulos de la mesa · 12 de diciembre de 2026

El catálogo arranca con 14 distinciones. Las reglas, sus umbrales y las unidades del progreso figuran en la migración `0016_titulos.sql`. El cálculo incluye la actividad histórica atribuible a cada perfil. Los votos propios se excluyen y los menús se acreditan a quien hizo la primera publicación registrada para ese local y fecha. Los días se calculan en Madrid. Una concesión es permanente y admite distintas especialidades por restaurante o plato.

«Mi perfil → Mis títulos y firma» muestra los títulos ganados, el catálogo y el progreso privado. Cada perfil puede elegir un título ganado, su nivel vigente de Pringue o solo el nombre. La selección se aplica a la firma de las valoraciones existentes. El perfil público reúne el título elegido, los dos más recientes y la colección conseguida. El resumen privado de avisos ofrece equipar o descartar cada nuevo título.

Para ampliar el catálogo, añadir una migración con una clave estable, el nombre, la regla y sus metas en `titulos_catalogo`. Incorporar sus contadores a las vistas de métricas, conectar los hechos que conceden el título y repetir la evaluación histórica con `INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos`. Registrar el caso anterior al umbral y el desbloqueo en las pruebas de títulos. La clave y el contexto conservan los títulos ya concedidos. El selector y el perfil leen el catálogo de D1.

La versión `48eb5b73-6d27-479f-aa37-80078f4b2881` introdujo los títulos de la mesa. La migración 0016 concedió a Alexandre «Primera Espada de la Carta» y «Cronista de la Casa» en Restaurante El Volante. Se comprobaron los siete perfiles, el catálogo público de 110 platos y 129 valoraciones y los archivos servidos. La copia privada previa está en `backups/antes-de-titulos-20261212.sql`; el ensayo conservó los datos de las 25 tablas anteriores. En Chrome se verificó la firma larga en opiniones existentes, la explicación, la colección y el cambio entre título, nombre y Pringue a 320, 390 y 1280 píxeles.

En la última suite pasaron 125 de 126 pruebas. La prueba del formulario que agotó su espera pasó al comprobar primero que IndexedDB había terminado de cargar el borrador. También se confirmó que los bindings de Cloudflare coinciden con los del despliegue anterior, incluido el de Web Push.

## Notificaciones móviles · 12 de diciembre de 2026

La versión `772a90d2-9eb0-4cb3-ac0f-fbf8d710b10f` incorporó los avisos móviles. La foto del perfil muestra el número de entradas pendientes. La bandeja resalta cada fila sin leer, permite filtrarlas y marca en bloque solo los avisos que ya existían al consultarla.

En «Avisos en este móvil» se activa Web Push, se eligen los tipos de aviso y se puede enviar una prueba o desactivar la suscripción. Las respuestas están seleccionadas inicialmente. La guía de iPhone incluye Chrome y Safari. Abrir la notificación lleva al elemento concreto y actualiza su lectura. El Worker procesa los envíos pendientes cada minuto con el secreto `PUSH_VAPID`.

Se aplicó `0015_avisos_movil.sql` tras un ensayo sobre la copia privada `backups/antes-de-avisos-movil-20261212.sql` que conservó las 23 tablas anteriores. En una instalación de prueba, Chrome recibió un envío real del proveedor con las pestañas de Plan Bacon cerradas y se verificó la apertura de la respuesta. Se comprobaron los diseños móviles con emulación y los archivos públicos, el catálogo y las rutas privadas de producción. Las 121 pruebas pasaron entre la ejecución general y la repetición de dos pruebas de interfaz que agotaron su espera. Queda pendiente la recepción en un Android y un iPhone físicos.

En la versión publicada `944fc988-8f37-4708-8f75-bc56365461d4` se ha quitado el acceso «Explorar platos» junto a «La mesa opina». En la web pública se comprobaron la cabecera y el buscador a 360 y 1280 píxeles de ancho.

## Tipografía · 12 de diciembre de 2026

La versión publicada usa DM Sans variable alojada en la web. Los titulares principales comparten la cursiva gruesa, los nombres de plato en tarjetas comparten peso y escala y los comentarios se leen en redonda. Fechas y textos auxiliares comparten un tamaño de referencia. Los bloques de prompts y los PIN emitidos conservan la letra monoespaciada. En Chrome se comprobaron las dos variantes de la fuente y el ajuste horizontal en doce pantallas, a 360 y 1280 píxeles de ancho.

Cloudflare activó la versión `c65f4972-c9fb-45bc-a080-6a358d807630` para el 100 % del tráfico. En el dominio público se verificaron la carga de las dos variantes y la coincidencia de tamaño, peso e interlineado entre los títulos del carrusel y del catálogo a 360 y 1280 píxeles.

## Portada única · 12 de diciembre de 2026

La portada publicada muestra «La mesa opina», la barra de búsqueda y las fichas de platos, en ese orden. Cada tarjeta del carrusel muestra hasta dos líneas del comentario y abre el hilo al pulsarla. El carrusel se recorre por desplazamiento horizontal o con el teclado. La barra de búsqueda y filtros queda fija al alcanzar el borde superior durante el recorrido del catálogo.

Cloudflare activó la versión `0bfb294f-ea71-46c5-bd3c-226f1d126e22` para el 100 % del tráfico. En la web pública se verificaron los 110 platos, el buscador fijo y la apertura de la conversación desde la foto del carrusel en Chrome a 360 y 1280 píxeles de ancho.

## Bacon Lab · 11 de diciembre de 2026

La versión publicada el 12 de diciembre (`a6ae65d5-7283-46a0-a63c-e7747ab70553`) deja dos botones en la cabecera del laboratorio, «Ideas» y «Prompts». La exportación a Markdown está en «Herramientas». El administrador de desarrollo gestiona los niveles en «Administrar la mesa → Permisos de Bacon Lab». El HTML, el JavaScript y la hoja de estilos del dominio público coinciden con la compilación verificada.

La primera publicación de Bacon Lab fue la versión `673b780d-ef24-4d39-873d-7b93fa949367`. Bacon Lab se abre desde el menú del avatar de un perfil autorizado. Alexandre es el primer administrador de desarrollo. La guía recoge cómo publicar ideas y prompts, comentarlos, moderarlos y exportarlos en Markdown. [Guía de Bacon Lab](../BACON_LAB.md)

La migración `0014_bacon_lab.sql` está aplicada en D1 y contiene las cinco ideas iniciales del sistema. Se ensayó sobre la copia privada `backups/bacon-lab-uuMLvpo6/d1-antes.sql` y se compararon los datos de las 21 tablas anteriores. Pasaron 116 pruebas y se verificaron los flujos privados en Chrome a 360 y 1280 píxeles con datos locales. En la web publicada se comprobaron el catálogo de 110 platos, los archivos de la compilación y el rechazo de las consultas anónimas al foro, a los permisos y a la exportación.

## Punto de partida para otro chat u ordenador

Plan Bacon está publicada en https://plan-bacon.plan-bacon.workers.dev. El grupo tiene seis restaurantes en producción. El 22 de noviembre se incorporaron Comedor CTAG, Erundina, El niño trasto, Restaurante París y Tapería Albergue Camiño de Santiago. Al darles de alta, cada uno tenía cero platos y El Volante tenía 32. Los perfiles iniciales son Alexandre, Manoel, Jorge y Gabriel. El historial de los chats no forma parte del repositorio; este documento resume las decisiones necesarias para continuar.

Las cinco altas se aplicaron a la base de producción y a la base local de este equipo. La semilla de una instalación nueva sigue empezando con El Volante. Se comprobó el listado en la base de producción y se abrió «Añadir plato» para los cinco locales en el navegador local. La conexión a la dirección pública agotó el tiempo de espera durante la verificación.

El código usa React/TypeScript/Vite con Cloudflare Workers, D1, R2 Standard y el binding Images. Instalación y mantenimiento detallados en `README.md`; flujo de dos ordenadores en `DOS_ORDENADORES.md`.

El panel **Administrar la mesa** está publicado desde el 25 de noviembre de 2026. El panel se publicó en la versión `96ba70bf-23bf-49bc-a018-def9bcc0c7dc`, con las migraciones 0001–0008 aplicadas. Las menciones a la publicación pendiente del panel en los apartados anteriores de trabajo describen el estado de aquellas publicaciones, ya superado.

## Tres vistas de inicio · 3 de diciembre de 2026

El selector «Vista de inicio» de la cabecera guarda la elección en el navegador. «Carrusel primero» es la vista inicial y mantiene el buscador y el catálogo debajo de las valoraciones. «Buscador primero» coloca el buscador arriba, seguido del carrusel con tipografía ligeramente menor y de los platos. «Platos al escribir» muestra el buscador y parte del carrusel en la primera pantalla. Al escribir, aparecen los platos que coinciden. Al vaciar la búsqueda, vuelve el carrusel si los filtros están en su estado inicial.

Cloudflare activó la versión `daf2183e-08fb-46a4-9c49-0174b03326e6` al 100 %. Pasaron las 112 pruebas. En el dominio público se comprobaron las tres vistas en Chrome a 360 × 640, 390 × 844 y 1440 × 900 píxeles, incluida la vuelta desde una ficha y la elección de vista al recargar.

## Avisos de respuestas y Pringue por votos · 3 de diciembre de 2026

Cloudflare activó al 100 % la versión `99ba0e0f-e527-4a7e-b67f-d7abc9e3ef4b`. Cada respuesta nueva crea un aviso privado para quien firmó la valoración y para quienes ya habían respondido en ese hilo. Se excluyen quien acaba de escribir, las cuentas inactivas y quienes silenciaron el plato. El aviso abre la respuesta concreta, la enfoca y la resalta, incluso si se han publicado otras después.

Cada voto activo aporta +1 o −1 al Pringue del autor de la valoración original y cuenta una vez por perfil y valoración, incluidos los votos propios. Cambiarlo sustituye su aportación y retirarlo la elimina. El saldo conserva el mínimo de cero sin deuda y el nivel se actualiza al votar. La fuente de los puntos es el voto activo vinculado a la opinión.

Las migraciones `0012_avisos_respuestas.sql` y `0013_pringue_votos.sql` están aplicadas. Se ensayaron sobre la copia privada `backups/avisos-hilo-pey91QtW/d1-antes.sql` y se comprobaron los datos de las 22 tablas anteriores. En Chrome, tres perfiles de prueba verificaron el destino del aviso para el titular y otro participante, así como el cambio y la retirada del voto. La web real conservó el catálogo de 78 platos y 100 valoraciones y sirve los archivos de la compilación verificada.

## Hilos y votos en las valoraciones · 3 de diciembre de 2026

La versión `0276ca22-e16f-4be6-b084-e6de261271f0` introdujo los hilos y votos en Plan Bacon. En «Fotos y lista» y «Tarjetas», cada valoración original admite respuestas y votos 👍 o 👎. La portada enlaza al hilo de cada valoración destacada. La lectura es pública. Al entrar con PIN se vuelve a la conversación. Cada perfil puede publicar respuestas de hasta 500 caracteres y mantener, cambiar o retirar un voto por valoración. Los platos archivados conservan el hilo en modo de lectura.

La migración `0011_hilos_valoraciones.sql` está aplicada en producción. Las respuestas y los votos se guardan por ID de opinión. La nota media, el recuento de valoraciones y el Pringue siguen calculándose a partir de sus aportaciones originales. La copia privada anterior al despliegue está en `backups/hilos-BI9Gc6Ye/d1-antes.sql` en este ordenador. El ensayo de la migración conservó los datos de las 20 tablas anteriores y superó las comprobaciones de integridad.

Pasaron 108 pruebas. En Chrome con datos efímeros se verificaron el acceso con PIN, publicar y releer una respuesta, cambiar el sentido del voto y retirarlo. Tras publicar, se comprobaron ocho hilos en tres fichas y ambas vistas a 320, 390 y 1280 píxeles. El catálogo público conservó los 78 platos, las 100 valoraciones y sus medias.

## Marcos de Pringue en las valoraciones · 3 de diciembre de 2026

Cloudflare activó al 100 % la versión `46685bb7-02e4-4e8f-88ad-b0a07dceda83`. Las vistas «Fotos y lista» y «Tarjetas» de cada ficha rodean la foto o la inicial de cada autor con el marco de su nivel vigente. La firma incluye el número y el título del nivel. Las valoraciones de personas eliminadas conservan su atribución anónima.

Pasaron las 104 pruebas. En Chrome se comprobaron las dos vistas a 320, 390 y 1280 píxeles, incluidos autores con foto, con inicial y sin cuenta. En producción se verificaron los marcos de 12 valoraciones de tres platos en móvil y escritorio. Los tres archivos del cliente servidos coinciden con la compilación verificada.

## Marcos de Pringue en las fotos de perfil · 2 de diciembre de 2026

Cloudflare activó al 100 % la versión `57a407a3-476c-4780-90c0-9adefe0a72c3`. El perfil público y «Mi perfil» muestran alrededor de la foto o de la inicial el marco del nivel vigente de la persona. Cada nivel del 1 al 24 tiene su propio marco. La vista previa al cambiar la foto también lo muestra.

Los 24 marcos se comprobaron en Chrome con cuentas simuladas, incluidas las vistas móviles. Pasaron las 103 pruebas del proyecto. En la web publicada se abrieron los siete perfiles y el marco de cada uno coincidió con su nivel. El HTML, el JavaScript, la hoja de estilos y los 24 archivos WebP servidos coincidieron con la compilación. Durante la primera comprobación el nivel 5 devolvió un error transitorio. Las dos comprobaciones siguientes recuperaron el archivo correcto.

## Abono histórico de pringue · 2 de diciembre de 2026

Se abonaron en producción 249 puntos por 73 altas de platos, 85 valoraciones con foto, nota y comentario y las tres primeras publicaciones del menú de El Volante de los días 25 y 26 de noviembre y 1 de diciembre. La revisión original de cada menú permitió verificar su autor. Una valoración histórica carecía de comentario. Los cambios de nombre anteriores al registro de pringue carecen de historial suficiente para atribuir descuentos.

Las 85 valoraciones abonadas tienen una base de 2 puntos para las rectificaciones. Se cotejaron los 161 abonos con la copia anterior a la instalación y se verificaron los títulos de las siete cuentas en la web pública. La copia previa al abono, el ensayo y la conciliación con D1 están en `backups/pringue-recalculo-fOkMDHuS/`, fuera de Git.

## Pringue · publicado el 1 de diciembre de 2026

Cloudflare activó la versión `67578bce-933a-4908-8a62-3a0b04dd1c97` al 100 % a las 23:46 (hora de Madrid). La versión anterior era `873dd0d6-485e-4d6a-87f6-c7d8a746948a`. [Abrir la guía publicada](https://plan-bacon.plan-bacon.workers.dev/#/pringue).

La migración `0010_pringue.sql` inicia la cuenta en cero. Conserva los platos, las valoraciones y sus autores. Los 24 títulos y sus umbrales reproducen el PDF «Sistema de pringue». La guía pública en `#/pringue` muestra los niveles 1 a 4 (0, 2, 6 y 10 puntos) y las cinco acciones. La firma de cada valoración y el perfil público muestran el título actual. El saldo exacto, el progreso y los motivos de los descuentos se consultan con la sesión del titular.

- Un plato creado suma 1. El primer menú del restaurante en la fecha de Madrid suma 2 a quien lo publica. Cada ficha nueva da su único punto a quien la crea, también si se incorpora al editar el menú. Retirar y volver a publicar el menú conserva el primer abono.
- Cada experiencia con foto, nota y comentario suma 2. Un dictamen de invalidez sustituye ese resultado por −1. Las rectificaciones restauran su valor de origen. Una valoración anterior a la instalación conserva el valor de origen 0.
- Corregir un nombre erróneo resta 1 a quien escribió ese nombre. Un cambio de carta vale cero. En los platos anteriores a la migración se toma al creador registrado como autor inicial del nombre, porque el catálogo antiguo no guarda el historial de renombrados. Cada cambio posterior identifica a su autor.
- El saldo tiene suelo en cero y el nivel depende del saldo vigente. La persona puede pedir una rectificación desde «Mis descuentos». La administración decide los casos en «Incidencias de pringue». Las reglas de puntuación son fijas.

Antes de publicar se exportó D1 y se ensayó la migración 0010 sobre la copia restaurada. Se compararon todos los valores de las columnas anteriores en las 18 tablas existentes. Producción confirmó la migración, los tres disparadores de pringue, cero referencias inválidas y cero movimientos iniciales. La copia privada y las comprobaciones quedaron en `backups/pringue-publicacion-lrgXUM10/`, fuera de Git.

En la web pública, Chrome abrió la guía desde el catálogo, comprobó los cuatro títulos y las cinco acciones a 360 y 1280 px y siguió una valoración real hasta el perfil de su autor. La firma coincidió en ambos sitios, la foto cargó y las consultas de saldo e incidencias exigieron sesión. Los siete archivos servidos coincidieron con la compilación. El catálogo público conservó los 73 platos y sus 86 valoraciones.

Pasaron las 103 pruebas del proyecto. Con la misma compilación publicada y dos cuentas en una base aislada, se comprobó una rectificación completa en el navegador. El saldo pasó de 16 a 13 al invalidarse una valoración y volvió a 16 al rectificar.

## Notificaciones privadas · 1 de diciembre de 2026

Versión de Cloudflare `873dd0d6-485e-4d6a-87f6-c7d8a746948a`, publicada al 100 %. La migración `0009_notificaciones.sql` genera avisos desde su instalación. El punto en el avatar cuenta las entradas pendientes del perfil con sesión. La bandeja se abre desde el menú del avatar o desde «Mi perfil».

- Cada nuevo «Me gusta» avisa a su destinatario. Al abrir el aviso se muestra la lista privada. Retirar el «Me gusta» elimina su aviso.
- Una nueva valoración avisa a las otras cuentas activas que ya valoraron esa misma ficha. La bandeja agrupa las publicaciones pendientes de un plato y abre la más reciente que figuraba en la entrada. Una publicación posterior al abrir la bandeja conserva su propio aviso pendiente. Las ediciones y los reintentos de publicación conservan el estado de los avisos.
- Silenciar un plato marca sus avisos pendientes como leídos y desactiva los siguientes para ese perfil. «Platos silenciados» permite reactivarlos. El enlace a una valoración usa `#/platos/ID/opiniones/ID_OPINION`.
- Verificación con 98 pruebas y un recorrido en Chrome móvil con tres perfiles de prueba en una instalación efímera. Se ensayó la migración sobre una copia restaurada y se comprobó la igualdad de las 17 tablas anteriores y la integridad de sus relaciones. Tras el despliegue, las dos rutas privadas exigieron sesión, la ficha abrió la valoración exacta con su foto y el catálogo público conservó los 73 platos y sus 86 valoraciones. D1 confirmó los dos disparadores y cero referencias inválidas.

## Portadas para comparar · 1 de diciembre de 2026

Cloudflare publicó la versión `65c1332b-a717-45d0-a52e-dd36f9fce56d` en la web habitual. «Portada», junto al perfil o a «Entrar», permite elegir Destacada, Tres bocados o Carrusel. Tres bocados es la opción inicial. Cada navegador recuerda su elección.

La portada general abre con «La mesa opina» y las tres valoraciones más recientes de platos y restaurantes activos del grupo, ordenadas por publicación e ID. El catálogo «Explorar platos» sigue en la misma página. La consulta utiliza el esquema existente. Pasaron las 96 pruebas y se verificaron las tres presentaciones en navegador con la copia local restaurada.

## Decisiones vigentes

- El usuario pide eliminar la doble autorización: completar los pasos ya encargados sin una segunda confirmación. Cuando el encargo incluya publicar, verificar y desplegar dentro de ese mismo alcance. Preferencia recogida en `AGENTS.md`; los requisitos obligatorios de las herramientas siguen aplicándose.
- La identidad «La loncha macarra» usa el logo de la propuesta 2 en la cabecera y la mascota en la pestaña y los estados vacíos. `src/macarra.css` limita los estilos al catálogo, las fichas y las pantallas de gestión mediante `.macarra`. La creación y la edición de valoraciones tienen su propia hoja en `src/valoracion-macarra/valoracion.css`, aplicada a `main.review-main`. Muestran la puntuación en un plato esmaltado sobre un mantel de cuadros y conservan el mismo formulario y deslizador.
- Menú del día por restaurante. Quien tenga un perfil puede escribir los platos o elegir fichas del catálogo y confirmar. La lectura automática de fotos queda aplazada. La confirmación crea inmediatamente las fichas que falten, aunque tengan cero opiniones. Los nombres alternativos se vinculan por decisión explícita y se recuerdan en ese local. La etiqueta «En el menú de hoy» y el filtro siguen la fecha de Madrid.
- Cada persona elige su PIN de tres cifras desde «Mi perfil». El cambio exige el PIN actual y conserva solo la sesión en uso. Los PIN antiguos de seis cifras sirven para elegir el nuevo al entrar o desde una sesión abierta. Las altas y los restablecimientos emiten tres cifras. El límite de cinco intentos en quince minutos se comparte entre la entrada y el cambio de PIN.

- Entrada pública al catálogo de platos de todo el grupo, con filtro opcional por restaurante. La sesión se pide al participar. Todos los perfiles comparten los locales del grupo. No añadir los restaurantes ficticios de la propuesta. La administración del grupo puede dar de alta restaurantes desde «Administrar la mesa».
- `RESTAURANT_ID=el-volante` sigue siendo la referencia del grupo y el destino de la API antigua. La API acota el catálogo general al grupo y las altas al restaurante elegido; las fichas y opiniones verifican su pertenencia al grupo. La tabla `grupos_app` conserva el grupo incluso al eliminar El Volante.
- Varias opiniones por perfil y plato, cada una requiere foto, puntuación y comentario al publicarla o editarla.
- Edición independiente de cada opinión propia. Nuevas altas con clave de solicitud para que un reintento no duplique la opinión.
- Media y total calculados con todas las opiniones, sin agrupar por autor.
- Orden de la ficha por fecha de publicación descendente o puntuación descendente; empates por publicación.
- Miniatura del catálogo de la última opinión publicada. Editar otra opinión no altera esa elección.
- El catálogo muestra dos columnas en móvil, tres desde 760 px y cuatro desde 1060 px. Las tarjetas muestran la foto cuadrada, el nombre completo, la valoración y el número de opiniones. El distintivo «De lo mejor» y el acento dorado identifican una media real **mayor o igual a 90**, incluido 90 exactos. El orden inicial sigue la última opinión publicada. Se puede ordenar también por nombre, media o número de opiniones (empates por media y después nombre).
- Fotos JPEG/PNG/WebP hasta 10 MB; versiones reducidas sin metadatos. Fotos sustituidas y subidas incompletas se limpian con el procedimiento externo documentado.
- La puntuación abre el formulario con un slider de 1 a 100. La pista de 32 px lleva esmalte de pimentón y un reflejo corto al soltar el control. El borde del plato se ilumina en dorado de forma proporcional a la nota y queda neutro antes de elegirla. Los efectos se dibujan con CSS y respetan la preferencia de movimiento reducido. Se elige uno de cinco repertorios de frases por gesto y se mantiene durante el arrastre.
- Las nuevas valoraciones empiezan sin puntuación elegida; la edición conserva su nota. La foto sigue siendo obligatoria y los efectos no cambian lo que se guarda.
- En el formulario, la nota, la foto y el comentario se muestran con asteriscos y se identifican como obligatorios para lectores de pantalla. Al elegir la nota, aparece una sola reacción bajo la escala. El campo de comentario se muestra desde el inicio. Un borrador puede guardarse incompleto. Los formatos de foto se explican si el archivo es incompatible y el aviso de borrador aparece al guardar cambios.

## Panel de administración · 25 de noviembre de 2026

Publicado tras la orden de revisar lo pendiente y subirlo. Se usó la copia integrada de este repositorio: la comparación con la fuente pública del menú manual confirmó que las diferencias funcionales eran las del panel, conservando las mejoras del catálogo, ficha, perfiles sociales y menú manual.

- Acceso de Alexandre desde el avatar o **Mi perfil → Administrar la mesa**. Incluye Personas, Platos y Restaurantes; el servidor verifica la sesión y los permisos en cada operación.
- Personas permite altas, cambios de nombre, restablecer PIN, archivar, restaurar y eliminar. La eliminación conserva las aportaciones con firma anónima. Platos permite corregir, unir duplicados, archivar, restaurar y eliminar. Restaurantes permite altas, renombrado, archivado, restauración y eliminación. Las confirmaciones explican el contenido afectado.
- Pasaron `pnpm check`, las **96 pruebas** y `pnpm deploy:dry`, incluida la compilación de producción. La prueba `CA-08 UI` también pasó en esta ejecución; no fue necesario modificar el formulario ni las pruebas. Las pruebas del panel cubren permisos, confirmaciones, conflictos, fusión, archivado y conservación de aportaciones. Se comprobó además el acceso HTTP con una sesión administrativa en un servidor temporal con datos sintéticos.
- Se exportó D1 antes de modificarla y se restauró en SQLite aislado. El ensayo de 0006 y 0007 conservó todos los valores originales y la integridad de las relaciones. Después se aplicaron únicamente esas dos migraciones a producción.
- Cloudflare activó `96ba70bf-23bf-49bc-a018-def9bcc0c7dc` al 100 %, sobre `d5d7aa85-1eeb-4349-bd2b-2e312d2b0af7`. Los siete archivos públicos coinciden byte por byte con la compilación verificada. El catálogo conserva los 41 platos, sus 56 opiniones, orden, medias y referencias de foto; los seis restaurantes siguen disponibles. Las rutas de administración y personas devuelven 401 sin sesión y el perfil público sigue accesible.
- Una segunda exportación confirmó que los valores originales de las 13 tablas de datos son idénticos; solo cambian el esquema y el registro de migraciones. No se añadieron datos de prueba ni se modificaron objetos de R2 en producción.
- No había ningún navegador conectado a las herramientas de esta sesión, por lo que no se repitió la revisión visual ni el acceso administrativo autenticado en la web pública. La interfaz queda cubierta por las pruebas automáticas; la comprobación remota fue de archivos y API.

Copias de fuente, compilación, exportaciones privadas y registros en `/tmp/plan-bacon-admin-bbccdIu5/`. Al restaurar la exportación posterior se detectó que D1 coloca las vistas después de los triggers: el trigger `admin_comprobar` necesita primero su vista. Se conservó la exportación original y se preparó `d1-after-restorable.sql` moviendo únicamente las dos definiciones `CREATE VIEW` delante de los triggers. Su restauración y la integridad quedaron comprobadas. Este requisito se documenta en el procedimiento de copias del README.

## Menú del día manual · 25 de noviembre de 2026

Publicado el 25 de noviembre de 2026 e incorporado a la copia de desarrollo. El usuario decide aplazar la lectura automática de imágenes y usar la introducción manual.

- «Añadir → Menú» abre un campo para el primer plato. «+ Añadir plato» añade otro y lleva el foco al nombre. Se puede elegir una ficha del catálogo desde un campo vacío, sin transcribir su nombre.
- Se conservan la edición del menú publicado, las coincidencias y los alias del restaurante, las altas al confirmar, los borradores existentes, la detección de duplicados, la comparación de ediciones simultáneas y la retirada del menú.
- Retirados los controles de cámara/galería del menú, la lectura OCR, sus dependencias y sus recursos públicos. Las fotos de las valoraciones y perfiles conservan su funcionamiento.
- No requiere cambios de API, migraciones ni modificaciones de datos. La publicación se preparó sobre la última fuente pública documentada. El panel administrativo permanece pendiente en la copia de desarrollo.

`pnpm check` y `pnpm build` correctos. Pasan las 11 pruebas del menú: entrada manual, elección de ficha desde un campo vacío, foco, nombres inválidos y duplicados, borradores, conflictos, fichas archivadas y retirada. La batería completa termina con 95 de 96 pruebas aprobadas: `CA-08 UI` agota la espera inicial del formulario de valoraciones mientras carga su borrador. El mismo fallo se reproduce al ejecutar ese archivo por separado y en una copia del código anterior a este encargo (11 de 12 aprobadas en ambas). Queda pendiente revisar esa espera del entorno de pruebas.

Revisión del cliente compilado en escritorio y con un ancho de 390 px, usando respuestas temporales en memoria: elegir «Lentejas» del catálogo, escribir «Rapante frito», recuperar ambos tras recargar y confirmar. Los dos platos aparecen marcados en el catálogo de prueba. No se escribieron datos de producción. Copia anterior, parche limitado al encargo y registros en `/tmp/plan-bacon-menu-manual-xy0pkjj5/`.

La fuente publicada está en `/tmp/plan-bacon-menu-manual-xy0pkjj5/candidato`, preparada desde la fuente pública de la ficha. Pasaron `pnpm check`, `pnpm deploy:dry` y 83 de 84 pruebas; solo se repite el fallo previo de espera de `CA-08 UI`. Las 11 pruebas del menú pasan. El guardado manual y la selección del catálogo se comprobaron también en el navegador con respuestas temporales en memoria, sin errores de consola. El servidor compilado coincide byte por byte con el anterior (SHA-256 `2b6331657e2093677e59344d8fddbfb6c2a2164e35e9d0ecc1c16f3c89c239e6`).

Cloudflare activó `d5d7aa85-1eeb-4349-bd2b-2e312d2b0af7` al 100 %, sobre `b51a7178-f0a0-414a-98b5-3e3b1dbd606d`, tras la orden de publicar. Los siete archivos públicos coinciden con la compilación verificada y el catálogo es idéntico antes y después: 41 platos y 56 opiniones. No se ejecutaron migraciones ni escrituras de datos de producción. En la web publicada se verificaron el catálogo, el filtro de hoy, la invitación a escribir nombres o elegir fichas y la exigencia de sesión para abrir el editor. Sin errores de consola. El reconocimiento automático sigue pendiente; la preferencia de evitar dobles autorizaciones queda registrada en `AGENTS.md` y en la guía de dos ordenadores.

### Pendiente: lectura automática de menús

- [ ] Recuperar en el futuro la extracción de platos desde imágenes de diferentes restaurantes: fotos de pantalla, hojas impresas, columnas y pizarras; castellano y gallego. No dar por validado un motor con una imagen tipográfica sintética.
- [ ] Primera alternativa considerada: Google Cloud Vision (`DOCUMENT_TEXT_DETECTION`) más interpretación de bloques y posiciones. Es una preferencia para evaluar, no un servicio contratado ni una integración autorizada. Comparar precisión y coste con las alternativas solo cuando se retome el encargo.
- [ ] Conservar nombres originales, separar platos de precios/cabeceras/condiciones, señalar dudas y exigir revisión antes de crear fichas. Mantener las correcciones y los vínculos al catálogo al reintentar.
- [ ] Probar con imágenes reales de todos los restaurantes. Medir platos correctos, omitidos y falsos, tiempo de corrección, latencia y coste. La foto aportada en este chat contiene diez platos legibles y debe recuperarse como caso de aceptación; no está disponible como archivo en el repositorio.

Resultado esperado de esa foto: Ensalada mixta; Sopa; Ensaladilla de salmón; Paninis de beicon y pimientos; Wok de pasta con verduras; Arroz a la marinera; Raviolis de carne gratinados; Rapante frito; Pechuga de pollo; Pollo al horno.

## Ficha con fotos y lista · 24 de noviembre de 2026

Publicada el 24 de noviembre de 2026 e incorporada a la copia local. La ficha abre por defecto «Fotos y lista»: miniaturas agrupadas y valoraciones completas sin foto intercalada. En móvil las fotos forman una tira horizontal; desde 760 px ocupan una columna a la izquierda de la lista. «Tarjetas» recupera la disposición anterior con foto y valoración juntas. Cambiar de vista conserva el orden elegido por fecha de publicación o puntuación, incluidas las reglas de desempate. Las fotos siguen abriendo la imagen completa y se mantienen los perfiles públicos, las ediciones propias y los borradores. Al abrir otra ficha se usa de nuevo el modo por defecto.

La cabecera del sitio y los márgenes de la ficha son más breves. «Añadir valoración» comparte la zona del resumen y sustituye al bloque de invitación. Los comentarios tienen texto de 16 px y más interlineado; la fecha de edición solo se repite cuando difiere de la publicación. Fotos, valoraciones, selector y borradores usan bordes de tinta, radios pequeños y sombras cortas, acordes con el catálogo. Estilos acotados en `src/dish-detail.css`.

Pasaron `pnpm check`, las 96 pruebas de la copia integrada y `pnpm build`. Las pruebas cubren el modo inicial, la alternancia, el orden y sus empates, las imágenes, los comentarios completos, los perfiles eliminados, las fechas de edición, el plato vacío, el archivado y la edición propia desde ambos modos. Revisión con datos y fotos públicos de solo lectura a 320, 360 y 1440 px: controles dentro del ancho disponible, fotos cargadas, foco de teclado visible y alternancia conservando el orden. En «Pechuga de pollo», a 360 × 800, la primera foto pasó de 609 a 362 px y el primer comentario de 914 a 609 px. Sin errores de consola en la revisión final.

Para publicar solo esta mejora se preparó `/tmp/plan-bacon-ficha-6qvzb80j/candidato` a partir de la fuente pública de los bordes. Conserva el servidor, los recursos, las dependencias y las migraciones de esa versión. Sus 84 pruebas pasan y `pnpm deploy:dry` terminó correctamente. El servidor compilado coincide byte por byte con el de la fuente pública anterior (SHA-256 `2b6331657e2093677e59344d8fddbfb6c2a2164e35e9d0ecc1c16f3c89c239e6`). El panel pendiente permanece exclusivamente en la copia integrada. El parche del encargo y los registros están en `/tmp/plan-bacon-ficha-6qvzb80j/`.

Tras la autorización de publicación, Cloudflare activó `b51a7178-f0a0-414a-98b5-3e3b1dbd606d` al 100 %, sobre `385caf53-26b3-4f79-b289-b4498c8226c0`. Los 16 archivos públicos coinciden byte por byte con la compilación. Las lecturas del catálogo y de la ficha de «Pechuga de pollo» son idénticas antes y después: se conservan 41 platos y 56 opiniones en el catálogo. No se ejecutaron migraciones ni escrituras de datos. En la web publicada se verificaron el modo inicial, la alternancia, el orden por nota conservado entre vistas, las fotos cargadas y la ausencia de desbordamiento a 360 y 1440 px. Sin errores de consola. La publicación del panel sigue pendiente.

## Borde de las tarjetas del catálogo · 24 de noviembre de 2026

Publicado el 24 de noviembre de 2026 e incorporado a la copia local. `src/macarra.css` añade a cada tarjeta un borde de tinta de 1,5 px, una sombra corta de 2 px y fondo claro. Una línea separa la foto del texto; el contenido tiene margen interior, reducido en móvil. Conserva el distintivo dorado y las columnas existentes.

`pnpm build` pasó, incluida la comprobación de tipos. Revisión del cliente compilado con lectura del catálogo público: 41 tarjetas, dos columnas a 320 y 360 px, cuatro a 1440 px y sin desbordamiento horizontal. Se comprobó el foco visible con Tab. La base local no carga la aplicación integrada porque todavía falta `grupos_app`; la revisión usó un servidor temporal de solo lectura, sin migraciones ni escrituras de producción. La captura queda en `../output/tarjetas-con-borde-movil.jpg`.

La publicación trasladó únicamente `src/macarra.css` a una copia de la fuente pública U1, preparada en `/tmp/plan-bacon-bordes-64lio4rg/candidato`. Pasó `pnpm deploy:dry` y el servidor compilado coincidió byte por byte con el anterior. Cloudflare activó `385caf53-26b3-4f79-b289-b4498c8226c0` al 100 %, sobre `59d4f66a-70a6-42e4-8760-3ef2db9adb3f`. Los 16 archivos públicos coincidieron con la compilación y el catálogo conservó sus 41 platos y 56 opiniones. En la web pública a 360 × 800 se verificaron el borde, la sombra y la ausencia de desbordamiento horizontal. El panel y sus migraciones siguen pendientes.

## U1 · Más espacio para los platos del catálogo

U1 está publicada desde el 24 de noviembre de 2026 e incorporada también a la copia de desarrollo del panel. La publicación del panel sigue pendiente. «Añadir» reúne «Plato» y «Menú». «Filtros» agrupa restaurante y orden y muestra la selección aplicada al cerrarse. El buscador y «Solo menú de hoy» permanecen visibles.

En la copia sin panel pasaron las 17 pruebas del catálogo y los restaurantes, incluida la indicación para editar el menú ya publicado. El código compilado del servidor coincide con el de la versión pública. En el navegador se comprobó el acceso con un toque al filtro de hoy, el recorrido con Tab por ambos desplegables y la devolución del foco al cerrar con Escape.

En Chrome, con los mismos 41 platos, la primera tarjeta a 360 × 800 pasó de 346 a 245 px desde el borde superior. Caben cuatro tarjetas completas frente a dos. A 320 × 800 también caben cuatro. A 1440 × 900 la cuadrícula pasó de 804 a 1136 px de ancho y de tres a cuatro columnas. Las fotos ocupan el 43,2 % de la pantalla inicial frente al 21,3 % anterior. Se comprobó la lectura de nombres de hasta 80 caracteres y la ausencia de desbordamiento horizontal a esos tres anchos. Pasaron las 93 pruebas de la copia integrada.

## Compatibilidad del catálogo y el menú con administración

F1, F2, F5 y F6 están publicadas desde el 24 de noviembre de 2026. La copia de desarrollo del panel ya incorpora las cuatro mejoras. El panel y sus dos migraciones continúan pendientes de publicación.

- Búsqueda y alta comparten la coincidencia por palabras en cualquier orden, nombre principal y alias del mismo restaurante. El catálogo activo excluye las fichas archivadas y el historial permite consultarlas. Al fusionar, los alias conducen a la ficha de destino.
- El enlace del catálogo conserva el restaurante, la búsqueda, el orden y el filtro de hoy. La posición de la tarjeta y el foco se recuperan al volver en esa pestaña.
- El editor conserva en el dispositivo las líneas corregidas y los vínculos del borrador por perfil, restaurante y fecha de Madrid. Antes de publicar, compara las revisiones que hayan cambiado. Una ficha seleccionada que desaparece del catálogo exige revisar su vínculo.
- La retirada confirmada quita la selección diaria y conserva una nueva revisión. Un reintento idéntico es seguro y una pestaña antigua debe comparar antes de volver a publicar. La retirada funciona también si todos los platos de un menú se han archivado.
- Las cuatro mejoras usan el esquema ya publicado. El panel requiere además las migraciones 0006 y 0007. Se comprobó en una base temporal la secuencia pública 0001–0005 y 0008 seguida de 0006 y 0007, incluida la conservación de los datos originales de 13 tablas y la integridad de sus relaciones. Una publicación posterior del panel debe partir de la fuente integrada para conservar los dos bloques de cambios.
- En Chrome a 360 × 800 se probaron ambas versiones con dos perfiles temporales. El enlace compartido conservó los filtros, la vuelta a la lista recuperó la tarjeta con su foco y posición, y una pestaña abierta actualizó el menú del día. Tras la retirada desde el segundo perfil, el primero recuperó su borrador, vio el aviso de retirada y pudo comparar los cambios antes de volver a publicar.
- Pasaron las 82 pruebas de la versión sin panel y las 93 de la versión integrada. En la primera se repitió la batería con seis segundos de espera para las comprobaciones asíncronas de pantalla tras dos vencimientos del límite de un segundo en el formulario de valoraciones.

## Estado de publicación y verificaciones

- Cloudflare activó U1 el 24 de noviembre de 2026 para el 100 % de las visitas. La versión `59d4f66a-70a6-42e4-8760-3ef2db9adb3f` sucede a `498e683a-0666-4847-81a3-01daeb3a6e98`. La publicación actualizó la portada, el CSS y el JavaScript del catálogo. El servidor compilado coincide byte por byte con el anterior. El panel y sus dos migraciones siguen pendientes.
- En la web publicada, los 16 archivos públicos coincidieron con la compilación. En Chrome a 360 × 800 se vieron cuatro tarjetas completas y la primera foto a 245 px. A 1440 × 900 se confirmaron cuatro columnas y la primera foto a 256 px. Se probaron «Añadir», «Filtros», «Solo menú de hoy» y la recuperación de filtros al recargar. Las lecturas del catálogo, los 6 restaurantes y sus menús coincidieron antes y después, con los mismos 41 platos en el mismo orden y el recuento de 56 opiniones.
- F1, F2, F5 y F6 se publicaron el 24 de noviembre de 2026 sobre la versión de perfiles sociales `e4815959-c4e0-4403-825d-2b3794e942b6`. Cloudflare activó `498e683a-0666-4847-81a3-01daeb3a6e98` para el 100 % de las visitas. Se desplegó el catálogo y el menú con la base existente. Las migraciones aplicadas son 0001–0005 y 0008. La publicación posterior del panel debe partir de la copia integrada con esta versión.
- Los 16 archivos públicos coincidieron byte por byte con la compilación. Tras la activación se compararon las 41 tarjetas públicas y los menús de los 6 restaurantes con su estado previo. Coinciden el orden, las puntuaciones, las referencias de foto, el recuento de 56 opiniones y los datos anteriores de los menús. Las tarjetas incluyen ahora sus alias. La foto de portada de El Volante y su miniatura también coinciden byte por byte.
- En Chrome a 360 × 800, «asado jamón» encontró «Jamón asado» en El Volante. El enlace conservó el restaurante y el orden en una pestaña nueva. Al volver de una ficha, la undécima tarjeta recuperó el foco y la misma posición. Se abrieron el perfil público, el filtro del menú de hoy y el acceso por PIN. Con los archivos publicados y datos simulados en el navegador se comprobó la recuperación del borrador al recargar y la cancelación de la retirada. La retirada confirmada con dos perfiles se probó en la base temporal.
- Perfiles sociales publicados el 24 de noviembre de 2026. Cloudflare activó `e4815959-c4e0-4403-825d-2b3794e942b6` al 100 % sobre `61ed1fae-d147-42d6-a72c-674c5b56b034`. Las firmas de las valoraciones llevan al perfil público con foto ampliada. Cada persona puede dar y retirar un «Me gusta» por perfil. Solo la sesión del destinatario accede a la lista de nombres. Se restauró y verificó la copia previa antes de aplicar `0008_me_gusta_perfil.sql`. Pasaron las 71 pruebas de la versión publicada y el recorrido con tres cuentas temporales. En la web real se comprobó la navegación desde una valoración, el acceso para dar «Me gusta» y la protección de la lista privada. Los 16 archivos publicados coincidieron con la compilación. Una lectura comparativa de D1 confirmó los mismos 6 restaurantes, 41 platos, 56 opiniones y la misma versión de la foto de perfil existente. La publicación del panel administrativo sigue independiente. Su siguiente despliegue debe partir de esta versión social.
- Fotos de perfil publicadas el 24 de noviembre de 2026 para el 100 % de las visitas. Cloudflare activó `61ed1fae-d147-42d6-a72c-674c5b56b034` sobre `2f48f9d8-78f9-4472-bca9-1608142e2dfa`, con el mantel de la valoración y el pulso de 5 ms. Desde «Mi perfil» cada persona puede previsualizar, guardar, cambiar o quitar su foto. Se restauró una copia privada de la base y se comprobó su integridad antes de aplicar `0005_fotos_de_perfil.sql` en producción. Pasaron las 68 pruebas de la versión integrada. Tras la activación se verificaron los 16 archivos públicos y se compararon el catálogo, las fichas y las imágenes con su estado anterior. Coincidieron los 6 restaurantes, 41 platos, 56 opiniones y los bytes de las 56 fotos y sus miniaturas. En Chrome a 360 px se comprobó el acceso público y, con sesión simulada en el navegador, la previsualización y cancelación de la foto y el diseño de valoración. La subida, sustitución y retirada completas se probaron en una base temporal.
- El 24 de noviembre de 2026 se publicó la pantalla de valoración con el diseño aprobado de «La loncha macarra». Cloudflare activó `2f48f9d8-78f9-4472-bca9-1608142e2dfa` para el 100 % de las visitas, sobre `1e7a7fdc-8699-4ee6-b826-d05e75d59dae` (vibración de 5 ms). Se añadieron únicamente la hoja de estilos y el mantel. El Worker compilado coincidió byte a byte con el anterior. Pasaron las 66 pruebas y se verificaron los 16 archivos públicos. Se comprobó la creación y la edición a 320, 360 y 1024 px con datos de prueba, incluida la recuperación de un borrador con foto. En la web pública se abrió una ficha desde el catálogo de 41 platos y se verificó el acceso por PIN. Con sesión simulada en el navegador se comprobaron los dos editores y el pulso de 5 ms usando los recursos publicados. Las fotos de perfil se gestionan en su propia publicación.
- El 24 de noviembre de 2026 se acortó de 10 a 5 ms el pulso por paso del slider. Cloudflare activó la versión `1e7a7fdc-8699-4ee6-b826-d05e75d59dae` para el 100 % de las visitas. Pasaron las 66 pruebas. En un arrastre simulado en Chrome se registraron tres pulsos de 5 ms al cambiar tres veces de nota. La portada y sus archivos JavaScript y CSS públicos coincidieron con la compilación probada.
- Revisado el perfil local con «La loncha macarra» a 320, 360 y 1024 px. El menú admite teclado y ofrece opciones de 44 px de alto. El aviso sobre la foto pública se lee a 13 px. Los nombres largos sin espacios se distribuyen en varias líneas en «Mi perfil» y al firmar o guardar una valoración. Comprobados los estados con foto, con inicial y con una foto pendiente de guardar.
- El 24 de noviembre de 2026 se publicó «La loncha macarra» en Cloudflare, versión `36c4b2b8-9e9a-4582-bf54-772b283c086d`, sobre la publicación `e8a93351-81c7-48e2-b6f5-d12395da651d`. Pasaron las 65 pruebas de la versión publicada y los 15 archivos públicos coincidieron con la compilación probada. Se abrió el catálogo de 41 platos y 6 restaurantes y se consultó una ficha. En Chrome se compararon las pantallas de creación y edición de valoraciones a 320, 360 y 1024 px con la versión anterior. La presentación de los editores se conserva.
- El 24 de noviembre de 2026 se publicó la vibración de 10 ms por paso del slider sobre «La loncha macarra». Cloudflare activó la versión `dc966896-70bd-41d9-a20d-e4233f44f4f8` para el 100 % de las visitas. La portada y sus archivos JavaScript y CSS coincidieron con la compilación probada, y el catálogo público devolvió 41 platos. Pasaron las 66 pruebas y la comprobación de tipos. En Chrome a 360 × 800, un arrastre táctil simulado registró un pulso por cambio en ambos sentidos y ninguno adicional al soltar. La sensación física queda por probar en un móvil real.
- Menú del día publicado el 24 de noviembre de 2026 a las 20:24 (Madrid) en la versión 0.12.0. Cloudflare asignó el 100 % del tráfico a `e8a93351-81c7-48e2-b6f5-d12395da651d`. Antes de aplicar `0004_menu_del_dia.sql` se verificó una copia de la base. Tras la publicación se compararon el catálogo y las fichas de los seis restaurantes. Se conservaron los 41 platos y las 56 opiniones. Pasaron las 65 pruebas. La web pública sirvió los archivos de la compilación probada. En una pantalla de 360 px se comprobaron el filtro, el acceso con el perfil habitual y el reconocimiento de dos platos impresos con los recursos publicados. El guardado completo se probó en una base temporal. Falta medir la lectura de una pizarra manuscrita real.
- El 24 de noviembre de 2026 a las 20:14 (Madrid) se publicó la versión 0.11.5. Se retiró «Toca o arrastra para puntuar» y el espacio que ocupaba bajo la escala. Pasaron las 57 pruebas, incluida la del aviso de puntuación obligatoria. Cloudflare asignó el 100 % del tráfico a `22fbca6b-d617-4f08-bd98-2f64df66aec9` y los archivos públicos coincidieron con la compilación probada.
- El 24 de noviembre de 2026 a las 20:11 (Madrid) se publicó el formulario 0.11.4 con comentario obligatorio. Cloudflare asignó el 100 % del tráfico a la versión `5fa7d3ea-4dfc-4369-9675-6a83c3a6d647`. El HTML, el JavaScript y el CSS públicos coincidieron con la compilación probada. La web y la API requieren texto al crear o editar una opinión. Las opiniones antiguas siguen siendo legibles y los borradores se pueden guardar incompletos. Pasaron las 57 pruebas de esta versión y las 65 del proyecto integrado. A 360 × 800 se verificaron el aviso, el foco en el comentario y el envío tras recuperar el borrador y añadir texto.
- En la prueba local previa, Chrome a 360 px leyó cuatro platos de una imagen impresa de muestra. Se comprobó la corrección de un nombre, el vínculo «Tortilla española» con «Tortilla de patatas», el alta de tres fichas sin opiniones y una segunda confirmación que conservó las cuatro fichas y marcó solo tres.
- El 24 de noviembre de 2026 a las 20:00 (Madrid) se publicó el formulario 0.11.3. Cloudflare asignó el 100 % del tráfico a la versión `3cc0c5d7-b639-47e9-b283-6d65ba87f5c2`. El HTML, el JavaScript y el CSS de la web pública coincidieron con los archivos probados. Pasaron los tipos, las 55 pruebas, la compilación y la preparación del despliegue. En Chromium a 360 × 800 se verificaron el botón Guardar visible al entrar, el bloqueo de una foto sin nota con foco en el deslizador, el teclado y la recuperación del borrador. El catálogo público devolvió 41 platos, todos con alguna opinión, el 24 de noviembre a las 19:52 (Madrid).
- El 24 de noviembre de 2026 se publicó la versión 0.11.2 en Cloudflare con el identificador `86914e34-11ef-4f2a-bb44-79b3ccf42545`, sobre la versión publicada de «Esmalte de pimentón». Se comprobaron los tipos, la compilación y 53 pruebas. En Chromium se simularon la apertura y el cierre del teclado en vertical y horizontal, incluida una pantalla con 180 px de alto disponibles y otra con una franja inferior de seguridad de 48 px. Se verificaron el toque en Guardar, el foco al corregir un error y el desplazamiento manual. El HTML, el JavaScript y el CSS de la dirección pública coincidieron con los archivos probados y el catálogo respondió correctamente.
- En el formulario de valoración, el móvil reserva la parte de la pantalla que cubre el teclado. Al escribir el comentario y al cerrar el teclado, ajusta el desplazamiento para dejar a la vista el campo y el botón Guardar. El ajuste respeta el desplazamiento manual y el zoom. En horizontal se reduce el espacio entre los controles para conservar sitio para ambos.
- El 24 de noviembre de 2026 se publicó «Esmalte de pimentón». Cloudflare asignó el 100 % del tráfico a la versión `af094419-042a-4ba4-87d8-76b797c205e3`. El HTML, el CSS y el JavaScript de la web pública coincidieron byte por byte con la compilación verificada. En Chrome a 360 px se comprobó una pista de 32 px y un brillo que sube y baja con la nota, tanto al arrastrar como con teclado. Con movimiento reducido se conserva el brillo de la nota y se omite el destello al soltar. Pasaron las 50 pruebas, los tipos y la compilación.
- El 24 de noviembre de 2026 se publicó la versión 0.11.1 en Cloudflare con el identificador `a0449b61-4fca-4b18-a6e3-03b25254c440`. Pasaron los tipos, las 50 pruebas, la compilación y la preparación del despliegue. Se verificaron en la web pública el archivo exacto de la nueva interfaz, el catálogo, una ficha y la configuración del grupo.
- En Chrome a 360 × 780, con respuestas de prueba locales, se interrumpió la confirmación de una valoración y se reintentó desde el formulario. Se conservó una sola opinión y se retiró el borrador. La foto JPEG de prueba con orientación vertical ocupaba 2,80 MB en el borrador y 1,40 MB en la subida. Queda por identificar el aviso original si se repite en un móvil real.
- Guardado de valoraciones del 24 de noviembre. El formulario conserva la clave de envío, la nota, el comentario y la foto para reintentar desde la misma pantalla. Durante el envío se puede pulsar «Dejar de esperar». Si pasan dos minutos sin confirmación, el formulario vuelve a ofrecer el guardado. Una respuesta confirmada se muestra como publicación aunque falle la retirada del borrador local.
- El navegador agrupa las escrituras pendientes del borrador. Prepara una copia de subida para los JPEG de más de 1 MiB y más de 1600 px por el lado mayor, y usa el original si la copia no pesa menos o no está lista en 1,5 segundos. El servidor valida y redimensiona la imagen, guarda sus dos tamaños en paralelo y espera a los dos antes de confirmar la opinión. Esta versión utiliza el esquema de datos existente.

- El 23 de noviembre de 2026 se publicó «Cambiar mi PIN» con tres cifras, versión de Cloudflare `e9dc1f17-d306-448d-b146-002f0b1b0b48`. La transición aprovecha los verificadores existentes y se realiza cuando cada persona elige su código. Pasaron las 40 pruebas y se comprobaron en la web publicada el acceso de tres cifras y el formulario de sustitución del PIN anterior.

- El 23 de noviembre de 2026 se publicó el acceso con PIN, versión de Cloudflare `bd3a9ac0-e766-47c9-95cd-716d41c09fba`. La migración 0003 añadió las tablas de accesos y sesiones. Los cuatro perfiles iniciales tienen acceso y Alexandre administra el grupo. Los archivos iniciales de entrega se conservan en la carpeta privada del equipo indicada en el README.
- En producción se abrió el catálogo de 32 platos y una ficha con foto y opinión como visitante. Al pulsar «Añadir valoración» apareció el formulario de PIN. Se inició una sesión de prueba de Alexandre, se consultaron las cuatro personas activas y se verificó la revocación al salir. Tipos, compilación, preparación del despliegue y 37 pruebas correctas, incluidas autoría, bloqueo temporal y revocación al renovar un PIN o desactivar una cuenta.

- El 22 de noviembre de 2026 se publicó la portada «Platos de la mesa», versión de Cloudflare `5719af04-4751-4546-ab1e-79104d2f1677`. En la web publicada se comprobó que, tras elegir perfil, aparecían 32 platos, el nombre del local en cada tarjeta y los seis restaurantes disponibles en el filtro.
- `GET /api/catalogo` limita los resultados al grupo y usa la última opinión publicada para el orden y la foto. Una edición conserva la fecha de publicación. El alta general pide el local después del nombre. Un enlace de restaurante preselecciona el local y permite cambiarlo. La versión se publicó sin migraciones. Tipos, compilación, preparación del despliegue y 35 pruebas correctas. Interfaz revisada en el navegador a 320 y 360 px.

- Publicación inicial: 11 de noviembre de 2026; versión Cloudflare `479f6912-d791-4033-8e17-fdf803f43308`.
- Slider de cocina publicado el 15 de noviembre de 2026; versión Cloudflare `c71af5d8-aa4e-4b37-817b-69f0d9f8a384`. Sin migraciones ni cambios de datos.
- Ajuste del halo y centrado de la nota publicado el mismo día; versión Cloudflare `6a59b77f-2223-400c-9945-95888267db66`.
- Catálogo de dos columnas y distintivo desde 90 publicado el mismo día; versión Cloudflare `d78d6d21-f72d-4ca5-b48e-26af7c408360`. Preparación `pnpm deploy:dry` correcta.
- Varios restaurantes publicado el mismo día; versión Cloudflare `329e86a4-e5dd-456c-b3d7-a2dfac537d85`. Sin migración ni escritura de datos; solo El Volante en la lista.
- D1 y R2 de producción creados. Migraciones 0001 y 0002 aplicadas. Se cargaron solo restaurante y perfiles, sin trasladar las muestras locales.
- HTTPS, HTML, JavaScript, restaurante, cuatro perfiles y catálogo inicialmente vacío comprobados al publicar.
- Aviso de gasto de 1 USD confirmado por el usuario en su navegador; no es un límite de cargos.
- Preparación para GitHub verificada el 15 de noviembre de 2026: copia limpia de los 42 archivos versionables, instalación desde el lockfile, migraciones y semilla locales, 15 pruebas aprobadas, tipos y compilación correctos. Repositorio conectado y publicado en https://github.com/redornitier/plan_bacon, rama `main`. GitHub Actions aprobado para el primer commit `0801e8fb4b7ffe14880e965873fcbdf1f85e5186`: https://github.com/redornitier/plan_bacon/actions/runs/43748858299. El repositorio es público según su configuración actual. Ver `VERIFICACION.md` para alcance y evidencia.
- No inferir que el catálogo sigue vacío actualmente: el equipo puede haber guardado datos reales desde la publicación.

## Pendientes

- [x] Elegida la portada con el carrusel primero y el catálogo debajo del buscador.

- [ ] Explorar **«Me lo pido por ti»** (idea de producto, 26 de noviembre de 2026). Al elegir un plato, la persona puede señalar la opinión concreta que la convenció. Después de comer, recupera esa opinión y puede responder a su autor con su propia foto, nota y comentario. La respuesta se publica como valoración del plato. La hipótesis es que tener a alguien a quien contarle cómo salió el pedido despierta las ganas de valorar y que ver el efecto de una recomendación anima a su autor a escribir otra. En una prueba, observar cuántas elecciones terminan en una valoración espontánea y quién vuelve a valorar en otra comida.

- [ ] Explorar la **Liga Bacon por temporadas** (idea de producto, 26 de noviembre de 2026). Se propone probar temporadas de seis semanas con dos títulos. El objetivo es que, al elegir qué pedir, apetezca volver después de comer para publicar una valoración.
  - **Liga Bacon.** Gana quien acumula más puntos por valorar. Cada valoración publicada suma un punto, con un máximo de uno por persona, plato y día. Volver a pedir y valorar ese plato otro día vuelve a puntuar.
  - **Loncha de Oro.** En la última semana, cada participante puede presentar una valoración propia. La mesa vota cuál le ayudó más a decidir qué pedir. Como premio, quien gane elige un plato para recomendar durante la temporada siguiente. Cuando aparezca en el menú, la ficha muestra su recomendación firmada y permite marcar «Me lo pido por ti».
  - **En la ficha del plato.** Mostrar cuántos puntos te separan de la persona que va justo por delante. Al publicar, enseñar en el momento si has empatado o ganado un puesto. La clasificación completa se puede consultar aparte.
  - **Qué observar en la prueba.** Si quienes suelen marcharse sin valorar publican por iniciativa propia para empatar o ganar un puesto, y si vuelven a hacerlo en comidas posteriores.

- [x] Los hilos de respuestas y votos están publicados desde el 3 de diciembre. Solo las valoraciones originales cuentan para la media.

- [ ] Explorar **«También lo probé · Valorar»**. Permitir publicar desde un hilo otra valoración con foto, nota y texto propios. Debería aparecer en la ficha del plato y quedar enlazada desde el hilo original, contando una sola vez.
  - En una prueba, observar si quienes preguntan antes de pedir vuelven después a contar cómo les fue el plato y publican su propia valoración.

- [x] La bandeja ya incluye «Me gusta», nuevas valoraciones y respuestas en hilos. Los avisos móviles opcionales se publicaron el 12 de diciembre.
- [ ] Comprobar la recepción en Android y iPhone físicos. Valorar nuevos tipos de aviso si se incorporan reacciones adicionales o «Me lo pido por ti».

- [ ] Permitir iniciar sesión en Plan Bacon con una cuenta de **Google** o de **Apple**.

- [ ] Lectura automática de menús aplazada por decisión del usuario. Retomarla con imágenes reales de varios restaurantes y revisión previa a guardar; [alcance y alternativas](#pendiente-lectura-automática-de-menús).

- CA-11 con dos móviles reales: cámara, galería, orientación y recuperación cruzada. Aún no se ha registrado esta comprobación ni una transformación de una foto real en producción.
- [x] Restauración conjunta comprobada el 1 de diciembre de 2026. Se exportó D1 y se copiaron mediante GET las dos imágenes de cada valoración, conservando las claves de R2. La restauración se hizo en D1 y R2 locales de Miniflare. Pasaron las comprobaciones de integridad y claves foráneas. Tras reiniciar el simulador, la API devolvió las 86 valoraciones de 64 fichas con su clave de foto original. Los 172 JPEG (86 fotos y 86 miniaturas) se pudieron decodificar y la aplicación restaurada los sirvió con el mismo SHA-256 que la copia. El alcance comprende las imágenes referenciadas por esas valoraciones.
- Clonar en el segundo ordenador y comprobar el arranque local. Autorizar Cloudflare allí solo si se necesita publicar o hacer mantenimiento remoto.

## Slider de cocina · 15 de noviembre de 2026

- Integrado el diseño interactivo aprobado en `src/RatingSlider.tsx`, con textos en `ratingCopy.ts`, efectos aislados en `ratingEffects.ts` y estilos propios en `rating-slider.css`. Sin dependencias nuevas ni cambios de API, base de datos o migraciones.
- `pnpm check`, `pnpm test` (19 aprobadas), `pnpm build` y `pnpm deploy:dry` correctos. Las pruebas nuevas cubren cambio de repertorio por gesto, coherencia de sus frases, selección explícita por teclado, bloqueo durante guardado, movimiento reducido, alternativa sin canvas y limpieza de animaciones.
- Navegador local: nueva valoración sin nota, selección de 100 con teclado, efectos cargados sin errores, cancelación y edición de una opinión de 82 conservando su foto. Sin desbordamiento horizontal a 320/360 px. El guardado y los reintentos siguen cubiertos por las pruebas de integración y formulario; no se añadieron opiniones en producción para probar.
- Compilación final y web publicada revisadas en navegador: inicio sin nota, teclado hasta 100, plato decorativo y colores correctos. Se usa la paleta clara de la aplicación; se evitó `light-dark()` porque su transformación en la compilación combinaba incorrectamente valores de variables CSS. La ficha de producción consultada conserva sus dos opiniones y su media 90,5.
- Refinamiento visual posterior: halo centrado en el plato, transparente en todos sus bordes para evitar el corte bajo la pregunta. Plato circular de 176 px, número en DM Sans con cifras tabulares y centro compartido mediante grid; eliminado el sufijo visual `/100` del plato. La escala sigue indicada en el slider, la ayuda y su descripción accesible. Comprobado en la compilación a 320/360 px con 1, 87 y 100; tipos, 19 pruebas y compilación correctos.

## Catálogo visual · 15 de noviembre de 2026

- Integrada la propuesta aprobada, con cabecera compacta en móvil, buscador a todo el ancho, selector de orden directo y acceso a añadir plato. Usa las fotos reales de la última opinión; los platos nuevos conservan una alternativa «Foto pendiente / Sin valorar».
- Estilos aislados en `src/catalog.css`; las opiniones de la ficha mantienen su disposición anterior. Sin nuevas dependencias, migraciones ni cambios de datos.
- Tipos, compilación y 22 pruebas correctos. Las nuevas pruebas cubren el umbral inclusivo de 90, los platos sin valorar, la búsqueda al cambiar de orden y los desempates por número de opiniones.
- Compilación revisada con datos y fotos reales mediante consultas de solo lectura: dos columnas a 320/360 px sin desbordamiento, tres a 1024 px, nombres largos completos, distintivos de 90 y 90,5, búsqueda y vuelta desde la ficha conservando filtro/orden. Sin errores de consola.

## Varios restaurantes · 15 de noviembre de 2026

- Integrada la propuesta aprobada. Al elegir perfil se muestra la lista de restaurantes; cada tarjeta lleva nombre, número de platos y una foto real del catálogo (última opinión publicada). Los locales sin fotos usan un plato decorativo. Se conservan la cuadrícula de platos y el distintivo desde 90.
- Navegación por `#/restaurantes/ID`, alta contextual y vuelta desde la ficha al restaurante correcto. Los filtros se guardan por restaurante mientras la página siga abierta. Se mantienen los enlaces antiguos a platos y la API antigua de El Volante.
- Sin nuevas migraciones, sin escritura de datos de producción y sin restaurantes ficticios. La semilla sigue creando exclusivamente El Volante y los cuatro perfiles iniciales.
- Tipos, compilación y 27 pruebas correctos. Se prueba aislamiento de catálogos, nombres duplicados entre restaurantes, grupo ajeno rechazado, opiniones/edición/reintentos, navegación y enlaces antiguos. Una prueba compara todas las filas originales de El Volante y recupera sus fotos tras operar en un segundo local aislado.
- Revisión local en móvil a 320/360 px: perfil → restaurante → catálogo → alta → vuelta; dos columnas sin desbordamiento y sin errores de consola. `pnpm deploy:dry` correcto y publicación completada.
- Conservación comprobada en producción antes/después: 21 platos, 27 opiniones y 54 objetos de imagen idénticos (IDs, contenido, fechas, puntuaciones, claves y ETags). SHA-256 de la comprobación: `496ab0e771af6b08741fe98494c0e5ba37ccbfd4764ce3bf21037f488fda7582`. La copia de comprobación queda en `backups/`, excluida de Git. Solo El Volante aparece en la lista publicada.

## Qué no se sincroniza con Git

Credenciales, sesiones de navegador, historial de los chats, datos de `.wrangler/state`, fotos locales y copias de seguridad. Los datos compartidos de la aplicación están en Cloudflare. La configuración de ejemplo apunta a esos recursos existentes y no contiene claves de acceso.

## Formulario dedicado y borradores con foto · 15 de noviembre de 2026

- Vista dedicada para nueva valoración y edición: cabecera breve con plato, restaurante y perfil, foto y comentario debajo del slider, sin tarjeta exterior ni opiniones debajo. Al crear un plato se abre su primera valoración. Las rutas de ficha existentes siguen funcionando.
- Se conserva `ratingEffects.ts` sin cambios: salsa WebGL, vapor, brasas, celebración, frases aleatorias, teclado y movimiento reducido. El slider usa una variante de presentación sin nombre repetido ni tarjeta anidada.
- Borradores en IndexedDB por plato/perfil/opinión: nota, comentario, foto original (Blob y nombre/MIME), fecha y clave de solicitud. Metadatos y foto se guardan atómicamente; la foto solo se escribe al sustituirla. Lectura antes de permitir editar, escrituras ordenadas, recuperación al recargar/cerrar, limpieza tras publicación, descarte explícito con confirmación. Los errores de almacenamiento no se presentan como guardados y permiten reintentar.
- Borradores locales al navegador/dispositivo, sin sincronización ni garantía ante borrado de datos, cuotas o expulsión por el navegador; no implica funcionamiento sin conexión. No se cambian API, datos de producción ni migraciones.
- Pruebas de almacenamiento con `fake-indexeddb` (solo desarrollo): bytes de foto, aislamiento por perfil/plato/edición, orden de escrituras, limpieza, recuperación de formulario y clave idempotente, fallos de almacenamiento y navegación. Tipos, compilación, 33 pruebas de la suite completa y la prueba adicional de alta → valoración aprobados (34 casos en total); `pnpm deploy:dry` correcto. Navegador local a 320/360 px: formulario dedicado, foto de prueba recuperada tras recargar (1200 × 900), nota y comentario conservados, vuelta a ficha y continuación, canvases activos y sin errores de consola ni desbordamiento. Publicado con Cloudflare `8275c447-7938-43f1-b77c-4abf314047be`. Sin escrituras en los datos compartidos de producción.
