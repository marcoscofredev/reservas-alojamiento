const http = require('node:http');
const { randomBytes,createHash,timingSafeEqual } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const { sender,sendScope,readClient,tokenFile,googleToken } = require('../gmail-mailer');

function sameState(actual,expected) {
    return typeof actual==='string' && Buffer.byteLength(actual)===Buffer.byteLength(expected) &&
        timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
async function authorize() {
    const client=readClient();
    const state=randomBytes(32).toString('base64url');
    const verifier=randomBytes(48).toString('base64url');
    let handling=false,complete,fail;
    const finished=new Promise((resolve,reject)=>{complete=resolve;fail=reject;});
    const server=http.createServer(async(req,res)=>{
        res.setHeader('Cache-Control','no-store');
        res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
        res.setHeader('Content-Type','text/plain; charset=utf-8');
        const url=new URL(req.url,'http://127.0.0.1');
        if(req.method!=='GET' || url.pathname!=='/oauth/callback'){res.writeHead(404).end('No encontrado.');return;}
        if(!sameState(url.searchParams.get('state'),state) || url.searchParams.getAll('state').length!==1){res.writeHead(400).end('La autorización no pudo verificarse.');return;}
        if(handling){res.writeHead(409).end('La autorización ya está en curso.');return;}
        handling=true;
        if(url.searchParams.has('error')){res.writeHead(400).end('Autorización cancelada.');fail(new Error('No se autorizó el correo.'));return;}
        const code=url.searchParams.get('code');
        if(!code || url.searchParams.getAll('code').length!==1){handling=false;res.writeHead(400).end('Falta el código de autorización.');return;}
        try {
            const result=await googleToken({...client,code,code_verifier:verifier,redirect_uri:redirectUri,grant_type:'authorization_code'});
            if(typeof result.refresh_token!=='string')throw new Error('Google no devolvió una autorización renovable. Reintentá el consentimiento.');
            fs.writeFileSync(tokenFile,JSON.stringify({refresh_token:result.refresh_token,sender,scope:sendScope},null,2)+'\n',{mode:0o600});
            res.end('Correo autorizado para enviar. Podés cerrar esta pestaña. Todavía no se envió ningún mensaje.');
            complete();
        } catch(error){res.writeHead(400).end('No se pudo completar la autorización. Revisá la terminal local.');fail(error);}
    });
    server.headersTimeout=10000;server.requestTimeout=15000;
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const redirectUri=`http://127.0.0.1:${server.address().port}/oauth/callback`;
    const params=new URLSearchParams({client_id:client.client_id,redirect_uri:redirectUri,response_type:'code',scope:sendScope,
        access_type:'offline',prompt:'consent select_account',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',login_hint:sender});
    console.log('Abrí este enlace en tu navegador y autorizá únicamente el envío con la cuenta del alojamiento:');
    console.log('https://accounts.google.com/o/oauth2/v2/auth?'+params);
    const timeout=setTimeout(()=>fail(new Error('Venció la espera de autorización. Volvé a iniciar el comando.')),5*60*1000);
    try{await finished;console.log('Autorización guardada en un archivo privado. No se enviaron correos.');}
    finally{clearTimeout(timeout);await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
}
if(require.main===module)authorize().catch(error=>{console.error(error.code==='ENOENT'?'Falta .env.gmail-client.json: primero creá y descargá el cliente OAuth de escritorio en Google.':error.message);process.exitCode=1;});
module.exports = { sameState };
