const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const events=new Set(['http_rejected','http_failure','server_error','login_failed','login_succeeded','mail_check_failed','mail_check_ready','mail_queue_failed','mail_queue_ready','backup_failed','backup_ready']);
const failures=new Set(['server_error','mail_check_failed','mail_queue_failed','backup_failed']);
function safeRow(event,fields,at){
    const row={at,event};
    if(Number.isInteger(fields.status))row.status=fields.status;
    if(typeof fields.requestId==='string'&&/^[a-f0-9-]{36}$/.test(fields.requestId))row.requestId=fields.requestId;
    if(typeof fields.code==='string'&&/^[A-Z0-9_]{2,32}$/.test(fields.code))row.code=fields.code;
    return row;
}

function createOperations({directory=path.join(__dirname,'output/operations'),maxBytes=2*1024*1024,copies=5,clock=()=>new Date()}={}){
    let queue=Promise.resolve(),pending=0,dropped=0,writeFailed=false;
    const recent=[];
    const alerts=new Map();
    const file=path.join(directory,'events.jsonl');
    const stateFile=path.join(directory,'alerts.json');
    const ready=fs.mkdir(directory,{recursive:true,mode:0o700}).then(async()=>{
        try{
            const content=await fs.readFile(file,'utf8');
            for(const line of content.split('\n').filter(Boolean).slice(-50)){
                try{const row=JSON.parse(line);if(events.has(row.event)&&Number.isFinite(Date.parse(row.at)))recent.push(safeRow(row.event,row,new Date(row.at).toISOString()));}catch{/* Una línea incompleta no impide iniciar. */}
            }
        }catch(error){if(error.code!=='ENOENT')throw error;}
        try{
            const saved=JSON.parse(await fs.readFile(stateFile,'utf8'));
            if(Array.isArray(saved))for(const row of saved)if(failures.has(row.event)&&Number.isFinite(Date.parse(row.at)))alerts.set(row.event,safeRow(row.event,row,new Date(row.at).toISOString()));
        }catch(error){if(error.code!=='ENOENT')throw error;}
    }).catch(()=>{writeFailed=true;});
    function record(event,fields={}){
        if(!events.has(event))return;
        // Lista positiva: nunca serializar errores, cuerpos, URL, cookies o cabeceras.
        const row=safeRow(event,fields,clock().toISOString());
        recent.push(row);if(recent.length>50)recent.shift();
        if(pending>=200){dropped++;return;}
        pending++;
        queue=queue.then(async()=>{
            await ready;
            if(failures.has(event))alerts.set(event,row);
            const resolved={mail_check_ready:'mail_check_failed',mail_queue_ready:'mail_queue_failed',backup_ready:'backup_failed'};
            if(resolved[event])alerts.delete(resolved[event]);
            let size=0;try{size=(await fs.stat(file)).size;}catch(error){if(error.code!=='ENOENT')throw error;}
            if(size>=maxBytes){
                for(let i=copies-1;i>=0;i--){
                    const from=i===0?file:path.join(directory,`events.${i}.jsonl`);
                    const to=path.join(directory,`events.${i+1}.jsonl`);
                    if(i===copies-1)await fs.rm(to,{force:true});
                    try{await fs.rename(from,to);}catch(error){if(error.code!=='ENOENT')throw error;}
                }
            }
            await fs.appendFile(file,JSON.stringify(row)+'\n',{mode:0o600});writeFailed=false;
            await fs.writeFile(stateFile+'.tmp',JSON.stringify([...alerts.values()]),{mode:0o600});await fs.rename(stateFile+'.tmp',stateFile);
        }).catch(()=>{writeFailed=true;}).finally(()=>{pending--;});
    }
    return {record,async status(){await ready;await queue;return {writeFailed,dropped,alerts:[...alerts.values()],recent:recent.slice(-20)};},idle:()=>queue};
}
function requestDiagnostics(operations){
    return (req,res,next)=>{
        const requestId=randomUUID();req.requestId=requestId;res.set('X-Request-ID',requestId);
        res.on('finish',()=>{if(res.statusCode>=400)operations.record(res.statusCode>=500?'http_failure':'http_rejected',{requestId,status:res.statusCode});});
        next();
    };
}
module.exports={createOperations,requestDiagnostics};
