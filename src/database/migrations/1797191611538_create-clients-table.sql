-- Up Migration

CREATE TABLE clients (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz
);

COMMENT ON TABLE clients IS 'Applications that connect to this server and manage their own assistants.';
COMMENT ON COLUMN clients.name IS 'Label for the application, such as VERA.';
COMMENT ON COLUMN clients.token_hash IS 'SHA-256 hash of the client''s token, which lets it create, disconnect and change the permissions of its own assistants.';
COMMENT ON COLUMN clients.revoked_at IS 'When the client lost access. Empty while it is active.';

-- Down Migration

DROP TABLE clients;
