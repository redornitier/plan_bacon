# Primer ciclo supervisado de Plan Bacon

16 de diciembre de 2026 · Copia de trabajo local · [Uso del laboratorio](../BACON_LAB.md)

## Punto de partida

El catálogo es público. La decisión de pedido se apoya en una foto, un restaurante, las notas de las visitas y sus conversaciones. En cada ficha cuentan todas las opiniones, incluso las repetidas. La fecha de publicación decide la foto y el orden inicial. Un comentario o un voto pertenece a una opinión y no cambia la media. El menú y los alias se acotan al restaurante. La fecha del menú se calcula en Madrid.

El comensal puede buscar, cambiar de vista, volver desde una ficha, valorar con foto y recuperar un borrador de IndexedDB. El perfil permite gestionar firma, títulos y avisos. Pringue tiene su propio interruptor. La mesa administra personas y catálogo. El laboratorio mantiene su propia autorización. No se usaron datos de comportamiento de las personas para inferir intereses.

La aplicación React y TypeScript utiliza rutas por fragmento y estilos compartidos. El Worker valida las peticiones y usa D1 para las relaciones y R2 e Images para las fotos. En el laboratorio se reutilizaron la sesión, la comprobación del grupo en las consultas, el editor de Prompts, las Ideas y la exportación Markdown. El análisis se hizo con el código local, las migraciones, las pruebas y la documentación del proyecto.

## 1. El Destructor

| Incidencia y gravedad | Reproducción en pruebas | Causa | Solución y estado |
| --- | --- | --- | --- |
| Regreso involuntario al alta, media | Retrasar la respuesta de creación de plato, pulsar dos veces y volver al catálogo antes de recibirla. | La promesa completaba la navegación incluso después de salir. | Resuelta. El formulario cancela la espera y omite la navegación. Chrome mantuvo la ruta del catálogo y hubo una petición. La cancelación no deshace una escritura confirmada. |
| Borrador del foro descartado, media | Editar un prompt, cambiar el texto, pasar a editar un comentario propio y volver al prompt. | Ambos editores dependían de una sola selección. Al sustituirla se desmontaba el primero. | Resuelta. Se impiden cambios a otro editor del hilo y eliminaciones mientras se edita. |
| Sobrescritura entre pestañas, alta | Abrir dos ediciones de la misma publicación o respuesta y guardar primero una y después la otra. | Cada escritura sustituía el texto sin comprobar la revisión de partida. | Resuelta para el cliente actualizado. D1 compara la revisión. El segundo envío recibe 409 y conserva su texto. Las llamadas antiguas sin versión siguen siendo compatibles. |

En Chrome se probó también una respuesta perdida después de publicar, el reintento con el mismo identificador, el formulario en blanco, una búsqueda larga y la caducidad de sesión. El reintento dejó una sola publicación. La prueba de navegación por el directorio falló de forma intermitente porque la prueba anterior comprobaba el foco antes de que terminara Atrás. Se añadió una espera explícita de la URL restaurada y se repitió la batería completa. El laboratorio dejó de mostrarse al expirar la sesión.

Las pruebas de integración ejercitan los fallos de subida y guardado, las fotos dañadas, la edición, los borradores, la eliminación confirmada, restricciones de grupo, perfiles inactivos y fallos de avisos con servicios de prueba. La API del registro se verificó con solicitudes simultáneas, datos no válidos y versiones antiguas. No se probaron escrituras en la web pública.

## 2. El Inventor

[Evaluación de siete propuestas y criterios de prueba](INVENTOR.md). Se implementaron dos experimentos privados. La cata revela las notas y el cambio entre visitas después de elegir una ración. Los estrenos detectan platos sin valorar del menú vigente. El registro deja pendientes su evaluación por la mesa y el estudio de un recordatorio de la última visita personal. En la prueba de Chrome se enviaron dos ilustraciones JPEG de demostración por el formulario de la API. Se cargaron las dos miniaturas de R2 efímero y se abrió el hilo de la ración B. El menú de prueba mostró como estreno el plato sin valorar. No se ha medido el efecto sobre la participación.

## 3. El Perfeccionista

| Hallazgo y gravedad | Reproducción y causa | Resultado |
| --- | --- | --- |
| La búsqueda llena la pantalla, baja | Escribir 160 letras seguidas a 390 px. El título repetía la consulta y el alta arrastraba más de 80 caracteres. | Resuelto. El título ocupa una línea en esa prueba. El alta conserva el texto, señala el exceso y habilita el envío al corregirlo. |
| Selección poco legible, media | Elegir la ración B y mantener el puntero encima. El estilo general de los botones aclaraba el fondo. | Resuelto. El botón conserva el fondo de tinta y la letra dorada. Se comprobó el color calculado en Chrome. |

En el panel se ajustaron el selector de perfiles, la jerarquía de las acciones, la búsqueda por texto y los filtros. Se revisó la navegación por teclado de informes y prototipos, el estado vacío, la recuperación tras recargar, la relación con Ideas y la ocultación de acciones según el nivel. La emulación de anchos no sustituye la prueba con teléfono físico o lector de pantalla.

## Seguimiento

El [registro del ciclo](../migrations/0019_primer_ciclo_lab.sql) contiene tres informes, cinco correcciones cerradas y tres propuestas abiertas. Las decisiones posteriores no sobrescriben las anteriores. Para próximos ciclos, revisar primero el registro y preparar solo el alcance autorizado. Registrar las pruebas fallidas y sus límites, y dejar sin rellenar los tokens que no se hayan medido.
