// Solo herramientas locales: la aplicación web nunca importa este módulo.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { Pool } = require('pg');
const file = path.join(__dirname, '..', '.env.maintenance');
const local = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
if (!fs.existsSync(file) && fs.existsSync(path.join(__dirname, '..', '.env'))) {
    Object.assign(local, parseEnv(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8')));
}
const pool = new Pool({ host: local.PGHOST || process.env.PGHOST || '127.0.0.1',
    port: Number(local.PGPORT || process.env.PGPORT || 5432), database: local.PGDATABASE || process.env.PGDATABASE,
    user: local.PGUSER || process.env.PGUSER, password: local.PGPASSWORD || process.env.PGPASSWORD,
    connectionTimeoutMillis: 5000 });
pool.on('error', () => console.error('Se interrumpió la conexión de mantenimiento.'));
module.exports = pool;
