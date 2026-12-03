BEGIN;

CREATE TABLE slot_photo (
    slot_id bigint PRIMARY KEY REFERENCES available_slot ON DELETE CASCADE ON UPDATE RESTRICT,
    contents bytea NOT NULL
);

COMMIT;
