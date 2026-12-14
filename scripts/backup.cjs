const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const pool = require('../database/maintenance');
const {backupKey,encryptBackup}=require('../backup-crypto');
function postgresTool(name) {
    if (process.platform !== 'win32') return name;
    const base = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL');
    const versions = fs.existsSync(base) ? fs.readdirSync(base).sort((a,b) => Number(b)-Number(a)) : [];
    for (const version of versions) {
        const candidate = path.join(base, version, 'bin', `${name}.exe`);
        if (fs.existsSync(candidate)) return candidate;
    }
    return name;
}
async function backup() {
    const directory = path.join(__dirname, '..', 'output', 'backups');
    fs.mkdirSync(directory, { recursive: true });
    const file = path.join(directory, `el-durazno-${new Date().toISOString().replace(/[:.]/g,'-')}.dump`);
    const { host, port, user, password, database } = pool.options;
    const env = { ...process.env, PGHOST: host, PGPORT: String(port), PGUSER: user, PGPASSWORD: password, PGDATABASE: database };
    const result = spawnSync(postgresTool('pg_dump'), ['--format=custom', '--no-owner', '--no-privileges', '--file', file], { env, windowsHide: true, encoding: 'utf8', timeout:120000 });
    if (result.error || result.status !== 0) throw new Error('No se pudo crear la copia. Comprobá PostgreSQL y la conexión de mantenimiento.');
    const verify = spawnSync(postgresTool('pg_restore'), ['--list', file], { env, windowsHide: true, encoding: 'utf8' });
    if (verify.status !== 0 || !verify.stdout.includes('reservations')) throw new Error('La copia no pasó la verificación del catálogo.');
    const encrypted=file+'.enc';
    try{
        const key=await backupKey(path.join(__dirname,'../.env.backup-key'));
        await encryptBackup(file,encrypted,key);
        const metadata={createdAt:new Date().toISOString(),file:path.basename(encrypted),encrypted:true,catalogVerified:true,restoreVerifiedAt:null};
        const status=path.join(directory,'status.json');
        fs.writeFileSync(status+'.tmp',JSON.stringify(metadata),{mode:0o600});fs.renameSync(status+'.tmp',status);
        console.log('Copia local cifrada creada y catálogo verificado.');
        return encrypted;
    }finally{fs.rmSync(file,{force:true});}
}
if (require.main === module) backup().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
module.exports = { backup, postgresTool };
