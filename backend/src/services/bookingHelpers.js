const crypto = require("crypto");
const pool = require("../config/db");
const { isActualSeatNumber, isSeatRowNumber } = require("./seatLayout");
const { sendBookingConfirmationEmail } = require("./emailService");

const ALLOWED_TICKET_TYPES = new Set([
  "normal",
  "child_under_12",
  "wheelchair",
  "loyalty_10th",
]);
const MAX_WHEELCHAIR_SPACES = 10;

function hashGuestToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function guestTokenMatches(token, storedHash) {
  if (!token || !storedHash) return false;

  const candidate = Buffer.from(hashGuestToken(String(token)), "hex");
  const stored = Buffer.from(storedHash, "hex");

  return (
    candidate.length === stored.length &&
    crypto.timingSafeEqual(candidate, stored)
  );
}

function getGuestToken(req) {
  return (
    req.get("x-guest-checkout-token") || req.body?.guest_checkout_token || null
  );
}

function validId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function getUserEmail(client, userId) {
  const result = await client.query("SELECT email FROM users WHERE id = $1", [
    userId,
  ]);
  return result.rows[0]?.email || null;
}

async function getTicketDiscountSettings(dbClient = pool) {
  const result = await dbClient.query(
    `SELECT setting_key, setting_value
     FROM system_settings
     WHERE setting_key IN (
       'child_ticket_discount_percent',
       'loyalty_ticket_discount_percent'
     )`,
  );

  const values = Object.fromEntries(
    result.rows.map((row) => [row.setting_key, Number(row.setting_value)]),
  );

  return {
    child_ticket_discount_percent: Number.isInteger(
      values.child_ticket_discount_percent,
    )
      ? values.child_ticket_discount_percent
      : 50,
    loyalty_ticket_discount_percent: Number.isInteger(
      values.loyalty_ticket_discount_percent,
    )
      ? values.loyalty_ticket_discount_percent
      : 50,
  };
}

function normalizeSeats(seats, hall) {
  if (!Array.isArray(seats) || seats.length === 0) {
    throw new Error("At least one seat must be selected.");
  }
  if (seats.length > 6) {
    throw new Error("Maximum 6 tickets allowed per booking.");
  }
  const seen = new Set();

  return seats.map((seat) => {
    const row = Number(seat.row_number ?? seat.row);
    const number = Number(seat.seat_number ?? seat.seat ?? seat.number);
    const ticketType = seat.ticket_type || "normal";
    const wheelchairLimit = Number(hall.wheelchair_limit ?? 0);
    const seatCapacity = row === 0 ? wheelchairLimit : hall.seats_per_row;

    if (
      !Number.isInteger(row) ||
      !Number.isInteger(number) ||
      row < 0 ||
      (row !== 0 && !isSeatRowNumber(row, hall.total_rows)) ||
      (row === 0 &&
        (!Number.isInteger(wheelchairLimit) ||
          wheelchairLimit < 0 ||
          wheelchairLimit > MAX_WHEELCHAIR_SPACES ||
          ticketType !== "wheelchair")) ||
          (row !== 0 && ticketType === "wheelchair") ||
      !isActualSeatNumber(row, number, seatCapacity) ||
      (row === 1 && number === 1) ||
      !ALLOWED_TICKET_TYPES.has(ticketType)
    ) {
      throw new Error("Invalid seat selection.");
    }

    const key = `${row}:${number}`;
    if (seen.has(key)) {
      throw new Error("The same seat was selected more than once.");
    }
    seen.add(key);

    return { row_number: row, seat_number: number, ticket_type: ticketType };
  });
}


async function calculateSeatsPricing(dbClient, normalizedSeats, basePrice, isPremiere = false) {
  const rawBasePriceCents = Math.round(Number(basePrice) * 100);
  const basePriceCents = isPremiere
    ? Math.round(rawBasePriceCents * 1.15)
    : rawBasePriceCents;

  const discountSettings = await getTicketDiscountSettings(dbClient);

  const seatsWithPrices = normalizedSeats.map((seat) => {
    let discountPercent = 0;

    if (seat.ticket_type === "child_under_12") {
      discountPercent = discountSettings.child_ticket_discount_percent;
    } else if (seat.ticket_type === "loyalty_10th") {
      discountPercent = discountSettings.loyalty_ticket_discount_percent;
    }

    const priceCents = Math.round(
      (basePriceCents * (100 - discountPercent)) / 100,
    );

    return {
      ...seat,
      seatPrice: (priceCents / 100).toFixed(2),
      priceCents,
    };
  });

  const totalAmountCents = seatsWithPrices.reduce(
    (total, seat) => total + seat.priceCents,
    0,
  );

  return {
    seatsWithPrices,
    totalAmount: (totalAmountCents / 100).toFixed(2),
  };
}

async function triggerBookingConfirmationEmail(bookingId) {
  try {
    const detailResult = await pool.query(
      `
      SELECT
        b.id AS booking_id,
        b.customer_email,
        b.total_amount,
        m.title AS movie_title,
        h.city,
        h.name AS hall_name,
        s.start_time
      FROM bookings b
      JOIN showtimes s ON s.id = b.showtime_id
      JOIN movies m ON m.id = s.movie_id
      JOIN halls h ON h.id = s.hall_id
      WHERE b.id = $1
      `,
      [bookingId],
    );

    if (detailResult.rows.length === 0) return;

    const seatsResult = await pool.query(
      `
      SELECT row_number, seat_number, ticket_type, seat_price
      FROM booked_seats
      WHERE booking_id = $1 AND released_at IS NULL
      ORDER BY row_number ASC, seat_number ASC
      `,
      [bookingId],
    );

    await sendBookingConfirmationEmail({
      ...detailResult.rows[0],
      seats: seatsResult.rows,
    });
  } catch (err) {
    console.error(`Mock email error for booking #${bookingId}:`, err);
  }
}

module.exports = {
  hashGuestToken,
  guestTokenMatches,
  getGuestToken,
  validId,
  getUserEmail,
  getTicketDiscountSettings,
  normalizeSeats,
  calculateSeatsPricing,
  triggerBookingConfirmationEmail,
};