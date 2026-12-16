# Bacon Lab

Bacon Lab es el foro privado del equipo de Plan Bacon. Entra con tu PIN habitual, abre el menú de tu avatar y elige **Bacon Lab**. El enlace aparece cuando tu perfil tiene acceso.

## Ideas y prompts

En **Ideas** o **Prompts**, abre una publicación para leer el hilo y responder. Puedes crear publicaciones y editar tus propios textos y comentarios. Los hilos con actividad más reciente aparecen primero. Los prompts conservan sus saltos de línea y se pueden copiar completos al portapapeles.

Al pie del laboratorio, abre **Herramientas**. **Exportar Markdown** descarga las ideas y los prompts del grupo con sus hilos, autores, identificadores y fechas. Incluye también informes, descubrimientos, decisiones y referencias a las ideas. El archivo exportado contiene conversaciones privadas. Quien lo descarga elige con quién compartirlo.

## Acceso del equipo

| Nivel | Permisos |
| --- | --- |
| Usuario normal (0) | Acceso a las funciones habituales de Plan Bacon. |
| Administrador de desarrollo (1) | Participar, moderar publicaciones y comentarios y gestionar los niveles desde **Administrar la mesa → Permisos de Bacon Lab**. |
| Experimentador (2) | Publicar ideas y prompts, comentar, editar sus aportaciones y exportar. |
| Colaborador (3) | Las mismas funciones que el nivel 2 en esta versión. |

El primer administrador se designa expresamente en D1 sobre un perfil activo cuyo ID y grupo se hayan comprobado. Para dar o retirar acceso, abre el menú del avatar y elige **Administrar la mesa → Permisos de Bacon Lab**. Los permisos del laboratorio son independientes de los de **Administrar la mesa**. El Worker comprueba la sesión y el grupo en las peticiones del laboratorio y limita la administración al nivel 1.

## Datos y recuperación

La migración `0014_bacon_lab.sql` añade el nivel a `accesos` y crea dos tablas en la D1 de Plan Bacon. `lab_publicaciones` guarda grupo, tipo, título, contenido, autor y fechas. `lab_comentarios` relaciona cada respuesta con su publicación y conserva su propio autor y fechas. Las cinco ideas iniciales tienen identificadores estables y se firman como **Sistema**. Si se elimina un perfil, el hilo conserva sus aportaciones con la firma **Persona eliminada**.

Los miembros pueden leer el contenido estructurado en `GET /api/bacon-lab` y exportarlo en `GET /api/bacon-lab/exportar` con su sesión. Para recuperar la base completa se usa el procedimiento de copias de D1 del README.

## Agentes de mejora continua

En **Bacon Lab → Agentes**, elige un perfil. El Destructor busca fallos reproducibles, El Inventor investiga decisiones alrededor de la comida y El Perfeccionista revisa la interacción. Los tres comparten el registro y la biblioteca de prompts. El filtro por agente se aplica al registro común. La selección de la tarjeta superior determina para quién se prepara el prompt o se registra el informe.

1. Abre **Preparar prompt**. Elige modo y alcance. Parte de la plantilla del perfil o selecciona una publicación de **Prompts**. Puedes modificar sus instrucciones y guardarlas como un nuevo prompt con nombre. Para cambiar el original, abre su publicación y edítala con los permisos habituales. El modo y el alcance se eligen para cada encargo.
2. Revisa el texto completo. Incluye los títulos y estados privados de los hallazgos del grupo para evitar repeticiones. Comprueba el contenido que vas a compartir. **Copiar para Codex** pone el texto en el portapapeles. Si el navegador lo impide, se puede copiar la selección. La copia no genera un informe.
3. Ejecuta el encargo de forma manual en el entorno que corresponda. En **Auditoría** se entrega el análisis sin tocar el proyecto. En **Experimental** se trabaja en una copia aislada con datos de prueba. En **Ejecutivo** se aplican los cambios autorizados en la copia principal, con revisión y pruebas. Ningún modo autoriza publicar, pagar o cambiar accesos.
4. Tras la intervención, abre **Registrar informe**. Indica el modo real, la fecha de Madrid y el resultado con pruebas, límites y cambios. Introduce tokens solo si hay una medida. El historial conserva quién lo anotó y cuándo. La fecha más reciente procede de los informes aportados, sin verificación automática de la ejecución.
5. Busca antes de usar **Nuevo hallazgo**. Indica categoría, prioridad, impacto, complejidad, descripción, evidencias y solución. Puedes enlazar una publicación existente de Ideas. La coincidencia del título por grupo ignora mayúsculas, tildes de vocales, puntuación y espacios repetidos, y conserva la ñ. Comprueba manualmente si dos títulos distintos describen lo mismo. Para añadir contexto a un asunto existente puedes responder en la idea relacionada o citarlo en el informe.
6. **Cambiar estado** permite aceptar, rechazar, aplazar, solicitar implementación, resolver o reabrir. Anota el motivo y, al resolver, el cambio y su comprobación. La solicitud queda visible en el filtro de estado. Una decisión nueva conserva el historial. Si otra persona se adelanta, revisa el estado antes de decidir de nuevo.

| Nivel del laboratorio | Acciones |
| --- | --- |
| 0 o sin sesión | Sin acceso, incluida la administración de la mesa sin permiso de laboratorio. |
| 2 y 3 | Consultar, copiar, proponer, registrar informes de auditoría o experimentación, probar prototipos y exportar. |
| 1 | Además, preparar y registrar intervenciones ejecutivas y decidir sobre los hallazgos. |

Los [prototipos de El Inventor](docs/INVENTOR.md) se abren en **Prototipos**. Solo leen el catálogo y la ficha elegida. No guardan la elección. Los enlaces a las conversaciones y fichas llevan a las pantallas habituales.

## Persistencia y límites de la integración

La migración `0018_agentes_lab.sql` añade informes, hallazgos y actuaciones. `0019_primer_ciclo_lab.sql` registra la primera intervención local en el grupo Plan Bacon si ya existe. Al crear un grupo desde cero después de las migraciones, se empieza sin historial. Para reproducir ese primer ciclo en una instalación local nueva, una vez creada la semilla, se puede ejecutar `pnpm exec wrangler d1 execute DB --local --file migrations/0019_primer_ciclo_lab.sql`. Sus identificadores estables evitan repetir registros. Ninguna de las dos migraciones concede acceso.

El Worker comprueba sesión, cuenta activa, grupo y nivel también en las escrituras. La API privada usa `GET /api/bacon-lab/agentes` y tres operaciones POST bajo esa ruta, en `/informes`, `/hallazgos` y `/hallazgos/:id/estado`. El cliente envía el perfil esperado y conserva el identificador de solicitud en los reintentos. Cada decisión usa la revisión que se abrió. Las ediciones del foro envían su fecha de modificación para evitar sobrescrituras. Un conflicto conserva el texto en la pantalla mientras se copia o revisa.

La infraestructura disponible sirve el foro, las fotos y las notificaciones. No dispone de un ejecutor autorizado de Codex, una copia aislada por trabajo ni un canal de revisión de parches. Por ello, las plantillas son instrucciones para la persona que trabaja en Codex. La web no puede verificar el aislamiento, medir el consumo de la cuenta, detener una sesión externa ni revertir cambios de código. No tiene acceso a terminales ni credenciales de desarrollo. Una integración posterior requeriría permisos y presupuesto por trabajo, cola con exclusión y cancelación, registro de versiones, aislamiento, revisión y reversión. No reutilizar la cola de avisos para ejecutar instrucciones.

Para volver al cliente y Worker anteriores se pueden conservar las tablas adicionales y su historial. Nunca borrar los registros para deshacer un cambio de interfaz. Ver [primer ciclo](docs/PRIMER_CICLO.md).
