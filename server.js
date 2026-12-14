const express = require("express");
const Availability = require("./availability");
const { createPostgresStore } = require("./reservation-store");
const { validateGuest } = require("./guest");
const { configureSecurity } = require("./security");
const { mountAdmin } = require("./admin-routes");
const { createCommerce } = require("./commerce");
const { mountBookingRoutes } = require("./booking-routes");

function createApp({ store, admin, commerce, security, operations, backupStatus, now = () => new Date() } = {}) {
    if (!store) {
        const pool = require("./database");
        store = createPostgresStore(pool);
        commerce ??= createCommerce(pool,process.env.SESSION_SECRET);
        if (admin === undefined) admin = { pool, secret: process.env.SESSION_SECRET };
    }
    const app = express();
    app.locals.operations=operations;
    app.locals.backupStatus=backupStatus;
    if(operations)app.use(require('./operations').requestDiagnostics(operations));
    configureSecurity(app, security);
    app.use(express.json({ limit: "4kb" }));
    require('./design-previews/routes').mountDesignPreviews(app);
    if (commerce && process.env.NODE_ENV === 'production') throw new Error('Los pagos simulados solo se habilitan en el entorno local de pruebas.');
    if (commerce) mountBookingRoutes(app, commerce.bookings, { secret: commerce.secret,workflow:commerce.workflow, now });
    app.locals.emailWorkflow=commerce?.workflow;
    mountAdmin(app, admin, commerce?.bookings, now,commerce?.workflow);

    app.get('/api/estado', async (req, res) => {
        await store.check();
        res.json({ ready: true, simulated: true });
    });

    app.get("/api/reservas", async function (req, res) {
        res.json(await store.list());
    });
    app.get("/api/disponibilidad", async function (req, res) {
        const checkIn = req.query.checkIn;
        const checkOut = req.query.checkOut;

        if (typeof checkIn !== "string" || typeof checkOut !== "string") {
            res.status(400).json({
                error: "Indicá una fecha de entrada y otra de salida."
            });
            return;
        }

        const limits = Availability.getDateLimits(now());
        const error = Availability.validate(checkIn, checkOut, [], limits);

        if (error) {
            res.status(400).json({ error });
            return;
        }

        const available = await store.isAvailable(checkIn, checkOut);

        const quote = commerce ? await commerce.bookings.quote(checkIn, checkOut) : undefined;
        res.json({
            available,
            nights: Availability.nights(checkIn, checkOut),
            demo: true,
            ...(quote ? { quote, simulated: true } : {})
        });
    });

    app.post("/api/reservas", async function (req, res) {
        if (commerce) return res.status(410).json({ error: 'Actualizá la página para usar el nuevo flujo de solicitudes.' });
        if (!req.is("application/json")) {
            res.status(415).json({ error: "Enviá la solicitud en formato JSON." });
            return;
        }
        const { checkIn, checkOut } = req.body || {};
        if (typeof checkIn !== "string" || typeof checkOut !== "string") {
            res.status(400).json({ error: "Indicá una fecha de entrada y otra de salida." });
            return;
        }
        const error = Availability.validate(checkIn, checkOut, [], Availability.getDateLimits(now()));
        if (error) {
            res.status(400).json({ error });
            return;
        }
        let reservation;
        const guestResult = validateGuest(req.body.guest);
        if (guestResult.error) {
            res.status(400).json({ error: guestResult.error });
            return;
        }
        try {
            reservation = await store.create(checkIn, checkOut, guestResult.guest);
        } catch (error) {
            if (error.code === "23P01") {
                res.status(409).json({ error: "Esas fechas ya están ocupadas. Elegí otro período." });
                return;
            }
            throw error;
        }
        res.status(201).json({
            reservation,
            nights: Availability.nights(checkIn, checkOut),
            demo: true
        });
    });
    app.get("/", function (req, res) {
        res.sendFile("index.html", { root: __dirname });
    });
    app.get(
        ["/style.css", "/editorial.css", "/site-ui.js", "/script.js", "/availability.js", "/gallery.js", "/booking-client.js"],
        function (req, res) {
            res.sendFile(req.path.slice(1), { root: __dirname });
        }
    );
    const designAssets=['gsap.min.js','utensils.svg','wifi.svg','bed-double.svg','trees.svg'];
    app.get(designAssets.map(file=>'/assets/design/'+file),(req,res)=>{
        res.sendFile(req.path.slice('/assets/design/'.length),{root:__dirname+'/assets/design'});
    });
    app.use("/imagenes", express.static(__dirname + "/imagenes"));

    app.use((req, res) => {
        res.status(404).json({ error: "No se encontró el recurso solicitado." });
    });

    app.use(function (error, req, res, next) {
        if (res.headersSent) return next(error);
        if (error.type === "entity.parse.failed") {
            res.status(400).json({ error: "El contenido JSON no es válido." });
            return;
        }
        if (error.type === "entity.too.large") {
            res.status(413).json({ error: "La solicitud es demasiado grande." });
            return;
        }
        if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
            res.status(error.status).json({ error: error.publicMessage || 'La solicitud no es válida o el recurso no está disponible.' });
            return;
        }
        operations?.record('server_error',{requestId:req.requestId,code:error.code});
        console.error("No se pudo completar la operación:", /^[A-Z0-9_]{2,32}$/.test(error.code||'')?error.code:'SERVER_ERROR');
        res.set("Cache-Control", "no-store");
        res.status(503).json({ error: "No pudimos acceder a las reservas. Intentá nuevamente más tarde." });
    });
    return app;
}

if (require.main === module) {
    require('./startup').startServer().catch(error => {
        const message = error.code === 'EADDRINUSE' ? 'El puerto ya está en uso. No inicies dos servidores en el mismo puerto.'
            : error.code === 'ECONNREFUSED' ? 'PostgreSQL no responde. Comprobá que el servicio esté iniciado.'
            : error.code === '28P01' ? 'No se pudo autenticar la conexión a PostgreSQL.'
            : error.code === '42P01' || error.code === '42703' ? 'La base necesita actualizarse: ejecutá npm.cmd run db:migrate.'
            : error.message;
        console.error('No se pudo iniciar El Durazno:', message);
        process.exitCode = 1;
    });
}

module.exports = { createApp };
