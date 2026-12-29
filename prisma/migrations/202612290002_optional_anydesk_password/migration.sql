BEGIN;
ALTER TABLE servers
  DROP CONSTRAINT anydesk_pair,
  ADD CONSTRAINT anydesk_password_requires_id CHECK (
    anydesk_password_ciphertext IS NULL OR anydesk_id IS NOT NULL
  );
COMMIT;
