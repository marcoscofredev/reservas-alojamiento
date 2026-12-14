const { once } = require('node:events');
const { verifyDatabase } = require('./database/verify');

async function startServer({ pool = require('./database'), port = Number(process.env.PORT || 3000), installSignals = true } = {}) {
    let server, app;
    const operations=require('./operations').createOperations();
    const backups=require('./backup-scheduler').createBackupScheduler({record:operations.record});
    try {
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('El puerto configurado no es válido.');
        const state = await verifyDatabase(pool);
        if (state.elevated) throw new Error('La web no debe usar una cuenta administradora. Ejecutá npm.cmd run db:restrict.');
        if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 64) throw new Error('Falta configurar el acceso privado. Ejecutá npm.cmd run admin:create.');
        app = require('./server').createApp({
            store: require('./reservation-store').createPostgresStore(pool),
            admin: { pool, secret: process.env.SESSION_SECRET },
            commerce: require('./commerce').createCommerce(pool,process.env.SESSION_SECRET),operations,backupStatus:backups.status
        });
        server = app.listen(port, '127.0.0.1');
        await once(server, 'listening');
        server.requestTimeout = 15000;
        server.headersTimeout = 10000;
        server.keepAliveTimeout = 5000;
        console.log(`El Durazno está listo en http://127.0.0.1:${server.address().port} (pagos simulados, sin cobros reales).`);
        const workflow=app.locals.emailWorkflow;
        let drainFailed=false;
        const mailTimer=setInterval(()=>workflow.drain().then(()=>{if(drainFailed){operations.record('mail_queue_ready');drainFailed=false;}}).catch(()=>{if(!drainFailed)operations.record('mail_queue_failed');drainFailed=true;}),2000);
        mailTimer.unref();
        let mailCheck;
        function checkMail(){
            if(mailCheck)return mailCheck;
            mailCheck=workflow.checkMail().then(state=>operations.record(state.state==='ready'||state.state==='disabled'?'mail_check_ready':'mail_check_failed')).catch(()=>operations.record('mail_check_failed')).finally(()=>{mailCheck=undefined;});
            return mailCheck;
        }
        const healthTimer=setInterval(checkMail,15*60*1000);healthTimer.unref();void checkMail();
        backups.start();
        let closing;
        function close() {
            if (closing) return closing;
            closing = (async () => {
                clearInterval(mailTimer);
                clearInterval(healthTimer);
                const deadline = setTimeout(() => server.closeAllConnections(), 10000);
                deadline.unref();
                await new Promise(resolve => server.close(resolve));
                clearTimeout(deadline);
                await app.locals.adminSessions?.close();
                await workflow.idle();
                await mailCheck;
                await backups.close();
                await operations.idle();
                await pool.end();
            })();
            return closing;
        }
        if (installSignals) {
            for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => close().catch(() => { process.exitCode = 1; }));
        }
        return { app, server, close };
    } catch (error) {
        operations.record('server_error',{code:error.code});
        if (server?.listening) await new Promise(resolve=>server.close(resolve));
        await app?.locals.adminSessions?.close();
        await backups.close();
        await operations.idle();
        await pool.end();
        throw error;
    }
}
module.exports = { startServer };
