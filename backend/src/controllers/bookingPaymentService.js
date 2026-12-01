const pool = require("../config/db");

async function markBookingPaidInTransaction(
  client,
  bookingId,
  stripePaymentId = null,
) {
  const result = await client.query(
    "SELECT * FROM bookings WHERE id = $1 FOR UPDATE",
    [bookingId],
  );

  console.log("[PAYMENT] Booking row locked", {
    bookingId,
    status: result.rows[0]?.status,
  });
  const booking = result.rows[0];

  if (!booking) return { ok: false, reason: "not_found" };
  if (booking.status === "paid") {
    return { ok: true, alreadyPaid: true, booking };
  }

  if (!["checkout_locked", "reserved_unpaid"].includes(booking.status)) {
    return { ok: false, reason: "not_payable" };
  }

  if (new Date(booking.expires_at) <= new Date()) {
    await client.query("UPDATE bookings SET status = 'expired' WHERE id = $1", [
      bookingId,
    ]);
    await client.query(
      `UPDATE booked_seats SET released_at = NOW()
       WHERE booking_id = $1 AND released_at IS NULL`,
      [bookingId],
    );
    return { ok: false, reason: "expired" };
  }

  const updated = await client.query(
    `
    UPDATE bookings
    SET status = 'paid',
        expires_at = NULL,
        stripe_payment_id = COALESCE($2, stripe_payment_id)
    WHERE id = $1
    RETURNING *
    `,
    [bookingId, stripePaymentId],
  );

  const paidBooking = updated.rows[0];

  if (paidBooking.user_id) {
    const countResult = await client.query(
      `
      SELECT COUNT(*)::int AS count
      FROM booked_seats
      WHERE booking_id = $1
        AND released_at IS NULL
        AND ticket_type != 'loyalty_10th'
      `,
      [bookingId],
    );

    await client.query(
      `UPDATE users
       SET paid_tickets_count = paid_tickets_count + $1
       WHERE id = $2`,
      [countResult.rows[0].count, paidBooking.user_id],
    );
  }

  return { ok: true, alreadyPaid: false, booking: paidBooking };
}

async function markBookingPaidFromVerifiedStripe(
  bookingId,
  paymentIntentId,
  existingClient = null,
) {
  if (existingClient) {
    return markBookingPaidInTransaction(
      existingClient,
      bookingId,
      paymentIntentId,
    );
  }

  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");

    const result = await markBookingPaidInTransaction(
      client,
      bookingId,
      paymentIntentId,
    );

    await client.query("COMMIT");
    return result;
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("[PAYMENT] Rollback failed:", rollbackError.message);
      }
    }
    console.error("[PAYMENT] markBookingPaidFromVerifiedStripe error:", error);
    throw error;
  } finally {
    if (client) {
      client.release();
    }
  }
}

module.exports = {
  markBookingPaidInTransaction,
  markBookingPaidFromVerifiedStripe,
};