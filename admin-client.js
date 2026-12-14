const loginPanel = document.getElementById("login-panel");
const privatePanel = document.getElementById("private-panel");
const loginForm = document.getElementById("login-form");
const passwordField = document.getElementById("admin-password");
const usernameField = document.getElementById("admin-username");
const message = document.getElementById("admin-message");
const list = document.getElementById("admin-reservations");
const filter = document.getElementById("reservation-filter");
const previous = document.getElementById("previous-reservations");
const next = document.getElementById("next-reservations");
const logoutButton = document.getElementById("logout-button");
let csrfToken = "";
let offset = 0;
let loadId = 0;
let cancelling = false;
const pageSize = 25;
const dateFormatter = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatDate = value => dateFormatter.format(new Date(`${value}T00:00:00Z`));

function showMessage(text, error = false) {
    message.textContent = text;
    message.dataset.state = error ? "error" : "success";
}
function showLogin() {
    csrfToken = "";
    loadId++;
    list.replaceChildren();
    document.getElementById('manual-form')?.reset();
    for(const id of ['manual-name','manual-email'])document.getElementById(id).required=true;
    document.getElementById('occupancy-days')?.replaceChildren();
    document.getElementById("admin-user").textContent = "";
    privatePanel.hidden = true;
    document.getElementById('email-summary').textContent='';
    document.getElementById('system-status').textContent='';
    document.getElementById('system-events').replaceChildren();
    loginPanel.hidden = false;
}
function showPrivate(data) {
    csrfToken = data.csrfToken;
    document.getElementById("admin-user").textContent = `Sesión de ${data.username}`;
    loginPanel.hidden = true;
    privatePanel.hidden = false;
    loadManagement().catch(error => showMessage(error.message, true));
    loadEmailStatus();
    loadSystemStatus();
}
async function loadSystemStatus(){
    const target=document.getElementById('system-status');
    try{
        const data=await request('/api/admin/diagnostico');
        const problems=data.operations?.alerts||[];
        target.textContent=`Segundo factor ${data.mfaEnabled?'activo':'pendiente de vincular'}. ${data.backup?.message||'Respaldo: sin estado disponible.'} ${data.operations?.writeFailed?'Atención: no se puede escribir el registro privado.':`Registro privado: ${problems.length} avisos recientes para revisar.`}`;
        const history=document.getElementById('system-events');history.replaceChildren();
        const labels={server_error:'Fallo del servidor',http_failure:'Respuesta de error del servidor',http_rejected:'Solicitud rechazada',login_failed:'Acceso rechazado',login_succeeded:'Acceso aceptado',mail_check_failed:'Revisar conexión del correo',mail_check_ready:'Conexión de correo comprobada',mail_queue_failed:'No se pudo procesar la cola de correo',mail_queue_ready:'Cola de correos recuperada',backup_failed:'Falló el respaldo',backup_ready:'Respaldo comprobado'};
        const visible=[...problems,...(data.operations?.recent||[]).slice(-10).reverse()];
        const seen=new Set();
        for(const event of visible){
            const key=event.at+event.event;if(seen.has(key))continue;seen.add(key);
            const item=document.createElement('li');
            item.textContent=`${new Date(event.at).toLocaleString('es-AR')} — ${labels[event.event]||'Evento del sistema'}${event.requestId?' · Referencia '+event.requestId:''}`;
            history.append(item);
        }
    }catch{target.textContent='No se pudo comprobar el estado del sistema.';}
}
async function loadEmailStatus() {
    try {
        const data=await request('/api/admin/correos');
        const names={queued:'en cola',sending:'enviando',sent:'aceptados por Google',failed:'fallidos',uncertain:'para revisar, sin reenvío automático',expired:'vencidos'};
        const states={ready:'conexión autorizada',not_checked:'conexión todavía no comprobada',reauthorize:'requiere renovar autorización de Google',unavailable:'conexión no disponible',disabled:'envío pausado'};
        document.getElementById('email-summary').textContent=`Correos ${data.enabled?'habilitados':'pausados'}: ${states[data.health?.state]||'estado desconocido'}. ${data.summary.map(item=>`${item.count} ${names[item.status]}`).join('; ')}`;
    } catch {document.getElementById('email-summary').textContent='No se pudo consultar el estado de los correos.';}
}
async function request(url, options = {}) {
    const response = await fetch(url, { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(10000), ...options });
    const data = await response.json();
    if (!response.ok) {
        if (response.status === 401) showLogin();
        throw new Error(typeof data.error === "string" ? data.error : "No se pudo completar la operación.");
    }
    return data;
}
function detail(dl, label, value) {
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value || "Sin datos";
    dl.append(dt, dd);
}
function reservationCard(reservation) {
    const card = document.createElement("article");
    card.className = "reservation-card";
    const heading = document.createElement("h3");
    heading.textContent = `${formatDate(reservation.checkIn)} → ${formatDate(reservation.checkOut)}`;
    const dl = document.createElement("dl");
    detail(dl, "Estado", { demo: "Reserva de prueba", confirmed: "Confirmada", cancelled: "Cancelada", blocked:'Bloqueo del dueño',
        pending_payment:'Pago pendiente',pending_transfer:'Transferencia pendiente',expired:'Vencida' }[reservation.status] || "Estado desconocido");
    detail(dl, "Huésped", reservation.guestName);
    detail(dl, "Correo", reservation.guestEmail);
    detail(dl, "Teléfono", reservation.guestPhone);
    if (reservation.amountCents) detail(dl,'Total simbólico',new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(reservation.amountCents/100));
    if (reservation.paymentStatus) detail(dl,'Pago simulado',reservation.paymentStatus);
    if (reservation.expiresAt && reservation.status.startsWith('pending')) detail(dl,'Vence (hora Argentina)',new Date(reservation.expiresAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}));
    if (reservation.note) detail(dl,'Nota interna',reservation.note);
    if (reservation.needsReview) detail(dl,'Revisión necesaria','Revisar el pago y el estado de la reserva. Cancelar no devuelve el dinero automáticamente.');
    card.append(heading, dl);
    if (!['cancelled','expired'].includes(reservation.status)) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cancel-reservation";
        button.textContent = "Cancelar y liberar fechas";
        button.addEventListener("click", async () => {
            if (cancelling || !window.confirm(`¿Cancelar la reserva del ${formatDate(reservation.checkIn)} al ${formatDate(reservation.checkOut)}? Se liberarán sus noches.`)) return;
            cancelling = true;
            button.disabled = true;
            try {
                await request(`/api/admin/reservas/${reservation.id}/gestionar`, {
                    method: "POST", headers: { "X-CSRF-Token": csrfToken, 'Content-Type':'application/json' },body:JSON.stringify({action:'cancel'})
                });
                showMessage("Reserva cancelada. Las noches ya están disponibles en el calendario público.");
                await loadReservations();
                await loadManagement();
            } catch (error) {
                showMessage(error.message, true);
            } finally {
                cancelling = false;
                button.disabled = false;
            }
        });
        card.append(button);
    }
    if (reservation.status === 'pending_transfer') {
        const confirm=document.createElement('button');confirm.type='button';confirm.textContent='Confirmar transferencia de prueba';
        confirm.addEventListener('click',async()=>{
            if(cancelling || !window.confirm('¿Confirmar esta transferencia ficticia? En un cobro real primero hay que comprobar el dinero en la cuenta.'))return;
            cancelling=true;confirm.disabled=true;
            try {
                await request(`/api/admin/reservas/${reservation.id}/gestionar`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({action:'confirm'})});
                showMessage('Transferencia de prueba confirmada.');await loadReservations();await loadManagement();
            } catch(error){showMessage(error.message,true);} finally{cancelling=false;confirm.disabled=false;}
        });card.append(confirm);
    }
    return card;
}
async function loadReservations() {
    const id = ++loadId;
    list.setAttribute("aria-busy", "true");
    previous.disabled = true;
    next.disabled = true;
    list.replaceChildren();
    try {
        const query = new URLSearchParams({ status: filter.value, limit: String(pageSize), offset: String(offset) });
        const data = await request(`/api/admin/reservas?${query}`);
        if (id !== loadId || privatePanel.hidden) return;
        if (!Array.isArray(data.reservations) || !Number.isInteger(data.total)) throw new Error("Respuesta de reservas inválida.");
        if (!data.reservations.length && offset > 0) {
            offset = Math.max(0, offset - pageSize);
            return await loadReservations();
        }
        if (!data.reservations.length) {
            const empty = document.createElement("p");
            empty.textContent = "No hay reservas para este filtro.";
            list.append(empty);
        } else {
            for (const reservation of data.reservations) list.append(reservationCard(reservation));
        }
        document.getElementById("reservation-count").textContent = `${data.total} ${data.total === 1 ? "reserva" : "reservas"}`;
        document.getElementById("reservation-page").textContent = data.total ? `Página ${Math.floor(offset / pageSize) + 1}` : "";
        previous.disabled = offset === 0;
        next.disabled = offset + pageSize >= data.total;
    } finally {
        if (id === loadId) list.setAttribute("aria-busy", "false");
    }
}
loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("login-button");
    if (button.disabled) return;
    button.disabled = true;
    showMessage("Comprobando acceso...");
    try {
        const data = await request("/api/admin/login", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: usernameField.value.trim().toLowerCase(), password: passwordField.value,secondFactor:document.getElementById('admin-second-factor').value.trim() })
        });
        passwordField.value = "";
        document.getElementById('admin-second-factor').value='';
        offset = 0;
        showPrivate(data);
        showMessage("");
        await loadReservations();
    } catch (error) {
        passwordField.value = "";
        document.getElementById('admin-second-factor').value='';
        showMessage(error.message, true);
    } finally {
        button.disabled = false;
    }
});
logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    try {
        await request("/api/admin/logout", { method: "POST", headers: { "X-CSRF-Token": csrfToken } });
        showLogin();
        showMessage("Sesión cerrada.");
    } catch (error) {
        showLogin();
        showMessage("Se ocultaron los datos, pero no pudimos verificar el cierre de sesión. Cerrá el navegador si estás en una computadora compartida.", true);
    } finally {
        logoutButton.disabled = false;
    }
});
filter.addEventListener("change", () => { offset = 0; loadReservations().catch(error => showMessage(error.message, true)); });
document.getElementById("refresh-reservations").addEventListener("click", () => Promise.all([loadReservations(),loadManagement(),loadEmailStatus(),loadSystemStatus()]).catch(error => showMessage(error.message, true)));
previous.addEventListener("click", () => { offset = Math.max(0, offset - pageSize); loadReservations().catch(error => showMessage(error.message, true)); });
next.addEventListener("click", () => { offset += pageSize; loadReservations().catch(error => showMessage(error.message, true)); });

// Al volver desde otra página, no conservamos huéspedes visibles sin revalidar la sesión.
async function restoreSession() {
    showLogin();
    try {
        const data = await request("/api/admin/session");
        showPrivate(data);
        showMessage("");
        await loadReservations();
    } catch (error) {
        showMessage(error.message === "Ingresá al panel para continuar." ? "" : error.message, error.message !== "Ingresá al panel para continuar.");
    }
}
window.addEventListener("pageshow", restoreSession);
window.addEventListener("pagehide", showLogin);

let occupancy=[];
function renderOccupancy() {
    const value=document.getElementById('occupancy-month').value;
    if(!/^\d{4}-\d{2}$/.test(value))return;
    const first=new Date(`${value}-01T00:00:00Z`),offset=(first.getUTCDay()+6)%7;
    const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    const body=document.getElementById('occupancy-days');body.replaceChildren();
    for(let index=0;index<Math.ceil((count+offset)/7);index++){
        const row=document.createElement('tr');
        for(let column=0;column<7;column++){
            const td=document.createElement('td'),day=index*7+column-offset+1;
            if(day>0&&day<=count){
                const date=`${value}-${String(day).padStart(2,'0')}`;
                const reservation=occupancy.find(item=>date>=item.checkIn&&date<item.checkOut);
                const span=document.createElement('span');span.className='calendar-day'+(reservation?' is-occupied':'');
                span.textContent=day;span.title=reservation?({blocked:'Bloqueado',confirmed:'Confirmado',pending_payment:'Pago pendiente',pending_transfer:'Transferencia pendiente',demo:'Prueba'}[reservation.status]):'Disponible';
                td.append(span);
            }row.append(td);
        }body.append(row);
    }
}
async function loadManagement() {
    const session=csrfToken;
    const [config,dates]=await Promise.all([request('/api/admin/configuracion'),request('/api/admin/ocupacion')]);
    if(csrfToken!==session||privatePanel.hidden)return;
    document.getElementById('weekday-price').value=config.weekday_cents/100;
    document.getElementById('weekend-price').value=config.weekend_cents/100;
    document.getElementById('hold-minutes').value=config.hold_minutes;
    document.getElementById('online-enabled').checked=config.online_enabled;
    document.getElementById('transfer-enabled').checked=config.transfer_enabled;
    occupancy=dates;
    const month=document.getElementById('occupancy-month');
    if(!month.value){const today=new Date();month.value=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`;}
    renderOccupancy();
}
document.getElementById('occupancy-month').addEventListener('change',renderOccupancy);
document.getElementById('manual-block').addEventListener('change',event=>{
    for(const id of ['manual-name','manual-email'])document.getElementById(id).required=!event.target.checked;
});
async function submitManagement(form,url,payload) {
    const button=form.querySelector('button[type="submit"]');
    if(button.disabled)return;
    button.disabled=true;
    try {
        await request(url,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(payload)});
        showMessage('Cambios guardados en el entorno local.');
        if(form.id==='manual-form'){
            form.reset();
            for(const id of ['manual-name','manual-email'])document.getElementById(id).required=true;
        }
        await Promise.all([loadReservations(),loadManagement()]);
    } catch(error){showMessage(error.message,true);} finally{button.disabled=false;}
}
document.getElementById('settings-form').addEventListener('submit',event=>{
    event.preventDefault();
    submitManagement(event.currentTarget,'/api/admin/configuracion',{
        weekday_cents:Math.round(Number(document.getElementById('weekday-price').value)*100),
        weekend_cents:Math.round(Number(document.getElementById('weekend-price').value)*100),
        hold_minutes:Number(document.getElementById('hold-minutes').value),online_enabled:document.getElementById('online-enabled').checked,
        transfer_enabled:document.getElementById('transfer-enabled').checked
    });
});
document.getElementById('manual-form').addEventListener('submit',event=>{
    event.preventDefault();
    submitManagement(event.currentTarget,'/api/admin/reservas/manual',{
        checkIn:document.getElementById('manual-in').value,checkOut:document.getElementById('manual-out').value,
        block:document.getElementById('manual-block').checked,note:document.getElementById('manual-note').value,
        guest:{name:document.getElementById('manual-name').value,email:document.getElementById('manual-email').value,phone:document.getElementById('manual-phone').value}
    });
});
