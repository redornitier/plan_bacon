# Plan Bacon · Auditoría y guía de interfaz

15 de diciembre de 2026 · [Rediseño publicado en Plan Bacon](https://plan-bacon.plan-bacon.workers.dev/) · [Verificación de la publicación](ESTADO.md)

## Qué necesita resolver la mesa

Al llegar a un restaurante, una persona nueva quiere ver qué hay hoy y entender si merece la pena pedirlo. Quien ya lo conoce quiere encontrar un plato concreto, ver qué opinaron los demás y volver exactamente al punto donde estaba. Al terminar la comida quiere publicar la foto, la nota y el comentario sin perderlos si algo falla.

La foto, el nombre del plato y el restaurante permiten reconocer el pedido. La **media** reúne todas las visitas. La **nota de una persona** explica su experiencia en una visita concreta. Ambas cifras usan el [mismo indicador](../src/CatalogScore.tsx) fuera de la fotografía. El dorado identifica una nota de al menos 90 en el carrusel o una media real de al menos 90 en la carta.

## Auditoría antes de editar

Se recorrió la aplicación en Chrome y se contrastaron esos recorridos con el enrutado, los componentes, los permisos, las pruebas y las reglas del servidor. Se guardó la versión inicial antes de cambiar el código. Las capturas públicas comparables se obtuvieron con esa versión y la misma copia del catálogo que se usó al final. Las capturas privadas usan sesiones de prueba en una instalación aislada.

| Fricción observada | Cambio aplicado y motivo |
| --- | --- |
| La cabecera ofrecía principalmente el logotipo y la cuenta. Descubrir un local dependía de abrir filtros. Los avisos estaban dentro de otro menú. | Cabecera con secciones, acceso directo a la bandeja y menú personal. El directorio prioriza locales con menú y distingue carta completa de menú del día. |
| Buscar un nombre dejaba encima tres conversaciones que podían ser de otros platos. El orden y el local seguían ocultos en pantallas anchas. | Al buscar o acotar por local o día, el contenido empieza con las coincidencias. En escritorio se cambia de restaurante u orden sin abrir un panel. En móvil el panel conserva una acción con el recuento. |
| Marcos dobles, etiquetas y fotos cuadradas alejaban la segunda fila. El número de opiniones podía parecer parte de la nota. | Las fotografías definen la cuadrícula. La media se alinea a la derecha del restaurante y del número de valoraciones, debajo del nombre. La lista compacta alinea las notas en una columna. |
| Los tres iconos de vista en la ficha exigían aprender sus significados. Para comparar dos fotos había que cerrar una y abrir otra. | Pestañas con texto y visor navegable en el orden elegido. En escritorio la galería comparte el ancho con las opiniones. En móvil se puede deslizar o pulsar las flechas. |
| El nombre repetido, la precisión de la nota y los errores al elegir una foto podían interrumpir una aportación. | Una coincidencia exacta en ese local ofrece abrir o valorar. Se puede ajustar la nota de uno en uno tras elegirla. El formulario diferencia los campos incompletos y permite recuperar el borrador o la foto previa. |
| Intro podía intentar publicar el menú en plena edición. Costaba localizar una línea duplicada y anticipar cuántas fichas se iban a crear. | Intro avanza, la revisión lleva a la línea afectada y el resumen cuantifica platos y fichas nuevas. Las acciones de publicar, recuperar y retirar se distinguen. |
| La bandeja mezclaba actividad y configuración del dispositivo. Perfiles, foro y gestión usaban jerarquías y controles distintos. | La bandeja carga el estado de este móvil al abrir su sección. Firma, actividad, acceso y permisos tienen destinos reconocibles. Los listados comparten filtros, separadores y acciones con texto. |

Se mantuvieron el logotipo, la loncha, DM Sans, el mantel y el plato de puntuación. El pequeño damero enlaza la sección de conversaciones con ese mantel. Los títulos de página y comentarios se leen en redonda. La cursiva se concentra en «La mesa opina».

## Alcance técnico y recorridos

Aplicación React con TypeScript y Vite. [App](../src/App.tsx) resuelve sesión, rutas por fragmento y retorno. [catalogNavigation](../src/catalogNavigation.ts) mantiene los parámetros y el historial de ficha y visor. Los datos se siguen obteniendo del Worker de Cloudflare con D1, R2 e Images. Se conservan las comprobaciones del servidor, el modelo, la autenticación y las dependencias.

| Acceso | Destinos y continuaciones |
| --- | --- |
| Público | `#/`, `#/restaurantes`, `#/restaurantes/:id` y `/historial`. El catálogo admite `q`, `orden` y `menu=hoy`. El directorio reutiliza los restaurantes activos y el catálogo, incluidos locales sin platos. La fecha corresponde a Madrid. |
| Lectura y conversación | `#/platos/:id`, `/opiniones/:id`, `/hilo` y `/respuestas/:id` dentro de esa opinión. Un enlace profundo enfoca el mensaje. El acceso desde el hilo puede pedir identificación y retornar. Los nombres llevan a `#/perfiles/:id` y las firmas a `#/titulos`. |
| Participación con sesión | `#/anadir-plato`, `#/anadir-menu`, `#/restaurantes/:id/nuevo` y `/menu`. Se mantiene el acceso antiguo `#/nuevo`. En el plato, `/valorar` y `/opiniones/:id/editar` conservan la autoría, la valoración explícita, la foto, el comentario y los reintentos. |
| Cuenta | `#/mi-perfil`, `/me-gusta` y `/titulos` dentro del perfil, `#/notificaciones` y `#/notificaciones/:id`. La guía `#/pringue` depende de que esté habilitada. La firma y los títulos son independientes de ese ajuste. |
| Equipo del laboratorio | `#/bacon-lab` conserva ideas, prompts, respuestas, copia y exportación. Los niveles 2 y 3 pueden colaborar. Solo el nivel 1 gestiona accesos y modera. |
| Gestión | `#/administracion` reúne las secciones autorizadas. Personas, platos, restaurantes, Pringue e incidencias dependen de la administración de la mesa y del ajuste correspondiente. `/permisos-laboratorio` requiere nivel 1. Se conserva `#/personas`. |

La selección de cuadrícula o lista se guarda en la pestaña. La vista de ficha se recuerda por perfil o visitante. Elegir otra foto sustituye la entrada del visor en el historial. Atrás cierra la foto y Adelante la recupera. Los borradores de opiniones y menús mantienen su separación por usuario y destino.

## Sistema de diseño

| Regla | Aplicación |
| --- | --- |
| Superficies y lectura | En [styles.css](../src/styles.css), `--paper` crema #fffaf1 y `--surface` #fffefa separan página y campos. `--ink` #221d19 y `--muted` #665d53 distinguen contenido y contexto. `--line` separa filas y `--border` delimita controles. |
| Intención y estados | `--rust` #b52c1d para acciones y selección, `--gold` #ffcf54 con tinta oscura para notas destacadas, `--green` #286044 para disponibilidad y éxito, `--danger` #9c201b para errores y `--focus` #14539a para teclado. Usar también texto, iconos o subrayado. «De lo mejor» requiere media real de al menos 90. |
| Tipografía | [typography.css](../src/typography.css) carga DM Sans local variable. Con base de 16 px, los niveles son 13 para metadatos, 14 para auxiliares, 16 para lectura, 17–20 para nombres, 20–26 para secciones y 28–40 para páginas. Cifras tabulares donde se comparan notas. |
| Composición | Espacios de 4 a 32 px en incrementos de 4 con `--space-1` a `--space-8` en rem. Contenedor máximo de 1280 px, márgenes de 12 a 40 px. Radios de 5 y 8 px, separadores finos y sombra reservada a desplegables. |
| Adaptación | La navegación se recoge hasta 864 px. Con tamaño de texto normal, la carta pasa de dos a tres columnas en 704 px y a cuatro en 1060 px. Los selectores quedan expuestos desde 1072 px. Las consultas de contenedor permiten una sola columna con texto grande. La barra deja de ser fija con poca altura o si ocupa demasiado espacio. |
| Interacción | Objetivo habitual de 44 px. Los controles compactos se verifican también con el mínimo de 24 px o su separación equivalente. Foco visible de 3 px, salto al contenido, cierre con Escape, acciones de teclado y alternativa al gesto. Transiciones breves, desactivadas con movimiento reducido. |

[SiteHeader](../src/SiteHeader.tsx) organiza la navegación. [Icon](../src/Icon.tsx) unifica los símbolos. [useDismiss](../src/useDismiss.ts) gestiona cierre y foco. [Feedback](../src/Feedback.tsx) presenta avisos de error con reintento y vacíos con un siguiente paso. [FoodPhoto](../src/FoodPhoto.tsx) reserva el espacio de la miniatura y distingue una foto pendiente de una inaccesible. [Catalog](../src/Catalog.tsx), [FrontReviews](../src/FrontReviews.tsx) y [RestaurantDirectory](../src/RestaurantDirectory.tsx) separan los tres recorridos de exploración.

## Segunda revisión y validación

Comparación en Chrome con el mismo conjunto público de 119 platos de siete restaurantes. La consulta «tarta» devuelve cinco platos en las dos versiones. Las cifras son posiciones verticales aproximadas en píxeles desde el borde superior de la ventana, al iniciar cada recorrido. Miden la distribución en este ejemplo. La longitud de los nombres y los comentarios puede cambiar el resultado.

| Elemento | Móvil 390 × 844 antes → después | Escritorio 1440 × 920 antes → después |
| --- | --- | --- |
| Altura de cabecera | 77 → 65 | 100 → 77 |
| Primera fila de portada | 431 → 417 | 431 → 429 |
| Segunda fila de portada | 790 → 695 | 890 → 760 |
| Primer resultado de «tarta» | 431 → 234 | 431 → 220 |
| Apertura de avisos desde la cabecera con sesión | 2 pulsaciones → 1 | 2 pulsaciones → 1 |

La primera iteración aún ocultaba parte del resultado si se filtraba desde muy abajo. Se corrigió el destino del desplazamiento y se hizo una prueba desde 2800 px. El primer plato queda 8 px por debajo de la barra. También se corrigieron la casilla parcialmente cubierta al abrir «Añadir», las notas que se partían y los filtros fuera de la zona visible con texto ampliado.

- **Navegador.** Google Chrome automatizado con Playwright. Pruebas entre 320 y 1920 px, alturas reducidas, texto al 200 %, teclado, orden, foco, acceso a conversaciones, menús y vuelta desde la ficha. 79 comprobaciones generales de pantalla y 26 análisis con axe-core en la última pasada general, sin errores de consola, desbordamientos ni infracciones detectadas en esa pasada. También se revisaron las fichas, formularios, gestión y comunidad por separado.
- **Integración local.** Se probó publicar y editar una valoración manteniendo su foto, rechazar una respuesta de 501 caracteres, responder, votar, recibir una notificación entre perfiles, consultar los «Me gusta», recuperar el menú, publicarlo y retirarlo manteniendo los platos. Las escrituras se hicieron en el Worker aislado. La copia pública solo se usó para leer y comparar.
- **Avisos móviles.** Se comprobó el error al faltar la configuración en el entorno de pruebas. Al repetir con claves efímeras, la compilación realizó una única consulta al desplegar los ajustes, con respuesta 200 y sin errores de consola. Axe tampoco detectó incidencias en esta vista a 320 px con texto al 200 %, 390 y 1440 px. No se envió ningún aviso real.
- **Regresión.** Pasaron `pnpm check`, las 154 pruebas de `pnpm test` y `pnpm build`. Se repitieron en la compilación la consulta, apertura de ficha, vuelta y navegación al directorio. La compilación emitió una advertencia de Node sobre `punycode`.
- **Límites.** Axe usa las reglas disponibles de WCAG 2 A/AA, 2.1 A/AA y 2.2 AA. La comprobación automática y el teclado no acreditan conformidad completa. Quedan pendientes lectores de pantalla, Safari y Firefox reales, cámara, apertura del teclado nativo y entrega de avisos en iPhone y Android físicos. No se midieron tiempos de tarea con usuarios externos.
