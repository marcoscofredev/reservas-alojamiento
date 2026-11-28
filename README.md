# El Durazno: reservas locales de una cabaña

Node.js 24 o posterior, Express y PostgreSQL. Sitio público y panel privado sobre la misma base. Esta versión solo admite pagos simulados y escucha en la computadora local. El frontend visual se revisará en una etapa posterior.

## Uso diario

```powershell
npm.cmd start
```

Página pública: http://127.0.0.1:3000/ · Panel: http://127.0.0.1:3000/admin

Para revisar el entorno: `npm.cmd run diagnose`. Para control de código y pruebas: `npm.cmd run check`. Para la prueba de carga aislada: `npm.cmd run test:load`.

## Instalación en otra PC de desarrollo

1. Instalar Node.js 24 o posterior y PostgreSQL; crear una base vacía para este proyecto.
2. Ejecutar `npm.cmd ci`.
3. Copiar `.env.example` como `.env` y completar localmente la conexión inicial de mantenimiento. Nunca compartir contraseñas en el chat o Git.
4. Ejecutar `npm.cmd run db:migrate` para crear o actualizar tablas sin borrar reservas.
5. Ejecutar `npm.cmd run admin:create` en una terminal interactiva para crear las credenciales del dueño.
6. Ejecutar `npm.cmd run db:restrict` para separar la cuenta limitada de la aplicación. La conexión administrativa queda en `.env.maintenance`, ignorado por Git.
7. Ejecutar `npm.cmd run check` y `npm.cmd start`.

Las migraciones, creación de usuarios y copias usan `database/maintenance.js`; el servidor público usa `database.js`. No importar la conexión de mantenimiento desde rutas web.

## Organización

| Módulo | Responsabilidad |
| --- | --- |
| `server.js`, `startup.js`, `security.js` | Rutas públicas, arranque y defensas HTTP |
| `availability.js`, `pricing.js`, `guest.js` | Reglas de fechas, importes y datos del huésped |
| `reservation-state.js`, `reservation-store.js`, `booking-store.js` | Estados, lecturas y transacciones |
| `booking-routes.js` | Solicitudes y proveedor de pagos simulado |
| `admin-routes.js`, `admin-store.js` | Autenticación y gestión privada |
| `admin-login-guard.js`, `admin-recovery.js` | Límites persistentes de acceso y recuperación local |
| `commerce.js`, `email-workflow.js`, `gmail-mailer.js` | Verificación de contacto, cola cifrada y envío Gmail |
| `script.js`, `booking-client.js`, `admin-client.js`, `gallery.js` | Interacción del navegador |
| `database/` | Conexiones, migraciones y herramientas de mantenimiento |
| `scripts/`, `tests/` | Diagnóstico, respaldos y verificación aislada |

El servidor recalcula el total y PostgreSQL impide superposiciones. El flujo educativo anterior se conserva para pruebas aisladas; en la aplicación principal su ruta de creación devuelve 410 y se usa `/api/solicitudes`.

## Documentación y límites

- [Estado de las doce entregas del PDF](docs/estado-plan-local.md)
- [Guía del dueño y futura cuenta de cobro](docs/guia-dueno-local.md)
- [Revisión de seguridad](docs/revision-seguridad.md)

Tarifas simbólicas iniciales: ARS 15.000 de domingo a jueves y ARS 20.000 las noches de viernes/sábado. La retención inicial de una solicitud es de 30 minutos; los tres valores se pueden editar desde el panel.

Las solicitudes públicas admiten hasta siete noches, requieren un código por correo y permiten una solicitud pendiente por dirección verificada. Las estadías largas se cargan desde el panel. Ver [configuración y límites del correo](docs/configurar-correo.md).

Para recuperar una contraseña desde la PC se usa `npm.cmd run admin:reset-password`: pide la nueva clave de forma privada y cierra las sesiones anteriores. No es un enlace público de recuperación ni reemplaza un segundo factor.

Dominio, hosting externo, proveedor real de pagos y devoluciones reales quedan para una etapa posterior. El servidor rechaza habilitar el proveedor simulado con `NODE_ENV=production`.
