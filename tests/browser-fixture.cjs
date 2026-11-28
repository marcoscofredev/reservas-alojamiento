// Entorno desechable para probar la interfaz con una cuenta ficticia, sin usar la del dueño.
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const admin = require('../database/maintenance');
const { createApp } = require('../server');
const { createPostgresStore } = require('../reservation-store');
const { createBookingStore } = require('../booking-store');
const { hashPassword } = require('../admin-password');
async function run() {
    if(process.env.NODE_ENV==='production')throw new Error('El entorno de prueba no se ejecuta en producción.');
    const schema='test_browser_'+randomUUID().replaceAll('-','');
    const pool=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`});
    let app,server,closing,mailTimer,workflow;
    async function close() {
        if(closing)return closing;
        closing=(async()=>{
            clearInterval(mailTimer);await workflow?.idle();
            if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
            await app?.locals.adminSessions?.close();await pool.end();
            await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end();
        })();return closing;
    }
    try {
        await admin.query(`CREATE SCHEMA "${schema}"`);
        await pool.query(fs.readFileSync(path.join(__dirname,'../database/schema.sql'),'utf8'));
        for(const file of fs.readdirSync(path.join(__dirname,'../database/migrations')).filter(file=>file.endsWith('.sql')).sort())
            await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations',file),'utf8'));
        await pool.query('INSERT INTO admin_users(username,password_hash) VALUES ($1,$2)',['prueba',await hashPassword('PanelPruebasLocales!2026')]);
        const secret='secreto-ficticio-exclusivo-del-entorno-desechable-'.repeat(2);
        workflow=process.env.TEST_EMAIL_VERIFICATION==='1'?require('../email-workflow').createEmailWorkflow(pool,{secret,send:async message=>{
            const code=message.subject==='Código de verificación - El Durazno'?message.text.match(/es (\d{6})/)?.[1]:null;
            if(code)console.log('Código ficticio exclusivo de esta prueba: '+code);
        }}):undefined;
        app=createApp({store:createPostgresStore(pool),admin:{pool,secret,schemaName:schema,pruneSessionInterval:false},commerce:{bookings:createBookingStore(pool,{workflow}),workflow,secret}});
        if(workflow){mailTimer=setInterval(()=>workflow.drain().catch(()=>{}),200);mailTimer.unref();}
        server=app.listen(0,'127.0.0.1');await once(server,'listening');
        console.log(`Entorno desechable listo: http://127.0.0.1:${server.address().port}`);
        for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>close().catch(()=>{process.exitCode=1;}));
    }catch(error){await close();throw error;}
}
run().catch(error=>{console.error(error.code||error.message);process.exitCode=1;});
