// Solo inicia un servidor temporal y un esquema temporal, nunca usa el puerto público ni sus reservas.
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { createApp } = require('../server');
const { createPostgresStore } = require('../reservation-store');
const { createBookingStore } = require('../booking-store');
const admin = require('../database/maintenance');
async function measure(base, urlFor, allowed, total = 2000, concurrency = 40) {
    let cursor=0, failures=0;
    const times=[], statuses={}, began=performance.now();
    await Promise.all(Array.from({length:concurrency},async()=>{
        while(cursor<total) {
            const index=cursor++, beganRequest=performance.now();
            try {
                const response=await fetch(base+urlFor(index),{signal:AbortSignal.timeout(15000)});await response.arrayBuffer();
                statuses[response.status]=(statuses[response.status]||0)+1;
                if(!allowed.includes(response.status))failures++;
            } catch {failures++;}
            times.push(performance.now()-beganRequest);
        }
    }));
    times.sort((a,b)=>a-b);
    return {requests:total,concurrency,failures,statuses,elapsedSeconds:Number(((performance.now()-began)/1000).toFixed(2)),
        medianMs:Number(times[Math.floor(times.length*.5)].toFixed(2)),p95Ms:Number(times[Math.floor(times.length*.95)].toFixed(2))};
}
async function run() {
    const schema='test_load_'+randomUUID().replaceAll('-','');
    const pool=new Pool({...admin.options,password:admin.options.password,options:`-c search_path=${schema}`,max:20});
    let server;
    try {
        await admin.query(`CREATE SCHEMA "${schema}"`);
        await pool.query(fs.readFileSync(path.join(__dirname,'../database/schema.sql'),'utf8'));
        for(const file of fs.readdirSync(path.join(__dirname,'../database/migrations')).filter(file=>file.endsWith('.sql')).sort())
            await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations',file),'utf8'));
        await pool.query(`INSERT INTO reservations(check_in,check_out,status)
            SELECT DATE '2026-12-01' + n*2, DATE '2026-12-02' + n*2, 'confirmed' FROM generate_series(0,29) n`);
        await pool.query(`INSERT INTO reservations(check_in,check_out,status)
            SELECT DATE '2025-01-01', DATE '2025-01-02', 'cancelled' FROM generate_series(1,2000)`);
        const app=createApp({store:createPostgresStore(pool),commerce:{bookings:createBookingStore(pool),secret:'prueba'.repeat(16)},
            now:()=>new Date(2026,10,26,12), security:{apiLimit:10000}});
        // La cuota se amplía únicamente en este proceso temporal para medir el backend desde una sola IP.
        // Las pruebas de seguridad verifican por separado la cuota normal de producción/desarrollo.
        server=app.listen(0,'127.0.0.1');await once(server,'listening');
        const base=`http://127.0.0.1:${server.address().port}`;
        const capacity=await measure(base,index=>index%3===0?'/api/reservas':index%3===1?'/api/disponibilidad?checkIn=2026-12-04&checkOut=2026-12-07':'/',[200]);
        await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});server=null;
        const protectedApp=createApp({store:createPostgresStore(pool),now:()=>new Date(2026,10,26,12)});
        server=protectedApp.listen(0,'127.0.0.1');await once(server,'listening');
        const protection=await measure(`http://127.0.0.1:${server.address().port}`,()=>'/api/reservas',[200,429]);
        if(protection.statuses[200]!==120 || protection.statuses[429]!==1880)protection.failures++;
        const report={at:new Date().toISOString(),activeReservations:30,historicalReservations:2000,capacity,protection,
            scope:'Servidor HTTP y PostgreSQL locales; cuota ampliada solo en el arnés; no equivale a 2000 usuarios simultáneos.'};
        fs.mkdirSync(path.join(__dirname,'../output/checks'),{recursive:true});
        fs.writeFileSync(path.join(__dirname,'../output/checks/load-test.json'),JSON.stringify(report,null,2)+'\n');
        console.log(JSON.stringify(report,null,2));if(capacity.failures||protection.failures)process.exitCode=1;
    } finally {
        if(server) await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
        await pool.end();await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end();
    }
}
run().catch(error=>{console.error('Falló la prueba de carga:',error.code||error.message);process.exitCode=1;});
