const { sender,createGmailMailer } = require('../gmail-mailer');
const message={
    to:sender,
    subject:'Prueba de conexión de correo - El Durazno',
    text:'Este es un correo de prueba de la página de El Durazno. La conexión de envío con Gmail funciona. No corresponde a una reserva ni a un pago. No contiene datos de huéspedes.'
};
async function run() {
    if(process.argv.length!==2 && !(process.argv.length===3 && process.argv[2]==='--send')) throw new Error('Usá mail:test para vista previa o mail:test -- --send para un único envío a la cuenta del alojamiento.');
    if(process.argv[2]!=='--send') {
        console.log('Vista previa: no se envió ningún correo.');
        console.log(`Destinatario: ${message.to}\nAsunto: ${message.subject}\n\n${message.text}`);
        return;
    }
    await createGmailMailer().send(message);
    console.log('Google aceptó un correo de prueba dirigido únicamente a la cuenta del alojamiento. Comprobá su recepción y la carpeta de spam.');
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
