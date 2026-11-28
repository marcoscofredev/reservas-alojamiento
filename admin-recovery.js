const {hashPassword}=require('./admin-password');
const {createLoginGuard}=require('./admin-login-guard');
async function resetAdminPassword(pool,username,password) {
    if(typeof username!=='string'||!/^[a-z0-9._-]{3,64}$/.test(username))throw new Error('Usuario inválido.');
    const hash=await hashPassword(password),client=await pool.connect();
    try {
        await client.query('BEGIN');
        const row=(await client.query('SELECT id FROM admin_users WHERE username=$1 AND active=TRUE FOR UPDATE',[username])).rows[0];
        if(!row)throw new Error('No se encontró un administrador activo con ese usuario.');
        await client.query('UPDATE admin_users SET password_hash=$2 WHERE id=$1',[row.id,hash]);
        await client.query("DELETE FROM admin_sessions WHERE sess->>'adminId'=$1",[row.id]);
        await client.query("INSERT INTO admin_events(admin_id,reservation_id,action) VALUES($1,NULL,'local_password_reset')",[row.id]);
        await createLoginGuard(client).succeeded(username);
        await client.query('COMMIT');
    } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
module.exports={resetAdminPassword};
