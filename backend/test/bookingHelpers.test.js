const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeSeats } = require("../src/services/bookingHelpers");

const hall = {
  total_rows: 10,
  seats_per_row: 10,
  wheelchair_limit: 10,
};

test("normalizes wheelchair spaces as wheelchair tickets on virtual row zero", () => {
  assert.deepEqual(
    normalizeSeats(
      [{ row: 0, seat_number: 3, ticket_type: "wheelchair" }],
      hall,
    ),
    [{ row_number: 0, seat_number: 3, ticket_type: "wheelchair" }],
  );
});

test("rejects wheelchair spaces beyond the hall's configured limit", () => {
  assert.throws(
    () =>
      normalizeSeats(
        [{ row: 0, seat_number: 3, ticket_type: "wheelchair" }],
        { ...hall, wheelchair_limit: 2 },
      ),
    /Invalid seat selection/,
  );
});

test("requires wheelchair ticket type for virtual row-zero seats", () => {
  assert.throws(
    () => normalizeSeats([{ row: 0, seat_number: 1 }], hall),
    /Invalid seat selection/,
  );
});

test("rejects hall accessibility limits above the ten extra seat slots", () => {
  assert.throws(
    () =>
      normalizeSeats(
        [{ row: 0, seat_number: 1, ticket_type: "wheelchair" }],
        { ...hall, wheelchair_limit: 11 },
      ),
    /Invalid seat selection/,
  );
});

test("applies the six-ticket limit to regular and wheelchair seats together", () => {
  const seats = [
    { row: 1, seat_number: 2 },
    ...Array.from({ length: 6 }, (_, index) => ({
      row: 0,
      seat_number: index + 1,
      ticket_type: "wheelchair",
    })),
  ];

  assert.throws(() => normalizeSeats(seats, hall), /Maximum 6 tickets/);
});
