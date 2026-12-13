-- Up Migration

ALTER TABLE assistants RENAME COLUMN role_name TO database_role;
ALTER TABLE assistants ALTER COLUMN database_role DROP NOT NULL;

COMMENT ON COLUMN assistants.database_role IS 'PostgreSQL role the assistant''s queries run as, which holds its permissions in the company databases. Empty when the company data is in a database without roles.';

-- Down Migration

COMMENT ON COLUMN assistants.database_role IS 'PostgreSQL role the assistant''s queries run as. Its grants are the assistant''s permissions.';

ALTER TABLE assistants ALTER COLUMN database_role SET NOT NULL;
ALTER TABLE assistants RENAME COLUMN database_role TO role_name;
