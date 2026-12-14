ALTER TABLE admin_users ADD COLUMN mfa_secret TEXT;
ALTER TABLE admin_users ADD COLUMN mfa_last_step BIGINT;
ALTER TABLE admin_users ADD COLUMN mfa_recovery_hashes TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE admin_events DROP CONSTRAINT admin_events_action_check;
ALTER TABLE admin_events ADD CONSTRAINT admin_events_action_check CHECK(action IN(
 'cancel_demo','cancel_reservation','confirm_transfer','create_manual','create_block','update_settings','local_password_reset',
 'local_mfa_enabled','local_mfa_disabled','mfa_recovery_used'
));
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='durazno_app') THEN
  GRANT UPDATE(mfa_last_step,mfa_recovery_hashes) ON admin_users TO durazno_app;
 END IF;
END $$;
