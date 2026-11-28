const {test}=require('node:test');const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');const {once}=require('node:events');
const fs=require('node:fs');const path=require('node:path');const {Pool}=require('pg');
const {createApp}=require('../server');const {createPostgresStore}=require('../reservation-store');
const {hashPassword,verifyPassword}=require('../admin-password');
const {createLoginGuard}=require('../admin-login-guard');const {resetAdminPassword}=require('../admin-recovery');
test('Acceso reforzado y recuperación local sin modificar el usuario del dueño',{skip:process.env.PG_INTEGRATION!=='1'},async t=>{
    const admin=require('../database/maintenance'),schema='test_auth_'+randomUUID().replaceAll('-','');
    const pool=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`});
    let app,server,base;
    const firstPassword='ContraseñaFicticiaInicial!2026',newPassword='ContraseñaFicticiaNueva!2026';
    const login=password=>fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username:'ficticio',password})});
    const session=cookie=>fetch(base+'/api/admin/session',{headers:{Cookie:cookie}});
    async function start(){
        app=createApp({store:createPostgresStore(pool),admin:{pool,secret:randomBytes(48).toString('hex'),schemaName:schema,pruneSessionInterval:false}});
        server=app.listen(0,'127.0.0.1');await once(server,'listening');base=`http://127.0.0.1:${server.address().port}`;
    }
    async function stop(){if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});server=null;await app?.locals.adminSessions?.close();}
    try {
        await admin.query(`CREATE SCHEMA "${schema}"`);
        await pool.query(fs.readFileSync('database/schema.sql','utf8'));
        for(const file of fs.readdirSync('database/migrations').filter(name=>name.endsWith('.sql')).sort())await pool.query(fs.readFileSync(path.join('database/migrations',file),'utf8'));
        await pool.query('INSERT INTO admin_users(username,password_hash) VALUES($1,$2)',['ficticio',await hashPassword(firstPassword)]);
        await t.test('El bloqueo por cuenta persiste entre instancias y se levanta después del plazo',async()=>{
            const guard=createLoginGuard(pool);
            for(let index=0;index<4;index++)await guard.failed('ficticio');
            assert.equal(await guard.blocked('ficticio'),false);
            await guard.failed('ficticio');assert.equal(await createLoginGuard(pool).blocked('ficticio'),true);
            await pool.query("UPDATE admin_login_failures SET first_failure=clock_timestamp()-interval '16 minutes',blocked_until=clock_timestamp()-interval '1 minute'");
            await guard.failed('ficticio');assert.equal(await guard.blocked('ficticio'),false);
            assert.equal((await pool.query('SELECT failures FROM admin_login_failures')).rows[0].failures,1);
            await guard.succeeded('ficticio');
        });
        await t.test('Una sesión no se prolonga indefinidamente al usar el panel',async()=>{
            await start();const response=await login(firstPassword);assert.equal(response.status,200);
            const cookie=response.headers.get('set-cookie').split(';')[0];
            assert.equal((await session(cookie)).status,200);
            await pool.query("UPDATE admin_sessions SET sess=jsonb_set(sess::jsonb,'{issuedAt}',$1::jsonb)::json",[JSON.stringify(Date.now()-3*60*60*1000)]);
            assert.equal((await session(cookie)).status,401);await stop();
        });
        await t.test('Recuperar contraseña cierra todas las sesiones y deja auditoría sin guardar claves legibles',async()=>{
            await start();const first=await login(firstPassword),second=await login(firstPassword);
            const cookies=[first,second].map(response=>response.headers.get('set-cookie').split(';')[0]);
            await createLoginGuard(pool).failed('ficticio');
            await resetAdminPassword(pool,'ficticio',newPassword);
            for(const cookie of cookies)assert.equal((await session(cookie)).status,401);
            const row=(await pool.query('SELECT password_hash FROM admin_users')).rows[0];
            assert.equal(await verifyPassword(firstPassword,row.password_hash),false);
            assert.equal(await verifyPassword(newPassword,row.password_hash),true);
            assert.equal(row.password_hash.includes(newPassword),false);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM admin_login_failures')).rows[0].n,0);
            assert.equal((await pool.query("SELECT count(*)::int AS n FROM admin_events WHERE action='local_password_reset'")).rows[0].n,1);
            assert.equal((await login(firstPassword)).status,401);assert.equal((await login(newPassword)).status,200);
            await assert.rejects(resetAdminPassword(pool,'no-existe',newPassword),/No se encontró/);
            await stop();
        });
    } finally {await stop();await pool.end();await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end();}
});
