// Row 0 is an extra wheelchair space, not a numbered auditorium row.
export function formatSeatLabel(seat) {
  const row = Number(seat.row_number ?? seat.row);
  const number = seat.seat_number ?? seat.number ?? seat.position;

  return row === 0
    ? `Accessibility · W${number}`
    : `Row ${row} · Seat ${number}`;
}
