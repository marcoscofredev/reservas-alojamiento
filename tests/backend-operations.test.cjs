const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {randomBytes}=require('node:crypto');
const {createOperations}=require('../operations');
const {encryptBackup,decryptBackup}=require('../backup-crypto');
const {createBackupScheduler}=require('../backup-scheduler');
const {createGmailMailer}=require('../gmail-mailer');
test('El registro descarta datos sensibles, rota y conserva eventos al reiniciar',async t=>{
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'durazno-ops-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const logger=createOperations({directory:dir,maxBytes:100,copies:2});
    for(let i=0;i<10;i++)logger.record('server_error',{code:'ECONNREFUSED',password:'NO-GUARDAR',email:'privado@example.com',url:'/token/privado'});
    await logger.idle();const files=await fs.readdir(dir);assert.ok(files.length<=4);
    for(const file of files)assert.doesNotMatch(await fs.readFile(path.join(dir,file),'utf8'),/NO-GUARDAR|privado|password|email/);
    const restarted=createOperations({directory:dir});assert.ok((await restarted.status()).recent.length>0);
    assert.equal((await restarted.status()).alerts[0].event,'server_error');
    const unavailable=createOperations({directory:path.join(dir,'events.jsonl','invalid')});
    unavailable.record('server_error');await unavailable.idle();assert.equal((await unavailable.status()).writeFailed,true);
});
test('La copia cifrada se recupera; rechaza clave incorrecta y alteraciones sin dejar texto plano',async t=>{
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'durazno-crypt-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const input=path.join(dir,'input'),encrypted=path.join(dir,'encrypted'),output=path.join(dir,'output');
    const original=Buffer.from('Contenido privado del respaldo de pruebas');await fs.writeFile(input,original);const key=randomBytes(32);
    await encryptBackup(input,encrypted,key);assert.equal((await fs.readFile(encrypted)).includes(original),false);
    await decryptBackup(encrypted,output,key);assert.deepEqual(await fs.readFile(output),original);await fs.rm(output);
    await assert.rejects(decryptBackup(encrypted,output,randomBytes(32)));await assert.rejects(fs.stat(output));
    const bytes=await fs.readFile(encrypted);bytes[25]^=1;await fs.writeFile(encrypted,bytes);
    await assert.rejects(decryptBackup(encrypted,output,key));await assert.rejects(fs.stat(output));
});
test('El respaldo automático no se ejecuta en paralelo y registra una falla sin tumbar el servidor',async t=>{
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'durazno-schedule-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    let count=0;const events=[];const scheduler=createBackupScheduler({directory:dir,record:e=>events.push(e),run:async()=>{count++;throw new Error('NO-MOSTRAR');}});
    await Promise.all([scheduler.tick(),scheduler.tick(),scheduler.tick()]);assert.equal(count,1);assert.deepEqual(events,['backup_failed']);assert.equal((await scheduler.status()).ready,false);await scheduler.close();
});
test('El control del correo detecta autorización vencida sin enviar mensajes ni exponer credenciales',async()=>{
    let calls=0;
    const mailer=createGmailMailer({client:{client_id:'ficticio'},refreshToken:'NO-MOSTRAR',request:async url=>{calls++;assert.match(url,/\/token$/);return new Response(JSON.stringify({error:'invalid_grant'}),{status:400});}});
    const state=await mailer.check();assert.equal(state.state,'reauthorize');assert.equal(calls,1);assert.doesNotMatch(JSON.stringify(state),/NO-MOSTRAR|ficticio/);
});
test('Una copia reciente comprobada evita otra al reiniciar y se actualiza cuando vence el plazo',async t=>{
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'durazno-fresh-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const file='el-durazno-2026-11-28T00-00-00-000Z.dump.enc';await fs.writeFile(path.join(dir,file),Buffer.alloc(40));
    const metadata={file,createdAt:new Date().toISOString(),encrypted:true,catalogVerified:true,restoreVerifiedAt:new Date().toISOString()};
    await fs.writeFile(path.join(dir,'status.json'),JSON.stringify(metadata));
    let count=0;const scheduler=createBackupScheduler({directory:dir,run:async()=>{count++;}});
    await scheduler.tick();assert.equal(count,0);assert.equal((await scheduler.status()).ready,true);
    metadata.createdAt=new Date(Date.now()-25*60*60*1000).toISOString();await fs.writeFile(path.join(dir,'status.json'),JSON.stringify(metadata));
    await scheduler.tick();assert.equal(count,1);await scheduler.close();
});
