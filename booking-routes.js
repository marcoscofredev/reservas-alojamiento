const { createHmac, timingSafeEqual } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const Availability = require('./availability');
const { validateGuest } = require('./guest');
const { uuidPattern } = require('./booking-store');

function signatureFor(id, requestId, timestamp, secret) {
    return createHmac('sha256', secret).update(`id:${id};request-id:${requestId};ts:${timestamp};`).digest('hex');
}
function validNotification(req, secret, clock = Date.now()) {
    const id = req.query['data.id'];
    const requestId = req.get('x-request-id');
    const parts = Object.fromEntries((req.get('x-signature') || '').split(',').map(part => part.trim().split('=')));
    if (!secret || typeof id !== 'string' || !uuidPattern.test(id) || !requestId || requestId.length > 128 ||
        !/^\d{10}$/.test(parts.ts || '') || !/^[a-f0-9]{64}$/.test(parts.v1 || '') ||
        Math.abs(clock / 1000 - Number(parts.ts)) > 300) return false;
    return timingSafeEqual(Buffer.from(parts.v1, 'hex'), Buffer.from(signatureFor(id, requestId, parts.ts, secret), 'hex'));
}
function mountBookingRoutes(app, bookings, { secret, workflow, now = () => new Date() } = {}) {
    const token = req => (req.get('authorization') || '').replace(/^Bearer /, '');
    const fail = (res, message, status = 400) => res.status(status).json({ error: message });
    app.get('/api/configuracion', async (req, res) => {
        const config = await bookings.settings();
        res.json({ simulated: true, currency: 'ARS', weekdayCents: config.weekday_cents,
            weekendCents: config.weekend_cents, holdMinutes: config.hold_minutes,
            onlineEnabled: config.online_enabled, transferEnabled: config.transfer_enabled, maxNights:config.public_max_nights,
            verificationRequired:Boolean(workflow),emailEnabled:workflow?.enabled || false });
    });
    if(workflow){
        app.post('/api/correo/codigo',async(req,res)=>{
            const {email,checkIn,checkOut}=req.body || {};
            if(!req.is('application/json')||typeof email!=='string'||typeof checkIn!=='string'||typeof checkOut!=='string')return fail(res,'Completá correo y fechas.');
            const contact=validateGuest({name:'Verificación',email});
            if(contact.error)return fail(res,contact.error);
            const error=Availability.validate(checkIn,checkOut,[],Availability.getDateLimits(now()));
            if(error)return fail(res,error);
            await bookings.quote(checkIn,checkOut);
            res.status(202).json(await workflow.request({email:contact.guest.email,checkIn,checkOut,ip:req.ip}));
        });
        app.post('/api/correo/verificar',async(req,res)=>{
            if(!req.is('application/json')||typeof req.body?.id!=='string'||typeof req.body?.code!=='string')return fail(res,'Completá el código recibido.');
            const result=await workflow.verify(req.body.id,req.body.code);
            if(!result)return fail(res,'Código inválido o vencido. Pedí uno nuevo si agotaste los intentos.',409);
            res.json(result);
        });
    }
    app.post('/api/solicitudes', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10,
        standardHeaders: true, legacyHeaders: false, message: { error: 'Demasiados intentos. Esperá unos minutos.' } }), async (req, res) => {
        if (!req.is('application/json')) return fail(res, 'Enviá la solicitud en formato JSON.', 415);
        const { checkIn, checkOut, method, expectedAmountCents } = req.body || {};
        if (typeof checkIn !== 'string' || typeof checkOut !== 'string') return fail(res, 'Completá las fechas.');
        const error = Availability.validate(checkIn, checkOut, [], Availability.getDateLimits(now()));
        if (error) return fail(res, error);
        if (!['online', 'transfer'].includes(method)) return fail(res, 'Elegí un medio de pago.');
        if (!Number.isInteger(expectedAmountCents) || expectedAmountCents <= 0) return fail(res, 'Consultá el total antes de continuar.');
        const result = validateGuest(req.body.guest);
        if (result.error) return fail(res, result.error);
        try {
            const created = await bookings.create({ checkIn, checkOut, guest: result.guest, method, expectedAmountCents,verification:req.body.verification });
            res.status(201).json(created);
        } catch (error) {
            if (error.code === '23P01') return fail(res, 'Esas fechas ya están ocupadas. Elegí otro período.', 409);
            if (error.status === 409) return fail(res, error.message, 409);
            throw error;
        }
    });
    app.get('/api/solicitudes/:id', async (req, res) => {
        const reservation = await bookings.lookup(req.params.id, token(req));
        if (!reservation) return fail(res, 'No se encontró la solicitud.', 404);
        res.json({ ...reservation, simulated: true });
    });
    app.post('/api/solicitudes/:id/simular-pago', async (req, res) => {
        if (!req.is('application/json') || !['approved', 'pending', 'rejected'].includes(req.body?.status)) return fail(res, 'Resultado de prueba inválido.');
        const id = await bookings.simulate(req.params.id, token(req), req.body.status);
        if (!id) return fail(res, 'No se encontró un pago de prueba para esta solicitud.', 404);
        await bookings.reconcile(id);
        res.json({ ...await bookings.lookup(req.params.id, token(req)), simulated: true });
    });
    // Receptor de pruebas: el proveedor simulado se consulta dentro del servidor.
    // No se acepta un importe ni un estado enviado en el cuerpo del aviso.
    app.post('/api/pagos/notificacion', async (req, res) => {
        if (!validNotification(req, secret)) return fail(res, 'Notificación no verificable.', 401);
        const result = await bookings.reconcile(req.query['data.id']);
        if (!result) return fail(res, 'Pago desconocido.', 404);
        res.json(result);
    });
}
module.exports = { mountBookingRoutes, signatureFor, validNotification };
