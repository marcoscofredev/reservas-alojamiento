const path=require('node:path');
process.loadEnvFile(path.join(__dirname,'../.env'));
const readline=require('node:readline/promises');
const pool=require('./maintenance');
const {hiddenQuestion}=require('./create-admin');
const {verifyPassword}=require('../admin-password');
const {createMfa}=require('../admin-mfa');
async function configure(){
    if(!process.stdin.isTTY)throw new Error('Usá una terminal interactiva local. No compartas claves ni códigos en el chat.');
    const prompt=readline.createInterface({input:process.stdin,output:process.stdout});
    let username;
    try{username=(await prompt.question('Usuario del panel: ')).trim().toLowerCase();}finally{prompt.close();}
    const password=await hiddenQuestion('Contraseña actual (no se muestra): ');
    const row=(await pool.query('SELECT id,password_hash,mfa_secret FROM admin_users WHERE username=$1 AND active=TRUE',[username])).rows[0];
    if(!row||!await verifyPassword(password,row.password_hash))throw new Error('No se pudo verificar el acceso.');
    const disable=process.argv.includes('--disable');
    const mfa=createMfa(process.env.SESSION_SECRET);
    let encrypted=null,step=null,hashes=[];
    const confirm=readline.createInterface({input:process.stdin,output:process.stdout});
    try{
        if(disable){
            if((await confirm.question('Recuperación local: se quitará el segundo factor y se cerrarán todas las sesiones. Escribí DESACTIVAR: '))!=='DESACTIVAR')return;
        }else{
            if(row.mfa_secret)throw new Error('El segundo factor ya está activo. Usá la recuperación local si perdiste el dispositivo.');
            const prepared=mfa.prepare(username),recovery=mfa.recovery();
            console.log('Agregá una cuenta TOTP a tu autenticador con esta clave. No la compartas ni hagas capturas públicas.');
            console.log(prepared.seed);
            const token=(await confirm.question('Código de seis dígitos de tu autenticador: ')).trim();
            step=mfa.verify(prepared.encrypted,token);
            if(step===null)throw new Error('Código incorrecto. No se activó el segundo factor.');
            console.log('Guardá estos códigos de recuperación de un solo uso fuera de esta PC:');
            console.log(recovery.codes.join('\n'));
            if((await confirm.question('Cuando los hayas guardado, escribí GUARDADOS para activar: '))!=='GUARDADOS')return;
            encrypted=prepared.encrypted;hashes=recovery.hashes;
        }
    }finally{confirm.close();}
    const client=await pool.connect();
    try{
        await client.query('BEGIN');
        const changed=await client.query('UPDATE admin_users SET mfa_secret=$2,mfa_last_step=$3,mfa_recovery_hashes=$4 WHERE id=$1 AND password_hash=$5 AND active=TRUE RETURNING id',[row.id,encrypted,step,hashes,row.password_hash]);
        if(!changed.rowCount)throw new Error('El acceso cambió durante la configuración. Volvé a intentarlo.');
        await client.query("DELETE FROM admin_sessions WHERE sess->>'adminId'=$1",[row.id]);
        await client.query('INSERT INTO admin_events(admin_id,reservation_id,action) VALUES($1,NULL,$2)',[row.id,disable?'local_mfa_disabled':'local_mfa_enabled']);
        await client.query('COMMIT');
        console.log(disable?'Segundo factor desactivado por recuperación local. Configuralo nuevamente cuanto antes.':'Segundo factor activado. Esperá al próximo código antes de ingresar al panel.');
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
configure().catch(error=>{console.error(error.code?'No se pudo configurar el segundo factor. Revisá la conexión y las migraciones.':error.message);process.exitCode=1;}).finally(()=>pool.end());
