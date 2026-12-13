-- Up Migration

CREATE TYPE action_status AS ENUM (
    'pending',
    'approved',
    'denied',
    'canceled',
    'outdated',
    'done',
    'failed'
);

CREATE TABLE log_actions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    action_id bigint NOT NULL REFERENCES actions (id),
    status action_status NOT NULL,
    detail jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX log_actions_action_id_created_at_index ON log_actions (action_id, created_at DESC);

COMMENT ON TABLE log_actions IS 'Each status an action went through, and when. An action''s latest row is its current status.';
COMMENT ON COLUMN log_actions.detail IS 'What belongs to the change: rows affected when done, the error when failed, the new preview when outdated, who decided when approved or denied.';

-- Down Migration

DROP TABLE log_actions;
DROP TYPE action_status;
