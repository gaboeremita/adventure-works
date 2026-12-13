-- Up Migration

CREATE TYPE company_database AS ENUM ('operational', 'warehouse');
CREATE TYPE table_privilege AS ENUM ('select', 'insert', 'update', 'delete');

CREATE TABLE permissions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    database company_database NOT NULL,
    schema_name text NOT NULL,
    table_name text NOT NULL,
    privilege table_privilege NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (database, schema_name, table_name, privilege),
    CHECK (database = 'operational' OR privilege = 'select')
);

COMMENT ON TABLE permissions IS 'One privilege on one table of a company database. The warehouse is read-only, so its permissions are select only.';
COMMENT ON COLUMN permissions.database IS 'Which company database, by its role: operational (DB_DATABASE) or warehouse (DB_WAREHOUSE_DATABASE).';
COMMENT ON COLUMN permissions.schema_name IS 'Schema of the table, such as sales.';
COMMENT ON COLUMN permissions.table_name IS 'Table or view, such as salesorderheader.';
COMMENT ON COLUMN permissions.privilege IS 'What the permission allows on the table: select, insert, update or delete.';

-- Down Migration

DROP TABLE permissions;
DROP TYPE table_privilege;
DROP TYPE company_database;
