const fs=require('node:fs');
const fsp=require('node:fs/promises');
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const magic=Buffer.from('DURAZNO1');
async function backupKey(file){
    try{await fsp.writeFile(file,randomBytes(32),{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
    const key=await fsp.readFile(file);if(key.length!==32)throw new Error('La clave del respaldo no es válida.');return key;
}
async function encryptBackup(input,output,key){
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(magic);
    await fsp.writeFile(output,Buffer.concat([magic,iv]),{flag:'wx',mode:0o600});
    try{
        await pipeline(fs.createReadStream(input),cipher,fs.createWriteStream(output,{flags:'a',mode:0o600}));
        await fsp.appendFile(output,cipher.getAuthTag());
    }catch(error){await fsp.rm(output,{force:true});throw error;}
}
async function decryptBackup(input,output,key){
    const file=await fsp.open(input,'r');
    let header,tag,size;
    try{
        size=(await file.stat()).size;if(size<36)throw new Error('Copia incompleta.');
        header=Buffer.alloc(20);tag=Buffer.alloc(16);
        await file.read(header,0,20,0);await file.read(tag,0,16,size-16);
    }finally{await file.close();}
    if(!header.subarray(0,8).equals(magic))throw new Error('Formato de respaldo desconocido.');
    const cipher=createDecipheriv('aes-256-gcm',key,header.subarray(8));cipher.setAAD(magic);cipher.setAuthTag(tag);
    const handle=await fsp.open(output,'wx',0o600);await handle.close();
    try{await pipeline(fs.createReadStream(input,{start:20,end:size-17}),cipher,fs.createWriteStream(output,{flags:'w',mode:0o600}));}
    catch(error){await fsp.rm(output,{force:true});throw error;}
}
module.exports={backupKey,encryptBackup,decryptBackup};
