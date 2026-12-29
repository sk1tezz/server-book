BEGIN;
ALTER TYPE "Protocol" ADD VALUE 'ANYDESK';

ALTER TABLE servers
  ALTER COLUMN host DROP NOT NULL,
  ALTER COLUMN port DROP NOT NULL,
  ALTER COLUMN login DROP NOT NULL,
  ALTER COLUMN password_ciphertext DROP NOT NULL,
  ADD COLUMN anydesk_id VARCHAR(64),
  ADD COLUMN anydesk_password_ciphertext TEXT,
  ADD CONSTRAINT anydesk_pair CHECK (
    (anydesk_id IS NULL) = (anydesk_password_ciphertext IS NULL)
  ),
  ADD CONSTRAINT server_credentials CHECK (
    CASE WHEN protocol::text = 'ANYDESK' THEN
      anydesk_id IS NOT NULL AND host IS NULL AND port IS NULL
      AND login IS NULL AND password_ciphertext IS NULL
    ELSE
      host IS NOT NULL AND port IS NOT NULL AND login IS NOT NULL
      AND password_ciphertext IS NOT NULL
    END
  );
COMMIT;
