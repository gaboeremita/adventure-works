-- Up Migration

ALTER TABLE permission_role RENAME TO database_permission_role;
ALTER TABLE database_permission_role RENAME COLUMN permission_id TO database_permission_id;
ALTER TABLE database_permission_role RENAME CONSTRAINT permission_role_pkey TO database_permission_role_pkey;
ALTER TABLE database_permission_role RENAME CONSTRAINT permission_role_permission_id_fkey
    TO database_permission_role_database_permission_id_fkey;
ALTER TABLE database_permission_role RENAME CONSTRAINT permission_role_role_id_fkey
    TO database_permission_role_role_id_fkey;
ALTER INDEX permission_role_role_id_index RENAME TO database_permission_role_role_id_index;

COMMENT ON TABLE database_permission_role IS 'Which database permissions each role grants. A role can have any number of them, and one can belong to any number of roles.';

-- Down Migration

COMMENT ON TABLE database_permission_role IS 'Which permissions each role grants. A role can have any number of permissions, and a permission can belong to any number of roles.';

ALTER INDEX database_permission_role_role_id_index RENAME TO permission_role_role_id_index;
ALTER TABLE database_permission_role RENAME CONSTRAINT database_permission_role_role_id_fkey
    TO permission_role_role_id_fkey;
ALTER TABLE database_permission_role RENAME CONSTRAINT database_permission_role_database_permission_id_fkey
    TO permission_role_permission_id_fkey;
ALTER TABLE database_permission_role RENAME CONSTRAINT database_permission_role_pkey TO permission_role_pkey;
ALTER TABLE database_permission_role RENAME COLUMN database_permission_id TO permission_id;
ALTER TABLE database_permission_role RENAME TO permission_role;
