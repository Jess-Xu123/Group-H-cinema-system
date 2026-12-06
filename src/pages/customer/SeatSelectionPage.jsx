import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import BookingProgress from "../../components/BookingProgress";
import AccessibilitySeatArea from "../../components/AccessibilitySeatArea";
import Footer from "../../components/Footer";
import Navbar from "../../components/Navbar";
import { getShowtimeSeats, 
  joinShowtimeWaitlist, 
  getEffectiveBasePriceCents 
} from "../../api/cinemaApi";
import { useAuth } from "../../context/AuthContext";
import { useCinemaLocation } from "../../context/CinemaLocationContext";
import { createStaffOfflineBooking } from "../../api/bookingApi";
import { formatSeatLabel } from "../../utils/seatLabel";
import "../../css/Showtimes.css";
import "../../css/BookingPanels.css";
import "../../css/SeatSelection.css";
import "../../css/BookingFlow.css";

const MAX_TICKETS_PER_BOOKING = 6;
const SEAT_LIMIT_NOTICE =
  "You can book up to 6 tickets per order. For more tickets, please contact the cinema or create another order.";

function formatTime(value) {
  return new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

// time for opening door and ad info
function formatOffsetTime(value, offsetMinutes) {
  const date = new Date(new Date(value).getTime() + offsetMinutes * 60 * 1000);
  return formatTime(date);
}

// Unique seat key
function seatKey(row, seat) {
  return `${row}-${seat}`;
}

function selectedSeatNumber(seat) {
  return seat.seat_number ?? seat.number;
}

function getSeatRowNumbers(totalRows) {
  const rowCount = Number(totalRows);
  const rows = [];

  if (!Number.isInteger(rowCount) || rowCount < 1) return rows;

  for (let row = 1; rows.length < rowCount; row += 1) {
    if (row !== 13) rows.push(row);
  }

  return rows;
}

function getSeatNumbers(row, seatsPerRow) {
  if (row === 0) {
    return Array.from({ length: seatsPerRow }, (_, index) => index + 1);
  }

  // Row 13 is omitted, so labels after it are one higher than physical rows.
  const layoutRow = row > 13 ? row - 1 : row;
  const firstSeat =
    layoutRow === 1
      ? 1
      : layoutRow === 2
        ? seatsPerRow + 1
        : (layoutRow - 1) * seatsPerRow + 2;
  const lastSeat = layoutRow === 1 ? seatsPerRow : layoutRow * seatsPerRow + 1;
  const numbers = Array.from(
    { length: lastSeat - firstSeat + 1 },
    (_, index) => firstSeat + index,
  ).filter((number) => number !== 13);

  return layoutRow % 2 === 0 ? numbers.reverse() : numbers;
}

export default function SeatSelectionPage() {
  const { showtimeId } = useParams();
  const navigate = useNavigate();
  const { state: navigationState } = useLocation();
  const { setCurrentLocation } = useCinemaLocation();
  const [screening, setScreening] = useState(null);
  const [bookedSeats, setBookedSeats] = useState([]);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [loadedShowtimeId, setLoadedShowtimeId] = useState(null);
  const [error, setError] = useState(null);
  const [waitlistEmail, setWaitlistEmail] = useState("");
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistStatus, setWaitlistStatus] = useState(null);
  const [seatLimitNotice, setSeatLimitNotice] = useState("");
  const isLoading = loadedShowtimeId !== showtimeId;
  const currentError = error?.showtimeId === showtimeId ? error.message : "";

  const { user } = useAuth();
  const isStaffOrAdmin = user?.role === "staff" || user?.role === "admin";
  const isPosMode = Boolean(navigationState?.isPosMode && isStaffOrAdmin);
  const [customerEmail, setCustomerEmail] = useState("");
  const [isSubmittingPos, setIsSubmittingPos] = useState(false);
  const [posError, setPosError] = useState("");

  //Call getShowtimeSeats to get screenings, booked seats, selected seats
  useEffect(() => {
    const controller = new AbortController();

    getShowtimeSeats(showtimeId, controller.signal)
      .then(({ screening: result, bookedSeats: unavailable }) => {
        if (controller.signal.aborted) return;
        setScreening(result);
        setCurrentLocation(result.city);
        setBookedSeats(unavailable);
        const restoredSeats =
          String(navigationState?.screening?.showtime_id) === showtimeId
            ? navigationState.selectedSeats || []
            : [];
        setSelectedSeats(restoredSeats.slice(0, MAX_TICKETS_PER_BOOKING));
        setSeatLimitNotice(
          restoredSeats.length > MAX_TICKETS_PER_BOOKING
            ? SEAT_LIMIT_NOTICE
            : "",
        );
        setError(null);
        setLoadedShowtimeId(showtimeId);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError({ showtimeId, message: requestError.message });
          setLoadedShowtimeId(showtimeId);
        }
      });

    return () => controller.abort();
  }, [navigationState, showtimeId]);

  //useMemo indexing booked seats and selected seats
  const occupiedKeys = useMemo(
    () =>
      new Set(
        bookedSeats.map((seat) =>
          seatKey(Number(seat.row_number), Number(seat.seat_number)),
        ),
      ),
    [bookedSeats],
  );
  const selectedKeys = useMemo(
    () =>
      new Set(
        selectedSeats.map((seat) =>
          seatKey(seat.row, seat.position ?? selectedSeatNumber(seat)),
        ),
      ),
    [selectedSeats],
  );

  const strandedGapKeys = useMemo(() => {
    const gaps = new Set();
    if (!screening || selectedSeats.length === 0) return gaps;

    const seatsPerRow = Number(screening.seats_per_row) || 10;
    const wheelchairLimit = Math.min(
      10,
      Math.max(0, Number(screening.wheelchair_limit) || 0),
    );

    const isTaken = (row, pos) => {
      const rowCapacity = row === 0 ? wheelchairLimit : seatsPerRow;
      const rowNumbers = getSeatNumbers(row, rowCapacity);
      if (pos < 1 || pos > rowNumbers.length) return true;
      const num = rowNumbers[pos - 1];
      return (
        occupiedKeys.has(seatKey(row, num)) ||
        selectedKeys.has(seatKey(row, pos)) ||
        (row === 1 && num === 1)
      );
    };
    const activeRows = new Set(selectedSeats.map((seat) => seat.row));

    activeRows.forEach((row) => {
      const rowCapacity = row === 0 ? wheelchairLimit : seatsPerRow;
      for (let pos = 1; pos <= rowCapacity; pos++) {
        if (isTaken(row, pos)) continue;

        const leftBlocked = isTaken(row, pos - 1);
        const rightBlocked = isTaken(row, pos + 1);
        const touchesSelection =
          selectedKeys.has(seatKey(row, pos - 1)) ||
          selectedKeys.has(seatKey(row, pos + 1));

        if (leftBlocked && rightBlocked && touchesSelection) {
          gaps.add(seatKey(row, pos));
        }
      }
    });

    return gaps;
  }, [screening, selectedSeats, occupiedKeys, selectedKeys]);

  const effectiveUnitPriceCents = screening
    ? getEffectiveBasePriceCents(screening.base_price, screening.is_premiere) || 0
    : 0;

  const total = (effectiveUnitPriceCents * selectedSeats.length) / 100;

  function toggleSeat(row, position, number) {
    if (isBookingClosed) return;

    const key = seatKey(row, position);
    const dbSeatKey = seatKey(row, number);
    // Keep the reserved standard seat unavailable.
    if (occupiedKeys.has(dbSeatKey) || (row === 1 && position === 1)) return;

    const alreadySelected = selectedKeys.has(key);
    if (!alreadySelected && selectedSeats.length >= MAX_TICKETS_PER_BOOKING) {
      setSeatLimitNotice(SEAT_LIMIT_NOTICE);
      return;
    }
    setSeatLimitNotice("");

    setSelectedSeats((current) =>
      current.some(
        (seat) =>
          seatKey(seat.row, seat.position ?? selectedSeatNumber(seat)) === key,
      )
        ? current.filter(
            (seat) =>
              seatKey(seat.row, seat.position ?? selectedSeatNumber(seat)) !==
              key,
          )
        : [
            ...current,
            {
              row,
              seat_number: number,
              position,
              ticket_type: row === 0 ? "wheelchair" : "normal",
            },
          ],
    );
  }

  function continueToCheckout() {
    navigate("/checkout", {
      state: {
        screening,
        selectedSeats,
        total,
      },
    });
  }

  // staff/admin offline purchase
  async function handleOfflinePurchase() {
    if (selectedSeats.length === 0) return;

    setIsSubmittingPos(true);
    setPosError("");

    try {
      const result = await createStaffOfflineBooking({
        showtime_id: showtimeId,
        seats: selectedSeats.map((seat) => ({
          row_number: seat.row,
          seat_number: selectedSeatNumber(seat),
          ticket_type: seat.ticket_type || "normal",
        })),
        customer_email: customerEmail,
      });

      navigate("/booking-success", {
        state: {
          offlineBooking: result.booking,
          isStaffPos: true,
        },
      });
    } catch (err) {
      setPosError(err.message || "Failed to issue offline tickets.");
    } finally {
      setIsSubmittingPos(false);
    }
  }

  // Ordinary seat availability controls waitlisting; row-zero spaces are counted separately.
  const hasOpenSeat = screening
    ? getSeatRowNumbers(screening.total_rows).some((row) =>
        getSeatNumbers(row, Number(screening.seats_per_row)).some(
          (num) =>
            !occupiedKeys.has(seatKey(row, num)) && !(row === 1 && num === 1),
        ),
      )
    : true;
  const wheelchairSeatCount = Math.min(
    10,
    Math.max(0, Number(screening?.wheelchair_limit) || 0),
  );
  const availableWheelchairCount = Array.from(
    { length: wheelchairSeatCount },
    (_, index) => index + 1,
  ).filter((number) => !occupiedKeys.has(seatKey(0, number))).length;
  const isSoldOut = Boolean(screening && !hasOpenSeat);
  const isPastScreening = Boolean(
    screening?.start_time && new Date(screening.start_time) <= new Date(),
  );
  const isPrivateScreening = Boolean(screening?.is_private);
  const isBookingClosed = isPastScreening || isPrivateScreening;

  async function handleJoinWaitlist(event) {
    event.preventDefault();
    setWaitlistLoading(true);
    setWaitlistStatus(null);
    try {
      const result = await joinShowtimeWaitlist(showtimeId, waitlistEmail);
      setWaitlistStatus({ type: "success", text: result.message });
      setWaitlistEmail("");
    } catch (err) {
      setWaitlistStatus({ type: "error", text: err.message });
    } finally {
      setWaitlistLoading(false);
    }
  }

  return (
    <div className="cinema-page">
      <Navbar />
      <main className="seat-selection-page rio-container">
        <div className="booking-flow-topbar">
          <Link className="booking-back-link" to="/showtimes">
            ← Back to screening
          </Link>
          <BookingProgress activeStep={2} />
        </div>

        {isLoading && (
          <p className="showtimes-feedback" role="status">
            Loading seat map…
          </p>
        )}
        {currentError && (
          <p className="showtimes-feedback showtimes-error" role="alert">
            {currentError}
          </p>
        )}

        {screening && !isLoading && !currentError && (
          <>
            <header className="booking-flow-heading">
              <div>
                <p className="cinema-eyebrow">MAKE YOURSELF COMFORTABLE</p>
                <h1>Find your favourite seats.</h1>
                <p className="booking-flow-movie-title">
                  {screening.movie_title}
                </p>
              </div>
              <p className="booking-flow-screening-meta">
                {screening.city} ·{" "}
                {screening.start_time &&
                  new Intl.DateTimeFormat("en", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  }).format(new Date(screening.start_time))}
                {" · "}
                {formatTime(screening.start_time)} · {screening.hall_name}
                <br />
                Door opens at {formatOffsetTime(screening.start_time, -35)} ·
                Ads {formatOffsetTime(screening.start_time, -20)}
              </p>
            </header>

            {isPosMode && (
              <div className="pos-mode-banner" role="status">
                <span>
                  Staff Counter Mode · Direct Offline Ticketing (No Stripe
                  Checkout)
                </span>
                <span className="pos-mode-operator">
                  Operator: {user?.email}
                </span>
              </div>
            )}

            <div className="seat-selection-layout">
              <section
                className="seat-map-panel booking-seat-panel"
                aria-label="Seat selection"
              >
                <div className="booking-seat-heading">
                  <span>Choose your seats</span>
                  <span className="booking-seat-hint">
                    Select available seats below
                  </span>
                </div>
                <div className="seat-legend" aria-label="Seat status legend">
                  <span>
                    <i className="seat-legend-available" /> Available
                  </span>
                  <span>
                    <i className="seat-legend-selected" /> Selected
                  </span>
                  <span>
                    <i className="seat-legend-occupied" /> Unavailable
                  </span>
                </div>
                <div className="booking-seat-entrances">
                  <span>← Rear entrance</span>
                  <span>Rear entrance →</span>
                </div>
                <div className="seat-grid">
                  {[...getSeatRowNumbers(screening.total_rows)]
                    .reverse()
                    .map((row) => (
                      <div className="seat-row" key={row}>
                        <span className="seat-row-label">{row}</span>
                        {getSeatNumbers(
                          row,
                          Number(screening.seats_per_row),
                        ).map((number, index) => {
                          const position = index + 1;
                          const dbSeatKey = seatKey(row, number);

                          const key = seatKey(row, position);
                          const isBooked = occupiedKeys.has(dbSeatKey);
                          const isReservedSeat = row === 1 && position === 1;
                          const isSelected = selectedKeys.has(key);
                          const unavailable = isBooked || isReservedSeat;
                          const isStrandedGap = strandedGapKeys.has(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              className={`seat ${
                                isSelected
                                  ? "is-selected"
                                  : unavailable
                                    ? "is-unavailable"
                                    : isStrandedGap
                                      ? "seat-gap-warning"
                                      : ""
                              }`}
                              disabled={unavailable || isBookingClosed}
                              aria-pressed={isSelected}
                              aria-label={`Row ${row}, seat ${number}${
                                isBooked
                                  ? ", booked"
                                  : isReservedSeat
                                    ? ", reserved"
                                    : isSelected
                                      ? ", selected"
                                      : ", available"
                              }`}
                              onClick={() => toggleSeat(row, position, number)}
                            >
                              {number}
                            </button>
                          );
                        })}
                        <span className="seat-row-label">{row}</span>
                      </div>
                    ))}
                </div>
                {/* In mirror-down order, this area sits between row 1 and the screen. */}
                <AccessibilitySeatArea
                  wheelchairLimit={screening.wheelchair_limit}
                  occupiedKeys={occupiedKeys}
                  selectedKeys={selectedKeys}
                  strandedGapKeys={strandedGapKeys}
                  isBookingClosed={isBookingClosed}
                  onToggleSeat={toggleSeat}
                />
                <div
                  className="seat-screen"
                  aria-hidden="true"
                  style={{ transform: "scaleY(-1)" }}
                />
                <p className="seat-screen-label">SCREEN · FRONT</p>
              </section>

              {/* Movie summary section */}
              <aside className="seat-order-panel booking-order-panel">
                <h2>Your evening at Rio</h2>
                <div className="booking-order-movie">
                  {screening.poster_url && (
                    <img src={screening.poster_url} alt="" />
                  )}
                  <div>
                    <h3>{screening.movie_title}</h3>
                    {screening.is_premiere && (
                      <p className="showtime-premiere-badge">Premiere (+15%)</p>
                    )}
                    <p>
                      {screening.city} · {screening.hall_name}
                    </p>
                    <p>
                      {new Intl.DateTimeFormat("en", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }).format(new Date(screening.start_time))}{" "}
                      · {formatTime(screening.start_time)}
                    </p>
                  </div>
                </div>
                <div className="seat-order-divider" />
                {seatLimitNotice && (
                  <p
                    className="showtimes-feedback showtimes-error"
                    role="alert"
                  >
                    {seatLimitNotice}
                  </p>
                )}
                <p className="seat-order-count">
                  {selectedSeats.length}{" "}
                  {selectedSeats.length === 1 ? "ticket" : "tickets"}
                </p>
                {selectedSeats.map((seat) => (
                  <div
                    className="checkout-ticket-item"
                    key={seatKey(seat.row, selectedSeatNumber(seat))}
                  >
                    <div className="checkout-ticket-heading">
                      <strong>
                        {formatSeatLabel(seat)}
                      </strong>

                      <span>€{(effectiveUnitPriceCents / 100).toFixed(2)}</span>
                    </div>
                  </div>
                ))}
                {selectedSeats.length === 0 && (
                  <p className="booking-order-empty">
                    Choose a seat to see it in your order.
                  </p>
                )}
                <div className="seat-order-total">
                  <span>Total</span>
                  <strong>€ {total.toFixed(2)}</strong>
                </div>
                {isPrivateScreening ? (
                  <p
                    className="showtimes-feedback showtimes-error"
                    role="alert"
                  >
                    This is a private company screening. Individual ticket sales
                    are disabled.
                  </p>
                ) : isPastScreening ? (
                  <p
                    className="showtimes-feedback showtimes-error"
                    role="alert"
                  >
                    This screening has already started or ended. Ticket sales
                    are closed.
                  </p>
                ) : (
                  selectedSeats.length > 0 &&
                  selectedSeats.length <= MAX_TICKETS_PER_BOOKING &&
                  (isPosMode ? (
                    <div className="pos-checkout-box">
                      <label
                        className="pos-customer-label"
                        htmlFor="pos-customer-email"
                      >
                        Customer Email (optional, for loyalty points)
                      </label>
                      <input
                        id="pos-customer-email"
                        name="customerEmail"
                        type="email"
                        className="pos-customer-input"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="Leave blank for walk-in guest"
                      />

                      {posError && (
                        <p
                          className="showtimes-feedback showtimes-error pos-error-text"
                          role="alert"
                        >
                          {posError}
                        </p>
                      )}

                      <button
                        className="movie-select-seats"
                        type="button"
                        disabled={isSubmittingPos}
                        onClick={handleOfflinePurchase}
                      >
                        {isSubmittingPos
                          ? "Issuing tickets..."
                          : `Confirm Offline Payment · €${total.toFixed(2)}`}
                      </button>
                    </div>
                  ) : (
                    <button
                      className="movie-select-seats"
                      type="button"
                      onClick={continueToCheckout}
                    >
                      Continue to checkout <span aria-hidden="true">→</span>
                    </button>
                  ))
                )}

                {isSoldOut && (
                  <div className="waitlist-box">
                    <h3>Regular Seats Sold Out — Join Waitlist</h3>
                    <p>
                      {availableWheelchairCount > 0
                        ? `${availableWheelchairCount} extra wheelchair ${
                            availableWheelchairCount === 1 ? "space is" : "spaces are"
                          } still available. Select one in the seat map to buy it, or join the waitlist for a regular seat.`
                        : "No wheelchair spaces are available. Enter your email to get an alert if a regular seat opens up."}
                    </p>
                    <form
                      className="waitlist-form"
                      onSubmit={handleJoinWaitlist}
                    >
                      <input
                        type="email"
                        required
                        placeholder="you@example.com"
                        value={waitlistEmail}
                        onChange={(e) => setWaitlistEmail(e.target.value)}
                      />
                      <button
                        className="movie-select-seats"
                        type="submit"
                        disabled={waitlistLoading}
                      >
                        {waitlistLoading ? "Joining..." : "Join Waitlist"}
                      </button>
                    </form>
                    {waitlistStatus && (
                      <p className="waitlist-status" role="status">
                        {waitlistStatus.text}
                      </p>
                    )}
                  </div>
                )}

                {/* Reminder in the summary section */}
                <div className="booking-order-guidance">
                  {selectedSeats.length > 0 ? (
                    <p>
                      You can review your selected seats before payment.{" "}
                      {selectedSeats.length}/6 tickets selected for this
                      booking.
                    </p>
                  ) : (
                    <p>
                      Select seats in the map. Your ticket count and total
                      update here before checkout.
                    </p>
                  )}

                  <p className="booking-order-terms">
                    No account needed to purchase. Seats are held for up to 15
                    minutes during payment.
                    <br />
                    Reserve &amp; pay later: login required. Claim your tickets
                    2 hours before the movie starts, or the reservation is
                    released. Unpaid reservations can be cancelled.
                    <br />
                    If a show is full, join the waiting list for availability
                    alerts.
                  </p>
                </div>
              </aside>
            </div>
            <p className="booking-seat-instructions">
              Click any available seat, including wheelchair spaces, to select
              or deselect it. Booked seats are unavailable.
            </p>
          </>
        )}
      </main>
      <Footer compact />
    </div>
  );
}
