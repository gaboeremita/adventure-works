-- Up Migration

CREATE TABLE permission_role (
    permission_id bigint NOT NULL REFERENCES permissions (id),
    role_id bigint NOT NULL REFERENCES roles (id),
    PRIMARY KEY (permission_id, role_id)
);

CREATE INDEX permission_role_role_id_index ON permission_role (role_id);

COMMENT ON TABLE permission_role IS 'Which permissions each role grants. A role can have any number of permissions, and a permission can belong to any number of roles.';

-- Down Migration

DROP TABLE permission_role;
