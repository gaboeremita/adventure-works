-- Up Migration

CREATE TYPE action_kind AS ENUM ('sql');

CREATE TABLE actions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assistant_id bigint NOT NULL REFERENCES assistants (id),
    kind action_kind NOT NULL,
    payload jsonb NOT NULL,
    preview jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX actions_assistant_id_index ON actions (assistant_id);

COMMENT ON TABLE actions IS 'Changes an assistant asked for, which run only once approved. Written once and never changed; their progress is in log_actions.';
COMMENT ON COLUMN actions.payload IS 'What to do. For sql: the database and the statement.';
COMMENT ON COLUMN actions.preview IS 'What the action would change, as computed when the assistant asked.';

-- Down Migration

DROP TABLE actions;
DROP TYPE action_kind;
