-- Up Migration

ALTER TABLE roles DROP COLUMN client_id;
ALTER TABLE roles ADD UNIQUE (name);

COMMENT ON TABLE roles IS 'Named sets of permissions, such as Sales analyst, shared by every client to give to its assistants.';
COMMENT ON COLUMN roles.name IS 'Label of the role, unique across the server.';

-- Down Migration

COMMENT ON COLUMN roles.name IS 'Label the client gives the role, unique among that client''s roles.';
COMMENT ON TABLE roles IS 'Named sets of permissions that a client gives its assistants, such as Sales analyst.';

ALTER TABLE roles DROP CONSTRAINT roles_name_key;
ALTER TABLE roles ADD COLUMN client_id bigint NOT NULL REFERENCES clients (id);
ALTER TABLE roles ADD UNIQUE (client_id, name);
