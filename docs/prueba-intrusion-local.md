# Prueba de intrusión controlada local

27 de noviembre de 2026. Solicitada por el propietario. Alcance: código, HTTP local y PostgreSQL en esquemas desechables. No se usó Daybreak ni se enviaron archivos del proyecto a un servicio de escaneo. No se probaron infraestructura pública, red doméstica, sistema operativo ni cuentas externas.

## Resultado

La comprobación completa aprobó 78 pruebas, incluyendo reglas funcionales y de seguridad; no son 78 ataques independientes. El análisis estático y la comprobación de sintaxis también terminaron correctamente. En los escenarios probados no se consiguió extraer datos privados, suplantar sesiones ni modificar importes o permisos. Esto no demuestra ausencia total de vulnerabilidades.

| Intento controlado | Resultado observado |
| --- | --- |
| Leer otra solicitud usando un token propio | Rechazo; no se mostró ni confirmó la solicitud ajena. |
| Cookie inventada y dirección de origen aparente alterada | No autorizó el listado privado. |
| Usar un token CSRF de otra sesión | Rechazo sin cambiar tarifas. Logout invalidó la sesión usada y conservó independiente la segunda sesión. |
| Inyección SQL en nombres y filtros | Nombres tratados como datos; filtros maliciosos rechazados; cuentas y tablas conservadas. |
| Atributos extra para cambiar estado, importe, origen o privilegios | No alteraron la solicitud ni los prototipos globales. |
| Texto con apariencia de HTML en un nombre | Se conservó como dato privado; revisión del código del navegador sin inserciones HTML ni eval. No se ejecutó una batería de XSS en todos los navegadores. |
| Rutas manipuladas, separadores codificados y variantes de archivos privados | Respuestas de rechazo, sin contraseñas, configuración ni trazas internas. |
| Notificaciones de pago falsas, antiguas o repetidas | Verificación e idempotencia comprobadas con el proveedor simulado. |
| Creación simultánea de estadías superpuestas | Un único ganador entre veinte intentos desde dos conexiones de aplicación independientes. |
| Confirmación que espera hasta vencer | No confirmó fuera de plazo; los pagos tardíos quedaron para revisión. |

## Hallazgo reproducido: retención abusiva de fechas

Actualización tras autorización del propietario: el máximo público de siete noches, la verificación del correo, las cuotas persistentes y una única solicitud pendiente por dirección verificada ya están aplicados. La prueba que retenía un año fue sustituida por una regresión que comprueba su rechazo. La suite actual pasa 100 pruebas. Persiste el riesgo residual de abuso distribuido con múltiples direcciones legítimas. Los párrafos siguientes describen el hallazgo en la versión anterior.

Un contacto ficticio sin verificar pudo crear en el esquema de pruebas una solicitud por toda la ventana de un año. Esas noches quedaron temporalmente no disponibles hasta el vencimiento. No requiere superar la cuota de solicitudes porque basta una solicitud extensa. El vencimiento existente reduce la duración del bloqueo, pero no evita este abuso de disponibilidad.

Prioridad alta antes de publicar; actualmente limitado al entorno local. Pendiente de corregir: verificar el contacto antes de retener fechas, definir una duración máxima de estadía pública editable según el negocio y reforzar cuotas de retenciones activas. Un máximo por sí solo no resuelve solicitudes distribuidas o identidades inventadas. No se impuso un límite comercial arbitrario sin definirlo con el dueño. La prueba que caracteriza este riesgo termina correctamente precisamente porque reproduce el comportamiento; no significa que esté mitigado.

Otros pendientes: segundo factor del panel, límites persistentes por cuenta, registro y alertas de fallos, recuperación segura y copias externas protegidas. HTTPS y verificación del proveedor real se revisarán antes de producción. Ver [prioridades de seguridad](seguridad-proximos-pasos.md).

## Recorrido real en navegador

Se inició una copia desechable con un usuario ficticio independiente. Se seleccionó del 4 al 7 de diciembre de 2026, con total simbólico de ARS 55.000. Se guardó la solicitud, se recuperó pendiente al recargar, se aprobó el pago simulado y se comprobó la estadía confirmada y los datos ficticios en el panel. Al cancelar, se liberaron las noches y el pago aprobado quedó señalado para revisión. El filtro Todas mostró el registro cancelado y el cierre de sesión volvió al formulario de acceso. No se observaron errores de consola en ese recorrido.

La página principal se consultó después y mantuvo cero reservas. Las pruebas no agregaron reservas ni cambiaron credenciales del dueño. Correos y Mercado Pago real siguen sin estar conectados; no se enviaron mensajes ni dinero.
