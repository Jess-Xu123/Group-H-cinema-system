const AISLE_ROW_NUMBER = 13;

function getSeatRowNumbers(totalRows) {
  const rowCount = Number(totalRows);

  if (!Number.isInteger(rowCount) || rowCount < 1) return [];

  const rows = [];

  for (let row = 1; rows.length < rowCount; row += 1) {
    if (row !== AISLE_ROW_NUMBER) rows.push(row);
  }

  return rows;
}

function isSeatRowNumber(row, totalRows) {
  return getSeatRowNumbers(totalRows).includes(Number(row));
}

function getSeatNumbers(row, seatsPerRow) {
  const rowNumber = Number(row);
  const seatCount = Number(seatsPerRow);

  if (
    !Number.isInteger(rowNumber) ||
    rowNumber < 0 ||
    !Number.isInteger(seatCount) ||
    seatCount <= 0 ||
    rowNumber === AISLE_ROW_NUMBER
  ) {
    return [];
  }

  if (rowNumber === 0) {
    return Array.from({ length: seatCount }, (_, index) => index + 1);
  }

  // Row 13 is omitted, so labels after it are one higher than physical rows.
  const layoutRowNumber =
    rowNumber > AISLE_ROW_NUMBER ? rowNumber - 1 : rowNumber;
  const firstSeat =
    layoutRowNumber === 1
      ? 1
      : layoutRowNumber === 2
        ? seatCount + 1
        : (layoutRowNumber - 1) * seatCount + 2;
  const lastSeat =
    layoutRowNumber === 1
      ? seatCount
      : layoutRowNumber * seatCount + 1;

  if (lastSeat < firstSeat) return [];

  const numbers = Array.from(
    { length: lastSeat - firstSeat + 1 },
    (_, index) => firstSeat + index,
  ).filter((number) => number !== 13);

  return layoutRowNumber % 2 === 0 ? numbers.reverse() : numbers;
}

function isActualSeatNumber(row, seatNumber, seatsPerRow) {
  return getSeatNumbers(row, seatsPerRow).includes(Number(seatNumber));
}

function getBookableSeatCount(totalRows, seatsPerRow) {
  const rowCount = Number(totalRows);

  if (!Number.isInteger(rowCount) || rowCount < 1) return 0;

  return getSeatRowNumbers(rowCount).reduce(
    (count, row) =>
      count +
      getSeatNumbers(row, seatsPerRow).filter(
        (seatNumber) => !(row === 1 && seatNumber === 1),
      ).length,
    0,
  );
}

module.exports = {
  getSeatRowNumbers,
  isSeatRowNumber,
  getSeatNumbers,
  isActualSeatNumber,
  getBookableSeatCount,
};
