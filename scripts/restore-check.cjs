// Comprueba una copia en una base NUEVA y temporal. No restaura sobre el alojamiento.
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const admin = require('../database/maintenance');
const { postgresTool } = require('./backup.cjs');
async function check() {
    const directory=path.join(__dirname,'../output/backups');
    const files=fs.readdirSync(directory).filter(file=>/^el-durazno-.*\.dump$/.test(file)).sort();
    if(!files.length)throw new Error('Primero creá una copia con npm.cmd run db:backup.');
    const file=path.join(directory,files.at(-1));
    const name='durazno_restore_'+randomUUID().replaceAll('-','');
    let restored,created=false;
    try {
        await admin.query(`CREATE DATABASE "${name}"`);created=true;
        const {host,port,user,password}=admin.options;
        const env={...process.env,PGHOST:host,PGPORT:String(port),PGUSER:user,PGPASSWORD:password};
        const result=spawnSync(postgresTool('pg_restore'),['--no-owner','--no-privileges','--exit-on-error','--dbname',name,file],{env,encoding:'utf8',windowsHide:true});
        if(result.error||result.status!==0)throw new Error('No se pudo restaurar la copia en la base temporal.');
        restored=new Pool({...admin.options,password:admin.options.password,database:name});
        await restored.query('SELECT id,check_in,check_out,status FROM reservations LIMIT 0');
        for(const table of ['admin_users','admin_sessions','admin_events','booking_settings','payments','email_challenges','email_outbox','admin_login_failures'])
            await restored.query(`SELECT 1 FROM ${table} LIMIT 0`);
        console.log('Restauración verificada en una base temporal separada. La base del alojamiento no se modificó.');
    } finally {
        if(restored)await restored.end();
        // Nombre generado aquí, validado y distinto de la base del usuario.
        if(created && /^durazno_restore_[a-f0-9]{32}$/.test(name) && name!==admin.options.database)
            await admin.query(`DROP DATABASE "${name}"`);
        await admin.end();
    }
}
check().catch(error=>{console.error(error.message);process.exitCode=1;});
