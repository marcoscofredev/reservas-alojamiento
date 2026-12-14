# Backend: seguridad, estabilidad y estructura

Entrega local del 28 de noviembre de 2026. Pagos reales y publicación no forman parte de esta etapa.

## 1. Diagnóstico y avisos privados
operations.js registra eventos estructurados con una lista positiva de campos. No incluye cuerpos, URL, destinatarios, contraseñas, cookies, semillas ni tokens. Cada solicitud tiene una referencia aleatoria para investigar errores. El panel, dentro de Estado del sistema y seguridad, muestra un historial y avisos persistentes; el acceso público a esos datos está rechazado.

Los archivos están en output/operations, fuera de Git y de las rutas públicas. Se rotan a partir de 2 MiB, con cinco archivos históricos. La cola de escritura está acotada; una falla del disco no tumba la reserva y se indica en el panel. Los fallos de correo y respaldo se resuelven al comprobar una recuperación. El último error del servidor permanece como aviso para revisión. No son notificaciones por correo ni monitoreo externo con disponibilidad continua.

## 2. Estado de Gmail
El servidor comprueba la autorización al iniciar y cada 15 minutos, reutilizando los tokens válidos. Esta comprobación no envía mensajes y no lee la bandeja. Distingue envío pausado, conexión comprobada, conexión no disponible y necesidad de renovar autorización. Un archivo de autorización faltante también requiere renovación.

Si aparece el aviso de renovar Google, ejecutar npm.cmd run mail:authorize en la PC del alojamiento y completar personalmente la autorización. No pegar credenciales en el chat. Si Google sigue en modo Testing, sus refresh tokens pueden vencer a los siete días; no se cambió el proyecto de Google ni se activó facturación. Las cuotas y fallos de entrega siguen reflejados en el resumen de correos; que Google acepte un mensaje no garantiza que llegue a Recibidos.

## 3. Segundo factor del panel
Se agregó TOTP con otplib, semilla cifrada con AES-256-GCM y clave derivada de SESSION_SECRET. La semilla no sale en respuestas HTTP. Los códigos ya usados se rechazan mediante bloqueo transaccional. Hay ocho códigos de recuperación aleatorios de 128 bits; se guardan hashes HMAC y se consumen una sola vez, incluso con intentos simultáneos. Los intentos siguen sujetos a los límites por cuenta e IP.

El segundo factor del dueño NO está activado: falta vincular su dispositivo. No se cambió la contraseña ni se creó otra cuenta del dueño.

Para activarlo, abrir una terminal interactiva del proyecto y ejecutar npm.cmd run admin:mfa. Ingresar personalmente usuario y contraseña, agregar la clave a una app de autenticación, comprobar su código y guardar los códigos de recuperación fuera de esta PC. Escribir GUARDADOS para terminar. La operación cierra sesiones anteriores; esperar al siguiente código antes de volver a ingresar. No compartir la clave ni los códigos.

Si se pierde el autenticador, se puede ingresar con contraseña y un código de recuperación. La recuperación local con npm.cmd run admin:mfa:disable requiere acceso a la PC y a las credenciales de mantenimiento, contraseña actual y confirmación explícita. Desactiva MFA, deja auditoría y cierra sesiones. Si también se olvidó la contraseña, primero usar la recuperación local de contraseña. Después volver a vincular el autenticador. TOTP mejora la seguridad, pero no ofrece la resistencia al phishing de una passkey.

## 4. Respaldos automáticos locales
El servidor revisa la necesidad de copia al iniciar y cada hora; crea una nueva cuando pasaron 24 horas. Funciona mientras esta PC y el servidor estén encendidos. No se instaló una tarea de Windows ni se contrataron servicios externos.

Las nuevas copias son AES-256-GCM en output/backups, con catálogo comprobado y restauración en una base temporal antes de considerarlas verificadas. Se conservan las últimas 30 copias cifradas; las copias antiguas sin cifrar preexistentes no se borraron. Un candado impide dos procesos automáticos a la vez y los errores aparecen en el panel.

Comandos manuales: npm.cmd run db:backup y npm.cmd run db:restore-check. El segundo nunca restaura sobre el alojamiento: crea y elimina una base temporal generada para la prueba. Se probó una restauración real de la nueva copia cifrada.

La clave local .env.backup-key es indispensable para descifrar. Conservar también .env y .env.maintenance de manera privada: SESSION_SECRET protege las semillas del segundo factor y los mensajes cifrados. Los archivos privados no se publican ni se suben a Git. El respaldo de base no reemplaza la conservación del código y de esta configuración. No borrar esas claves. Una copia en el mismo disco NO protege ante la pérdida del disco o de la PC; queda pendiente una copia externa cuando el dueño disponga de un destino.

## Pruebas y límites
111 pruebas aprobadas en la suite, con datos aislados. Se probaron códigos vencidos/reutilizados, recuperación concurrente, privacidad de rutas, persistencia de avisos, rotación del registro, fallas de disco, corrupción y claves erróneas de copias, exclusión de ejecuciones paralelas y vencimiento de autorización de Gmail mediante respuestas ficticias. El panel nuevo se comprobó en navegador con una cuenta temporal, sin usar las credenciales del dueño.

El servidor local sigue usando una cuenta limitada de PostgreSQL. La migración 007 agregó campos sin reemplazar reservas. La web solo puede actualizar el paso TOTP y los hashes consumidos; no puede cambiar la contraseña ni la semilla mediante ese permiso. La activación de MFA y el destino externo del respaldo son los pendientes operativos del dueño.
