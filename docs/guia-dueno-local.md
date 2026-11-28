# Guía del dueño: pruebas locales

Este entorno no cobra dinero ni recibe datos de tarjetas. Usar siempre huéspedes ficticios y no hacer transferencias reales.

## Entrar

En la carpeta del proyecto, iniciar con `npm.cmd start`. Abrir `http://127.0.0.1:3000/` para la página pública y `http://127.0.0.1:3000/admin` para el panel. El usuario y contraseña del dueño se mantienen; no es necesario volver a crearlos.

La PC y PostgreSQL deben estar encendidos. Esta dirección funciona en esa computadora: no publica el sistema en Internet. La conexión remota de ChatGPT es una función separada.

## Practicar una reserva

Actualización: la página permite hasta **siete noches** por solicitud. Para estadías de ocho noches o más, coordinar y cargarlas desde el panel privado. Antes de guardar, el visitante debe pedir un código en su propio correo y validarlo; el código no aparta fechas ni confirma pagos. Vence en diez minutos y no se comparte. Usar un nombre ficticio pero un correo propio para poder recibirlo. No usar direcciones de otras personas para las pruebas.

1. Elegir una entrada y una salida libres. La salida no ocupa esa noche.
2. Revisar el total simbólico. Por ejemplo, de viernes a lunes son dos noches de ARS 20.000 y una de ARS 15.000: ARS 55.000 en total.
3. Completar nombre y correo ficticios; el teléfono es opcional.
4. Elegir pago online simulado o transferencia de prueba y guardar la solicitud.
5. En pago online, usar los botones de aprobación, pendiente o rechazo. Aprobar confirma; rechazar libera; pendiente conserva las fechas hasta el vencimiento.
6. La solicitud pendiente se recupera al recargar en esa misma sesión del navegador. Se puede actualizar su estado. No guardar su token en capturas públicas ni compartirlo.

Si se pierde una respuesta, actualizar el estado antes de repetir una operación. Un mensaje de error no equivale a una confirmación. Si venció la solicitud, elegir nuevamente las fechas; un pago tardío no recupera una estadía ocupada por otra persona.

## Administrar

- **Tarifas y medios de pago:** editar precios de días de semana y viernes/sábado, plazo de retención y medios habilitados. Pausar pagos online afecta solicitudes nuevas; los pagos ya iniciados siguen verificándose.
- **Cargar reserva manual o bloquear fechas:** elegir entrada/salida. Para una reserva manual, completar nombre y correo. Para mantenimiento o uso propio, marcar bloqueo y agregar una nota opcional.
- **Calendario de ocupación:** elegir el mes para ver las noches ocupadas. La lista muestra huésped, estado, total y notas privadas.
- **Transferencias:** confirmar solo una transferencia ficticia en esta etapa. En producción, primero se comprueba que el dinero esté acreditado en la cuenta; un comprobante enviado no basta.
- **Cancelar y liberar fechas:** cancela la estadía o bloqueo seleccionado y conserva el registro. Si el pago simulado estaba aprobado, queda marcado para revisión en el filtro «Todas». Cancelar no devuelve dinero ni cambia un pago aprobado a rechazado. En este simulador no se procesan devoluciones reales.
- **Cerrar sesión:** oculta los datos y termina la sesión del panel. En una computadora compartida, cerrar la sesión siempre.

El dueño recibe avisos en el correo del alojamiento. El visitante verificado recibe avisos de solicitud, confirmación y cancelación. Se conserva la etiqueta PRUEBA y no hay cobros reales. El panel muestra si hay mensajes en cola, aceptados por Google, fallidos o pendientes de revisión. Un correo aceptado por Google todavía puede acabar en Spam; el estado válido de la reserva es el del sistema.

## Recuperar el acceso al panel desde la PC

Ejecutar `npm.cmd run admin:reset-password` en la carpeta del proyecto, usando una terminal interactiva. Escribir el usuario y la contraseña nueva dos veces; la clave no se muestra y no debe mandarse al chat. Esto cierra todas las sesiones anteriores y deja registro del cambio. Usa la conexión de mantenimiento de esta PC; no existe un enlace público que permita cambiar contraseñas por correo.

El acceso se bloquea temporalmente tras cinco intentos fallidos sobre una misma cuenta, además del límite por IP. El bloqueo dura quince minutos y persiste al reiniciar. Las sesiones duran como máximo dos horas aunque se siga usando el panel. Al actualizar desde versiones anteriores puede ser necesario volver a ingresar. No se cambió tu contraseña al instalar esta mejora. El segundo factor sigue pendiente de enrolamiento y no está activado.

## Diagnóstico y respaldo

| Acción | Comando |
| --- | --- |
| Diagnóstico de base, permisos y servidor | `npm.cmd run diagnose` |
| Revisar código y ejecutar pruebas completas | `npm.cmd run check` |
| Simular carga en datos separados | `npm.cmd run test:load` |
| Crear respaldo local | `npm.cmd run db:backup` |
| Verificar restauración en una base temporal | `npm.cmd run db:restore-check` |

Los respaldos quedan en `output/backups/`. Contienen información privada y no deben publicarse ni subirse a Git. La verificación de restauración crea y elimina una base temporal; no sobrescribe el alojamiento. Las credenciales administrativas se guardan en `.env.maintenance`, separado de la cuenta limitada de la web.

Si el puerto está ocupado, cerrar el servidor anterior antes de iniciar otro. Para detenerlo, usar Ctrl+C. Si la terminal pregunta si desea terminar el trabajo por lotes, confirmar con S o Y según las opciones que muestre.

## Cómo irá el dinero a la cuenta del dueño, más adelante

1. El dueño utilizará su propia cuenta de Mercado Pago y una aplicación de integración asociada a esa cuenta. Se verificará quién es el vendedor receptor.
2. Primero se validará la integración con usuarios y credenciales de prueba del proveedor. Las claves se guardarán solo en el servidor; nunca en el HTML, JavaScript público, Git o este chat.
3. El cobro se realizará en el checkout de Mercado Pago. La web del alojamiento no pedirá ni almacenará número de tarjeta o código de seguridad.
4. Antes de confirmar una reserva, el servidor consultará el pago en Mercado Pago y comprobará vendedor receptor, referencia de reserva, importe, moneda, modo de prueba/real y estado aprobado. Abrir una pantalla de éxito no confirma nada por sí solo.
5. Se probarán avisos firmados, duplicados y tardíos, y se acordarán devoluciones y cancelaciones antes de habilitar dinero real.

Este proveedor real todavía no está conectado. El receptor y los pagos existentes son exclusivamente una simulación local. No basta con reemplazar una clave para convertirlos en cobros comerciales.

Referencias oficiales: [Checkout Pro y preferencias](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro-preferences/overview), [notificaciones de pago](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-preferences/payment-notifications).
