const {test}=require('node:test');const assert=require('node:assert/strict');const {once}=require('node:events');
const {createApp}=require('../server');const {createMemoryStore}=require('../reservation-store');
test('Las propuestas comparten fotos, contenido y accesos; su comparación no debilita el panel',async t=>{
    const server=createApp({store:createMemoryStore(),admin:false}).listen(0,'127.0.0.1');await once(server,'listening');
    t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
    const base=`http://127.0.0.1:${server.address().port}`;
    const a=await fetch(base+'/propuestas/a'),b=await fetch(base+'/propuestas/b');
    assert.equal(a.status,200);assert.equal(b.status,200);
    assert.equal(a.headers.get('x-frame-options'),'SAMEORIGIN');
    assert.match(a.headers.get('content-security-policy'),/frame-ancestors 'self'/);
    const first=await a.text(),second=await b.text();
    assert.equal(first.replaceAll('data-layout="a"','data-layout="b"').replace('Propuesta a ·','Propuesta b ·'),second);
    assert.match(first,/href="\/#disponibilidad"/);assert.match(first,/href="https:\/\/wa.me\/542942547843"/);
    assert.equal(/<form|style=|onload=/.test(first),false);
    for(const file of ['/propuestas/','/propuestas/proposals.css','/propuestas/proposals.js','/propuestas/compare.css','/propuestas/compare.js','/propuestas/assets/gsap.min.js','/propuestas/assets/utensils.svg','/propuestas/assets/wifi.svg','/propuestas/assets/bed-double.svg','/propuestas/assets/trees.svg'])assert.equal((await fetch(base+file)).status,200);
    for(const file of ['/propuestas/routes.js','/propuestas/.env','/propuestas/proposal.html','/propuestas/assets/../../package.json','/node_modules/gsap/package.json'])assert.equal((await fetch(base+file)).status,404);
    for(const url of ['/','/api/admin/reservas'])assert.equal((await fetch(base+url)).headers.get('x-frame-options'),'DENY');
    assert.deepEqual(await (await fetch(base+'/api/reservas')).json(),[]);
});
