BEGIN;

CREATE TABLE app_session (
    token_hash text PRIMARY KEY,
    user_id varchar(20) NOT NULL REFERENCES app_user ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE INDEX app_session_expiry ON app_session (expires_at);

ALTER TABLE bike ADD COLUMN lock_password_encrypted text;

CREATE TABLE bike_feature (
    bike_id bigint NOT NULL REFERENCES bike ON DELETE CASCADE ON UPDATE RESTRICT,
    feature varchar(50) NOT NULL,
    PRIMARY KEY (bike_id, feature)
);

CREATE TABLE rental_photo (
    rental_id bigint PRIMARY KEY REFERENCES rental ON DELETE CASCADE ON UPDATE RESTRICT,
    contents bytea NOT NULL
);

CREATE VIEW user_profile AS
SELECT
    u.user_id, u.user_name, u.dept_id, u.role, u.status, d.dept_name,
    jsonb_build_object(
        'avgOwnerScore', owner_stats.avg_score,
        'ownerRatingCount', owner_stats.rating_count,
        'avgBorrowerScore', borrower_stats.avg_score,
        'borrowerRatingCount', borrower_stats.rating_count,
        'contributionTimes', contribution.times,
        'contributionHours', contribution.hours
    ) AS stats
FROM app_user u
JOIN department d USING (dept_id)
CROSS JOIN LATERAL (
    SELECT avg(g.score) AS avg_score, count(*) AS rating_count
    FROM bike b JOIN available_slot s USING (bike_id)
    JOIN rental r USING (slot_id) JOIN rating g USING (rental_id)
    WHERE b.owner_id = u.user_id AND g.rater_role = 'Borrower'
) owner_stats
CROSS JOIN LATERAL (
    SELECT avg(g.score) AS avg_score, count(*) AS rating_count
    FROM rental r JOIN rating g USING (rental_id)
    WHERE r.borrower_id = u.user_id AND g.rater_role = 'Owner'
) borrower_stats
CROSS JOIN LATERAL (
    SELECT count(*) AS times,
           round(COALESCE(sum(extract(epoch FROM (r.actual_return_at - r.start_at))) / 3600, 0), 1) AS hours
    FROM bike b JOIN available_slot s USING (bike_id) JOIN rental r USING (slot_id)
    WHERE b.owner_id = u.user_id AND r.status = 'Returned'
) contribution;

CREATE INDEX bike_owner ON bike (owner_id);
CREATE INDEX available_slot_bike ON available_slot (bike_id);
CREATE INDEX rental_slot_return ON rental (slot_id, actual_return_at DESC) WHERE status = 'Returned';

COMMIT;
