const {randomBytes,createHash,createHmac,createCipheriv,createDecipheriv,timingSafeEqual}=require('node:crypto');
const {generateSecret,generateURI,verifySync}=require('otplib');
function createMfa(secret){
    if(typeof secret!=='string'||secret.length<64)throw new Error('Falta la clave privada del segundo factor.');
    const key=createHash('sha256').update('admin-mfa:'+secret).digest();
    const hash=code=>createHmac('sha256',key).update(code).digest('hex');
    function seal(value){
        const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
        const content=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
        return Buffer.concat([iv,cipher.getAuthTag(),content]).toString('base64');
    }
    function open(value){
        const raw=Buffer.from(value,'base64');if(raw.length<29||raw.length>1024)throw new Error('Datos de segundo factor inválidos.');
        const cipher=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));cipher.setAuthTag(raw.subarray(12,28));
        return Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]).toString('utf8');
    }
    function verify(encrypted,token,now=Date.now()){
        if(typeof token!=='string'||!/^\d{6}$/.test(token))return null;
        try{const result=verifySync({secret:open(encrypted),token,epoch:Math.floor(now/1000),epochTolerance:30});return result.valid?result.timeStep:null;}catch{return null;}
    }
    return {verify,seal,
        prepare(username){const seed=generateSecret();return {seed,encrypted:seal(seed),uri:generateURI({issuer:'El Durazno',label:username,secret:seed})};},
        recovery(){const codes=Array.from({length:8},()=>randomBytes(16).toString('hex'));return {codes,hashes:codes.map(hash)};},
        recoveryIndex(code,hashes){if(typeof code!=='string'||! /^[a-f0-9]{32}$/.test(code))return -1;const value=Buffer.from(hash(code),'hex');return hashes.findIndex(saved=>/^[a-f0-9]{64}$/.test(saved)&&timingSafeEqual(Buffer.from(saved,'hex'),value));}
    };
}
async function consumeMfa(pool,mfa,userId,code,now=Date.now(),passwordHash){
    const client=await pool.connect();
    try{
        await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='5s'");
        const row=(await client.query('SELECT password_hash,mfa_secret,mfa_last_step,mfa_recovery_hashes FROM admin_users WHERE id=$1 AND active=TRUE FOR UPDATE',[userId])).rows[0];
        if(!row||(passwordHash&&row.password_hash!==passwordHash)) {await client.query('ROLLBACK');return {valid:false,enabled:false};}
        if(!row.mfa_secret){await client.query('COMMIT');return {valid:true,enabled:false};}
        const step=mfa.verify(row.mfa_secret,code,now);
        if(step!==null&&(row.mfa_last_step===null||step>Number(row.mfa_last_step))){
            await client.query('UPDATE admin_users SET mfa_last_step=$2 WHERE id=$1',[userId,step]);
        }else{
            const index=mfa.recoveryIndex(code,row.mfa_recovery_hashes);
            if(index<0){await client.query('ROLLBACK');return {valid:false,enabled:true};}
            const hashes=row.mfa_recovery_hashes.filter((_,i)=>i!==index);
            await client.query('UPDATE admin_users SET mfa_recovery_hashes=$2 WHERE id=$1',[userId,hashes]);
            await client.query("INSERT INTO admin_events(admin_id,reservation_id,action) VALUES($1,NULL,'mfa_recovery_used')",[userId]);
        }
        await client.query('COMMIT');return {valid:true,enabled:true};
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
module.exports={createMfa,consumeMfa};
