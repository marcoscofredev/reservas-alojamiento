-- Máximo público acordado con el propietario; las altas privadas no usan este límite.
ALTER TABLE booking_settings ADD COLUMN IF NOT EXISTS public_max_nights INTEGER NOT NULL DEFAULT 7
    CHECK (public_max_nights BETWEEN 1 AND 365);
