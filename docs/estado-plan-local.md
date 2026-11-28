# Estado del plan de trabajo: versión local

26 de noviembre de 2026. Referencia: `plan-trabajo-sistema-reservas.pdf`, aportado por el propietario. Esta revisión sustituye el estado anterior del plan, no sus requisitos comerciales futuros.

## Alcance autorizado

Una cabaña completa. Todo funciona en la PC, con pagos y tarifas simbólicos: ARS 15.000 por noche de domingo a jueves y ARS 20.000 las noches de viernes y sábado. El total incluye las noches de entrada y excluye la salida. Ambas tarifas y el plazo de retención se pueden editar desde el panel.

El propietario postergó explícitamente el hosting externo, el dominio y los cobros reales. También dejó el rediseño visual para una etapa posterior. No se contrataron servicios, compraron créditos ni activaron recargas.

## Comprobación de las doce entregas

| Semana del PDF | Entrega | Estado y evidencia |
| --- | --- | --- |
| 1 | Estructura y diseño inicial | Existente y funcional: navegación y secciones públicas adaptables. El rediseño y el menú móvil desplegable quedan postergados. |
| 2 | Contenido y galería | Existente: 14 fotos optimizadas, ampliación manual, servicios, ubicación y contacto. |
| 3 | Calendario y fechas | Comprobado: entrada/salida, noches, límites de un año, años bisiestos y cambio de huésped en el día de salida. |
| 4 | Servidor inicial | Comprobado: página, archivos públicos y API desde Express; errores manejados y consultas con tiempo máximo. |
| 5 | Base de datos | Comprobado: reservas, bloqueos, solicitudes, pagos simulados y configuración persistentes. Migraciones transaccionales con registro. |
| 6 | Disponibilidad segura | Comprobado: exclusión en PostgreSQL para todos los estados que ocupan noches. Veinte intentos concurrentes con dos pools solo crean una estadía. |
| 7 | Panel privado | Comprobado: login, sesión persistente con vencimiento, listados privados y logout; no se exponen huéspedes en la API pública. |
| 8 | Gestión diaria | Implementado y probado: calendario privado, altas manuales, bloqueos, confirmación de transferencias ficticias, cancelaciones y auditoría. |
| 9 | Pago en pruebas | Implementada la simulación local del cobro total y un receptor de avisos firmados. No es una integración activa con el sandbox de Mercado Pago. |
| 10 | Cobro integrado | Estados aprobado, pendiente, rechazado y pago tardío comprobados con proveedor simulado. La integración real con Mercado Pago queda expresamente aplazada. |
| 11 | Pruebas de punta a punta | Pruebas automáticas de reglas, HTTP y PostgreSQL; recorridos reales en navegador público y panel desechable; dos perfiles de carga local. |
| 12 | Publicación y entrega | Entrega local, diagnóstico, respaldo y restauración en base temporal verificados; guía del dueño disponible. Publicación externa pendiente por decisión del propietario. |

No se declara terminado un sistema comercial publicado: las etapas de cobro externo y despliegue todavía necesitan configuración, presupuesto y aprobación del propietario.

## Arquitectura y seguridad

- `availability.js` contiene las reglas compartidas de fechas; `pricing.js` calcula el total en centavos enteros y moneda ARS. El navegador no decide el importe cobrado.
- `reservation-state.js` centraliza los estados que ocupan noches y la liberación de solicitudes vencidas. Se conserva la restricción de exclusión de PostgreSQL como última defensa ante concurrencia.
- `booking-store.js` contiene las transacciones de solicitudes, gestión diaria y conciliación simbólica. `booking-routes.js` valida y publica solo la API necesaria.
- La creación aparta fechas antes de simular un pago. El plazo inicial es de 30 minutos, editable. Aprobar un pago solo confirma dentro de plazo; si llega tarde, queda para revisión y no desplaza otra estadía.
- El receptor de pruebas valida HMAC, antigüedad y solicitud. Consulta el pago del proveedor simulado en el servidor; ignora los importes o estados enviados en el cuerpo del aviso. Los avisos repetidos no duplican reservas ni pagos.
- Los tokens públicos de solicitud son aleatorios y la base conserva su hash. La página guarda solo el identificador y token temporal en la sesión del navegador, nunca el nombre, correo o teléfono en ese almacenamiento.
- El panel conserva contraseña con scrypt, cookies HttpOnly/SameSite, verificación de origen, CSRF y límites de solicitudes. Los cambios administrativos quedan auditados.
- La cuenta web de PostgreSQL ya no es administradora: no tiene superusuario, creación de bases ni creación de roles. No puede crear/modificar cuentas del panel ni borrar reservas. La creación de usuarios, migraciones y copias usan una conexión de mantenimiento separada.
- `.env`, `.env.maintenance` y `output/backups/` no se publican ni se incluyen en Git. Las copias contienen datos privados y deben conservarse en un lugar protegido.
- El servidor escucha únicamente en `127.0.0.1`. El arranque verifica estructura, acceso privado y permisos limitados antes de anunciar que está listo. `NODE_ENV=production` rechaza el proveedor simulado.

Las reservas antiguas de demostración se conservaron. No se les asignó vencimiento retroactivamente; el dueño puede cancelarlas desde el panel si ya no las necesita.

## Errores y situaciones corregidos

| Situación | Corrección aplicada |
| --- | --- |
| Cuenta web con permisos administrativos | Cuenta limitada separada de mantenimiento. |
| Reservas nuevas sin pago bloqueando indefinidamente | Solicitudes pendientes con vencimiento y liberación antes de consultar o crear nuevas. |
| Posible alteración del importe desde el navegador | Cotización calculada en el servidor; rechazo si el total esperado ya cambió. |
| Pago tardío o aviso repetido | Conciliación idempotente y revisión sin recuperar fechas ajenas. |
| Espera circular al cargar altas manuales con un pool pequeño | Se usa la misma conexión dentro de la transacción; probado con un pool de una conexión. |
| Calendario desactualizado tras cambios de otro visitante | Acción de actualización, revalidación al volver a la página y descarte de respuestas atrasadas. |
| Peticiones de navegador sin tiempo máximo | Consultas y envíos con vencimiento y errores visibles, sin confirmaciones falsas. |
| Reinicio que anunciaba disponibilidad sin comprobar la base | Comprobación previa de tablas, configuración y permisos; mensajes de arranque claros. |
| Migraciones repetidas que volvían a modificar restricciones | Registro de migraciones y bloqueo transaccional para evitar ejecución concurrente. |
| Nombres o referencias sin uso | Análisis estático con ESLint integrado en el control general. |

## Evidencia de carga

Ver `output/checks/load-test.json`. El perfil usa un servidor y esquema temporales, 30 reservas activas ficticias y 2.000 canceladas históricas.

- Capacidad: 2.000 solicitudes HTTP, hasta 40 simultáneas, 2.000 respuestas correctas y cero fallos. Mediana aproximada: 24 ms; percentil 95: 40 ms en esta PC.
- En ese perfil se amplía la cuota únicamente en el arnés para medir el backend desde una sola IP. No cambia la cuota normal de la web.
- Protección: otras 2.000 solicitudes con los límites normales; 120 se atendieron y 1.880 recibieron el bloqueo esperado por exceso de solicitudes. Cero errores inesperados.

Esto no prueba 2.000 personas simultáneas ni garantiza esos tiempos en otro equipo o en Internet. La capacidad final depende también del hosting, conexión, fotos, proveedor de cobro y patrón de tráfico.

## Próximas decisiones

### Actualización posterior: abuso de fechas, correo y acceso

El máximo público acordado es de siete noches, comprobado al cotizar y al guardar. Las altas privadas permiten períodos mayores. La versión principal exige un correo verificado con código antes de apartar fechas y limita a una solicitud pendiente por dirección verificada. Las cuotas persistentes de códigos, su expiración y su uso único reducen el abuso; no eliminan ataques distribuidos ni identidades legítimas múltiples.

Gmail fue autorizado solo para envío, el dueño confirmó el correo de prueba y el flujo de avisos quedó conectado mediante una cola cifrada. Los mensajes se registran con la reserva y se envían después. El dueño ve un resumen de estados; un envío ambiguo queda para revisión sin reenvío automático. La recuperación de contraseña es una herramienta privada de mantenimiento en la PC y revoca sesiones. Hay límites persistentes por cuenta y vencimiento absoluto de sesión de dos horas. No se activó un segundo factor ni recuperación pública por correo.

La comprobación actual pasa 100 pruebas, con pruebas HTTP y PostgreSQL y ejecución del código del formulario en un entorno de pruebas. No se pudo repetir la inspección visual del flujo nuevo porque la conexión de navegador dejó de estar disponible. El recorrido visual anterior, sin verificación, figura como evidencia histórica en el informe de intrusión. Mercado Pago real y rediseño siguen postergados.

### Revisión del 27 de noviembre

Se corrigieron dos casos adicionales sin cambiar tarifas ni reservas existentes. Al cancelar una estadía con pago simulado aprobado, el pago conserva su estado y queda marcado para revisión; repetir la cancelación no duplica su auditoría. Si una confirmación queda esperando un bloqueo de la base, se vuelve a comprobar el vencimiento usando la hora efectiva de PostgreSQL al actualizar, tanto para transferencias como para pagos online simulados. Las pruebas reproducen esa espera y comprueban que no se confirme fuera de plazo. La suite actual pasa 72 pruebas, además del análisis estático y la comprobación de sintaxis.

El diagnóstico inicial encontró PostgreSQL disponible y el servidor web detenido; esto requiere iniciar el servidor, no reinstalar ni modificar la base. El PDF de avance del día 26 conserva su valor histórico de 69 pruebas; esta sección documenta la revisión posterior.

Mantener este entorno local mientras se revisa el presupuesto. Al autorizar producción, conectar Mercado Pago con la cuenta del dueño, definir políticas comerciales y de devolución, elegir hosting/HTTPS, configurar respaldo externo protegido y avisos por correo. El rediseño se trabaja después con el propietario. No se cambia el cupo ni se compra capacidad automáticamente.
