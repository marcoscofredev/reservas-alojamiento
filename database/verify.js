async function verifyDatabase(pool) {
    const role = (await pool.query('SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user')).rows[0];
    await pool.query('SELECT id,check_in,check_out,status,source,amount_cents,expires_at,access_token_hash FROM reservations LIMIT 0');
    await pool.query('SELECT id,username,password_hash,active FROM admin_users LIMIT 0');
    await pool.query('SELECT sid,sess,expire FROM admin_sessions LIMIT 0');
    await pool.query('SELECT id,admin_id,reservation_id,action FROM admin_events LIMIT 0');
    await pool.query('SELECT id,status,amount_cents,needs_review FROM payments LIMIT 0');
    const settings = await pool.query('SELECT weekday_cents,weekend_cents FROM booking_settings WHERE id=1');
    if (settings.rowCount !== 1) throw Object.assign(new Error('Falta la configuración de tarifas.'), { code: 'MISSING_SETTINGS' });
    return { ready: true, elevated: Boolean(role.rolsuper || role.rolcreatedb || role.rolcreaterole) };
}
module.exports = { verifyDatabase };
