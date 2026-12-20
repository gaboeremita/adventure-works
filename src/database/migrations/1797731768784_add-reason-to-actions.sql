-- Up Migration

ALTER TABLE actions ADD COLUMN reason text NOT NULL;

COMMENT ON COLUMN actions.reason IS 'Why the assistant asks for it, in its own words, shown to whoever decides.';

-- Down Migration

ALTER TABLE actions DROP COLUMN reason;
