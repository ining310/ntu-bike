-- 營運日改為週一至週五：借車與開放時段都不得在週末
BEGIN;

CREATE OR REPLACE FUNCTION borrow_slot(p_slot_id bigint, p_borrower_id varchar)
RETURNS rental
LANGUAGE plpgsql
AS $$
DECLARE
    slot_row available_slot%ROWTYPE;
    bike_row bike%ROWTYPE;
    borrow_at timestamptz;
    local_time time;
    credit_score numeric;
    new_rental rental%ROWTYPE;
BEGIN
    -- Serialize borrow requests by the same account, even across different slots.
    PERFORM 1
    FROM app_user
    WHERE user_id = p_borrower_id AND status = 'Active'
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;

    SELECT * INTO slot_row
    FROM available_slot
    WHERE slot_id = p_slot_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND';
    END IF;

    SELECT * INTO STRICT bike_row FROM bike WHERE bike_id = slot_row.bike_id;
    IF bike_row.owner_id = p_borrower_id THEN
        RAISE EXCEPTION 'OWN_BIKE';
    END IF;

    -- Read the wall clock after waiting for both locks.
    borrow_at := app_now();
    IF slot_row.status <> 'Open' OR borrow_at >= slot_row.return_deadline THEN
        RAISE EXCEPTION 'SLOT_CLOSED';
    END IF;
    IF bike_row.status <> 'Available' OR NOT EXISTS (
        SELECT 1 FROM app_user WHERE user_id = bike_row.owner_id AND status = 'Active'
    ) THEN
        RAISE EXCEPTION 'BIKE_UNAVAILABLE';
    END IF;
    local_time := (borrow_at AT TIME ZONE 'Asia/Taipei')::time;
    IF EXTRACT(isodow FROM borrow_at AT TIME ZONE 'Asia/Taipei') > 5
       OR local_time < TIME '07:00' OR local_time >= TIME '22:00' THEN
        RAISE EXCEPTION 'OUT_OF_HOURS';
    END IF;
    IF borrow_at < slot_row.open_at THEN
        RAISE EXCEPTION 'SLOT_CLOSED';
    END IF;

    IF EXISTS (
        SELECT 1 FROM rental
        WHERE slot_id = p_slot_id AND status IN ('Ongoing', 'Overdue')
    ) THEN
        RAISE EXCEPTION 'SLOT_IN_USE';
    END IF;
    IF EXISTS (
        SELECT 1 FROM rental
        WHERE borrower_id = p_borrower_id AND status IN ('Ongoing', 'Overdue')
    ) THEN
        RAISE EXCEPTION 'ALREADY_BORROWING';
    END IF;

    SELECT avg(rating.score) INTO credit_score
    FROM rating
    JOIN rental ON rental.rental_id = rating.rental_id
    WHERE rental.borrower_id = p_borrower_id AND rating.rater_role = 'Owner';
    IF credit_score < 3.5 THEN
        RAISE EXCEPTION 'CREDIT_LOW' USING DETAIL = credit_score::text;
    END IF;

    INSERT INTO rental (borrower_id, slot_id, start_at, status)
    VALUES (p_borrower_id, p_slot_id, borrow_at, 'Ongoing')
    RETURNING * INTO new_rental;

    RETURN new_rental;
END;
$$;

ALTER TABLE available_slot
    ADD CONSTRAINT available_slot_weekday_check
    CHECK (EXTRACT(isodow FROM open_at AT TIME ZONE 'Asia/Taipei') <= 5);

COMMIT;
