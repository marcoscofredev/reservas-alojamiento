const fs = require("node:fs");
const path = require("node:path");
const pool = require("./maintenance");

async function migrate() {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout = '5s'");
        await client.query('SELECT pg_advisory_xact_lock(19770311, 1)');
        await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)');
        if (!(await client.query("SELECT to_regclass('reservations') AS relation")).rows[0].relation) {
            await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
        }
        const directory = path.join(__dirname, "migrations");
        for (const file of fs.readdirSync(directory).filter(file => file.endsWith(".sql")).sort()) {
            if ((await client.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [file])).rowCount) continue;
            await client.query(fs.readFileSync(path.join(directory, file), "utf8"));
            await client.query('INSERT INTO schema_migrations(filename) VALUES ($1)', [file]);
        }
        await client.query("COMMIT");
        console.log("Base actualizada. Las reservas existentes se conservaron.");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

migrate().catch(error => {
    console.error("No se pudo actualizar la tabla:", error.code || error.name);
    process.exitCode = 1;
}).finally(() => pool.end());
