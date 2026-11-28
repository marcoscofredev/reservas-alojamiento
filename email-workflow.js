const {randomBytes,randomInt,randomUUID,createHmac,createCipheriv,createDecipheriv,createHash,timingSafeEqual}=require('node:crypto');
const {sender,buildMessage}=require('./gmail-mailer');
const fail=message=>Object.assign(new Error(message),{status:409,publicMessage:message});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function createEmailWorkflow(pool,{secret,send,owner=sender}={}) {
    if(typeof secret!=='string'||secret.length<64)throw new Error('Falta la clave privada del correo.');
    const digest=value=>createHmac('sha256',secret).update('email-workflow:'+value).digest('hex');
    const key=createHash('sha256').update('email-outbox:'+secret).digest();
    const encrypt=value=>{
        const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
        const content=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
        return Buffer.concat([iv,cipher.getAuthTag(),content]).toString('base64');
    };
    const decrypt=value=>{
        const data=Buffer.from(value,'base64'),decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
        decipher.setAuthTag(data.subarray(12,28));
        return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8'));
    };
    async function transaction(operation) {
        const client=await pool.connect();
        try {await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='5s'");const result=await operation(client);await client.query('COMMIT');return result;}
        catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    }
    async function enqueue(client,dedupe,message,validUntil=null) {
        await client.query('INSERT INTO email_outbox(dedupe_key,payload,valid_until) VALUES($1,$2,$3) ON CONFLICT(dedupe_key) DO NOTHING',[dedupe,encrypt(message),validUntil]);
    }
    let draining;
    const workflow={
        enabled:typeof send==='function',
        async request({email,checkIn,checkOut,ip}) {
            if(!workflow.enabled)throw fail('La verificación por correo está pausada. Contactanos para reservar.');
            email=email.trim().toLowerCase();
            try{buildMessage({to:email,subject:'Verificación',text:'Verificación'});}catch{throw fail('Revisá la dirección de correo antes de pedir un código.');}
            return transaction(async client=>{
                // Una cuota global corta protege el buzón y limita el coste del envío.
                await client.query('SELECT pg_advisory_xact_lock(19770311, 5)');
                const ipHash=digest(ip);
                const counts=(await client.query(`SELECT count(*) FILTER(WHERE email=$1)::int AS email,
                    count(*) FILTER(WHERE ip_hash=$2)::int AS ip,count(*)::int AS total
                    FROM email_challenges WHERE created_at>clock_timestamp()-interval '15 minutes'`,[email,ipHash])).rows[0];
                if(counts.email>=3||counts.ip>=6||counts.total>=60)throw fail('Se alcanzó el límite de códigos. Esperá 15 minutos antes de volver a intentar.');
                const id=randomUUID(),code=String(randomInt(0,1000000)).padStart(6,'0');
                const row=(await client.query(`INSERT INTO email_challenges(id,email,check_in,check_out,ip_hash,code_hash)
                    VALUES($1,$2,$3,$4,$5,$6) RETURNING id,expires_at AS "expiresAt"`,[id,email,checkIn,checkOut,ipHash,digest(id+':'+code)])).rows[0];
                await enqueue(client,'code:'+id,{to:email,subject:'Código de verificación - El Durazno',text:`Tu código de verificación es ${code}. Vence en 10 minutos y sirve solo para esta solicitud.\n\nNo confirma una reserva ni un pago. Si no lo pediste, ignorá este mensaje. No compartas el código.`},row.expiresAt);
                return row;
            });
        },
        async verify(id,code) {
            if(!uuid.test(id||'')||!/^\d{6}$/.test(code||''))return null;
            return transaction(async client=>{
                const row=(await client.query('SELECT *,expires_at>clock_timestamp() AS valid FROM email_challenges WHERE id=$1 FOR UPDATE',[id])).rows[0];
                if(!row||!row.valid||row.verified_at||row.consumed_at||row.attempts>=5)return null;
                if(!timingSafeEqual(Buffer.from(digest(id+':'+code)),Buffer.from(row.code_hash))){await client.query('UPDATE email_challenges SET attempts=attempts+1 WHERE id=$1',[id]);return null;}
                const proofToken=randomBytes(32).toString('hex');
                await client.query('UPDATE email_challenges SET verified_at=clock_timestamp(),proof_hash=$2 WHERE id=$1',[id,digest(proofToken)]);
                return {id,proofToken};
            });
        },
        async consume(client,verification,email,checkIn,checkOut) {
            const {id,proofToken}=verification&&typeof verification==='object'&&!Array.isArray(verification)?verification:{};
            if(!uuid.test(id||'')||!/^[a-f0-9]{64}$/.test(proofToken||''))throw fail('Verificá tu correo antes de apartar fechas.');
            email=email.trim().toLowerCase();
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['guest-hold:'+email]);
            const used=(await client.query(`SELECT count(*)::int AS n FROM reservations WHERE lower(guest_email)=$1
                AND status IN('pending_payment','pending_transfer')`,[email])).rows[0].n;
            if(used)throw fail('Ya tenés una solicitud pendiente. Terminála o esperá su vencimiento antes de crear otra.');
            const result=await client.query(`UPDATE email_challenges SET consumed_at=clock_timestamp() WHERE id=$1
                AND proof_hash=$2 AND email=$3 AND check_in=$4 AND check_out=$5
                AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at>clock_timestamp() RETURNING id`,[id,digest(proofToken),email,checkIn,checkOut]);
            if(!result.rowCount)throw fail('La verificación venció o no coincide con las fechas y el correo. Pedí un código nuevo.');
        },
        async reservationEvent(client,id,event) {
            const row=(await client.query(`SELECT guest_email,verified_contact,to_char(check_in,'DD/MM/YYYY') AS arrival,
                to_char(check_out,'DD/MM/YYYY') AS departure,status FROM reservations WHERE id=$1`,[id])).rows[0];
            if(!row)return;
            const names={created:'Solicitud recibida',confirmed:'Reserva confirmada',cancelled:'Reserva cancelada',review:'Pago para revisar'};
            const label=event==='created'&&row.status==='pending_transfer'?'Transferencia pendiente de revisión':names[event];
            const message=`${label}. Fechas: ${row.arrival} al ${row.departure}.\n\nEntorno de prueba: no hay cobros reales. El correo es informativo; el estado vigente se consulta en el panel. Cancelar no procesa devoluciones.`;
            await enqueue(client,`${id}:${event}:owner`,{to:owner,subject:`[PRUEBA] El Durazno - ${label}`,text:message});
            if(row.verified_contact&&row.guest_email.toLowerCase()!==owner.toLowerCase()&&['created','confirmed','cancelled'].includes(event)) {
                await enqueue(client,`${id}:${event}:guest`,{to:row.guest_email,subject:`[PRUEBA] El Durazno - ${names[event]}`,text:message});
            }
        },
        async summary() {
            return (await pool.query('SELECT status,count(*)::int AS count FROM email_outbox GROUP BY status ORDER BY status')).rows;
        },
        idle:()=>draining||Promise.resolve(),
        drain() {
            if(draining)return draining;
            draining=(async()=>{
                if(!workflow.enabled)return;
                await pool.query("UPDATE email_outbox SET status='uncertain',updated_at=clock_timestamp() WHERE status='sending' AND updated_at<clock_timestamp()-interval '1 minute'");
                await pool.query("UPDATE email_outbox SET status='expired',updated_at=clock_timestamp() WHERE status='queued' AND valid_until<=clock_timestamp()");
                const row=(await pool.query(`UPDATE email_outbox SET status='sending',attempts=attempts+1,updated_at=clock_timestamp()
                    WHERE id=(SELECT id FROM email_outbox WHERE status='queued' AND next_attempt_at<=clock_timestamp()
                    ORDER BY (valid_until IS NULL),created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)).rows[0];
                if(!row)return;
                try {
                    await send(decrypt(row.payload));
                    await pool.query("UPDATE email_outbox SET status='sent',updated_at=clock_timestamp() WHERE id=$1",[row.id]);
                } catch(error) {
                    const safeRetry=error.delivery==='not_sent'&&row.attempts<3;
                    await pool.query(`UPDATE email_outbox SET status=$2,next_attempt_at=clock_timestamp()+interval '1 minute',updated_at=clock_timestamp() WHERE id=$1`,[row.id,safeRetry?'queued':error.delivery==='not_sent'?'failed':'uncertain']);
                    console.error('No se pudo confirmar un correo; revisar el estado privado de envíos.');
                }
            })().finally(()=>{draining=undefined;});
            return draining;
        }
    };
    return workflow;
}
module.exports={createEmailWorkflow};
