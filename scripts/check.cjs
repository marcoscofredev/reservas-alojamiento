const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname,'..');
const lint = spawnSync(process.execPath,[path.join(root,'node_modules/eslint/bin/eslint.js'),'.'],{cwd:root,stdio:'inherit',windowsHide:true});
if(lint.status!==0)process.exit(lint.status || 1);
function files(directory) {
    return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
        if (entry.isDirectory()) return ['node_modules','.git','imagenes','output','tmp'].includes(entry.name) ? [] : files(path.join(directory,entry.name));
        return /\.(?:js|cjs)$/.test(entry.name) ? [path.join(directory,entry.name)] : [];
    });
}
for (const file of files(root)) {
    const result = spawnSync(process.execPath,['--check',file],{stdio:'inherit',windowsHide:true});
    if(result.status!==0) process.exit(result.status || 1);
}
const tests = fs.readdirSync(path.join(root,'tests')).filter(file=>file.endsWith('.test.cjs')).sort().map(file=>path.join(root,'tests',file));
const result = spawnSync(process.execPath,['--test',...tests],{stdio:'inherit',windowsHide:true,env:{...process.env,PG_INTEGRATION:'1'}});
process.exitCode = result.status || (result.error ? 1 : 0);
