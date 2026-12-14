# Consulta de disponibilidad: límite público de noches

Se reprodujo en Chrome el 14 de diciembre de 2026: una consulta de ocho noches recibía el rechazo esperado del servidor, pero el calendario mostraba un mensaje genérico de conexión. Las estadías de dos noches sí respondían correctamente.

La página ahora usa el máximo publicado por la configuración del servidor para deshabilitar salidas más largas. El texto de ayuda explica el límite. Si la configuración llega después de seleccionar fechas, vuelve a comprobar la selección y oculta las acciones de reserva cuando excede el máximo. Los rechazos públicos de solicitudes se muestran como texto; los errores internos y de conexión conservan un mensaje genérico.

Las 114 pruebas pasaron, incluidas tres regresiones nuevas: límite al cambiar de mes, configuración recibida tarde y distinción entre rechazo de duración, exceso de consultas y error interno. En Chrome se comprobó que la salida a siete noches está habilitada y a ocho no; la consulta del 15 al 22 de diciembre devolvió disponibilidad y un total simbólico de ARS 115.000. No se guardó ninguna reserva ni se envió correo.

La ampliación de la sección del norte neuquino queda pendiente de nuevas fotografías e información del dueño. Se retiró únicamente el rótulo verde repetido de la galería.
