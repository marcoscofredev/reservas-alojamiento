const { randomBytes, createHash, randomUUID } = require('node:crypto');
const { quoteStay } = require('./pricing');
const { expirePendingReservations } = require('./reservation-state');
const hashToken = token => createHash('sha256').update(token).digest('hex');
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function createBookingStore(pool,{workflow}={}) {
    async function expire(client = pool) {
        await expirePendingReservations(client);
    }
    async function settings() {
        return (await pool.query('SELECT * FROM booking_settings WHERE id = 1')).rows[0];
    }
    async function transaction(operation) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL lock_timeout = '5s'");
            const result = await operation(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally { client.release(); }
    }
    function audit(client, adminId, id, action) {
        return client.query('INSERT INTO admin_events(admin_id, reservation_id, action) VALUES ($1,$2,$3)', [adminId, id, action]);
    }
    function publicQuote(checkIn, checkOut, config) {
        const quote=quoteStay(checkIn, checkOut, config);
        if (quote.nights>config.public_max_nights) {
            const message=`Las reservas desde la página admiten hasta ${config.public_max_nights} noches. Para una estadía más larga, contactanos.`;
            throw Object.assign(new Error(message),{status:409,publicMessage:message});
        }
        return quote;
    }
    return {
        expire, settings,
        async quote(checkIn, checkOut) {
            return publicQuote(checkIn, checkOut, await settings());
        },
        async create({ checkIn, checkOut, guest, method, expectedAmountCents,verification }) {
            const accessToken = randomBytes(32).toString('hex');
            return transaction(async client => {
                // Comparte el bloqueo con el interruptor de pagos: no se crean pagos nuevos tras pausarlo.
                const config = (await client.query('SELECT * FROM booking_settings WHERE id = 1 FOR SHARE')).rows[0];
                if (!config || (method === 'online' && !config.online_enabled) || (method === 'transfer' && !config.transfer_enabled)) {
                    const error = new Error('Ese medio de pago está pausado. Elegí otro o contactanos.');
                    error.status = 409; throw error;
                }
                await expire(client);
                const quote = publicQuote(checkIn, checkOut, config);
                if (expectedAmountCents !== undefined && expectedAmountCents !== quote.amountCents) {
                    throw Object.assign(new Error('La tarifa cambió. Volvé a consultar antes de continuar.'), { status: 409 });
                }
                if(workflow)await workflow.consume(client,verification,guest.email,checkIn,checkOut);
                const result = await client.query(`INSERT INTO reservations
                    (check_in,check_out,status,source,amount_cents,expires_at,access_token_hash,payment_method,guest_name,guest_email,guest_phone)
                    VALUES ($1,$2,$3,'web',$4,CURRENT_TIMESTAMP + $5 * interval '1 minute',$6,$7,$8,$9,$10)
                    RETURNING id,status,expires_at AS "expiresAt"`,
                [checkIn, checkOut, method === 'online' ? 'pending_payment' : 'pending_transfer', quote.amountCents,
                    config.hold_minutes, hashToken(accessToken), method, guest.name, guest.email, guest.phone || null]);
                const reservation = result.rows[0];
                if(workflow)await client.query('UPDATE reservations SET verified_contact=TRUE WHERE id=$1',[reservation.id]);
                if (method === 'online') await client.query(`INSERT INTO payments(reservation_id,provider,status,amount_cents)
                    VALUES ($1,'simulated','pending',$2)`, [reservation.id, quote.amountCents]);
                if(workflow)await workflow.reservationEvent(client,reservation.id,'created');
                return { ...reservation, ...quote, accessToken, simulated: true };
            });
        },
        async lookup(id, token) {
            if (!uuidPattern.test(id) || !/^[a-f0-9]{64}$/.test(token || '')) return null;
            await expire();
            return (await pool.query(`SELECT r.id, r.status, r.amount_cents AS "amountCents", r.expires_at AS "expiresAt",
                r.payment_method AS method, p.status AS "paymentStatus", p.needs_review AS "needsReview"
                FROM reservations r LEFT JOIN payments p ON p.reservation_id = r.id
                WHERE r.id = $1 AND r.access_token_hash = $2`, [id, hashToken(token)])).rows[0];
        },
        async simulate(id, token, status) {
            if (!await this.lookup(id, token)) return null;
            return transaction(async client => {
                // Orden único de locks: reserva y luego pago, tanto en simulación como en conciliación.
                await client.query('SELECT id FROM reservations WHERE id = $1 FOR UPDATE', [id]);
                const result = await client.query(`UPDATE payments SET status = $2, updated_at = CURRENT_TIMESTAMP
                    WHERE reservation_id = $1 AND status <> 'approved' RETURNING id`, [id, status]);
                if (result.rows[0]) return result.rows[0].id;
                return (await client.query('SELECT id FROM payments WHERE reservation_id = $1', [id])).rows[0]?.id;
            });
        },
        async reconcile(paymentId) {
            return transaction(async client => {
                const found = (await client.query('SELECT reservation_id FROM payments WHERE id = $1', [paymentId])).rows[0];
                if (!found) return null;
                const reservation = (await client.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [found.reservation_id])).rows[0];
                const payment = (await client.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId])).rows[0];
                // El estado del pago se consulta en el proveedor simulado del servidor, nunca en una URL de éxito.
                if (payment.status === 'approved') {
                    const valid = payment.provider === 'simulated' && payment.currency === reservation.currency &&
                        payment.amount_cents === reservation.amount_cents && reservation.payment_method === 'online';
                    let confirmed = reservation.status === 'confirmed' && valid;
                    if (valid && reservation.status === 'pending_payment') {
                        confirmed = (await client.query(`UPDATE reservations SET status = 'confirmed', expires_at = NULL
                            WHERE id = $1 AND expires_at > clock_timestamp() RETURNING id`, [reservation.id])).rowCount === 1;
                    }
                    if (!confirmed) {
                        // Un pago tardío no recupera noches liberadas ni cancela la estadía de otra persona.
                        await client.query('UPDATE payments SET needs_review = TRUE WHERE id = $1', [paymentId]);
                        if (reservation.status === 'pending_payment') await client.query("UPDATE reservations SET status = 'expired' WHERE id = $1", [reservation.id]);
                    }
                    if(workflow&&confirmed&&reservation.status!=='confirmed')await workflow.reservationEvent(client,reservation.id,'confirmed');
                    if(workflow&&!confirmed)await workflow.reservationEvent(client,reservation.id,'review');
                } else if (payment.status === 'rejected' && reservation.status === 'pending_payment') {
                    await client.query("UPDATE reservations SET status = 'cancelled' WHERE id = $1", [reservation.id]);
                    if(workflow)await workflow.reservationEvent(client,reservation.id,'cancelled');
                }
                return { received: true };
            });
        },
        async manual({ checkIn, checkOut, guest, block, note }, adminId) {
            return transaction(async client => {
                await expire(client);
                const config = block ? null : (await client.query('SELECT * FROM booking_settings WHERE id = 1')).rows[0];
                const quote = block ? null : quoteStay(checkIn, checkOut, config);
                const result = await client.query(`INSERT INTO reservations
                    (id,check_in,check_out,status,source,guest_name,guest_email,guest_phone,amount_cents,note)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,status`,
                [randomUUID(), checkIn, checkOut, block ? 'blocked' : 'confirmed', block ? 'block' : 'manual',
                    guest?.name || null, guest?.email || null, guest?.phone || null, quote?.amountCents || null, note]);
                await audit(client, adminId, result.rows[0].id, block ? 'create_block' : 'create_manual');
                if(workflow&&!block)await workflow.reservationEvent(client,result.rows[0].id,'confirmed');
                return result.rows[0];
            });
        },
        async manage(id, action, adminId) {
            return transaction(async client => {
                await expire(client);
                const row = (await client.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [id])).rows[0];
                if (!row) return null;
                if (action === 'confirm') {
                    if (row.status === 'confirmed' && row.payment_method === 'transfer') return { id, status: row.status };
                    if (row.status !== 'pending_transfer') return { conflict: true };
                    const updated = (await client.query(`UPDATE reservations
                        SET status = CASE WHEN expires_at > clock_timestamp() THEN 'confirmed' ELSE 'expired' END,
                            expires_at = NULL WHERE id = $1 RETURNING status`, [id])).rows[0];
                    if (updated.status !== 'confirmed') return { conflict: true };
                    await audit(client, adminId, id, 'confirm_transfer');
                    if(workflow)await workflow.reservationEvent(client,id,'confirmed');
                    return { id, status: 'confirmed' };
                }
                if (row.status !== 'cancelled') {
                    await client.query("UPDATE reservations SET status = 'cancelled', expires_at = NULL WHERE id = $1", [id]);
                    await client.query("UPDATE payments SET needs_review = TRUE WHERE reservation_id = $1 AND status = 'approved'", [id]);
                    await audit(client, adminId, id, 'cancel_reservation');
                    if(workflow)await workflow.reservationEvent(client,id,'cancelled');
                }
                return { id, status: 'cancelled' };
            });
        },
        async updateSettings(value, adminId) {
            return transaction(async client => {
                const result = await client.query(`UPDATE booking_settings SET weekday_cents=$1,weekend_cents=$2,
                    hold_minutes=$3,online_enabled=$4,transfer_enabled=$5 WHERE id=1 RETURNING *`,
                [value.weekday_cents, value.weekend_cents, value.hold_minutes, value.online_enabled, value.transfer_enabled]);
                await audit(client, adminId, null, 'update_settings');
                return result.rows[0];
            });
        }
    };
}
module.exports = { createBookingStore, uuidPattern };
