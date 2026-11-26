const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const pool = require('../database');
const { verifyDatabase } = require('../database/verify');
async function diagnose() {
    const state = await verifyDatabase(pool);
    console.log('PostgreSQL y estructura: OK.');
    console.log(state.elevated ? 'Permisos: REVISAR; la conexión conserva privilegios administrativos.' : 'Permisos de la aplicación: limitados.');
    const tracked = spawnSync('git',['ls-files','--','.env','.env.maintenance'],{encoding:'utf8',windowsHide:true});
    if (tracked.status !== 0) throw new Error('No se pudo comprobar el seguimiento de secretos en Git.');
    if (tracked.stdout.trim()) throw new Error('Hay configuración privada bajo seguimiento de Git.');
    console.log('Archivos de configuración privados: fuera de Git.');
    console.log(fs.existsSync(path.join(__dirname,'../.env.maintenance')) ? 'Conexión de mantenimiento: separada.' : 'Conexión de mantenimiento: todavía no separada.');
    try {
        const response = await fetch('http://127.0.0.1:3000/api/estado',{signal:AbortSignal.timeout(3000)});
        const data = await response.json();
        console.log(response.ok && data.ready ? 'Servidor local: responde y está listo.' : 'Servidor local: responde, pero requiere revisión o reinicio.');
    } catch { console.log('Servidor local: no está iniciado en el puerto 3000.'); }
    console.log('Pagos: simulados. Este entorno no realiza cobros ni recibe tarjetas.');
    if (state.elevated) process.exitCode = 1;
}
diagnose().catch(error=>{ console.error('Diagnóstico incompleto:',error.code || error.message);process.exitCode=1; }).finally(()=>pool.end());
