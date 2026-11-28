const {createHash}=require('node:crypto');
const accountHash=username=>createHash('sha256').update(username).digest('hex');
function createLoginGuard(pool) {
    return {
        async blocked(username) {
            const row=(await pool.query('SELECT blocked_until>clock_timestamp() AS blocked FROM admin_login_failures WHERE account_hash=$1',[accountHash(username)])).rows[0];
            return row?.blocked===true;
        },
        async failed(username) {
            await pool.query(`INSERT INTO admin_login_failures(account_hash,failures) VALUES($1,1)
                ON CONFLICT(account_hash) DO UPDATE SET
                failures=CASE WHEN admin_login_failures.first_failure<clock_timestamp()-interval '15 minutes' THEN 1 ELSE admin_login_failures.failures+1 END,
                first_failure=CASE WHEN admin_login_failures.first_failure<clock_timestamp()-interval '15 minutes' THEN clock_timestamp() ELSE admin_login_failures.first_failure END,
                blocked_until=CASE WHEN admin_login_failures.first_failure>=clock_timestamp()-interval '15 minutes' AND admin_login_failures.failures>=4
                    THEN clock_timestamp()+interval '15 minutes' ELSE NULL END`,[accountHash(username)]);
        },
        succeeded:username=>pool.query('DELETE FROM admin_login_failures WHERE account_hash=$1',[accountHash(username)])
    };
}
module.exports={createLoginGuard};
