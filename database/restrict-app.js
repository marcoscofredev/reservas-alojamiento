const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { parseEnv } = require('node:util');
const { Pool } = require('pg');
const admin = require('./maintenance');
const { verifyDatabase } = require('./verify');
const quote = value => '"' + String(value).replaceAll('"','""') + '"';
async function restrict() {
    const file = path.join(__dirname, '..', '.env');
    const original = fs.readFileSync(file, 'utf8');
    const values = parseEnv(original);
    if (values.PGUSER === 'durazno_app') { console.log('La cuenta limitada ya está configurada.'); return; }
    const client = await admin.connect();
    const password = randomBytes(48).toString('hex');
    let probe;
    try {
        await client.query('BEGIN');
        const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname='durazno_app'");
        if (exists.rowCount) throw new Error('La cuenta durazno_app ya existe: revisar su configuración antes de reemplazar credenciales.');
        // Valor generado internamente, no proviene de formularios ni del usuario.
        await client.query(`CREATE ROLE durazno_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${password}'`);
        await client.query(`GRANT CONNECT ON DATABASE ${quote(admin.options.database)} TO durazno_app`);
        await client.query('GRANT USAGE ON SCHEMA public TO durazno_app');
        await client.query('GRANT SELECT, INSERT ON reservations TO durazno_app');
        await client.query('GRANT UPDATE (status, expires_at) ON reservations TO durazno_app');
        await client.query('GRANT SELECT ON admin_users TO durazno_app');
        await client.query('GRANT UPDATE(mfa_last_step,mfa_recovery_hashes) ON admin_users TO durazno_app');
        await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON admin_sessions TO durazno_app');
        await client.query('GRANT SELECT, INSERT ON admin_events TO durazno_app');
        await client.query('GRANT USAGE, SELECT ON SEQUENCE admin_events_id_seq TO durazno_app');
        await client.query('GRANT SELECT, INSERT, UPDATE ON payments TO durazno_app');
        await client.query('GRANT SELECT, UPDATE ON booking_settings TO durazno_app');
        await client.query('GRANT SELECT, INSERT, UPDATE ON email_challenges, email_outbox TO durazno_app');
        await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON admin_login_failures TO durazno_app');
        await client.query('GRANT UPDATE (verified_contact) ON reservations TO durazno_app');
        await client.query('COMMIT');
        probe = new Pool({ ...admin.options, user: 'durazno_app', password });
        const check = await verifyDatabase(probe);
        if (check.elevated) throw new Error('La cuenta limitada conserva permisos elevados.');
        const maintenanceFile = path.join(__dirname, '..', '.env.maintenance');
        if (!fs.existsSync(maintenanceFile)) {
            const fields = ['PGHOST','PGPORT','PGDATABASE','PGUSER','PGPASSWORD'];
            fs.writeFileSync(maintenanceFile, fields.filter(key => values[key] !== undefined).map(key => `${key}=${JSON.stringify(values[key])}`).join('\n')+'\n', { flag: 'wx', mode: 0o600 });
        }
        let updated = original;
        for (const [key, value] of Object.entries({ PGUSER: 'durazno_app', PGPASSWORD: password })) {
            const line = `${key}=${JSON.stringify(value)}`;
            updated = new RegExp(`^${key}=.*$`, 'm').test(updated) ? updated.replace(new RegExp(`^${key}=.*$`, 'm'), line) : updated+'\n'+line+'\n';
        }
        fs.writeFileSync(file, updated, { mode: 0o600 });
        console.log('La web usa una cuenta limitada. Las credenciales de mantenimiento quedaron separadas y no se publican.');
    } catch (error) {
        await client.query('ROLLBACK');
        // El archivo original se conserva si no se completó el cambio.
        throw error;
    } finally { if (probe) await probe.end(); client.release(); }
}
if (require.main === module) restrict().catch(error => { console.error(error.message); process.exitCode=1; }).finally(()=>admin.end());
module.exports = { restrict };
