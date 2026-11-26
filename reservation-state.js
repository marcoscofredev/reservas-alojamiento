// Lista fija del servidor; nunca se construye con datos recibidos de un formulario.
const activeStatusSql = "'demo','confirmed','blocked','pending_payment','pending_transfer'";

function expirePendingReservations(client) {
    return client.query("UPDATE reservations SET status = 'expired' WHERE status IN ('pending_payment', 'pending_transfer') AND expires_at <= CURRENT_TIMESTAMP");
}

module.exports = { activeStatusSql, expirePendingReservations };
