const path = require("node:path");
const { Pool } = require("pg");
const fs = require('node:fs');

if (fs.existsSync(path.join(__dirname, '.env'))) process.loadEnvFile(path.join(__dirname, '.env'));

const pool = new Pool({
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    query_timeout: 12000
});

pool.on("error", () => {
    console.error("Se interrumpió una conexión con PostgreSQL.");
});

module.exports = pool;
