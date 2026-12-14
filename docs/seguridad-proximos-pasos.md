# Seguridad: próximos pasos para El Durazno

Actualización del 28 de noviembre de 2026: diagnóstico privado, vigilancia de Gmail, segundo factor TOTP preparado y respaldos locales cifrados automáticos. Ver [la entrega actual y sus límites](backend-seguridad-estabilidad.md). El enrolamiento del dueño sigue pendiente.


Revisión del 27 de noviembre de 2026. Alcance actual: una cabaña, una instancia local, pagos simbólicos. Recomendaciones contrastadas con documentación oficial; no son defensas ya implementadas ni una certificación.

Actualización posterior: ya se implementaron límites persistentes por cuenta, recuperación local que revoca sesiones, verificación de correo antes de retener fechas, máximo público de siete noches, una solicitud pendiente por dirección verificada y cola cifrada de avisos. La suite actual pasa 100 pruebas. La tabla siguiente conserva la propuesta original: MFA/passkeys, alertas de seguridad generales, HTTPS, copias externas y proveedor real siguen pendientes; la cola de avisos de reservas no equivale a monitoreo completo de seguridad. Ver [el estado actual](estado-plan-local.md).

## Comprobado en el proyecto

La página ya tiene contraseñas con scrypt, sesiones privadas, CSRF, comprobación de origen, cabeceras Helmet/CSP, límites por IP, consultas parametrizadas, cuenta PostgreSQL limitada, tarifas calculadas en el servidor y restricción de exclusión para impedir reservas superpuestas. Hay vencimientos de solicitudes y conciliación idempotente del proveedor simulado. La suite más reciente aprobó 72 pruebas. La consulta de npm audit del 27 de noviembre no informó vulnerabilidades conocidas; esto no cubre errores propios ni vulnerabilidades desconocidas.

## Prioridades recomendadas

| Prioridad | Implementación | Motivo y criterio de aceptación |
| --- | --- | --- |
| 1, antes de publicar | Segundo factor para administradores, con recuperación segura | Una contraseña robada no debe bastar. Preferir passkeys/WebAuthn; TOTP es una alternativa con biblioteca mantenida. Probar enrolamiento, pérdida del dispositivo, códigos de recuperación de un solo uso y revocación de sesiones. No activar sin preparar el acceso del dueño. |
| 1, antes de publicar | Protección de login por cuenta además de IP | El límite actual por IP no frena intentos distribuidos. Registrar fallos de forma persistente, usar bloqueos temporales y respuestas genéricas. Probar reinicio del servidor y abuso contra un usuario; evitar bloqueos permanentes que permitan negar acceso al dueño. |
| 1 | Registro de fallos y alertas privadas | Actualmente hay auditoría administrativa y errores en consola, pero no un sistema de alertas persistente. Registrar fallos de acceso, bloqueos por abuso y errores de base/pagos con rotación y retención. Nunca incluir contraseñas, cookies, tokens de solicitud ni datos de tarjetas; minimizar datos personales. Probar que un fallo del registro no tumbe reservas. Los avisos por correo requieren configurar un servicio después. |
| 1, antes de publicar | HTTPS y configuración de infraestructura | Configurar dominio, certificado, cookies Secure y proxy de confianza exacto; PostgreSQL no debe exponerse públicamente. Mantener el entorno actual en loopback. Probar redirección HTTP/HTTPS y acceso a archivos privados en el hosting elegido. |
| 1, antes de pagos reales | Integración de Mercado Pago verificada en servidor | Usar el checkout del proveedor sin recibir tarjetas en esta web. Validar firma de notificaciones, consultar el pago al proveedor y comprobar estado, importe, moneda, referencia y cuenta receptora del dueño. Probar duplicados, pagos tardíos, cancelaciones y devoluciones. El simulador actual no equivale a esa integración. |
| 2 | Copias externas cifradas y restauración periódica | La copia local protege frente a errores, pero no frente a pérdida de toda la PC. Definir destino separado, cifrado, acceso mínimo y retención; probar recuperación. No contratar almacenamiento sin autorización. |
| 2 | Verificación de contacto y control de automatización | Las solicitudes pendientes ya vencen, pero todavía pueden bloquear temporalmente fechas con datos inventados. Evaluar verificación de correo antes de retener fechas o un control de bot ante abuso. Evitar CAPTCHA obligatorio para todos sin medir necesidad y accesibilidad. |
| 2 | Revisión de dependencias y pruebas en cada entrega | Mantener instalación reproducible, análisis estático, pruebas HTTP y PostgreSQL, y auditoría periódica. Revisar cambios antes de actualizar versiones; no ejecutar correcciones automáticas que rompan compatibilidad. |

## Herramientas proporcionales al proyecto

Conservar Express, Helmet, express-session, PostgreSQL y los límites actuales. No sumar microservicios, Kubernetes ni Redis únicamente por la referencia de 2.000 visitantes. Si el despliegue pasa a varias instancias, usar límites compartidos y comprobar comportamiento distribuido; la exclusión de PostgreSQL sigue siendo la defensa contra superposición. La prueba existente de 2.000 consultas con 40 en paralelo no acredita 2.000 personas simultáneas.

## Fuentes primarias

- [Express: buenas prácticas de seguridad](https://expressjs.com/en/advanced/best-practice-security/).
- [OWASP: autenticación, segundo factor y limitación de intentos](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).
- [OWASP: registro seguro de eventos](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).
- [Mercado Pago: configurar notificaciones](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/payment-notifications).

## Reseteo solicitado

El 27 de noviembre se guardó un respaldo privado antes de vaciar las seis reservas/bloqueos y los dos pagos simulados. Se eliminaron sus eventos administrativos vinculados; se conservaron el usuario administrador, la configuración de tarifas, los eventos de configuración y los archivos del sitio. Se verificaron cero reservas y cero pagos al terminar. Las copias previas todavía contienen los datos anteriores y permanecen fuera de Git; este reseteo no es una eliminación de datos de los respaldos.
