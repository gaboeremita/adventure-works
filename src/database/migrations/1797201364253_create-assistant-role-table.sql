-- Up Migration

CREATE TABLE assistant_role (
    assistant_id bigint NOT NULL REFERENCES assistants (id),
    role_id bigint NOT NULL REFERENCES roles (id),
    PRIMARY KEY (assistant_id, role_id)
);

CREATE INDEX assistant_role_role_id_index ON assistant_role (role_id);

COMMENT ON TABLE assistant_role IS 'Which roles each assistant has. An assistant has one or more roles, and a role can be given to any number of assistants.';

-- Down Migration

DROP TABLE assistant_role;
