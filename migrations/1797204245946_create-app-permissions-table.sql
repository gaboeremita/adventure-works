-- Up Migration

CREATE TABLE app_permissions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE,
    description text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE app_permissions IS 'Things an assistant can do through the server other than querying the company databases, such as sending email. The server checks them itself.';
COMMENT ON COLUMN app_permissions.name IS 'What the permission allows, as area.action, such as email.send.';
COMMENT ON COLUMN app_permissions.description IS 'What the permission allows, in a sentence.';

-- Down Migration

DROP TABLE app_permissions;
