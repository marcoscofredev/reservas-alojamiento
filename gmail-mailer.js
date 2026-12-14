// Adaptador privado de envío: no tiene funciones para leer la bandeja de Gmail.
const fs = require('node:fs');
const path = require('node:path');
const sender = 'duraznoalojamiento@gmail.com';
const sendScope = 'https://www.googleapis.com/auth/gmail.send';
const clientFile = path.join(__dirname,'.env.gmail-client.json');
const tokenFile = path.join(__dirname,'.env.gmail-token.json');

function readClient(file = clientFile) {
    const client = JSON.parse(fs.readFileSync(file,'utf8')).installed;
    if (!client || typeof client.client_id !== 'string' || typeof client.client_secret !== 'string') {
        throw new Error('Falta un cliente OAuth de escritorio válido de Google.');
    }
    return { client_id:client.client_id, client_secret:client.client_secret };
}
function buildMessage({ to, subject, text }) {
    if (typeof to !== 'string' || to.length > 254 || !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(to)) throw new Error('Destino de correo inválido.');
    if (typeof subject !== 'string' || !subject.trim() || subject.length > 160 || /[\r\n\x00]/.test(subject)) throw new Error('Asunto de correo inválido.');
    if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text,'utf8') > 32000) throw new Error('Contenido de correo inválido.');
    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`;
    return Buffer.from([
        `From: El Durazno <${sender}>`, `To: ${to}`, `Subject: ${encodedSubject}`,
        'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
        Buffer.from(text).toString('base64').match(/.{1,76}/g).join('\r\n')
    ].join('\r\n')).toString('base64url');
}
async function googleToken(parameters, request = fetch) {
    const response = await request('https://oauth2.googleapis.com/token',{
        method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams(parameters),signal:AbortSignal.timeout(10000),redirect:'error'
    });
    const result = await response.json();
    if (!response.ok || typeof result.access_token !== 'string') throw Object.assign(new Error('Google no autorizó el envío. Revisá o renová la conexión del correo.'),{mailState:result.error==='invalid_grant'?'reauthorize':'unavailable'});
    if (result.scope && result.scope.split(' ').some(scope=>scope!==sendScope)) throw new Error('Google devolvió permisos más amplios que el envío de correo.');
    return result;
}
function createGmailMailer({ request = fetch, client, refreshToken, tokenPath = tokenFile } = {}) {
    let access, expires=0, refreshing;
    const health={state:'not_checked',checkedAt:null};
    async function accessToken() {
        if (access && Date.now()<expires) return access;
        if (!refreshing) refreshing=(async()=>{
            const credentials=client || readClient();
            const saved=refreshToken || JSON.parse(fs.readFileSync(tokenPath,'utf8')).refresh_token;
            if(typeof saved!=='string' || !saved) throw new Error('Falta autorizar el correo en Google.');
            const result=await googleToken({...credentials,refresh_token:saved,grant_type:'refresh_token'},request);
            access=result.access_token;expires=Date.now()+Math.max(0,Number(result.expires_in || 0)-60)*1000;
            return access;
        })().finally(()=>{refreshing=undefined;});
        return refreshing;
    }
    return {
        status(){return {...health};},
        async check(){
            health.checkedAt=new Date().toISOString();
            try{await accessToken();health.state='ready';}catch(error){health.state=error.mailState||'unavailable';}
            return {...health};
        },
        async send(message) {
            const raw=buildMessage(message);
            let token;
            try{token=await accessToken();health.state='ready';health.checkedAt=new Date().toISOString();}catch(error){health.state=error.mailState||'unavailable';health.checkedAt=new Date().toISOString();error.delivery='not_sent';throw error;}
            let response;
            try {
                response=await request('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
                    method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
                    body:JSON.stringify({raw}),signal:AbortSignal.timeout(10000),redirect:'error'
                });
            } catch {throw new Error('No se pudo comprobar el envío. No repitas automáticamente: el correo puede haberse enviado.');}
            if(response.status===401){access=undefined;expires=0;health.state='reauthorize';}
            if(!response.ok) throw Object.assign(new Error('Google rechazó el envío de correo. Revisá la conexión y los límites de la cuenta.'),{delivery:response.status>=400&&response.status<500?'not_sent':'uncertain'});
            const result=await response.json();
            if(typeof result.id!=='string')throw new Error('No se pudo comprobar el envío del correo.');
            return {id:result.id};
        }
    };
}
module.exports = { sender,sendScope,clientFile,tokenFile,readClient,buildMessage,googleToken,createGmailMailer };
