# Revisión funcional y de seguridad

Actualización del 28 de noviembre de 2026: diagnóstico privado, vigilancia de Gmail, segundo factor TOTP preparado y respaldos locales cifrados automáticos. Ver [la entrega actual y sus límites](backend-seguridad-estabilidad.md). El enrolamiento del dueño sigue pendiente.


## Actualización del 27 de noviembre: retenciones, correo y administrador

La suite actual pasa 100 pruebas. Se aplicaron máximo público de siete noches, verificación de correo previa a retener fechas, códigos de un solo uso con vencimiento e intentos limitados, cuotas persistentes y una solicitud pendiente por dirección verificada. La cola de avisos está cifrada, se integra transaccionalmente y evita reenvíos a ciegas ante resultados inciertos. Las pruebas usan Gmail ficticio; la autorización y el envío real inicial se verificaron por separado, con recepción confirmada por el dueño.

El panel ahora usa límites por cuenta persistentes, además de por IP; la sesión vence absolutamente a las dos horas. La recuperación local cambia el hash de contraseña, revoca sesiones y audita la acción, sin exponer un endpoint de recuperación en Internet. No se cambió la contraseña del dueño. MFA/passkeys todavía requieren una etapa de enrolamiento y no están activadas.

Se mantienen como límites: abuso distribuido o con múltiples correos válidos, entrega externa de correo y vigencia del consentimiento de Google en modo prueba; conservación/rotación de registros privados; HTTPS, despliegue y proveedor real de cobro pendientes. No se pudo repetir la inspección visual del formulario nuevo porque no había navegador conectado; sí se ejecutó su código en pruebas y el flujo HTTP real en esquemas temporales. Ver [configuración de correo](configurar-correo.md) y [guía del dueño](guia-dueno-local.md).

Las secciones siguientes conservan la evidencia y cantidades de pruebas históricas.

## Estado actual: 26 de noviembre de 2026

La versión local ahora cuenta con 69 pruebas aprobadas, ESLint sin errores y auditoría de dependencias sin vulnerabilidades conocidas. Se comprobaron solicitudes y pagos simulados, importes alterados, tokens ajenos, avisos falsos/antiguos/repetidos y veinte intentos simultáneos desde dos pools para la única cabaña. Solo se creó una estadía.

Se resolvieron dos hallazgos del informe histórico: la web ya usa una cuenta PostgreSQL sin privilegios administrativos y las solicitudes nuevas tienen vencimiento. La cuenta web no puede crear/modificar usuarios del panel ni borrar reservas. La conexión de mantenimiento quedó en `.env.maintenance`, ignorado por Git y separado de la configuración que carga la web. Las reservas antiguas de demostración se conservaron, sin vencimiento retroactivo.

Las pruebas automáticas usan servidores y esquemas temporales. El panel se probó en navegador con una cuenta ficticia y base desechable, sin pedir la contraseña del dueño. La prueba de la página pública agregó una solicitud ficticia, luego rechazada y cancelada; sus noches quedaron libres. No se modificaron las reservas anteriores.

El total se calcula en centavos enteros en el servidor y se verifica antes de apartar fechas. La conciliación usa transacciones y el reloj de PostgreSQL; un pago tardío requiere revisión y no recupera una estadía ocupada por otra persona. La página conserva solo un token temporal de acceso a su solicitud, no datos del huésped en el almacenamiento del navegador.

El servidor comprueba estructura, configuración y permisos antes de anunciar que está listo. Las peticiones web tienen tiempos máximos. Se verificaron respaldo y restauración en una base temporal separada. También se midieron 2.000 consultas con 40 en paralelo sin fallos y otra ráfaga de 2.000 con los límites normales: 120 atendidas y 1.880 bloqueadas como se esperaba. No se evaluaron 2.000 usuarios simultáneos.

**Límites pendientes:** el proveedor actual es un simulador local y no una integración activa con Mercado Pago, ni siquiera su sandbox. No procesa tarjetas ni acredita dinero; se impide iniciarlo en modo producción. Antes de publicar faltan checkout real con credenciales del dueño, verificación del receptor y del pago en el proveedor, HTTPS/hosting, política de devoluciones, recuperación de acceso y copias externas protegidas. El límite por IP no reemplaza la verificación del solicitante ni un control distribuido de abuso.

Ver [estado de las doce entregas](estado-plan-local.md) y [guía actual del dueño](guia-dueno-local.md). Las copias contienen datos privados y no deben publicarse. Ninguna de estas pruebas certifica ausencia total de vulnerabilidades.

## Historial de la revisión de octubre

Los hallazgos y cantidades de pruebas que siguen corresponden al estado anterior; para el resultado vigente usar la sección anterior y el informe del plan local.

Revisión inicial: 29 de octubre de 2026. Actualizada el 30 de octubre de 2026. Alcance: código y dependencias de esta versión, API local, calendario, panel, galería y almacenamiento PostgreSQL. No es una certificación ni una prueba de un alojamiento publicado; no incluye firewall, sistema operativo, servidor de correo ni infraestructura de hosting.

El panel privado permite consultar y cancelar reservas de prueba. Ver [su configuración y alcance](panel-privado.md). Pagos y confirmación comercial siguen pendientes. La limpieza del 30 de octubre separa las rutas del panel en `admin-routes.js` del archivo público `admin-client.js`; las rutas de la API y sus controles de acceso se conservan.

## Resultado

La última verificación pasó 54 pruebas automatizadas, incluida la integración con PostgreSQL, el panel privado y la galería. `npm audit --json` no reportó vulnerabilidades conocidas en las dependencias instaladas, incluidas las de desarrollo. Esto no garantiza ausencia de fallos desconocidos o de problemas de configuración al desplegar.

Las pruebas HTTP usan servidores temporales. Las pruebas PostgreSQL crean y eliminan un esquema separado; no agregan reservas ni huéspedes a la tabla del proyecto. Se volvió a consultar el rol de conexión: mantiene activos los tres permisos elevados detallados abajo. La consulta solo leyó esos atributos; no modificó roles ni credenciales.

## Riesgos pendientes antes de publicar

| Prioridad | Hallazgo | Evidencia e impacto | Próximo cambio |
| --- | --- | --- | --- |
| Alta | La conexión usa un rol de PostgreSQL con privilegios excesivos. | Se verificaron `rolsuper`, `rolcreatedb` y `rolcreaterole` activos. Un fallo futuro de la aplicación tendría un alcance mayor sobre la base. | Crear un rol exclusivo de la app con los permisos mínimos y separar las credenciales de migración. No se modificó la contraseña ni el rol local durante esta revisión. |
| Alta | Una reserva de demostración bloquea noches sin verificación y sin vencimiento. | POST es público y guarda estado `demo`. El límite de intentos reduce abuso por una IP, pero no verifica al solicitante ni evita abuso distribuido. | Diseñar solicitudes pendientes con vencimiento y confirmación privada; considerar verificación de contacto y medidas contra automatización. |
| Media | La gestión comercial de pagos y confirmaciones todavía no existe. | El panel privado ya consulta huéspedes y cancela reservas de prueba con autenticación y sesiones; todavía no procesa pagos ni confirma cobros. | Incorporar estados y vencimientos, revisión de transferencias y verificación del proveedor de pagos. |
| Media | El entorno actual es HTTP local. | El servidor arranca en la interfaz local. No se evaluó un despliegue con HTTPS. | Configurar HTTPS, dominio, proxy de confianza, secretos y permisos del hosting. No exponer este servidor de desarrollo directamente. |

## Defensas agregadas

- Helmet con política de contenido: scripts, estilos y conexiones del propio sitio; el iframe de Google Maps se permite explícitamente. Se quitó el único estilo en línea, cuyo equivalente ya estaba en CSS.
- Bloqueo de la inserción de la página en marcos ajenos, prevención de interpretación incorrecta de tipos de archivo y ocultamiento de la cabecera identificadora de Express.
- Validación de Host y rechazo de escrituras de navegador con un Origin ajeno o contexto cross-site. Esto es una defensa del navegador, no autenticación: un cliente directo puede construir sus propias cabeceras.
- Límite por IP: 120 peticiones a la API por minuto y 10 intentos de creación por 15 minutos. Incluye solicitudes inválidas. Devuelve 429 y un tiempo de espera.
- Las respuestas de API llevan `Cache-Control: no-store`, incluidos errores y límites.
- Errores y recursos inexistentes tienen respuestas genéricas; no se devuelve el detalle interno ni una traza.
- Git ignora `.env` y sus variantes, manteniendo `.env.example` como plantilla pública. Se comprobó que `.env` no está entre los archivos rastreados actualmente. No se revisó todo el historial de Git.

Los contadores son locales a cada proceso y se reinician con Node. Para varios servidores o un proxy de producción habrá que configurar un almacenamiento compartido y verificar la IP real; no se confía automáticamente en cabeceras reenviadas.

## Verificaciones funcionales y de privacidad

- Validación del lado servidor: fechas reales, orden, una noche mínima, ventana móvil de un año y años bisiestos.
- Validación de nombre, correo, teléfono opcional, tipos de datos y longitudes. Cuerpo JSON limitado a 4 KB.
- SQL parametrizado: un nombre con apóstrofo y etiquetas se conserva como dato literal; no cambia la consulta.
- La API pública de reservas devuelve solo entrada y salida. Guardar devuelve identificador, fechas y estado; nunca datos del huésped.
- No se encontró uso de `innerHTML`, evaluación de código o almacenamiento del huésped en localStorage en el script revisado.
- La base rechaza superposiciones aun con dos peticiones simultáneas; permite estadías contiguas. Los datos sobreviven al reinicio de conexiones y servidor.
- Un fallo de almacenamiento devuelve error; no se sustituye por una lista vacía que parezca disponible.
- La migración preserva las reservas anteriores.
- Se probaron archivos privados y rutas de recorrido de directorios sin obtener contenido privado.

## Cómo activar y repetir

Reiniciar Node con Ctrl+C y `npm start`, y recargar la página. El proceso que ya estaba abierto no carga por sí solo los cambios del servidor.

Desde Git Bash:

```bash
npm test
PG_INTEGRATION=1 npm test
npm audit --omit=dev
```

Para un futuro despliegue se requiere `NODE_ENV=production` y `PUBLIC_ORIGIN` con el dominio HTTPS exacto. Esa comprobación por sí sola no resuelve los riesgos de negocio ni configura el hosting.

## Referencias

- [Recomendaciones de seguridad de Express](https://expressjs.com/en/advanced/best-practice-security/)
- [Cabeceras y política de contenido con Helmet](https://helmet.js.org/)
- [Límites de peticiones con express-rate-limit](https://express-rate-limit.mintlify.app/quickstart/usage)
- [Consultas parametrizadas con node-postgres](https://node-postgres.com/features/queries)
