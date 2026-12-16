-- First supervised cycle in the local working copy. Only for an existing Plan Bacon group.

-- Stable IDs allow a new installation to import the same record after its seed.

INSERT OR IGNORE INTO lab_informes(id,grupo_id,agente,modo,fecha,contenido,creado_en)
  SELECT 'ciclo1:destructor',
    'plan-bacon',
    'destructor',
    'ejecutivo',
    '2026-12-16',
    'Chrome y Miniflare con datos de prueba. Corregidas la navegación tardía al crear un plato, la pérdida de texto al cambiar de editor y la sobrescritura de ediciones simultáneas. Se añadieron pruebas en restaurants, community-ui y bacon-lab. La doble pulsación envió un alta. Reintentar un prompt tras perder la respuesta conservó una publicación. Una sesión caducada dejó de mostrar el foro. Cambios locales, sin despliegue.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_informes(id,grupo_id,agente,modo,fecha,contenido,creado_en)
  SELECT 'ciclo1:inventor',
    'plan-bacon',
    'inventor',
    'experimental',
    '2026-12-16',
    'Siete propuestas valoradas en docs/INVENTOR.md. Dos pruebas de lectura en Bacon Lab. La cata contrasta visitas a una misma ficha sin guardar votos. Estrenos del menú recupera platos de hoy sin valoraciones. Verificados el cruce de fechas de Madrid, el aislamiento de fichas y la revelación de las notas. Pendiente comprobar con la mesa si ayudan a decidir o animan a dejar la primera foto.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_informes(id,grupo_id,agente,modo,fecha,contenido,creado_en)
  SELECT 'ciclo1:perfeccionista',
    'plan-bacon',
    'perfeccionista',
    'ejecutivo',
    '2026-12-16',
    'Revisión local de catálogo, alta de platos, cata y panel de agentes. Se acortó el estado sin resultados, se indicó el exceso de caracteres antes de enviar y se ajustaron contraste, acciones y filtros. En Chrome se revisaron las pantallas del registro, el prompt y el formulario a 320, 390 y 1280 px con texto normal y al 200 %. Pendientes móviles físicos y lector de pantalla.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:d1',
    'plan-bacon',
    'destructor',
    'la respuesta del alta cambia de pantalla',
    'La respuesta del alta cambia de pantalla',
    'Navegación',
    'media',
    'medio',
    'baja',
    'El alta completada volvía a dirigir a la valoración aunque el formulario ya se había cerrado.',
    'Retrasar la respuesta de Crear plato y valorar, pulsar dos veces y volver a los platos antes de recibirla.',
    'Cancelar la espera al salir e ignorar la respuesta tardía.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_actuaciones(id,hallazgo_id,estado,nota,creado_en)
  SELECT 'ciclo1:d1:cierre',
    'ciclo1:d1',
    'resuelta',
    'Chrome permaneció en el catálogo con una sola alta. La salida no revoca una escritura ya confirmada.',
    '2026-12-16'
  FROM lab_hallazgos WHERE grupo_id='plan-bacon' AND id='ciclo1:d1';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:d2',
    'plan-bacon',
    'destructor',
    'cambio de editor con texto pendiente',
    'Cambio de editor con texto pendiente',
    'Edición',
    'media',
    'medio',
    'baja',
    'Al editar un comentario se desmontaba el editor de publicación y se perdía el borrador.',
    'Editar un prompt, cambiar el texto, editar un comentario propio y volver al prompt.',
    'Bloquear el cambio a otro editor del hilo y las eliminaciones mientras se edita.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_actuaciones(id,hallazgo_id,estado,nota,creado_en)
  SELECT 'ciclo1:d2:cierre',
    'ciclo1:d2',
    'resuelta',
    'Verificado el bloqueo en Chrome y en la prueba de interfaz.',
    '2026-12-16'
  FROM lab_hallazgos WHERE grupo_id='plan-bacon' AND id='ciclo1:d2';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:d3',
    'plan-bacon',
    'destructor',
    'una edicion antigua sobrescribe otra',
    'Una edición antigua sobrescribe otra',
    'Concurrencia',
    'alta',
    'alto',
    'media',
    'La escritura aplicaba siempre el último texto recibido, sin contrastar la revisión de partida.',
    'Abrir dos ediciones del mismo prompt o comentario. Guardar una y después la otra.',
    'Comparar la revisión en D1 y conservar el segundo borrador si hay conflicto.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_actuaciones(id,hallazgo_id,estado,nota,creado_en)
  SELECT 'ciclo1:d3:cierre',
    'ciclo1:d3',
    'resuelta',
    'La prueba simultánea devuelve un guardado y un conflicto. Chrome conservó el cambio previo y el borrador.',
    '2026-12-16'
  FROM lab_hallazgos WHERE grupo_id='plan-bacon' AND id='ciclo1:d3';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:i1',
    'plan-bacon',
    'inventor',
    'dos raciones a ciegas',
    'Dos raciones a ciegas',
    'Descubrimiento',
    'alta',
    'alto',
    'baja',
    'Las visitas repetidas quedan ocultas tras una media.',
    'La misma ficha puede tener varias fotos, fechas, notas y comentarios de una persona.',
    'Probar la cata en El Inventor. Observar si la elección cambia al revelar las notas y por qué. Decidir si merece llegar a la ficha.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:i2',
    'plan-bacon',
    'inventor',
    'estrenos del menu',
    'Estrenos del menú',
    'Participación',
    'media',
    'alto',
    'baja',
    'Quien come solo puede ayudar a reconocer un plato antes de que tenga foto.',
    'El catálogo distingue menú vigente y fichas con cero valoraciones.',
    'Probar Estrenos del menú. Comprobar si identificar esos platos anima a compartir la primera ración.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:i3',
    'plan-bacon',
    'inventor',
    'la ultima vez que volvio',
    'La última vez que volvió',
    'Memoria del pedido',
    'media',
    'alto',
    'media',
    'La media no responde a qué opiné yo la última vez que apareció en el menú.',
    'Cada valoración guarda autor, fecha y ficha. El menú contiene el identificador de esa ficha.',
    'Estudiar una consulta privada y acotada al menú de hoy que recupere la última visita propia.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:p1',
    'plan-bacon',
    'perfeccionista',
    'busqueda larga sin resultados',
    'Búsqueda larga sin resultados',
    'Legibilidad',
    'baja',
    'medio',
    'baja',
    'Se repetía la consulta completa en un título y el alta heredaba un nombre demasiado largo sin aviso inicial.',
    'Pegar 160 letras sin espacios en la búsqueda a 390 px y abrir Añadir plato.',
    'Acortar el encabezado y marcar cuántos caracteres sobran sin borrar el texto.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_actuaciones(id,hallazgo_id,estado,nota,creado_en)
  SELECT 'ciclo1:p1:cierre',
    'ciclo1:p1',
    'resuelta',
    'Se conserva la consulta y se muestra el límite del nombre antes del envío.',
    '2026-12-16'
  FROM lab_hallazgos WHERE grupo_id='plan-bacon' AND id='ciclo1:p1';

INSERT OR IGNORE INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,categoria,prioridad,impacto,complejidad,descripcion,evidencias,propuesta,creado_en)
  SELECT 'ciclo1:p2',
    'plan-bacon',
    'perfeccionista',
    'contraste de la racion elegida',
    'Contraste de la ración elegida',
    'Accesibilidad',
    'media',
    'medio',
    'baja',
    'El estilo general al pasar el puntero sustituía el fondo oscuro de la selección.',
    'Elegir la ración B y mantener el puntero encima.',
    'Mantener la combinación de tinta y dorado en el botón seleccionado.',
    '2026-12-16'
  FROM grupos WHERE id='plan-bacon';

INSERT OR IGNORE INTO lab_actuaciones(id,hallazgo_id,estado,nota,creado_en)
  SELECT 'ciclo1:p2:cierre',
    'ciclo1:p2',
    'resuelta',
    'Ajustado el estilo de la selección de la cata.',
    '2026-12-16'
  FROM lab_hallazgos WHERE grupo_id='plan-bacon' AND id='ciclo1:p2';
