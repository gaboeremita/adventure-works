-- Up Migration

CREATE TABLE assistants (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id bigint NOT NULL REFERENCES clients (id),
    name text NOT NULL,
    role_name text NOT NULL UNIQUE,
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz
);

CREATE INDEX assistants_client_id_index ON assistants (client_id);

COMMENT ON TABLE assistants IS 'Identities that query the company databases, each created by a client.';
COMMENT ON COLUMN assistants.name IS 'Label the client gives the identity, such as Clara.';
COMMENT ON COLUMN assistants.role_name IS 'PostgreSQL role the assistant''s queries run as. Its grants are the assistant''s permissions.';
COMMENT ON COLUMN assistants.token_hash IS 'SHA-256 hash of the assistant''s token, which it sends with every request.';
COMMENT ON COLUMN assistants.revoked_at IS 'When the assistant was disconnected and its role dropped. Empty while it is active.';

-- Down Migration

DROP TABLE assistants;
