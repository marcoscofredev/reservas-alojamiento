const { once } = require('node:events');
const { verifyDatabase } = require('./database/verify');

async function startServer({ pool = require('./database'), port = Number(process.env.PORT || 3000), installSignals = true } = {}) {
    let server, app;
    try {
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('El puerto configurado no es válido.');
        const state = await verifyDatabase(pool);
        if (state.elevated) throw new Error('La web no debe usar una cuenta administradora. Ejecutá npm.cmd run db:restrict.');
        if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 64) throw new Error('Falta configurar el acceso privado. Ejecutá npm.cmd run admin:create.');
        app = require('./server').createApp({
            store: require('./reservation-store').createPostgresStore(pool),
            admin: { pool, secret: process.env.SESSION_SECRET },
            commerce: require('./commerce').createCommerce(pool,process.env.SESSION_SECRET)
        });
        server = app.listen(port, '127.0.0.1');
        await once(server, 'listening');
        server.requestTimeout = 15000;
        server.headersTimeout = 10000;
        server.keepAliveTimeout = 5000;
        console.log(`El Durazno está listo en http://127.0.0.1:${server.address().port} (pagos simulados, sin cobros reales).`);
        const workflow=app.locals.emailWorkflow;
        const mailTimer=setInterval(()=>workflow.drain().catch(()=>console.error('No se pudo procesar la cola privada de correos.')),2000);
        mailTimer.unref();
        let closing;
        function close() {
            if (closing) return closing;
            closing = (async () => {
                clearInterval(mailTimer);
                const deadline = setTimeout(() => server.closeAllConnections(), 10000);
                deadline.unref();
                await new Promise(resolve => server.close(resolve));
                clearTimeout(deadline);
                await app.locals.adminSessions?.close();
                await workflow.idle();
                await pool.end();
            })();
            return closing;
        }
        if (installSignals) {
            for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => close().catch(() => { process.exitCode = 1; }));
        }
        return { app, server, close };
    } catch (error) {
        if (server?.listening) await new Promise(resolve=>server.close(resolve));
        await app?.locals.adminSessions?.close();
        await pool.end();
        throw error;
    }
}
module.exports = { startServer };
