const Availability = require('./availability');

function quoteStay(checkIn, checkOut, settings) {
    const nights = Availability.nights(checkIn, checkOut);
    if (!Number.isInteger(nights) || nights < 1 || nights > 366) throw new Error('Estadía inválida.');
    const breakdown = [];
    for (let index = 0; index < nights; index++) {
        const date = new Date(Date.parse(checkIn) + index * 86400000);
        const weekend = [5, 6].includes(date.getUTCDay());
        breakdown.push({ date: date.toISOString().slice(0, 10), weekend,
            amountCents: weekend ? settings.weekend_cents : settings.weekday_cents });
    }
    const amountCents = breakdown.reduce((sum, night) => sum + night.amountCents, 0);
    if (!Number.isSafeInteger(amountCents) || amountCents > 2147483647) throw new Error('El total supera el máximo permitido.');
    return { nights, amountCents, currency: 'ARS', breakdown };
}

module.exports = { quoteStay };
