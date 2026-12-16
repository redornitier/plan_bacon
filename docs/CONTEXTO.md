# Plan Bacon · Contexto para nuevos chats

Revisado el 16 de diciembre de 2026 · [Abrir Plan Bacon](https://plan-bacon.plan-bacon.workers.dev) · [Última publicación y pruebas](ESTADO.md)

**Plan Bacon ayuda a decidir qué pedir.** Al volver a un restaurante, queremos reconocer un plato por la foto, recordar a quién le gustó y entender por qué. Después de comer, debería resultar fácil contar cómo salió el pedido. La unidad que valoramos es **el plato de un restaurante concreto**.

El grupo habitual es el punto de partida. También interesa que la aplicación sea útil a quien come de menú por su cuenta. La pregunta de producto que sigue abierta es **qué haría que esa persona quisiera dejar una valoración y volver a hacerlo otro día**.

**El rediseño del 15 de diciembre está activo en la [web principal](https://plan-bacon.plan-bacon.workers.dev/).** La versión de prueba para móvil se retiró al completar la publicación. Ver la [auditoría, las rutas y el sistema de diseño](REDISENO.md).

## Para retomar el trabajo

1. En este PC, el proyecto local de Codex abre directamente `plan-bacon/`. Desde el proyecto de ChatGPT se llega a esa misma carpeta entrando en `plan-bacon/`. Ambos ven los mismos cambios en disco y cada uno conserva su historial de chats. La carpeta superior contiene referencias del proyecto original, incluido un MVP que ya ha evolucionado.
2. Comprueba que estás en la raíz con [AGENTS.md](../AGENTS.md), [package.json](../package.json), `src/` y `worker/`. Revisa `git status --short --branch`, incluidos los archivos nuevos. **Puede haber mejoras publicadas que todavía no estén en GitHub.** Cambiar de chat en este PC no requiere clonar ni descargar otra copia.
3. Lee las entradas más recientes de [ESTADO.md](ESTADO.md) y contrástalas con el código y sus pruebas. Las entradas antiguas describen su fecha. Por ejemplo, ya se eligió una portada única, la administración está publicada y el menú se introduce a mano.
4. Para arrancar, probar o publicar, sigue el [README](../README.md). Para trabajar en otra máquina, revisa [Dos ordenadores](DOS_ORDENADORES.md). La web pública, la copia local y lo que se ha subido a GitHub pueden ir a ritmos distintos.

## Qué debe seguir funcionando

### Elegir un plato desde el móvil

- **Portada única.** «La mesa opina» va antes de «Platos». El carrusel reúne las tres últimas valoraciones publicadas de platos y locales activos del grupo. Pueden coincidir en un mismo plato. Al buscar, elegir un local o pedir solo el menú de hoy se oculta el carrusel. Vuelve al quitar esos filtros.
- **Carrusel.** A la izquierda va la foto. A la derecha, el plato, el restaurante junto a la nota individual sobre 100 y hasta dos líneas del comentario. La firma se omite solo aquí. La tarjeta abre la conversación exacta y al volver se recupera la posición. Se compactó para que se vieran más platos en la primera pantalla.
- **Notas de portada.** El [indicador común](../src/CatalogScore.tsx) se muestra fuera de las fotos en «La mesa opina», la cuadrícula y la lista. Fondo oscuro con cifra clara por debajo de 90 y fondo dorado con cifra oscura a partir de 90. Se toma la nota de cada visita en el carrusel y la media sin redondear en el catálogo.
- **Restaurantes.** El directorio público muestra primero los locales con menú de hoy. Permite consultar la carta completa, ir directamente al menú o introducirlo tras identificarse. También incluye locales activos sin platos.
- **Catálogo.** Se puede alternar entre cuadrícula y lista compacta. Cada pestaña recuerda la vista. El buscador y los filtros se mantienen a mano al desplazarse si hay altura suficiente. En escritorio se muestran directamente los selectores de local y orden. Conservar búsqueda, local, «Solo menú de hoy», orden y posición al volver de una ficha. Las tarjetas muestran foto, plato, restaurante, media y número de valoraciones. «De lo mejor» requiere una media real de al menos 90.
- **Ficha.** «Fotos y lista» es la vista inicial. «Tarjetas» agrupa cada foto con su opinión. El navegador recuerda la última vista elegida por perfil o visitante. Cambiar de vista conserva el orden, los votos y las conversaciones en curso. Los enlaces a opiniones y respuestas abren «Tarjetas» con el destino enfocado sin cambiar la preferencia. Se puede ordenar por publicación reciente o por nota descendente, con desempate por publicación.
- **Radiografía del plato.** La distribución incluye todas las valoraciones originales en grupos desplegables desde 90, 70, 50 y 1. Solo el consenso usa una media por persona. Se muestra desde tres personas distintas, con «Primeras impresiones» si son tres o cuatro. Los umbrales de dispersión y polarización figuran en el README.
- **Fotos ampliadas.** Desde las tres vistas, la foto se abre dentro de la ficha. Se puede recorrer la galería en el orden de las opiniones con flechas, teclado o gesto horizontal. Atrás cierra solo la foto. Se mantienen vista, orden, desplazamiento e hilo abierto. Adelante vuelve a abrirla. Cada valoración conserva una única foto. Probar también el acceso directo a la ficha.

### Valorar y conversar

- Catálogo, fotos, opiniones e hilos se leen en público. Para participar se necesita un perfil y una sesión que valida el servidor. El acceso usa un PIN de tres cifras. Tras identificarse se retoma la acción solicitada.
- Cada visita puede generar otra valoración del mismo perfil al mismo plato. Publicar o editar exige **nota elegida de 1 a 100, foto y comentario de hasta 500 caracteres**. Una valoración nueva empieza sin nota elegida. La edición comprueba el identificador de la opinión, el plato y el autor.
- El borrador local puede estar incompleto. Hay que conservar foto, texto, nota y clave de envío, separados por perfil, plato y opinión. Reintentar un envío debe producir una sola publicación.
- **Todas las valoraciones originales cuentan.** Si una persona puntúa el mismo plato con 60 y después con 80, hay dos opiniones y la media es 70. Si corrige la primera a 95, la media pasa a 87,5 y la foto de portada sigue siendo la segunda. La fecha de publicación decide el orden inicial del catálogo y la miniatura. El identificador desempata.
- Las respuestas y los votos se asocian a una valoración concreta. No afectan a la media ni al número de valoraciones. La campana lleva directamente a la bandeja privada, que reúne respuestas, nuevas valoraciones en platos que ya has valorado y «Me gusta». «Avisos en este móvil» permite activar y configurar las notificaciones del dispositivo.
- Solo quien administra la mesa puede borrar una valoración desde la ficha, incluso archivada, con la papelera y una confirmación. También se llega desde «Administrar la mesa → Platos → Gestionar → Ver valoraciones». El borrado retira esa visita, su hilo, votos, avisos y movimiento de Pringue. Se conservan el plato, las demás visitas y los títulos ya ganados. La edición sigue reservada al autor.

### Gestionar restaurantes y menús

- Hay un grupo con varios restaurantes. El Volante sirve de referencia para la API antigua y la instalación inicial. El catálogo del grupo incluye los demás locales. Validar siempre la pertenencia al grupo y el restaurante de destino.
- El menú se escribe o se selecciona del catálogo por restaurante y día de Madrid. Al confirmar se crean las fichas que falten, incluso con cero opiniones. Conservar borradores, avisos de edición simultánea y detección de duplicados. Retirar el menú conserva los platos y su historial.
- La búsqueda ignora las tildes de las vocales y distingue la ñ. Un nombre alternativo se vincula por decisión explícita en ese restaurante. «Tortilla española» y «tortilla de patatas» pueden referirse a la misma ficha en un local. No unirlas automáticamente ni mezclar opiniones de locales distintos.
- «Administrar la mesa» permite gestionar personas, restaurantes y platos. Archivar conserva el historial. La fusión de dos platos del mismo local conserva las aportaciones, fotos y nombres alternativos. Los permisos se comprueban en el servidor.

### Reconocer a quienes participan

- **Títulos.** Son distinciones positivas, permanentes y con mérito. La colección puede crecer. Cada persona elige su firma en «Mis títulos y firma». El progreso es privado. La firma elegida se aplica también a valoraciones anteriores. El título bajo el nombre enlaza con su regla en la [guía pública](https://plan-bacon.plan-bacon.workers.dev/#/titulos). El nombre sigue abriendo el perfil.
- **Pringue.** Es un sistema de puntos y niveles independiente de los títulos. En la última comprobación estaba desactivado en «Administrar la mesa → Pringue». El ajuste oculta niveles, marcos y guía. Se siguen registrando las aportaciones y desbloqueando títulos.
- **[Bacon Lab](../BACON_LAB.md).** Foro privado con permisos propios. En la [web principal](https://plan-bacon.plan-bacon.workers.dev/#/bacon-lab), Agentes reutiliza Prompts para El Destructor, El Inventor y El Perfeccionista. Los niveles 1 a 3 registran informes y hallazgos. El nivel 1 decide y prepara el modo ejecutivo. El encargo se copia para ejecutarlo manualmente en Codex. No hay ejecución web ni despliegue implícito. Ver [primer ciclo](PRIMER_CICLO.md) y [experimentos](INVENTOR.md).

## Criterios de diseño y colaboración

- Priorizar el móvil. Dar espacio a la comida, al nombre del plato y a lo que dijo la persona. Recortar rótulos repetidos y márgenes antes de reducir legibilidad o superficie de pulsación. Mantener el logo por encima de los textos auxiliares en la jerarquía.
- La cabecera distingue las secciones públicas de la cuenta personal. Bacon Lab y Administración respetan sus permisos independientes. Usar los colores, espacios y medidas de `src/styles.css`, la escala de `src/typography.css` y los símbolos de `src/Icon.tsx`. Reservar la sombra para desplegables.
- Conservar la identidad «La loncha macarra», con DM Sans alojada en la web, fondo crema, contornos de tinta, rojo y dorado. «La mesa opina» mantiene la cursiva editorial. Los títulos de página y comentarios se leen en redonda. El formulario tiene su propio estilo de mantel y plato esmaltado.
- Usar textos breves en español y acciones concretas como «Valorar plato», «Publicar valoración» y «Guardar cambios». En cambios visuales comprobar móvil estrecho, escritorio, texto ampliado, teclado, foco y navegación atrás.
- Si se piden propuestas antes de tocar la interfaz, presentar alternativas comparables y explicar su efecto en pantalla. Cuando se piden ideas, contrastar qué motivación resuelve cada una y cómo se podría probar. Explorar también incentivos que funcionen sin premios del restaurante.
- Una autorización basta para los pasos encargados. Si incluye publicación, verificar, desplegar y comprobar la web dentro de ese alcance. Una autorización anterior para otro cambio no se extiende a tareas nuevas.

## Pendientes e ideas recuperadas de las conversaciones

**Comprobaciones pendientes.** Completar la prueba de fotos con dos móviles reales (CA-11), comprobar la entrega de avisos en Android y iPhone físicos y verificar el arranque en un segundo ordenador cuando se prepare. La emulación en Chrome cubre parte del recorrido.

**Propuestas sin implementar o en estudio.** Esta lista conserva el motivo de cada propuesta. El encargo del usuario determina cuál retomar y con qué alcance.

| Tema | Qué se quería resolver |
| --- | --- |
| Participación | Explorar «Me lo pido por ti», «También lo probé» enlazado al hilo y Liga Bacon con Loncha de Oro. Observar si la gente vuelve a valorar en otra comida. Los hilos y votos básicos ya existen. |
| Descubrimiento | Probar una forma de descubrir platos deslizando tarjetas. Queda abierta la agrupación de platos equivalentes entre locales preservando la identidad de cada carta. |
| Restaurantes | Estudiar perfiles con gestión limitada a su local y una pantalla privada para mostrar las fichas del menú del día en el restaurante. |
| Producto comercial | Definir el alcance inicial y analizar referencias de forma general. En Bacon Lab quedaron anotadas Comidantes, Platísimo, BiteCritic, Menxaret, Bocatto y Menu2Menus. |
| Acceso y laboratorio | Estudiar acceso con Google o Apple y, por separado, un ejecutor aislado y autorizado para los prompts de Bacon Lab. El destino y la revisión ya se indican en el encargo manual. |

**Aplazado por decisión del usuario.** La lectura automática de fotos de menús se retiró. Si se retoma, partir de fotos reales de distintos restaurantes y permitir revisar el resultado antes de guardar. La clasificación en familias de platos también se dejó para más adelante.

## Dónde investigar un cambio

| Área | Código de referencia | Prueba de partida |
| --- | --- | --- |
| Inicio y catálogo | [Aplicación](../src/App.tsx), [cabecera](../src/SiteHeader.tsx), [catálogo](../src/Catalog.tsx), [restaurantes](../src/RestaurantDirectory.tsx), [carrusel](../src/FrontReviews.tsx), [navegación](../src/catalogNavigation.ts) | [Restaurantes y portada](../tests/restaurants.test.tsx) |
| Ficha y conversación | [Vistas](../src/DishReviews.tsx), [visor de fotos](../src/ReviewPhotoViewer.tsx), [hilos](../src/ReviewThread.tsx) | [Ficha](../tests/dish-detail.test.tsx) |
| Distribución y consenso | [Cálculo](../src/reviewStats.ts) | [Tramos y consenso](../tests/review-stats.test.ts) |
| Publicar y editar | [Puntuación](../src/RatingSlider.tsx), [borradores](../src/reviewDrafts.ts), [fotos](../worker/photos.ts) | [Formulario](../tests/form.test.tsx), [borradores](../tests/drafts.test.tsx) |
| Menú y administración | [Menú](../src/DailyMenu.tsx), [catálogo](../src/AdminCatalog.tsx), [permisos](../worker/accounts.ts) | [Menú diario](../tests/daily-menu.test.tsx), [administración](../tests/admin-catalog.test.ts) |
| Comunidad | [Títulos](../worker/titulos.ts), [Pringue](../worker/pringue.ts), [avisos](../worker/push.ts), [laboratorio](../worker/baconLab.ts) | [Títulos](../tests/titulos.test.ts), [avisos](../tests/push.test.ts), [laboratorio](../tests/bacon-lab.test.ts) |

La interfaz usa React, TypeScript y Vite. El [Worker de Cloudflare](../worker/index.ts) sirve la API. D1 guarda los datos, R2 las fotos e Images genera las versiones reducidas. Las [reglas compartidas](../shared/domain.ts) y las [migraciones](../migrations/) ayudan a comprobar el modelo.

## Cómo mantener la continuidad

- **En este documento** deja las decisiones duraderas, su motivo y las ideas que convenga recuperar. Cuando una propuesta se implemente, pásala al apartado correspondiente y retírala de pendientes.
- **En [ESTADO.md](ESTADO.md)** registra lo que cambió, qué se probó, qué se publicó y qué falta. Para fechas, identificadores de despliegue y resultados concretos, consulta ese registro.
- **En [AGENTS.md](../AGENTS.md)** conserva las instrucciones de trabajo. El [README](../README.md) contiene los procedimientos. No copies conversaciones privadas, exportaciones del laboratorio, datos personales ni credenciales al repositorio.
