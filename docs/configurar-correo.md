# Configurar Gmail para El Durazno

Actualización del 28 de noviembre de 2026: diagnóstico privado, vigilancia de Gmail, segundo factor TOTP preparado y respaldos locales cifrados automáticos. Ver [la entrega actual y sus límites](backend-seguridad-estabilidad.md). El enrolamiento del dueño sigue pendiente.


Remitente acordado: `duraznoalojamiento@gmail.com`. Gmail API está habilitada y el dueño completó la autorización renovable de solo envío, con credenciales privadas guardadas y excluidas de Git. El dueño confirmó la recepción del único correo de prueba enviado a su cuenta principal. La base principal mantuvo cero reservas. Ver `output/checks/email-test.json`, sin claves ni tokens.

La actualización posterior conecta la verificación y los avisos a las solicitudes, confirmaciones y cancelaciones. El envío está habilitado localmente con `MAIL_ENABLED=1`; no implica habilitar cobros reales.

## Autorización de envío

1. Entrar a la consola oficial de Google con la cuenta del alojamiento. El dueño debe revisar y aceptar personalmente las condiciones de Google si aparecen. No activar facturación, prueba con créditos ni suscripciones.
2. Crear un proyecto para El Durazno y habilitar Gmail API. Configurar Google Auth Platform para uso de prueba, agregando la cuenta del alojamiento como usuario de prueba y contacto de soporte. Solicitar solamente el permiso `https://www.googleapis.com/auth/gmail.send`; no lectura ni acceso completo a Gmail.
3. Crear un cliente OAuth de tipo Aplicación de escritorio y descargar su JSON. Guardarlo localmente en la raíz del proyecto como `.env.gmail-client.json`, sin pegarlo en el chat. El cliente de escritorio corresponde a este prototipo de una sola PC; el despliegue futuro deberá revisar su flujo OAuth.
4. Ejecutar `npm.cmd run mail:authorize`. Abrir el enlace que muestra la terminal en Chrome, seleccionar la cuenta del alojamiento y revisar el permiso de envío antes de aceptarlo. No compartir la contraseña ni los códigos.
5. El proceso verifica el estado de la autorización y PKCE, recibe la respuesta solo en la interfaz local y guarda el permiso renovable en `.env.gmail-token.json`. Cierra el receptor a los cinco minutos o al terminar. No envía mensajes durante la autorización.

Los dos archivos privados ya están ignorados por Git y fuera de las rutas públicas. En Windows debe protegerse también la cuenta de usuario y el disco: el modo de archivo por sí solo no sustituye permisos NTFS ni cifrado. Para revocar el acceso, retirarlo desde la cuenta de Google y eliminar localmente el token. No desactivar controles de Google para saltar errores.

En proyectos externos con estado de prueba, Google puede limitar la vigencia de las autorizaciones renovables (habitualmente siete días con permisos como Gmail). No tomar esta configuración como un envío comercial permanente sin revisar el estado de publicación y los requisitos de verificación de Google.

## Pruebas y siguiente conexión

Las pruebas del adaptador reemplazan Google con respuestas ficticias: verifican formato de texto plano, inyección de cabeceras, estado OAuth, reutilización de token, rechazo de permisos amplios y ausencia de reintentos automáticos ante envío ambiguo. También se comprobó un envío real autorizado a Google después de simular una estadía de tres noches por ARS 55.000, cuya recepción confirmó el dueño. Las pruebas posteriores del flujo automático usan destinatarios ficticios y no envían correos reales.

`npm.cmd run mail:test` muestra la vista previa sin enviar. Solo después de autorizarlo, `npm.cmd run mail:test -- --send` envía un único correo a la misma cuenta del alojamiento, sin huéspedes ni pagos. No tiene destinatarios configurables y no se ejecuta automáticamente al iniciar el servidor.

La cola persistente se incorpora en la misma transacción que cambia la reserva; el envío ocurre después. Los mensajes pendientes se cifran con una clave derivada de `SESSION_SECRET`. Preservar esa clave junto con los respaldos protegidos; cambiarla vuelve ilegibles los avisos pendientes anteriores. Solo el dueño ve el resumen de estados en el panel. Una falla de Gmail no cancela una reserva ni convierte un pago pendiente en aprobado. Si no se puede saber si Google aceptó un envío, queda para revisión y no se reenvía automáticamente; no se promete entrega exactamente una vez frente a fallos externos.

Antes de apartar fechas, el visitante pide y valida un código de seis dígitos. Vence a los diez minutos, tiene cinco intentos y el comprobante posterior sirve una sola vez para ese correo y esas fechas. Las cuotas son tres códigos por dirección, seis por IP y sesenta globales cada quince minutos. Una dirección verificada puede tener una solicitud pendiente a la vez; el máximo público es de siete noches. Esto reduce retenciones abusivas, pero no elimina ataques distribuidos o con muchas direcciones legítimas.

El dueño recibe avisos de solicitudes y cambios; un huésped verificado recibe solicitud recibida, confirmación y cancelación. Las altas manuales con correo sin verificar no envían avisos al huésped. No se avisa automáticamente cada vencimiento de solicitud todavía. El estado vigente se consulta en el sistema, no se deduce de un correo atrasado. La cola prioriza códigos y descarta códigos vencidos. No se ejecutan reenvíos manuales de estados inciertos desde el panel: deben revisarse antes.

## Fuentes oficiales

- [OAuth para aplicaciones de escritorio, estado y PKCE](https://developers.google.com/identity/protocols/oauth2/native-app).
- [Permisos de Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes).
- [Crear y enviar mensajes](https://developers.google.com/workspace/gmail/api/guides/sending).
