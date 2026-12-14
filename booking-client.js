// Interfaz funcional del entorno local: no recoge tarjetas ni llama a proveedores de cobro.
(() => {
    const amount = cents => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(cents/100);
    const result = document.getElementById('resultado-reserva');
    const method = document.getElementById('reserva-medio');
    const panel = document.getElementById('pago-simulado');
    const description = document.getElementById('pago-descripcion');
    const actions = document.getElementById('pago-controles');
    const emailField=document.getElementById('reserva-correo');
    const verificationPanel=document.getElementById('verificacion-correo');
    const verificationStatus=document.getElementById('estado-codigo');
    let selectedDates,challenge,proof,verificationRequired=true,codeBusy=false;
    let current = null, busy = false, maxNights = null;
    const key = 'durazno-solicitud-local';
    function remember(value) {
        current = value;
        try {
            if (value) sessionStorage.setItem(key,JSON.stringify({id:value.id,accessToken:value.accessToken}));
            else sessionStorage.removeItem(key);
        } catch { /* La sesión sigue funcionando en memoria si el navegador bloquea el almacenamiento. */ }
    }
    function show(data) {
        panel.hidden = false;
        const states = {pending_payment:'Pago de prueba pendiente',pending_transfer:'Transferencia de prueba pendiente de revisión',
            confirmed:'Reserva confirmada en el entorno de prueba',cancelled:'Solicitud cancelada',expired:'El plazo de la solicitud venció'};
        description.textContent = `${states[data.status] || 'Revisá el estado'}. Total simbólico: ${amount(data.amountCents)}.`;
        if (data.expiresAt && data.status.startsWith('pending')) description.textContent += ` Las fechas se apartan hasta ${new Date(data.expiresAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})} (hora de Argentina).`;
        if (data.method === 'transfer' && data.status === 'pending_transfer') description.textContent += ' En esta prueba no transfieras dinero. El dueño puede confirmar el pago ficticio desde el panel; un comprobante por sí solo no confirma la reserva.';
        if (data.needsReview) description.textContent += ' Este pago llegó fuera de plazo o requiere revisión del dueño; no recupera las fechas automáticamente.';
        for (const button of actions.querySelectorAll('[data-payment-status]')) button.hidden = data.method !== 'online' || data.status !== 'pending_payment';
        if (['confirmed','cancelled','expired'].includes(data.status)) {
            // No conservamos el acceso a solicitudes terminadas después de cerrar esta página.
            try {sessionStorage.removeItem(key);} catch { /* El acceso temporal en memoria termina al cerrar la página. */ }
        }
    }
    async function call(url,options={}) {
        const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000),...options});
        const data = await response.json();
        if(!response.ok) throw Object.assign(new Error('No se pudo completar la operación.'),{publicMessage:typeof data.error==='string'?data.error:undefined});
        return data;
    }
    async function refresh() {
        if(!current) return;
        const data = await call(`/api/solicitudes/${current.id}`,{headers:{Authorization:`Bearer ${current.accessToken}`}});
        show(data);
    }
    window.BookingFlow = {
        get maxNights() { return maxNights; },
        showQuote(quote,dates) {
            if(JSON.stringify(dates)!==JSON.stringify(selectedDates)){challenge=null;proof=null;if(verificationStatus)verificationStatus.textContent='';}
            selectedDates=dates;
            document.getElementById('reserva-total').textContent = `Total simbólico: ${amount(quote.amountCents)} por ${quote.nights} ${quote.nights===1?'noche':'noches'}. El cobro se simula por el importe completo.`;
        },
        async reserve(requested) {
            if(verificationRequired&&!proof)throw Object.assign(new Error('Correo sin verificar'),{publicMessage:'Verificá tu correo con el código recibido antes de guardar la solicitud.'});
            const data = await call('/api/solicitudes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
                checkIn:requested.checkIn,checkOut:requested.checkOut,guest:requested.guest,method:method.value,expectedAmountCents:requested.quote.amountCents,verification:proof
            })});
            proof=null;challenge=null;
            remember(data); show({...data,method:method.value});
            result.dataset.state='success';
            result.textContent='Solicitud de prueba guardada. Completá la simulación o revisá la transferencia desde el panel.';
            return data;
        }
    };
    emailField?.addEventListener('input',()=>{proof=null;challenge=null;if(verificationStatus)verificationStatus.textContent='';});
    verificationPanel?.addEventListener('click',async event=>{
        const button=event.target.closest('#pedir-codigo,#validar-codigo');
        if(!button||codeBusy||!selectedDates)return;
        if(!emailField.reportValidity())return;
        codeBusy=true;
        for(const item of verificationPanel.querySelectorAll('button'))item.disabled=true;
        try {
            if(button.id==='pedir-codigo') {
                proof=null;
                const requested={...selectedDates,email:emailField.value.trim()};
                const response=await call('/api/correo/codigo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(requested)});
                if(requested.email!==emailField.value.trim()||requested.checkIn!==selectedDates?.checkIn||requested.checkOut!==selectedDates?.checkOut)return;
                challenge=response;
                verificationStatus.textContent='Código solicitado. Revisá Recibidos y Spam; puede tardar unos segundos. Vence en 10 minutos. Las fechas todavía no están apartadas.';
            } else {
                if(!challenge)throw Object.assign(new Error('Código sin solicitar'),{publicMessage:'Primero pedí un código para estas fechas y correo.'});
                const pending=challenge;
                const response=await call('/api/correo/verificar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:pending.id,code:document.getElementById('codigo-correo').value.trim()})});
                if(challenge!==pending)return;
                proof=response;
                verificationStatus.textContent='Correo verificado. Ya podés guardar la solicitud.';
            }
        } catch(error){verificationStatus.textContent=error.publicMessage||'No pudimos verificar el correo. Volvé a intentar sin considerar confirmada la solicitud.';}
        finally{codeBusy=false;for(const item of verificationPanel.querySelectorAll('button'))item.disabled=false;}
    });
    actions.addEventListener('click',async event=>{
        const button=event.target.closest('[data-payment-status], #actualizar-pago');
        if(!button || !current || busy) return;
        busy=true;
        for(const item of actions.querySelectorAll('button')) item.disabled=true;
        try {
            if(button.dataset.paymentStatus) {
                const data=await call(`/api/solicitudes/${current.id}/simular-pago`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${current.accessToken}`},body:JSON.stringify({status:button.dataset.paymentStatus})});
                show(data);
                window.dispatchEvent(new Event('booking-updated'));
            } else await refresh();
        } catch(error) {
            result.dataset.state='error';result.textContent=error.publicMessage || 'No pudimos verificar el pago. No lo consideres confirmado; actualizá su estado.';
        } finally {
            busy=false;for(const item of actions.querySelectorAll('button'))item.disabled=false;
        }
    });
    call('/api/configuracion').then(config=>{
        verificationRequired=config.verificationRequired!==false;
        if(verificationPanel)verificationPanel.hidden=!verificationRequired;
        if(Number.isInteger(config.maxNights) && config.maxNights > 0) {
            maxNights = config.maxNights;
            document.getElementById('reserva-total').textContent=`Desde la página podés reservar hasta ${maxNights} noches. Para estadías más largas, contactanos.`;
            window.dispatchEvent(new Event('booking-limits-updated'));
        }
        method.querySelector('[value="online"]').disabled=!config.onlineEnabled;
        method.querySelector('[value="transfer"]').disabled=!config.transferEnabled;
        if(!config.onlineEnabled && config.transferEnabled) method.value='transfer';
    }).catch(()=>{document.getElementById('reserva-total').textContent='No se pudo cargar la configuración. Recargá antes de continuar.';});
    try {
        const saved=JSON.parse(sessionStorage.getItem(key) || 'null');
        if(saved && /^[a-f0-9-]{36}$/.test(saved.id) && /^[a-f0-9]{64}$/.test(saved.accessToken)) {
            current=saved;refresh().catch(()=>remember(null));
        }
    } catch {remember(null);}
})();
