-- Migration 008 reversed the seat order for odd-numbered rows after row 1.
-- Correct only ordinary bookings that existed before migration 008; group
-- bookings already stored actual seat numbers and must remain unchanged.
-- Keep the temp table across autocommitted statements; drop it explicitly below.
DROP TABLE IF EXISTS pg_temp.seat_number_corrections;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM schema_migrations
    WHERE filename = '008_unify_snake_seat_numbers.sql'
  ) THEN
    RAISE EXCEPTION
      'Migration 008 must be recorded before correcting legacy seat numbers.';
  END IF;
END $$;

CREATE TEMP TABLE seat_number_corrections AS
SELECT
  bs.id AS seat_id,
  bs.showtime_id,
  bs.row_number,
  bs.seat_number AS old_seat_number,
  ((bs.row_number - 1) * h.seats_per_row + 1)
    + (bs.row_number * h.seats_per_row + 2 - bs.seat_number)
      AS corrected_seat_number,
  bs.released_at
FROM booked_seats bs
JOIN bookings b ON b.id = bs.booking_id
JOIN showtimes s ON s.id = bs.showtime_id
JOIN halls h ON h.id = s.hall_id
JOIN schema_migrations migration
  ON migration.filename = '008_unify_snake_seat_numbers.sql'
WHERE b.created_at < migration.applied_at
  AND bs.row_number >= 3
  AND bs.row_number <= h.total_rows
  AND bs.row_number % 2 = 1
  AND bs.row_number <> 13
  AND bs.seat_number BETWEEN
    (bs.row_number - 1) * h.seats_per_row + 2
    AND bs.row_number * h.seats_per_row + 1
  AND NOT EXISTS (
    SELECT 1
    FROM group_booking_requests gbr
    WHERE gbr.booking_id = b.id
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM seat_number_corrections
    WHERE released_at IS NULL
    GROUP BY showtime_id, row_number, corrected_seat_number
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Correcting legacy seat numbers would create duplicate active seats.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM seat_number_corrections correction
    JOIN booked_seats existing
      ON existing.showtime_id = correction.showtime_id
      AND existing.row_number = correction.row_number
      AND existing.seat_number = correction.corrected_seat_number
      AND existing.released_at IS NULL
      AND existing.id <> correction.seat_id
    WHERE correction.released_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM seat_number_corrections other_correction
        WHERE other_correction.seat_id = existing.id
      )
  ) THEN
    RAISE EXCEPTION
      'Correcting legacy seat numbers conflicts with another active booking.';
  END IF;
END $$;

-- Move affected rows out of the seat-number range first so unique active-seat
-- indexes cannot reject valid swaps while the corrected coordinates are applied.
UPDATE booked_seats bs
SET seat_number = correction.old_seat_number + 1000000
FROM seat_number_corrections correction
WHERE bs.id = correction.seat_id;

UPDATE booked_seats bs
SET seat_number = correction.corrected_seat_number
FROM seat_number_corrections correction
WHERE bs.id = correction.seat_id;

DROP TABLE seat_number_corrections;
