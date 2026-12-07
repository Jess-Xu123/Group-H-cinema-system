const pool = require("../config/db");
const {
  expireShowtimeBookings,
} = require("../services/bookingExpirationService");
const { sendBookingConfirmationEmail } = require("../services/emailService");
const {
  validId,
  normalizeSeats,
  calculateSeatsPricing,
  triggerBookingConfirmationEmail,
} = require("../services/bookingHelpers");
const { markBookingPaidInTransaction } = require("./bookingPaymentService");

// GET /api/bookings/admin
async function getAdminBookings(req, res) {
  try {
    const result = await pool.query(
      `
      SELECT
        b.id AS booking_id,
        b.user_id,
        u.full_name AS customer_name,
        b.customer_email,
        b.total_amount,
        b.status,
        b.expires_at,
        b.created_at,
        s.id AS showtime_id,
        s.start_time,
        s.is_premiere,
        m.id AS movie_id,
        m.title AS movie_title,
        m.poster_url,
        m.duration_min,
        m.age_rating,
        h.city,
        h.name AS hall_name,
        COALESCE(
          json_agg(
            json_build_object(
              'row_number', bs.row_number,
              'seat_number', bs.seat_number,
              'ticket_type', bs.ticket_type,
              'seat_price', bs.seat_price,
              'released_at', bs.released_at
            )
            ORDER BY bs.row_number, bs.seat_number
          ) FILTER (WHERE bs.id IS NOT NULL),
          '[]'::json
        ) AS seats
      FROM bookings b
      JOIN showtimes s ON s.id = b.showtime_id
      JOIN movies m ON m.id = s.movie_id
      JOIN halls h ON h.id = s.hall_id
      LEFT JOIN users u ON u.id = b.user_id
      LEFT JOIN booked_seats bs ON bs.booking_id = b.id
      GROUP BY b.id, s.id, m.id, h.id, u.id
      ORDER BY b.created_at DESC
      `,
    );

    return res.status(200).json({ bookings: result.rows });
  } catch (error) {
    console.error("Get admin bookings error:", error);
    return res.status(500).json({
      message: "Unable to retrieve bookings.",
    });
  }
}

// POST /api/bookings/:id/offline-payment
async function confirmOfflinePayment(req, res) {
  const bookingId = validId(req.params.id);
  if (!bookingId) {
    return res.status(400).json({ message: "Invalid booking ID." });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT * FROM bookings WHERE id = $1 FOR UPDATE",
      [bookingId],
    );
    const booking = result.rows[0];

    if (!booking) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Booking not found." });
    }

    if (booking.status === "paid") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "This booking has already been paid.",
      });
    }

    if (booking.status !== "reserved_unpaid") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "Only an active unpaid reservation can be confirmed offline.",
      });
    }

    if (new Date(booking.expires_at) <= new Date()) {
      await client.query(
        "UPDATE bookings SET status = 'expired' WHERE id = $1",
        [bookingId],
      );
      await client.query(
        `UPDATE booked_seats SET released_at = NOW()
         WHERE booking_id = $1 AND released_at IS NULL`,
        [bookingId],
      );
      await client.query("COMMIT");
      return res.status(410).json({ message: "This reservation has expired." });
    }

    const paid = await markBookingPaidInTransaction(client, bookingId, null);
    if (!paid.ok) {
      await client.query("ROLLBACK");
      return res
        .status(409)
        .json({ message: "This reservation can no longer be paid." });
    }

    await client.query("COMMIT");

    if (!paid.alreadyPaid) {
      triggerBookingConfirmationEmail(bookingId);
    }

    return res.status(200).json({
      message: "Offline payment confirmed.",
      booking: paid.booking,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Offline payment confirmation error:", error);
    return res
      .status(500)
      .json({ message: "Failed to confirm offline payment." });
  } finally {
    client.release();
  }
}

// POST /api/bookings/staff-offline-purchase
async function createStaffOfflineBooking(req, res) {
  const showtimeId = validId(req.body?.showtime_id);
  const { seats, customer_email } = req.body || {};

  if (!showtimeId) {
    return res
      .status(400)
      .json({ message: "A valid showtime_id is required." });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const showtimeResult = await client.query(
      `
      SELECT
        s.id,
        s.start_time,
        s.is_private_company,
        s.is_premiere,
        m.base_price,
        m.title AS movie_title,
        h.name AS hall_name,
        h.city,
        h.total_rows,
        h.seats_per_row,
        h.wheelchair_limit
      FROM showtimes s
      JOIN movies m ON m.id = s.movie_id
      JOIN halls h ON h.id = s.hall_id
      WHERE s.id = $1
        AND m.is_published = TRUE
      FOR UPDATE OF s
      `,
      [showtimeId],
    );

    const showtime = showtimeResult.rows[0];
    if (!showtime) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Showtime not found." });
    }

    if (showtime.is_private_company) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        message:
          "Individual tickets cannot be sold for a private company screening.",
      });
    }

    if (new Date(showtime.start_time) <= new Date()) {
      await client.query("ROLLBACK");
      return res
        .status(400)
        .json({ message: "This showtime has already started." });
    }

    if (showtime.base_price === null || showtime.base_price === undefined) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "This movie does not have a configured ticket price.",
      });
    }

    await expireShowtimeBookings(client, showtimeId);

    let normalizedSeats;
    try {
      normalizedSeats = normalizeSeats(seats, {
        total_rows: showtime.total_rows,
        seats_per_row: showtime.seats_per_row,
        wheelchair_limit: showtime.wheelchair_limit,
      });
    } catch (validationError) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: validationError.message });
    }

    if (normalizedSeats.some((seat) => seat.ticket_type === "loyalty_10th")) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        message: "Loyalty rewards cannot be applied in staff counter mode.",
      });
    }

    const cleanEmail = String(customer_email || "")
      .trim()
      .toLowerCase();

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        message:
          "Please provide a valid customer email or leave it blank.",
      });
    }

    let customerUserId = null;
    let finalEmail = cleanEmail || "walkin@riocinema.local";

    if (cleanEmail) {
      const userResult = await client.query(
        `
        SELECT id, email
        FROM users
        WHERE LOWER(email) = $1
        FOR UPDATE
        `,
        [cleanEmail],
      );

      if (userResult.rows.length > 0) {
        customerUserId = userResult.rows[0].id;
        finalEmail = userResult.rows[0].email;
      }
    }

    const { seatsWithPrices, totalAmount } = await calculateSeatsPricing(
      client,
      normalizedSeats,
      showtime.base_price,
      Boolean(showtime.is_premiere)
    );

    const bookingResult = await client.query(
      `
      INSERT INTO bookings (
        user_id, showtime_id, customer_email, total_amount,
        status, expires_at
      )
      VALUES ($1, $2, $3, $4, 'paid', NULL)
      RETURNING id, user_id, showtime_id, customer_email,
                total_amount, status, created_at
      `,
      [customerUserId, showtimeId, finalEmail, totalAmount],
    );

    const booking = bookingResult.rows[0];

    for (const seat of seatsWithPrices) {
      await client.query(
        `
        INSERT INTO booked_seats (
          booking_id, showtime_id, row_number, seat_number,
          ticket_type, seat_price
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [
          booking.id,
          showtimeId,
          seat.row_number,
          seat.seat_number,
          seat.ticket_type,
          seat.seatPrice,
        ],
      );
    }

    if (customerUserId) {
      await client.query(
        `
        UPDATE users
        SET paid_tickets_count = COALESCE(paid_tickets_count, 0) + $1
        WHERE id = $2
        `,
        [seatsWithPrices.length, customerUserId],
      );
    }

    await client.query("COMMIT");

    sendBookingConfirmationEmail({
      customer_email: finalEmail,
      booking_id: booking.id,
      movie_title: showtime.movie_title,
      city: showtime.city,
      hall_name: showtime.hall_name,
      start_time: showtime.start_time,
      seats: seatsWithPrices,
      total_amount: booking.total_amount,
    }).catch((err) =>
      console.error(`Mock email error for offline booking #${booking.id}:`, err),
    );

    return res.status(201).json({
      message: "Offline tickets issued successfully.",
      booking: {
        booking_id: booking.id,
        movie_title: showtime.movie_title,
        city: showtime.city,
        hall_name: showtime.hall_name,
        start_time: showtime.start_time,
        total_amount: booking.total_amount,
        seats: seatsWithPrices.map((s) => ({
          row_number: s.row_number,
          seat_number: s.seat_number,
          ticket_type: s.ticket_type,
          seat_price: s.seatPrice,
        })),
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      return res.status(409).json({
        message: "One or more selected seats are already held or booked.",
      });
    }

    if (error.code === "23514") {
      return res.status(400).json({
        message: "Invalid seat selection.",
      });
    }

    console.error("Create staff offline booking error:", error);
    return res
      .status(500)
      .json({ message: "Failed to complete offline ticket purchase." });
  } finally {
    client.release();
  }
}

module.exports = {
  getAdminBookings,
  confirmOfflinePayment,
  createStaffOfflineBooking,
};