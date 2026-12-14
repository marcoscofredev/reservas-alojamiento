const {test}=require('node:test');const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');const fs=require('node:fs');const path=require('node:path');const {once}=require('node:events');
const {generateSync}=require('otplib');const {createMfa,consumeMfa}=require('../admin-mfa');
test('El segundo factor cifra la semilla y rechaza códigos alterados, vencidos y claves ajenas',()=>{
    const mfa=createMfa(randomBytes(48).toString('hex')),prepared=mfa.prepare('ficticio'),now=1700000000000;
    assert.equal(prepared.encrypted.includes(prepared.seed),false);
    const token=generateSync({secret:prepared.seed,epoch:now/1000});
    assert.ok(Number.isInteger(mfa.verify(prepared.encrypted,token,now)));
    assert.equal(mfa.verify(prepared.encrypted,token,now+120000),null);
    assert.equal(mfa.verify(prepared.encrypted,'xx1234',now),null);
    assert.equal(createMfa(randomBytes(48).toString('hex')).verify(prepared.encrypted,token,now),null);
    const recovery=mfa.recovery();assert.equal(recovery.codes.length,8);assert.equal(mfa.recoveryIndex(recovery.codes[0],recovery.hashes),0);
    assert.doesNotMatch(JSON.stringify(recovery.hashes),new RegExp(recovery.codes[0]));
});
test('MFA real en PostgreSQL: sin código no hay sesión, se bloquea la repetición y la recuperación concurrente solo sirve una vez',{skip:process.env.PG_INTEGRATION!=='1'},async t=>{
    const admin=require('../database/maintenance');const {Pool}=require('pg');const {createApp}=require('../server');const {createMemoryStore}=require('../reservation-store');const {hashPassword}=require('../admin-password');
    const schema='test_mfa_'+randomUUID().replaceAll('-',''),secret=randomBytes(48).toString('hex'),password='SoloPruebaMFA!123';let pool,server,app;
    try{
        await admin.query(`CREATE SCHEMA "${schema}"`);pool=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`});
        await pool.query(fs.readFileSync('database/schema.sql','utf8'));
        for(const file of fs.readdirSync('database/migrations').filter(f=>f.endsWith('.sql')).sort())await pool.query(fs.readFileSync(path.join('database/migrations',file),'utf8'));
        const user=(await pool.query('INSERT INTO admin_users(username,password_hash) VALUES($1,$2) RETURNING id',['ficticio',await hashPassword(password)])).rows[0];
        app=createApp({store:createMemoryStore(),admin:{pool,secret,schemaName:schema,pruneSessionInterval:false}});
        server=app.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
        const login=secondFactor=>fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username:'ficticio',password,secondFactor})});
        const original=await login();assert.equal(original.status,200);const oldCookie=original.headers.get('set-cookie').split(';')[0];
        const mfa=createMfa(secret),prepared=mfa.prepare('ficticio'),recovery=mfa.recovery();
        await pool.query('UPDATE admin_users SET mfa_secret=$2,mfa_recovery_hashes=$3 WHERE id=$1',[user.id,prepared.encrypted,recovery.hashes]);
        assert.equal((await fetch(base+'/api/admin/session',{headers:{Cookie:oldCookie}})).status,401);
        assert.equal((await login()).status,401);
        const token=generateSync({secret:prepared.seed});const valid=await login(token);assert.equal(valid.status,200);assert.equal((await login(token)).status,401);
        assert.equal((await fetch(base+'/api/admin/diagnostico')).status,401);
        const privateState=await (await fetch(base+'/api/admin/diagnostico',{headers:{Cookie:valid.headers.get('set-cookie').split(';')[0]}})).json();
        assert.equal(privateState.mfaEnabled,true);assert.doesNotMatch(JSON.stringify(privateState),/mfa_secret|password_hash|mfa_recovery_hashes/);
        const restored=await login(recovery.codes[0]);assert.equal(restored.status,200);
        const attempts=await Promise.all(Array.from({length:12},()=>consumeMfa(pool,mfa,user.id,recovery.codes[1])));
        assert.equal(attempts.filter(result=>result.valid).length,1);
        assert.equal((await pool.query("SELECT count(*)::int AS n FROM admin_events WHERE action='mfa_recovery_used'")).rows[0].n,2);
        assert.doesNotMatch(JSON.stringify(await valid.json()),/mfa_secret|recovery|password_hash/);
    }finally{
        if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
        await app?.locals.adminSessions?.close();if(pool)await pool.end();
        await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end();
    }
});
