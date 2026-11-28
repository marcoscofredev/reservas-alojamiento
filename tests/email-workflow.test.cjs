const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const fs=require('node:fs');const path=require('node:path');
const {Pool}=require('pg');
const {once}=require('node:events');const {createApp}=require('../server');const {createPostgresStore}=require('../reservation-store');
const {createEmailWorkflow}=require('../email-workflow');
const {createBookingStore}=require('../booking-store');
test('Verificación de contacto y avisos persistentes sin enviar correos reales',{skip:process.env.PG_INTEGRATION!=='1'},async t=>{
    const admin=require('../database/maintenance'),schema='test_email_'+randomUUID().replaceAll('-','');
    const pool=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`,max:10});
    const secret=randomBytes(48).toString('hex'),sent=[];
    const workflow=createEmailWorkflow(pool,{secret,owner:'dueno@example.com',send:async message=>sent.push(message)});
    const bookings=createBookingStore(pool,{workflow});
    const dates={checkIn:'2026-12-04',checkOut:'2026-12-07'};
    const guest={name:'Ficticio',email:'persona@example.com',phone:''};
    async function reset(){await pool.query('TRUNCATE email_challenges,email_outbox,payments,admin_events,reservations CASCADE');sent.length=0;}
    async function code(email=guest.email,selected=dates,ip='local-prueba'){
        const start=sent.length;
        const challenge=await workflow.request({email,...selected,ip});
        let message;
        for(let attempt=0;attempt<10&&!message;attempt++){
            await workflow.drain();
            message=sent.slice(start).find(item=>item.to===email&&item.subject==='Código de verificación - El Durazno');
        }
        assert.ok(message,'El código debe salir después de los avisos anteriores de la cola');
        const value=message.text.match(/es (\d{6})/)[1];
        return {challenge,value};
    }
    const create=verification=>bookings.create({...dates,method:'online',expectedAmountCents:5500000,guest,verification});
    try{
        await admin.query(`CREATE SCHEMA "${schema}"`);
        await pool.query(fs.readFileSync('database/schema.sql','utf8'));
        for(const file of fs.readdirSync('database/migrations').filter(name=>name.endsWith('.sql')).sort())await pool.query(fs.readFileSync(path.join('database/migrations',file),'utf8'));
        await t.test('Sin correo verificado no aparta fechas; el código y el mensaje quedan cifrados',async()=>{
            await reset();await assert.rejects(create(),/Verificá tu correo/);
            const {challenge,value}=await code();
            const stored=(await pool.query('SELECT code_hash FROM email_challenges WHERE id=$1',[challenge.id])).rows[0];
            assert.notEqual(stored.code_hash,value);
            const payload=(await pool.query('SELECT payload FROM email_outbox')).rows[0].payload;
            assert.equal(payload.includes(guest.email),false);assert.equal(payload.includes(value),false);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM reservations')).rows[0].n,0);
            const proof=await workflow.verify(challenge.id,value);
            assert.equal((await create(proof)).status,'pending_payment');
            assert.equal((await pool.query('SELECT verified_contact FROM reservations')).rows[0].verified_contact,true);
        });
        await t.test('El código tiene cinco intentos, vence y no permite emitir dos comprobantes',async()=>{
            await reset();const first=await code();
            const wrong=first.value==='000000'?'111111':'000000';
            for(let attempt=0;attempt<5;attempt++)assert.equal(await workflow.verify(first.challenge.id,wrong),null);
            assert.equal(await workflow.verify(first.challenge.id,first.value),null);
            const second=await code();
            await pool.query("UPDATE email_challenges SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[second.challenge.id]);
            assert.equal(await workflow.verify(second.challenge.id,second.value),null);
            const third=await code();assert.ok(await workflow.verify(third.challenge.id,third.value));
            assert.equal(await workflow.verify(third.challenge.id,third.value),null);
        });
        await t.test('La autorización queda ligada al correo y las fechas, se usa una vez y limita pendientes',async()=>{
            await reset();const first=await code();const proof=await workflow.verify(first.challenge.id,first.value);
            await assert.rejects(bookings.create({...dates,checkOut:'2026-12-06',method:'online',expectedAmountCents:4000000,guest,verification:proof}),/no coincide/);
            await create(proof);
            await assert.rejects(create(proof),/solicitud pendiente/);
            const second=await code(guest.email,{checkIn:'2026-12-08',checkOut:'2026-12-09'});
            const secondProof=await workflow.verify(second.challenge.id,second.value);
            await assert.rejects(bookings.create({checkIn:'2026-12-08',checkOut:'2026-12-09',method:'transfer',expectedAmountCents:1500000,guest,verification:secondProof}),/solicitud pendiente/);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM reservations')).rows[0].n,1);
        });
        await t.test('Las cuotas de códigos resisten solicitudes simultáneas y no envían al superar el límite',async()=>{
            await reset();
            const responses=await Promise.allSettled(Array.from({length:8},(_,index)=>workflow.request({email:`persona${index}@example.com`,...dates,ip:'misma-ip'})));
            assert.equal(responses.filter(item=>item.status==='fulfilled').length,6);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM email_outbox')).rows[0].n,6);
            assert.equal(sent.length,0);
            const paused=createEmailWorkflow(pool,{secret});
            await assert.rejects(paused.request({email:guest.email,...dates,ip:'otra'}),/pausada/);
        });
        await t.test('Confirmaciones repetidas no duplican avisos ni exponen datos del huésped en el mensaje del dueño',async()=>{
            await reset();const first=await code();const proof=await workflow.verify(first.challenge.id,first.value);
            const created=await create(proof);const payment=await bookings.simulate(created.id,created.accessToken,'approved');
            await bookings.reconcile(payment);await bookings.reconcile(payment);
            const keys=(await pool.query('SELECT dedupe_key FROM email_outbox')).rows.map(row=>row.dedupe_key);
            assert.equal(keys.length,5);assert.equal(new Set(keys).size,5);
            for(let index=0;index<4;index++)await workflow.drain();
            assert.equal(sent.filter(item=>item.to==='dueno@example.com').length,2);
            assert.ok(sent.filter(item=>item.to==='dueno@example.com').every(item=>!item.text.includes(guest.email)));
        });
        await t.test('Un envío ambiguo queda para revisión y un código vencido no se envía',async()=>{
            await reset();await workflow.request({email:guest.email,...dates,ip:'ip'});
            let attempts=0;
            const uncertain=createEmailWorkflow(pool,{secret,send:async()=>{attempts++;throw new Error('Red interrumpida');}});
            const logged=t.mock.method(console,'error',()=>{});
            await uncertain.drain();await uncertain.drain();
            assert.equal(attempts,1);assert.equal((await pool.query('SELECT status FROM email_outbox')).rows[0].status,'uncertain');
            await workflow.request({email:guest.email,...dates,ip:'ip'});
            await pool.query("UPDATE email_outbox SET valid_until=clock_timestamp()-interval '1 second' WHERE status='queued'");
            await workflow.drain();assert.equal(sent.length,0);logged.mock.restore();
        });
        await t.test('El flujo HTTP exige verificar el contacto y no permite desactivar el requisito desde el cliente',async()=>{
            await reset();
            const server=createApp({store:createPostgresStore(pool),admin:false,commerce:{bookings,workflow,secret},now:()=>new Date(2026,10,27,12)}).listen(0,'127.0.0.1');
            await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
            const post=(url,body)=>fetch(base+url,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)});
            try {
                assert.equal((await (await fetch(base+'/api/configuracion')).json()).verificationRequired,true);
                for(const verification of [null,[],{},'cualquiera']) {
                    assert.equal((await post('/api/solicitudes',{...dates,guest,method:'online',expectedAmountCents:5500000,verificationRequired:false,verification})).status,409);
                }
                assert.equal((await post('/api/correo/codigo',{...dates,checkOut:'2026-12-20',email:guest.email})).status,409);
                assert.equal((await pool.query('SELECT count(*)::int AS n FROM email_challenges')).rows[0].n,0);
                const challenge=await (await post('/api/correo/codigo',{...dates,email:guest.email})).json();await workflow.drain();
                const value=sent[0].text.match(/es (\d{6})/)[1];
                const verified=await post('/api/correo/verificar',{id:challenge.id,code:value});assert.equal(verified.status,200);
                const proof=await verified.json();
                assert.equal((await post('/api/solicitudes',{...dates,guest,method:'online',expectedAmountCents:5500000,verification:proof})).status,201);
                const list=await (await fetch(base+'/api/reservas')).text();assert.equal(list.includes(guest.email),false);assert.equal(list.includes(proof.proofToken),false);
            }finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
        });
        await t.test('Dos procesadores no toman el mismo mensaje y un envío interrumpido no se repite al recuperarse',async()=>{
            await reset();
            for(let index=0;index<3;index++)await workflow.request({email:`ficticio${index}@example.com`,...dates,ip:'local'});
            const second=createEmailWorkflow(pool,{secret,send:async message=>sent.push(message)});
            await Promise.all([workflow.drain(),workflow.drain(),second.drain()]);
            assert.equal(sent.length,2);assert.equal(new Set(sent.map(item=>item.to)).size,2);
            await workflow.drain();assert.equal(sent.length,3);
            await pool.query("UPDATE email_outbox SET status='sending',updated_at=clock_timestamp()-interval '2 minutes' WHERE id=(SELECT id FROM email_outbox LIMIT 1)");
            await second.drain();assert.equal(sent.length,3);
            assert.equal((await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE status='uncertain'")).rows[0].n,1);
        });
        await t.test('Una falla antes del envío permite reintentar de forma acotada sin perder la cola',async()=>{
            await reset();await workflow.request({email:guest.email,...dates,ip:'local'});let attempts=0;
            const transient=createEmailWorkflow(pool,{secret,send:async message=>{
                attempts++;if(attempts===1)throw Object.assign(new Error('Renovación no disponible'),{delivery:'not_sent'});sent.push(message);
            }});
            const logged=t.mock.method(console,'error',()=>{});
            await transient.drain();assert.equal((await pool.query('SELECT status FROM email_outbox')).rows[0].status,'queued');
            await pool.query("UPDATE email_outbox SET next_attempt_at=clock_timestamp()-interval '1 second'");
            await transient.drain();assert.equal(sent.length,1);assert.equal(attempts,2);
            assert.equal((await pool.query('SELECT status FROM email_outbox')).rows[0].status,'sent');logged.mock.restore();
        });
    }finally{await pool.end();await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end();}
});
