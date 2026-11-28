CREATE TABLE admin_login_failures(
    account_hash TEXT PRIMARY KEY, failures INTEGER NOT NULL CHECK(failures>0),
    first_failure TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,blocked_until TIMESTAMPTZ
);
ALTER TABLE admin_events DROP CONSTRAINT admin_events_action_check;
ALTER TABLE admin_events ADD CONSTRAINT admin_events_action_check CHECK(action IN(
    'cancel_demo','cancel_reservation','confirm_transfer','create_manual','create_block','update_settings','local_password_reset'
));
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='durazno_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON admin_login_failures TO durazno_app;
 END IF;
END $$;
