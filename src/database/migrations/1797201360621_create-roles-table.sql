-- Up Migration

CREATE TABLE roles (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id bigint NOT NULL REFERENCES clients (id),
    name text NOT NULL,
    database_role text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (client_id, name)
);

COMMENT ON TABLE roles IS 'Named sets of permissions that a client gives its assistants, such as Sales analyst.';
COMMENT ON COLUMN roles.name IS 'Label the client gives the role, unique among that client''s roles.';
COMMENT ON COLUMN roles.database_role IS 'PostgreSQL role that holds this role''s grants in the company databases; the database role of each assistant with this role is a member of it. Empty when the company data is in a database without roles.';

-- Down Migration

DROP TABLE roles;
