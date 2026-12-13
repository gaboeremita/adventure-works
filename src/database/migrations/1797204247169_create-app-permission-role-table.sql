-- Up Migration

CREATE TABLE app_permission_role (
    app_permission_id bigint NOT NULL REFERENCES app_permissions (id),
    role_id bigint NOT NULL REFERENCES roles (id),
    PRIMARY KEY (app_permission_id, role_id)
);

CREATE INDEX app_permission_role_role_id_index ON app_permission_role (role_id);

COMMENT ON TABLE app_permission_role IS 'Which app permissions each role grants. A role can have any number of them, and one can belong to any number of roles.';

-- Down Migration

DROP TABLE app_permission_role;
