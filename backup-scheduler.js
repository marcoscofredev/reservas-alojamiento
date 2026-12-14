const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
function createBackupScheduler({directory=path.join(__dirname,'output/backups'),record=()=>{},intervalMs=24*60*60*1000,run}={}){
    let current,stopped=false,timer,failed=false;
    async function status(){
        try{
            const data=JSON.parse(await fs.readFile(path.join(directory,'status.json'),'utf8'));
            if(!/^el-durazno-[\dTZ-]+\.dump\.enc$/.test(data.file||''))throw new Error('Invalid backup file');
            const info=await fs.stat(path.join(directory,data.file));
            if(!info.isFile()||info.size<36)throw new Error('Incomplete backup');
            const age=Date.now()-Date.parse(data.createdAt);
            const restored=Date.parse(data.restoreVerifiedAt);
            const restoreVerifiedAt=Number.isFinite(restored)&&restored>=Date.parse(data.createdAt)&&restored<=Date.now()+60000?data.restoreVerifiedAt:null;
            const ready=data.encrypted===true&&data.catalogVerified===true&&Number.isFinite(age)&&age>=-60000&&age<intervalMs*1.5;
            return {ready:ready&&!failed,createdAt:data.createdAt,restoreVerifiedAt,
                message:failed?'La última copia automática falló; revisá el registro.':ready?`Copia cifrada reciente${restoreVerifiedAt?', restauración comprobada':', restauración pendiente'}.`:'La copia necesita actualizarse.'};
        }catch{return {ready:false,message:failed?'Falló la copia automática. Revisá el registro.':'Todavía no hay una copia automática comprobada.'};}
    }
    function command(script){
        return new Promise((resolve,reject)=>{
            const child=spawn(process.execPath,[path.join(__dirname,'scripts',script)],{cwd:__dirname,windowsHide:true,stdio:'ignore'});
            const deadline=setTimeout(()=>child.kill(),180000);deadline.unref();
            child.once('error',error=>{clearTimeout(deadline);reject(error);});
            child.once('exit',code=>{clearTimeout(deadline);code===0?resolve():reject(new Error('BACKUP_FAILED'));});
        });
    }
    async function tick(){
        if(stopped||current)return current;
        current=(async()=>{
            const state=await status();if(state.ready&&state.restoreVerifiedAt&&Date.now()-Date.parse(state.createdAt)<intervalMs)return;
            await fs.mkdir(directory,{recursive:true,mode:0o700});
            const lockPath=path.join(directory,'automatic.lock');
            let lock;
            try{
                try{lock=await fs.open(lockPath,'wx',0o600);}catch(error){
                    if(error.code==='EEXIST'){
                        const info=await fs.stat(lockPath);
                        if(Date.now()-info.mtimeMs>60*60*1000)await fs.rm(lockPath,{force:true});
                        return;
                    }
                    throw error;
                }
                if(run)await run();else{await command('backup.cjs');await command('restore-check.cjs');}
                failed=false;record('backup_ready');
            }catch{failed=true;record('backup_failed');}finally{if(lock){await lock.close();await fs.rm(lockPath,{force:true});}}
        })().catch(()=>{failed=true;record('backup_failed');}).finally(()=>{current=undefined;});
        return current;
    }
    return {status,tick,start(){timer=setInterval(()=>{void tick();},60*60*1000);timer.unref();void tick();},async close(){stopped=true;clearInterval(timer);await current;}};
}
module.exports={createBackupScheduler};
