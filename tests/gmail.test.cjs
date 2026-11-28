const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildMessage,createGmailMailer,sendScope,sender } = require('../gmail-mailer');
const { sameState } = require('../scripts/authorize-gmail.cjs');
const message={to:'prueba@example.com',subject:'Prueba local: confirmación',text:'Mensaje ficticio sin datos privados.'};

test('El correo usa texto plano y rechaza inyección de cabeceras y mensajes enormes',()=>{
    const decoded=Buffer.from(buildMessage(message),'base64url').toString();
    assert.ok(decoded.includes(`From: El Durazno <${sender}>`));
    assert.match(decoded,/Content-Type: text\/plain/);
    assert.equal(decoded.includes(message.text),false);
    for(const value of [{to:'prueba@example.com\r\nBcc: otro@example.com'},{subject:'Aviso\r\nBcc: otro@example.com'},{text:'x'.repeat(32001)}]) assert.throws(()=>buildMessage({...message,...value}));
});
test('OAuth verifica el estado exacto sin aceptar valores faltantes ni parecidos',()=>{
    assert.equal(sameState(undefined,'estado'),false);
    assert.equal(sameState('estadO','estado'),false);
    assert.equal(sameState('estado-extra','estado'),false);
    assert.equal(sameState('estado','estado'),true);
});
test('El adaptador pide solo envío y reutiliza el token sin leer la bandeja',async()=>{
    const calls=[];
    const request=async(url,options)=>{
        calls.push({url,options});
        return new Response(JSON.stringify(url.endsWith('/token')?{access_token:'ficticio',expires_in:3600,scope:sendScope}:{id:'mensaje-ficticio'}),{status:200});
    };
    const mailer=createGmailMailer({request,client:{client_id:'id-ficticio',client_secret:'secreto-ficticio'},refreshToken:'renovacion-ficticia'});
    await Promise.all([mailer.send(message),mailer.send(message)]);
    assert.equal(calls.filter(call=>call.url.endsWith('/token')).length,1);
    assert.equal(calls.filter(call=>call.url.endsWith('/messages/send')).length,2);
    assert.ok(calls.every(call=>call.options.method==='POST'));
});
test('Un error ambiguo de envío no provoca duplicados automáticos',async()=>{
    let sends=0;
    const request=async url=>{
        if(url.endsWith('/token'))return new Response(JSON.stringify({access_token:'ficticio',scope:sendScope,expires_in:3600}));
        sends++;throw new Error('detalle privado');
    };
    const mailer=createGmailMailer({request,client:{client_id:'ficticio'},refreshToken:'ficticio'});
    await assert.rejects(mailer.send(message),/No repitas automáticamente/);
    assert.equal(sends,1);
});
test('No utiliza una autorización que devuelve permisos de lectura',async()=>{
    const request=async()=>new Response(JSON.stringify({access_token:'ficticio',scope:'https://mail.google.com/',expires_in:3600}));
    const mailer=createGmailMailer({request,client:{client_id:'ficticio'},refreshToken:'ficticio'});
    await assert.rejects(mailer.send(message),/permisos más amplios/);
});
