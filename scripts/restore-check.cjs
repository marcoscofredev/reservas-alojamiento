// Comprueba una copia en una base NUEVA y temporal. No restaura sobre el alojamiento.
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const admin = require('../database/maintenance');
const { postgresTool } = require('./backup.cjs');
const {decryptBackup}=require('../backup-crypto');
async function check() {
    const directory=path.join(__dirname,'../output/backups');
    const files=fs.readdirSync(directory).filter(file=>/^el-durazno-.*\.dump(?:\.enc)?$/.test(file)).sort();
    if(!files.length)throw new Error('Primero creá una copia con npm.cmd run db:backup.');
    const file=path.join(directory,files.at(-1));
    const temporary=path.join(directory,`restore-${randomUUID()}.dump`);
    let restoreFile=file;
    const name='durazno_restore_'+randomUUID().replaceAll('-','');
    let restored,created=false;
    try {
        if(file.endsWith('.enc')){await decryptBackup(file,temporary,fs.readFileSync(path.join(__dirname,'../.env.backup-key')));restoreFile=temporary;}
        await admin.query(`CREATE DATABASE "${name}"`);created=true;
        const {host,port,user,password}=admin.options;
        const env={...process.env,PGHOST:host,PGPORT:String(port),PGUSER:user,PGPASSWORD:password};
        const result=spawnSync(postgresTool('pg_restore'),['--no-owner','--no-privileges','--exit-on-error','--dbname',name,restoreFile],{env,encoding:'utf8',windowsHide:true,timeout:120000});
        if(result.error||result.status!==0)throw new Error('No se pudo restaurar la copia en la base temporal.');
        restored=new Pool({...admin.options,password:admin.options.password,database:name});
        await restored.query('SELECT id,check_in,check_out,status FROM reservations LIMIT 0');
        for(const table of ['admin_users','admin_sessions','admin_events','booking_settings','payments','email_challenges','email_outbox','admin_login_failures'])
            await restored.query(`SELECT 1 FROM ${table} LIMIT 0`);
        await restored.query('SELECT mfa_secret,mfa_last_step,mfa_recovery_hashes FROM admin_users LIMIT 0');
        const statusFile=path.join(directory,'status.json');
        if(fs.existsSync(statusFile)){
            const status=JSON.parse(fs.readFileSync(statusFile,'utf8'));
            if(status.file===path.basename(file)){status.restoreVerifiedAt=new Date().toISOString();fs.writeFileSync(statusFile+'.tmp',JSON.stringify(status),{mode:0o600});fs.renameSync(statusFile+'.tmp',statusFile);}
        }
        // Retención acotada: solo copias cifradas generadas por esta herramienta.
        const encrypted=files.filter(value=>/^el-durazno-[\dTZ-]+\.dump\.enc$/.test(value));
        for(const old of encrypted.slice(0,-30)){
            const target=path.resolve(directory,old);
            if(path.dirname(target)===path.resolve(directory)&&target!==file)fs.rmSync(target,{force:true});
        }
        console.log('Restauración verificada en una base temporal separada. La base del alojamiento no se modificó.');
    } finally {
        if(restored)await restored.end();
        fs.rmSync(temporary,{force:true});
        // Nombre generado aquí, validado y distinto de la base del usuario.
        if(created && /^durazno_restore_[a-f0-9]{32}$/.test(name) && name!==admin.options.database)
            await admin.query(`DROP DATABASE "${name}"`);
        await admin.end();
    }
}
check().catch(error=>{console.error(error.message);process.exitCode=1;});
