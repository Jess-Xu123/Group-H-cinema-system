-- Row 13 is a missing row label, not a row of ten missing seats. Seat number
-- 13 is also omitted. Shift the physical row sequence after row 12 by one label.
-- Keep temp tables across autocommitted statements; drop them explicitly below.
DROP TABLE IF EXISTS pg_temp.seat_label_corrections;
DROP TABLE IF EXISTS pg_temp.group_request_seat_corrections;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM schema_migrations
    WHERE filename = '008_unify_snake_seat_numbers.sql'
  ) OR NOT EXISTS (
    SELECT 1 FROM schema_migrations
    WHERE filename = '009_correct_legacy_odd_row_seat_numbers.sql'
  ) THEN
    RAISE EXCEPTION
      'Migrations 008 and 009 must be recorded before realigning row labels.';
  END IF;
END $$;

CREATE TEMP TABLE seat_label_corrections AS
SELECT
  bs.id AS seat_id,
  bs.showtime_id,
  bs.row_number,
  bs.seat_number AS old_seat_number,
  CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM group_booking_requests gbr
      WHERE gbr.booking_id = b.id
    )
      AND b.created_at >= migration.applied_at
      AND bs.row_number >= 2
      AND bs.seat_number BETWEEN 1 AND h.seats_per_row
      THEN CASE
        WHEN bs.row_number = 2
          THEN CASE
            WHEN 2 * h.seats_per_row + 2 - bs.seat_number > 13
              THEN 2 * h.seats_per_row + 2 - bs.seat_number
            ELSE 2 * h.seats_per_row + 1 - bs.seat_number
          END
        WHEN layout.row_number % 2 = 1
          THEN (layout.row_number - 1) * h.seats_per_row + 1 + bs.seat_number
        ELSE layout.row_number * h.seats_per_row + 2 - bs.seat_number
      END
    ELSE CASE
      WHEN layout.row_number % 2 = 1
        THEN (layout.row_number - 1) * h.seats_per_row + 1
          + CASE
            WHEN bs.row_number % 2 = 1
              THEN bs.seat_number - (bs.row_number - 1) * h.seats_per_row - 1
            ELSE bs.row_number * h.seats_per_row + 2 - bs.seat_number
          END
      ELSE layout.row_number * h.seats_per_row + 2
        - CASE
          WHEN bs.row_number % 2 = 1
            THEN bs.seat_number - (bs.row_number - 1) * h.seats_per_row - 1
          ELSE bs.row_number * h.seats_per_row + 2 - bs.seat_number
        END
    END
  END AS corrected_seat_number,
  bs.released_at
FROM booked_seats bs
JOIN bookings b ON b.id = bs.booking_id
JOIN showtimes s ON s.id = bs.showtime_id
JOIN halls h ON h.id = s.hall_id
JOIN schema_migrations migration
  ON migration.filename = '008_unify_snake_seat_numbers.sql'
CROSS JOIN LATERAL (
  SELECT bs.row_number - CASE WHEN bs.row_number > 13 THEN 1 ELSE 0 END
    AS row_number
) layout
WHERE bs.row_number BETWEEN 2 AND h.total_rows
  AND bs.row_number <> 13
  AND (
    (
      bs.row_number > 13
      AND NOT (
        bs.seat_number BETWEEN
          (layout.row_number - 1) * h.seats_per_row + 2
          AND layout.row_number * h.seats_per_row + 1
        AND bs.seat_number <> 13
      )
    )
    OR (
      NOT EXISTS (
        SELECT 1 FROM group_booking_requests gbr
        WHERE gbr.booking_id = b.id
      )
      AND b.created_at >= migration.applied_at
      AND bs.seat_number BETWEEN 1 AND h.seats_per_row
    )
  );

-- Preflight collisions before changing occupied coordinates.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM seat_label_corrections
    WHERE released_at IS NULL
    GROUP BY showtime_id, row_number, corrected_seat_number
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Realigning seats would create duplicate active seat coordinates.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM seat_label_corrections correction
    JOIN booked_seats existing
      ON existing.showtime_id = correction.showtime_id
      AND existing.row_number = correction.row_number
      AND existing.seat_number = correction.corrected_seat_number
      AND existing.released_at IS NULL
      AND existing.id <> correction.seat_id
    WHERE correction.released_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM seat_label_corrections other_correction
        WHERE other_correction.seat_id = existing.id
      )
  ) THEN
    RAISE EXCEPTION
      'Realigning seats conflicts with another active booking.';
  END IF;
END $$;

-- Use temporary values so valid seat-number swaps cannot violate the active
-- seat uniqueness index while the rows are being updated.
UPDATE booked_seats bs
SET seat_number = correction.old_seat_number + 1000000
FROM seat_label_corrections correction
WHERE bs.id = correction.seat_id;

UPDATE booked_seats bs
SET seat_number = correction.corrected_seat_number
FROM seat_label_corrections correction
WHERE bs.id = correction.seat_id;

CREATE TEMP TABLE group_request_seat_corrections AS
SELECT
  request_seat.id AS seat_id,
  request_seat.request_id,
  request_seat.row_number,
  request_seat.seat_number AS old_seat_number,
  CASE
    WHEN layout.row_number % 2 = 1
      THEN (layout.row_number - 1) * h.seats_per_row + 1
        + CASE
          WHEN request_seat.row_number % 2 = 1
            THEN request_seat.seat_number
              - (request_seat.row_number - 1) * h.seats_per_row - 1
          ELSE request_seat.row_number * h.seats_per_row + 2
            - request_seat.seat_number
        END
    ELSE layout.row_number * h.seats_per_row + 2
      - CASE
        WHEN request_seat.row_number % 2 = 1
          THEN request_seat.seat_number
            - (request_seat.row_number - 1) * h.seats_per_row - 1
        ELSE request_seat.row_number * h.seats_per_row + 2
          - request_seat.seat_number
      END
  END AS corrected_seat_number
FROM group_booking_request_seats request_seat
JOIN group_booking_requests request
  ON request.id = request_seat.request_id
JOIN showtimes s ON s.id = request.showtime_id
JOIN halls h ON h.id = s.hall_id
CROSS JOIN LATERAL (
  SELECT request_seat.row_number
    - CASE WHEN request_seat.row_number > 13 THEN 1 ELSE 0 END AS row_number
) layout
WHERE request_seat.row_number > 13
  AND request_seat.row_number <= h.total_rows
  AND NOT (
    request_seat.seat_number BETWEEN
      (layout.row_number - 1) * h.seats_per_row + 2
      AND layout.row_number * h.seats_per_row + 1
    AND request_seat.seat_number <> 13
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM group_request_seat_corrections
    GROUP BY request_id, row_number, corrected_seat_number
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Realigning group request seats would create duplicate request coordinates.';
  END IF;
END $$;

UPDATE group_booking_request_seats request_seat
SET seat_number = correction.old_seat_number + 1000000
FROM group_request_seat_corrections correction
WHERE request_seat.id = correction.seat_id;

UPDATE group_booking_request_seats request_seat
SET seat_number = correction.corrected_seat_number
FROM group_request_seat_corrections correction
WHERE request_seat.id = correction.seat_id;

DROP TABLE group_request_seat_corrections;
DROP TABLE seat_label_corrections;
