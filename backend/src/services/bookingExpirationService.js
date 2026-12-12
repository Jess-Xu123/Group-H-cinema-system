const pool = require("../config/db");

async function expireStripeSessionsForBookings(bookingIds) {
  if (!bookingIds?.length || !process.env.STRIPE_SECRET_KEY) return;

  try {
    const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
    const { rows } = await pool.query(
      `
      SELECT id, stripe_checkout_session_id
      FROM stripe_payment_attempts
      WHERE booking_id = ANY($1::int[])
        AND status = 'created'
        AND stripe_checkout_session_id IS NOT NULL
      `,
      [bookingIds]
    );

    for (const attempt of rows) {
      try {
        await stripe.checkout.sessions.expire(attempt.stripe_checkout_session_id);
        await pool.query(
          `
          UPDATE stripe_payment_attempts
          SET status = 'expired',
              updated_at = NOW()
          WHERE id = $1
            AND status = 'created'
          `,
          [attempt.id]
        );
      } catch (err) {
        console.warn(
          `[STRIPE] Could not expire session ${attempt.stripe_checkout_session_id}:`,
          err.message
        );
      }
    }
  } catch (err) {
    console.error("[STRIPE] Failed to look up sessions to expire:", err.message);
  }
}

// Must be called inside an existing transaction.
// Locking booking rows prevents expiration racing with payment/reservation updates.
async function expireShowtimeBookings(client, showtimeId) {
  const result = await client.query(
    `
    SELECT id
    FROM bookings
    WHERE showtime_id = $1
      AND status IN ('checkout_locked', 'reserved_unpaid')
      AND expires_at <= NOW()
    FOR UPDATE SKIP LOCKED
    `,
    [showtimeId]
  );


  for (const row of result.rows) {
    const expired = await client.query(
      `
      UPDATE bookings
      SET status = 'expired'
      WHERE id = $1
        AND status IN ('checkout_locked', 'reserved_unpaid')
        AND expires_at <= NOW()
      RETURNING id
      `,
      [row.id]
    );

    if (expired.rowCount > 0) {
      await client.query(
        `
        UPDATE booked_seats
        SET released_at = NOW()
        WHERE booking_id = $1
          AND released_at IS NULL
        `,
        [row.id]
      );
    }
  }

  return result.rowCount;
}

// Periodic batch cleanup. Historical bookings and seats are never deleted.
async function expireExpiredBookings(batchSize = 100) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `
      SELECT id, showtime_id
      FROM bookings
      WHERE status IN ('checkout_locked', 'reserved_unpaid')
        AND expires_at <= NOW()
      ORDER BY expires_at ASC
      LIMIT $1
      FOR UPDATE SKIP LOCKED
      `,
      [batchSize]
    );

    const expiredBookingIds = [];
    const expiredShowtimeIds = new Set();

    for (const row of result.rows) {
      const expired = await client.query(
        `
        UPDATE bookings
        SET status = 'expired'
        WHERE id = $1
          AND status IN ('checkout_locked', 'reserved_unpaid')
          AND expires_at <= NOW()
        RETURNING id
        `,
        [row.id]
      );

      if (expired.rowCount > 0) {
        expiredBookingIds.push(row.id);
        expiredShowtimeIds.add(row.showtime_id);
        await client.query(
          `
          UPDATE booked_seats
          SET released_at = NOW()
          WHERE booking_id = $1
            AND released_at IS NULL
          `,
          [row.id]
        );
      }
    }

    const {
      notifyWaitlistForShowtime,
      sendWaitlistEmailsForShowtime,
    } = require("../controllers/waitlistController");

    const waitlistDispatches = [];
    for (const showtimeId of expiredShowtimeIds) {
      const notifiedRows = await notifyWaitlistForShowtime(client, showtimeId);
      if (notifiedRows.length > 0) {
        waitlistDispatches.push({ showtimeId, notifiedRows });
      }
    }

    await client.query("COMMIT");
    await expireStripeSessionsForBookings(expiredBookingIds);

    for (const { showtimeId, notifiedRows } of waitlistDispatches) {
      sendWaitlistEmailsForShowtime(showtimeId, notifiedRows);
    }

    return result.rowCount;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  expireShowtimeBookings,
  expireExpiredBookings,
  expireStripeSessionsForBookings,
};
