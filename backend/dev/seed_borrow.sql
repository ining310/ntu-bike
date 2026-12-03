BEGIN;

INSERT INTO department (dept_id, dept_name)
VALUES ('DEMO', '示範系所');

INSERT INTO app_user (user_id, user_name, password_hash, role, dept_id, status)
VALUES
    ('demo-owner', '示範車主', 'demo-placeholder', 'User', 'DEMO', 'Active'),
    ('demo-borrower-a', '示範借車者 A', 'demo-placeholder', 'User', 'DEMO', 'Active'),
    ('demo-borrower-b', '示範借車者 B', 'demo-placeholder', 'User', 'DEMO', 'Active');

WITH demo_bike AS (
    INSERT INTO bike (owner_id, lock_password_hash, lock_password_updated_at, status)
    VALUES ('demo-owner', 'demo-placeholder', clock_timestamp(), 'Available')
    RETURNING bike_id
),
demo_landmark AS (
    INSERT INTO landmark (landmark_name, center_lat, center_lng, status)
    VALUES ('示範地標', 25.0173, 121.5398, 'Active')
    RETURNING landmark_id, center_lat, center_lng
),
today AS (
    SELECT (clock_timestamp() AT TIME ZONE 'Asia/Taipei')::date AS campus_date
)
INSERT INTO available_slot (
    bike_id, landmark_id, open_at, return_deadline, init_lat, init_lng, init_photo, allowed_radius, status
)
SELECT
    demo_bike.bike_id, demo_landmark.landmark_id,
    (today.campus_date + TIME '07:00') AT TIME ZONE 'Asia/Taipei',
    (today.campus_date + TIME '22:00') AT TIME ZONE 'Asia/Taipei',
    demo_landmark.center_lat, demo_landmark.center_lng, 'demo-parking.jpg', 50, 'Open'
FROM demo_bike CROSS JOIN demo_landmark CROSS JOIN today
RETURNING slot_id, open_at, return_deadline;

COMMIT;
