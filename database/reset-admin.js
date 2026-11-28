const readline=require('node:readline/promises');
const pool=require('./maintenance');
const {hiddenQuestion}=require('./create-admin');
const {resetAdminPassword}=require('../admin-recovery');
async function reset() {
    if(!process.stdin.isTTY)throw new Error('Usá una terminal interactiva local. No pases contraseñas como argumentos ni por el chat.');
    const prompt=readline.createInterface({input:process.stdin,output:process.stdout});
    let username;
    try{username=(await prompt.question('Usuario del panel cuya contraseña vas a recuperar: ')).trim().toLowerCase();}
    finally{prompt.close();}
    const password=await hiddenQuestion('Nueva contraseña (12 a 128 caracteres; no se muestra): ');
    const repeated=await hiddenQuestion('Repetí la nueva contraseña: ');
    if(password!==repeated)throw new Error('Las contraseñas no coinciden.');
    await resetAdminPassword(pool,username,password);
    console.log('Contraseña recuperada. Las sesiones anteriores quedaron cerradas; volvé a ingresar al panel.');
}
reset().catch(error=>{console.error(error.code?'No se pudo recuperar el acceso. Revisá la base y la conexión de mantenimiento.':error.message);process.exitCode=1;}).finally(()=>pool.end());
