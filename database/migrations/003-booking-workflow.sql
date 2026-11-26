ALTER TABLE reservations
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'demo',
    ADD COLUMN IF NOT EXISTS amount_cents INTEGER CHECK (amount_cents > 0),
    ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'ARS' CHECK (currency = 'ARS'),
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS access_token_hash TEXT,
    ADD COLUMN IF NOT EXISTS payment_method TEXT,
    ADD COLUMN IF NOT EXISTS note TEXT CHECK (char_length(note) <= 1000);

ALTER TABLE reservations DROP CONSTRAINT IF EXISTS valid_status;
ALTER TABLE reservations ADD CONSTRAINT valid_status
    CHECK (status IN ('demo', 'pending_payment', 'pending_transfer', 'confirmed', 'blocked', 'cancelled', 'expired'));
ALTER TABLE reservations DROP CONSTRAINT IF EXISTS no_overlapping_reservations;
ALTER TABLE reservations ADD CONSTRAINT no_overlapping_reservations
    EXCLUDE USING gist (daterange(check_in, check_out, '[)') WITH &&)
    WHERE (status IN ('demo', 'pending_payment', 'pending_transfer', 'confirmed', 'blocked'));

CREATE TABLE IF NOT EXISTS booking_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    weekday_cents INTEGER NOT NULL CHECK (weekday_cents BETWEEN 100 AND 100000000),
    weekend_cents INTEGER NOT NULL CHECK (weekend_cents BETWEEN 100 AND 100000000),
    hold_minutes INTEGER NOT NULL DEFAULT 30 CHECK (hold_minutes BETWEEN 5 AND 1440),
    online_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    transfer_enabled BOOLEAN NOT NULL DEFAULT TRUE
);
-- Tarifas simbólicas solicitadas por el propietario. Editables desde el panel.
INSERT INTO booking_settings (id, weekday_cents, weekend_cents)
VALUES (1, 1500000, 2000000) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id),
    provider TEXT NOT NULL CHECK (provider = 'simulated'),
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    currency TEXT NOT NULL DEFAULT 'ARS' CHECK (currency = 'ARS'),
    needs_review BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_per_reservation ON payments(reservation_id);
CREATE INDEX IF NOT EXISTS reservations_expiry_idx ON reservations(expires_at)
    WHERE status IN ('pending_payment', 'pending_transfer');

ALTER TABLE admin_events DROP CONSTRAINT IF EXISTS admin_events_action_check;
ALTER TABLE admin_events ADD CONSTRAINT admin_events_action_check
    CHECK (action IN ('cancel_demo', 'cancel_reservation', 'confirm_transfer', 'create_manual', 'create_block', 'update_settings'));
-- La configuración no corresponde a una reserva específica.
ALTER TABLE admin_events ALTER COLUMN reservation_id DROP NOT NULL;
