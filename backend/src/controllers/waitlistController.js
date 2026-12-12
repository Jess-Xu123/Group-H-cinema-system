const crypto = require("crypto");
const pool = require("../config/db");
const {
  expireShowtimeBookings,
} = require("../services/bookingExpirationService");
const {
  getSeatRowNumbers,
  getSeatNumbers,
} = require("../services/seatLayout");
const { hashGuestToken } = require("../services/bookingHelpers");
const { sendWaitlistAvailabilityEmail } = require("../services/emailService");

async function notifyWaitlistForShowtime(dbClient, showtimeId) {
  await expireShowtimeBookings(dbClient, showtimeId);

  const hallResult = await dbClient.query(
    `SELECT h.total_rows, h.seats_per_row
     FROM showtimes s
     JOIN halls h ON h.id = s.hall_id
     WHERE s.id = $1`,
    [showtimeId],
  );
  const hall = hallResult.rows[0];
  if (!hall) return [];

  const bookedResult = await dbClient.query(
    `SELECT row_number, seat_number
     FROM booked_seats
     WHERE showtime_id = $1 AND released_at IS NULL`,
    [showtimeId],
  );
  const takenSeats = new Set(
    bookedResult.rows.map(
      (seat) => `${seat.row_number}-${seat.seat_number}`,
    ),
  );
  const hasOpenRegularSeat = getSeatRowNumbers(hall.total_rows).some((row) =>
    getSeatNumbers(row, hall.seats_per_row).some(
      (seat) =>
        !(row === 1 && seat === 1) &&
        !takenSeats.has(`${row}-${seat}`),
    ),
  );

  // Wheelchair-only releases must not notify the regular-seat waitlist.
  if (!hasOpenRegularSeat) return [];

  const { rows } = await dbClient.query(
    `UPDATE premiere_waitlist
     SET is_notified = TRUE
     WHERE showtime_id = $1
       AND is_notified = FALSE
     RETURNING id, customer_email;`,
    [showtimeId],
  );

  if (rows.length > 0) {
    console.log(
      `[Waitlist Alert] Showtime #${showtimeId}: Notified ${rows.map((r) => r.customer_email).join(", ")}`,
    );
  }

  return rows;
}

async function sendWaitlistEmailsForShowtime(showtimeId, notifiedRows) {
  if (!Array.isArray(notifiedRows) || notifiedRows.length === 0) return;

  try {
    const showtimeRes = await pool.query(
      `SELECT
         s.id AS showtime_id,
         s.start_time,
         m.title AS movie_title,
         h.city,
         h.name AS hall_name
       FROM showtimes s
       JOIN movies m ON m.id = s.movie_id
       JOIN halls h ON h.id = s.hall_id
       WHERE s.id = $1`,
      [showtimeId],
    );

    const showtime = showtimeRes.rows[0];
    if (!showtime) return;

    await Promise.allSettled(
      notifiedRows.map((entry) =>
        sendWaitlistAvailabilityEmail({
          customer_email: entry.customer_email,
          showtime_id: showtime.showtime_id,
          movie_title: showtime.movie_title,
          city: showtime.city,
          hall_name: showtime.hall_name,
          start_time: showtime.start_time,
        }).catch((err) =>
          console.error(
            `[Waitlist Email Error] Showtime #${showtimeId} -> ${entry.customer_email}:`,
            err.message,
          ),
        ),
      ),
    );
  } catch (err) {
    console.error(
      `[Waitlist Email Dispatch Error] Showtime #${showtimeId}:`,
      err.message,
    );
  }
}

async function getAdminWaitlist(req, res) {
  try {
    const sql = `
      SELECT
        w.id,
        w.showtime_id,
        w.customer_email,
        w.is_notified,
        w.created_at,
        m.title AS movie_title,
        s.start_time
      FROM premiere_waitlist w
      LEFT JOIN showtimes s ON w.showtime_id = s.id
      LEFT JOIN movies m ON s.movie_id = m.id
      ORDER BY w.created_at ASC, w.id ASC;
    `;
    const { rows } = await pool.query(sql);
    return res.json({ waitlist: rows });
  } catch (err) {
    console.error("Get admin waitlist error:", err);
    return res.status(500).json({ error: err.message });
  }
}

async function notifyWaitlistEntry(req, res) {
  const waitlistId = Number(req.params.id);
  if (!Number.isInteger(waitlistId) || waitlistId < 1) {
    return res.status(400).json({ error: "Invalid waitlist ID." });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE premiere_waitlist SET is_notified = TRUE WHERE id = $1 RETURNING *;`,
      [waitlistId],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Waitlist entry not found." });
    }
    console.log(
      `[Waitlist Alert] Manual alert sent to ${rows[0].customer_email}`,
    );
    sendWaitlistEmailsForShowtime(rows[0].showtime_id, rows);
    return res.json({ message: "Notification sent.", entry: rows[0] });
  } catch (err) {
    return res.status(500).json({ error: "Failed to notify recipient." });
  }
}

async function removeWaitlistEntry(req, res) {
  const waitlistId = Number(req.params.id);
  if (!Number.isInteger(waitlistId) || waitlistId < 1) {
    return res.status(400).json({ error: "Invalid waitlist ID." });
  }

  try {
    const { rows } = await pool.query(
      `DELETE FROM premiere_waitlist WHERE id = $1 RETURNING id;`,
      [waitlistId],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Waitlist entry not found." });
    }
    return res.json({ message: "Removed from waiting list.", id: waitlistId });
  } catch (err) {
    return res.status(500).json({ error: "Failed to remove waitlist entry." });
  }
}

async function assignWaitlistSeat(req, res) {
  const waitlistId = Number(req.params.id);
  if (!Number.isInteger(waitlistId) || waitlistId < 1) {
    return res.status(400).json({ error: "Invalid waitlist ID." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const wlRes = await client.query(
      `SELECT * FROM premiere_waitlist WHERE id = $1 FOR UPDATE;`,
      [waitlistId],
    );
    if (wlRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Waitlist entry not found." });
    }
    const entry = wlRes.rows[0];

    const infoRes = await client.query(
      `SELECT s.start_time, s.is_premiere, m.base_price, h.total_rows, h.seats_per_row
       FROM showtimes s
       JOIN movies m ON s.movie_id = m.id
       JOIN halls h ON s.hall_id = h.id
       WHERE s.id = $1
       FOR UPDATE OF s;`,
      [entry.showtime_id],
    );
    if (infoRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Showtime not found." });
    }
    const info = infoRes.rows[0];

    const startTimeMs = new Date(info.start_time).getTime();
    if (startTimeMs <= Date.now()) {
      await client.query("ROLLBACK");
      return res
        .status(400)
        .json({ error: "This showtime has already started." });
    }

    if (
      info.base_price === null ||
      info.base_price === undefined ||
      !Number.isFinite(Number(info.base_price))
    ) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "This movie does not have a configured ticket price.",
      });
    }

    await expireShowtimeBookings(client, entry.showtime_id);

    const takenRes = await client.query(
      `SELECT row_number, seat_number
       FROM booked_seats
       WHERE showtime_id = $1 AND released_at IS NULL;`,
      [entry.showtime_id],
    );
    const taken = new Set(
      takenRes.rows.map((r) => `${r.row_number}-${r.seat_number}`),
    );

    let openSeat = null;
    for (const r of getSeatRowNumbers(info.total_rows)) {
      if (openSeat) break;
      for (const s of getSeatNumbers(r, info.seats_per_row)) {
        if ((r === 1 && s === 1) || taken.has(`${r}-${s}`)) continue;
        openSeat = { row_number: r, seat_number: s };
        break;
      }
    }

    if (!openSeat) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "No open seats available." });
    }

    const basePriceCents = Math.round(Number(info.base_price) * 100);
    const priceCents = info.is_premiere
      ? Math.round(basePriceCents * 1.15)
      : basePriceCents;
    const price = (priceCents / 100).toFixed(2);

    const userRes = await client.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1);`,
      [entry.customer_email],
    );
    const userId = userRes.rows[0]?.id || null;

    const reservationDeadlineMs = startTimeMs - 2 * 60 * 60 * 1000;
    const canReserveUnpaid =
      Boolean(userId) && reservationDeadlineMs > Date.now();
    const status = canReserveUnpaid ? "reserved_unpaid" : "checkout_locked";
    const expiresAt = canReserveUnpaid
      ? new Date(reservationDeadlineMs)
      : new Date(Math.min(Date.now() + 15 * 60 * 1000, startTimeMs));

    const guestToken = userId ? null : crypto.randomBytes(32).toString("hex");
    const guestTokenHash = guestToken ? hashGuestToken(guestToken) : null;

    const bookRes = await client.query(
      `INSERT INTO bookings (
         user_id, showtime_id, customer_email, total_amount,
         status, expires_at, guest_token_hash
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id;`,
      [
        userId,
        entry.showtime_id,
        entry.customer_email,
        price,
        status,
        expiresAt,
        guestTokenHash,
      ],
    );

    await client.query(
      `INSERT INTO booked_seats (
         booking_id, showtime_id, row_number, seat_number, ticket_type, seat_price
       )
       VALUES ($1, $2, $3, $4, 'normal', $5);`,
      [
        bookRes.rows[0].id,
        entry.showtime_id,
        openSeat.row_number,
        openSeat.seat_number,
        price,
      ],
    );

    await client.query(`DELETE FROM premiere_waitlist WHERE id = $1;`, [
      waitlistId,
    ]);
    await client.query("COMMIT");

    return res.status(201).json({
      message: "Seat assigned.",
      booking_id: bookRes.rows[0].id,
      status,
      expires_at: expiresAt,
      seat: openSeat,
      ...(guestToken ? { guest_checkout_token: guestToken } : {}),
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.code === "23505") {
      return res.status(409).json({
        error: "That seat was just taken. Please try assigning again.",
      });
    }
    console.error("Assign waitlist seat error:", err);
    return res
      .status(500)
      .json({ error: err.message || "Failed to assign seat." });
  } finally {
    client.release();
  }
}

module.exports = {
  notifyWaitlistForShowtime,
  sendWaitlistEmailsForShowtime,
  getAdminWaitlist,
  notifyWaitlistEntry,
  removeWaitlistEntry,
  assignWaitlistSeat,
};