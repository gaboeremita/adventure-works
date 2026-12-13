-- Up Migration

ALTER TABLE permissions RENAME TO database_permissions;
ALTER TABLE database_permissions RENAME CONSTRAINT permissions_pkey TO database_permissions_pkey;
ALTER TABLE database_permissions RENAME CONSTRAINT permissions_database_schema_name_table_name_privilege_key
    TO database_permissions_database_schema_name_table_name_privilege_key;
ALTER TABLE database_permissions RENAME CONSTRAINT permissions_check TO database_permissions_check;
ALTER SEQUENCE permissions_id_seq RENAME TO database_permissions_id_seq;

COMMENT ON TABLE database_permissions IS 'One privilege on one table of a company database, which PostgreSQL enforces through grants. The warehouse is read-only, so its permissions are select only.';

-- Down Migration

COMMENT ON TABLE database_permissions IS 'One privilege on one table of a company database. The warehouse is read-only, so its permissions are select only.';

ALTER SEQUENCE database_permissions_id_seq RENAME TO permissions_id_seq;
ALTER TABLE database_permissions RENAME CONSTRAINT database_permissions_check TO permissions_check;
ALTER TABLE database_permissions RENAME CONSTRAINT database_permissions_database_schema_name_table_name_privilege_key
    TO permissions_database_schema_name_table_name_privilege_key;
ALTER TABLE database_permissions RENAME CONSTRAINT database_permissions_pkey TO permissions_pkey;
ALTER TABLE database_permissions RENAME TO permissions;
