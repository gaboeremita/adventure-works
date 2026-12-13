-- Up Migration

CREATE TABLE queries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assistant_id bigint NOT NULL REFERENCES assistants (id),
    database text NOT NULL,
    sql text NOT NULL,
    row_count integer,
    duration interval,
    error text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX queries_assistant_id_created_at_index ON queries (assistant_id, created_at DESC);

COMMENT ON TABLE queries IS 'Every query an assistant ran through run_query, reads included.';
COMMENT ON COLUMN queries.database IS 'Company database the query ran against.';
COMMENT ON COLUMN queries.row_count IS 'Rows returned or affected. Empty when the query failed.';
COMMENT ON COLUMN queries.error IS 'Error PostgreSQL returned. Empty when the query succeeded.';

-- Down Migration

DROP TABLE queries;
