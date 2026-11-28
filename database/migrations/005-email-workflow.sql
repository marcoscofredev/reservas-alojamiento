ALTER TABLE reservations ADD COLUMN IF NOT EXISTS verified_contact BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE email_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT NOT NULL,
    check_in DATE NOT NULL,check_out DATE NOT NULL,ip_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
    proof_hash TEXT,verified_at TIMESTAMPTZ,consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP+interval '10 minutes'
);
CREATE INDEX email_challenges_email_idx ON email_challenges(email,created_at);
CREATE INDEX email_challenges_ip_idx ON email_challenges(ip_hash,created_at);
CREATE TABLE email_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),dedupe_key TEXT NOT NULL UNIQUE,
    payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued'
        CHECK(status IN('queued','sending','sent','failed','uncertain','expired')),
    attempts INTEGER NOT NULL DEFAULT 0,next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valid_until TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX email_outbox_queued_idx ON email_outbox(next_attempt_at) WHERE status='queued';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='durazno_app') THEN
  GRANT SELECT,INSERT,UPDATE ON email_challenges,email_outbox TO durazno_app;
  GRANT UPDATE(verified_contact) ON reservations TO durazno_app;
 END IF;
END $$;
