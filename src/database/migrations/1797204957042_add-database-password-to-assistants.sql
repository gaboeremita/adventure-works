-- Up Migration

ALTER TABLE assistants ADD COLUMN database_password text;

COMMENT ON COLUMN assistants.database_password IS 'Password the server logs in to the company databases with as the assistant''s database role, encrypted with APP_KEY. Empty when the assistant has no database role.';

-- Down Migration

ALTER TABLE assistants DROP COLUMN database_password;
