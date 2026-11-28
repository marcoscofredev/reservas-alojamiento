const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { quoteStay } = require('../pricing');
const { createApp } = require('../server');
const { createPostgresStore } = require('../reservation-store');
const { createBookingStore } = require('../booking-store');
const { hashPassword } = require('../admin-password');
const { signatureFor } = require('../booking-routes');

test('El precio suma cada noche, diferencia viernes y sábado y excluye la salida', () => {
    const result = quoteStay('2026-12-04','2026-12-07',{ weekday_cents: 1500000, weekend_cents: 2000000 });
    assert.equal(result.amountCents,5500000);
    assert.equal(result.nights,3);
    assert.deepEqual(result.breakdown.map(day=>day.weekend),[true,true,false]);
    assert.throws(()=>quoteStay('2026-12-04','2026-12-04',{}));
});

test('Flujo local: pagos, gestión privada y ataques sobre la única cabaña', { skip: process.env.PG_INTEGRATION !== '1' }, async t => {
    const admin = require('../database/maintenance');
    const schema = 'test_booking_'+randomUUID().replaceAll('-','');
    const pool = new Pool({ ...admin.options, password: admin.options.password, options: `-c search_path=${schema}`, max: 20 });
    const secret = randomBytes(48).toString('hex');
    let server, app, base;
    const bookings = createBookingStore(pool);
    const guest = { name:'Persona ficticia', email:'persona@example.com', phone:'' };
    const password = 'SoloPruebasLocales!2026';
    let adminId;
    const json = response => response.json();
    const get = (url, accessToken) => fetch(base+url,{ headers: accessToken ? { Authorization:`Bearer ${accessToken}` } : {} });
    const post = (url,body={},headers={})=>fetch(base+url,{ method:'POST', headers:{'Content-Type':'application/json',Origin:base,...headers},body:JSON.stringify(body) });
    const create = async (method='online', dates={checkIn:'2026-12-04',checkOut:'2026-12-07'}, extra={}) => {
        const quote = await bookings.quote(dates.checkIn,dates.checkOut);
        return post('/api/solicitudes',{...dates,guest,method,expectedAmountCents:quote.amountCents,...extra});
    };
    const simulate = (created,status)=>post(`/api/solicitudes/${created.id}/simular-pago`,{status},{Authorization:`Bearer ${created.accessToken}`});
    async function login() {
        const response = await post('/api/admin/login',{username:'prueba',password});
        assert.equal(response.status,200);
        const session = await json(response);
        return { Cookie:response.headers.get('set-cookie').split(';')[0], 'X-CSRF-Token':session.csrfToken };
    }
    async function stop() {
        if(server) await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
        if(app?.locals.adminSessions) await app.locals.adminSessions.close();
        server = null;
    }
    async function run(name, operation) {
        await t.test(name, async () => {
            await stop();
            await pool.query('TRUNCATE payments,admin_events,reservations RESTART IDENTITY CASCADE');
            await pool.query('UPDATE booking_settings SET weekday_cents=1500000,weekend_cents=2000000,hold_minutes=30,online_enabled=TRUE,transfer_enabled=TRUE');
            app = createApp({ store:createPostgresStore(pool), admin:{pool,secret,schemaName:schema,pruneSessionInterval:false},
                commerce:{bookings,secret}, now:()=>new Date(2026,10,26,12) });
            server=app.listen(0,'127.0.0.1'); await once(server,'listening');
            base=`http://127.0.0.1:${server.address().port}`;
            await operation();
        });
    }
    try {
        await admin.query(`CREATE SCHEMA "${schema}"`);
        await pool.query(fs.readFileSync(path.join(__dirname,'../database/schema.sql'),'utf8'));
        for(const file of fs.readdirSync(path.join(__dirname,'../database/migrations')).filter(file=>file.endsWith('.sql')).sort())
            await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations',file),'utf8'));
        adminId=(await pool.query('INSERT INTO admin_users(username,password_hash) VALUES ($1,$2) RETURNING id',['prueba',await hashPassword(password)])).rows[0].id;
        await run('El cliente no puede alterar el total ni confirmar enviando un estado',async()=>{
            const bad=await create('online',undefined,{expectedAmountCents:1,amountCents:1,status:'confirmed'});
            assert.equal(bad.status,409);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM reservations')).rows[0].n,0);
            const good=await json(await create('online',undefined,{amountCents:1,status:'confirmed'}));
            assert.equal(good.amountCents,5500000); assert.equal(good.status,'pending_payment');
            assert.equal((await get('/api/reservas')).status,200);
        });
        await run('No expone huésped ni token en respuestas públicas; el token ajeno no da acceso',async()=>{
            const created=await json(await create());
            const publicList=await (await get('/api/reservas')).text();
            for(const secretValue of [guest.name,guest.email,created.accessToken]) assert.equal(publicList.includes(secretValue),false);
            assert.equal((await get(`/api/solicitudes/${created.id}`)).status,404);
            assert.equal((await get(`/api/solicitudes/${created.id}`,'0'.repeat(64))).status,404);
            const row=(await pool.query('SELECT access_token_hash FROM reservations')).rows[0];
            assert.notEqual(row.access_token_hash,created.accessToken);
            assert.equal((await simulate({...created,accessToken:'0'.repeat(64)},'approved')).status,404);
        });
        await run('Pago aprobado confirma; rechazos posteriores no revierten un pago aprobado',async()=>{
            const created=await json(await create());
            assert.equal((await json(await simulate(created,'approved'))).status,'confirmed');
            assert.equal((await json(await simulate(created,'rejected'))).status,'confirmed');
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM payments')).rows[0].n,1);
            const quote=await json(await get('/api/disponibilidad?checkIn=2026-12-04&checkOut=2026-12-05'));
            assert.equal(quote.available,false);
        });
        await run('Pendiente mantiene la retención y rechazo libera las noches',async()=>{
            const created=await json(await create());
            assert.equal((await json(await simulate(created,'pending'))).status,'pending_payment');
            assert.equal((await json(await simulate(created,'rejected'))).status,'cancelled');
            assert.equal((await json(await get('/api/reservas'))).length,0);
        });
        await run('Una retención vencida libera fechas y un pago tardío requiere revisión',async()=>{
            const created=await json(await create());
            await pool.query("UPDATE reservations SET expires_at=CURRENT_TIMESTAMP-interval '1 minute' WHERE id=$1",[created.id]);
            assert.equal((await json(await get('/api/reservas'))).length,0);
            const replacement=await json(await create());
            await simulate(replacement,'approved');
            const late=await json(await simulate(created,'approved'));
            assert.equal(late.status,'expired'); assert.equal(late.needsReview,true);
            assert.equal((await pool.query("SELECT count(*)::int AS n FROM reservations WHERE status='confirmed'")).rows[0].n,1);
        });
        await run('Avisos sin firma, modificados o antiguos no confirman; los válidos son idempotentes',async()=>{
            const created=await json(await create());
            const paymentId=(await pool.query('SELECT id FROM payments')).rows[0].id;
            const url=`/api/pagos/notificacion?data.id=${paymentId}`;
            assert.equal((await post(url,{status:'approved',amount:1})).status,401);
            const requestId=randomUUID(), timestamp=String(Math.floor(Date.now()/1000));
            const valid={'x-request-id':requestId,'x-signature':`ts=${timestamp},v1=${signatureFor(paymentId,requestId,timestamp,secret)}`};
            assert.equal((await post(url,{}, {'x-request-id':requestId,'x-signature':`ts=${timestamp},v1=${'0'.repeat(64)}`})).status,401);
            assert.equal((await post(url,{status:'approved'},valid)).status,200);
            assert.equal((await bookings.lookup(created.id,created.accessToken)).status,'pending_payment');
            const old=String(Number(timestamp)-1000);
            assert.equal((await post(url,{}, {'x-request-id':requestId,'x-signature':`ts=${old},v1=${signatureFor(paymentId,requestId,old,secret)}`})).status,401);
            await bookings.simulate(created.id,created.accessToken,'approved');
            for(let count=0;count<3;count++) assert.equal((await post(url,{},valid)).status,200);
            assert.equal((await bookings.lookup(created.id,created.accessToken)).status,'confirmed');
        });
        await run('Moneda o importe del proveedor incorrectos quedan en revisión',async()=>{
            const created=await json(await create());
            await assert.rejects(pool.query("UPDATE payments SET currency='USD'"),{code:'23514'});
            const payment=(await pool.query("UPDATE payments SET status='approved',amount_cents=1 RETURNING id")).rows[0];
            await bookings.reconcile(payment.id);
            const status=await bookings.lookup(created.id,created.accessToken);
            assert.equal(status.status,'expired');assert.equal(status.needsReview,true);
        });
        await run('Dos instancias y veinte intentos simultáneos solo apartan una estadía',async()=>{
            const second=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`,max:10});
            try {
                const other=createBookingStore(second);
                const attempts=await Promise.allSettled(Array.from({length:20},(_,index)=>(index%2?other:bookings).create({
                    checkIn:'2026-12-04',checkOut:'2026-12-07',method:'online',guest,expectedAmountCents:5500000
                })));
                assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
                assert.ok(attempts.filter(result=>result.status==='rejected').every(result=>result.reason.code==='23P01'));
                assert.equal((await pool.query('SELECT count(*)::int AS n FROM reservations')).rows[0].n,1);
            } finally {await second.end();}
        });
        await run('La pausa impide nuevos pagos online pero permite terminar uno en curso',async()=>{
            const created=await json(await create());
            const session=await login();
            const settings=await json(await fetch(base+'/api/admin/configuracion',{headers:{Cookie:session.Cookie}}));
            assert.equal((await post('/api/admin/configuracion',{...settings,online_enabled:false},session)).status,200);
            assert.equal((await create('online',{checkIn:'2026-12-08',checkOut:'2026-12-09'})).status,409);
            assert.equal((await json(await simulate(created,'approved'))).status,'confirmed');
            assert.equal((await create('transfer',{checkIn:'2026-12-08',checkOut:'2026-12-09'})).status,201);
        });
        await run('Gestión privada: bloqueo, alta manual, transferencia y cancelación con auditoría',async()=>{
            const session=await login();
            const url='/api/admin/reservas/manual';
            const block={checkIn:'2026-12-10',checkOut:'2026-12-12',block:true,note:'Mantenimiento ficticio'};
            assert.equal((await post(url,block)).status,401);
            assert.equal((await post(url,block,{Cookie:session.Cookie})).status,403);
            const blocked=await json(await post(url,block,session));
            assert.equal(blocked.status,'blocked');
            assert.equal((await post(url,{...block,checkOut:'2026-12-13'},session)).status,409);
            assert.equal((await post(url,{checkIn:'2026-12-12',checkOut:'2026-12-14',guest},session)).status,201);
            const transfer=await json(await create('transfer'));
            assert.equal((await post(`/api/admin/reservas/${transfer.id}/gestionar`,{action:'confirm'},session)).status,200);
            assert.equal((await bookings.lookup(transfer.id,transfer.accessToken)).status,'confirmed');
            assert.equal((await post(`/api/admin/reservas/${blocked.id}/gestionar`,{action:'cancel'},session)).status,200);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM admin_events')).rows[0].n,4);
        });
        await run('Las nuevas rutas conservan CSRF, validación y aislamiento de configuración',async()=>{
            const session=await login();
            assert.equal((await post('/api/solicitudes',{}, {Origin:'https://otro.example'})).status,403);
            assert.equal((await post('/api/admin/configuracion',{weekday_cents:-1},session)).status,400);
            assert.equal((await post('/api/admin/reservas/manual',{checkIn:'2026-12-04',checkOut:'2026-12-03'},session)).status,400);
            for(const url of ['/.env.maintenance','/booking-store.js','/booking-routes.js','/database/restrict-app.js']) assert.equal((await get(url)).status,404);
            assert.equal((await post('/api/reservas',{checkIn:'2026-12-04',checkOut:'2026-12-07',guest})).status,410);
        });
        await run('Cancelar una estadía pagada marca revisión sin revertir el pago ni duplicar auditoría',async()=>{
            const created=await json(await create());
            await simulate(created,'approved');
            for (let attempt=0;attempt<2;attempt++) {
                assert.equal((await bookings.manage(created.id,'cancel',adminId)).status,'cancelled');
            }
            const result=await bookings.lookup(created.id,created.accessToken);
            assert.equal(result.paymentStatus,'approved');
            assert.equal(result.needsReview,true);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM admin_events')).rows[0].n,1);
            assert.equal((await json(await get('/api/reservas'))).length,0);
            await bookings.reconcile((await pool.query('SELECT id FROM payments')).rows[0].id);
            assert.equal((await bookings.lookup(created.id,created.accessToken)).status,'cancelled');
        });
        await run('Una transferencia que vence esperando un bloqueo no puede confirmarse',async()=>{
            const created=await json(await create('transfer'));
            const holder=await pool.connect();
            try {
                await holder.query('BEGIN');
                await holder.query("UPDATE reservations SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE id=$1",[created.id]);
                const confirmation=bookings.manage(created.id,'confirm',adminId);
                await holder.query('SELECT pg_sleep(0.3)');
                await holder.query('COMMIT');
                assert.deepEqual(await confirmation,{conflict:true});
                assert.equal((await bookings.lookup(created.id,created.accessToken)).status,'expired');
                assert.equal((await pool.query('SELECT count(*)::int AS n FROM admin_events')).rows[0].n,0);
            } finally {await holder.query('ROLLBACK');holder.release();}
        });
        await run('Un pago aprobado que espera hasta vencer no confirma fuera de plazo',async()=>{
            const created=await json(await create());
            const payment=(await pool.query("UPDATE payments SET status='approved' RETURNING id")).rows[0];
            const holder=await pool.connect();
            try {
                await holder.query('BEGIN');
                await holder.query("UPDATE reservations SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE id=$1",[created.id]);
                const reconciliation=bookings.reconcile(payment.id);
                await holder.query('SELECT pg_sleep(0.3)');
                await holder.query('COMMIT');
                await reconciliation;
                const result=await bookings.lookup(created.id,created.accessToken);
                assert.equal(result.status,'expired');
                assert.equal(result.needsReview,true);
                assert.equal(result.paymentStatus,'approved');
            } finally {await holder.query('ROLLBACK');holder.release();}
        });
        await run('Un visitante no puede usar el identificador de otra solicitud con su propio token',async()=>{
            const first=await json(await create());
            const second=await json(await create('online',{checkIn:'2026-12-08',checkOut:'2026-12-09'}));
            for(const [victim,attacker] of [[first,second],[second,first]]) {
                assert.equal((await get(`/api/solicitudes/${victim.id}`,attacker.accessToken)).status,404);
                assert.equal((await simulate({...victim,accessToken:attacker.accessToken},'approved')).status,404);
            }
            assert.equal((await bookings.lookup(first.id,first.accessToken)).status,'pending_payment');
            assert.equal((await bookings.lookup(second.id,second.accessToken)).status,'pending_payment');
        });
        await run('Inyección SQL y atributos de privilegio se almacenan como datos sin cambiar permisos ni totales',async()=>{
            const name="Prueba '); DROP TABLE admin_users; -- <img src=x onerror=alert(1)>";
            const injected=JSON.parse('{"__proto__":{"active":true},"constructor":{"prototype":{"active":true}},"status":"confirmed","source":"manual","amountCents":1,"accessToken":"elegido"}');
            const created=await json(await create('online',undefined,{...injected,guest:{...guest,name,adminId,active:true}}));
            assert.equal(created.status,'pending_payment');
            assert.equal(created.amountCents,5500000);
            assert.notEqual(created.accessToken,'elegido');
            const row=(await pool.query('SELECT guest_name,source,status FROM reservations WHERE id=$1',[created.id])).rows[0];
            assert.equal(row.guest_name,name);assert.equal(row.source,'web');assert.equal(row.status,'pending_payment');
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM admin_users')).rows[0].n,1);
            assert.equal(Object.prototype.active,undefined);
            assert.equal((await (await get('/api/reservas')).text()).includes(name),false);
            for(const filename of ['admin-client.js','script.js','booking-client.js']) {
                assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|\beval\s*\(/.test(fs.readFileSync(path.join(__dirname,'..',filename),'utf8')),false);
            }
        });
        await run('Cookies inventadas y tokens CSRF de otra sesión no autorizan cambios',async()=>{
            const a=await login(),b=await login();
            const fake='durazno.admin=s%3A'+randomBytes(32).toString('hex')+'.firma-inventada';
            assert.equal((await fetch(base+'/api/admin/reservas',{headers:{Cookie:fake,'X-Forwarded-For':'127.0.0.1'}})).status,401);
            const settings=await bookings.settings();
            assert.equal((await post('/api/admin/configuracion',{...settings,weekday_cents:100},{Cookie:a.Cookie,'X-CSRF-Token':b['X-CSRF-Token']})).status,403);
            assert.equal((await bookings.settings()).weekday_cents,1500000);
            assert.equal((await post('/api/admin/logout',{},a)).status,200);
            assert.equal((await fetch(base+'/api/admin/session',{headers:{Cookie:a.Cookie}})).status,401);
            assert.equal((await fetch(base+'/api/admin/session',{headers:{Cookie:b.Cookie}})).status,200);
        });
        await run('Filtros SQL, parámetros duplicados y datos JSON mal tipados no filtran información',async()=>{
            const session=await login();
            for(const query of ['status=all%27%20OR%201%3D1--','limit=1%3BDROP%20TABLE%20reservations','status=active&status=all','offset=-1']) {
                assert.equal((await fetch(base+'/api/admin/reservas?'+query,{headers:{Cookie:session.Cookie}})).status,400);
            }
            for(const body of [null,[],{checkIn:{'$ne':null},checkOut:'2026-12-07'},{checkIn:'2026-12-04',checkOut:'2026-12-07',method:'online',expectedAmountCents:5500000,guest:{name:['Persona'],email:guest.email}}]) {
                const response=await post('/api/solicitudes',body);
                assert.equal(response.status,400);
                const text=await response.text();
                assert.equal(/password_hash|PGPASSWORD|SELECT |at Layer/.test(text),false);
            }
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM reservations')).rows[0].n,0);
        });
        await run('La página rechaza más de siete noches, incluso sin pasar por la cotización',async()=>{
            for (const checkOut of ['2026-12-04','2027-11-26']) {
                const response=await post('/api/solicitudes',{checkIn:'2026-11-26',checkOut,method:'transfer',guest,expectedAmountCents:1500000});
                assert.equal(response.status,409);
                assert.match((await response.json()).error,/hasta 7 noches/);
            }
            const quote=await get('/api/disponibilidad?checkIn=2026-11-26&checkOut=2026-12-04');
            assert.equal(quote.status,409);assert.match((await quote.json()).error,/hasta 7 noches/);
            assert.equal((await pool.query('SELECT count(*)::int AS n FROM reservations')).rows[0].n,0);
            const seven=await create('transfer',{checkIn:'2026-12-01',checkOut:'2026-12-08'});
            assert.equal(seven.status,201);
            const manual=await bookings.manual({checkIn:'2026-12-10',checkOut:'2026-12-20',guest,block:false,note:''},adminId);
            assert.equal(manual.status,'confirmed');
        });
        await run('La carga manual funciona aun con una sola conexión disponible',async()=>{
            const single=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`,max:1,connectionTimeoutMillis:500});
            try {
                const store=createBookingStore(single);
                const saved=await store.manual({checkIn:'2026-12-20',checkOut:'2026-12-21',guest,block:false,note:''},adminId);
                assert.equal(saved.status,'confirmed');
            } finally {await single.end();}
        });
    } finally {
        await stop(); await pool.end();
        await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await admin.end();
    }
});
