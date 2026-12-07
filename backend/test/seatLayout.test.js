const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getSeatRowNumbers,
  getSeatNumbers,
  isActualSeatNumber,
  isSeatRowNumber,
  getBookableSeatCount,
} = require("../src/services/seatLayout");

test("returns actual seat labels in the visual S-shaped order", () => {
  assert.deepEqual(getSeatNumbers(1, 10), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(
    getSeatNumbers(2, 10),
    [21, 20, 19, 18, 17, 16, 15, 14, 12, 11],
  );
  assert.deepEqual(
    getSeatNumbers(3, 10),
    [22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
  );
  assert.deepEqual(
    getSeatNumbers(5, 10),
    [42, 43, 44, 45, 46, 47, 48, 49, 50, 51],
  );
  assert.deepEqual(
    getSeatNumbers(14, 10),
    [122, 123, 124, 125, 126, 127, 128, 129, 130, 131],
  );
  assert.deepEqual(
    getSeatNumbers(15, 10),
    [141, 140, 139, 138, 137, 136, 135, 134, 133, 132],
  );
  assert.deepEqual(
    getSeatNumbers(21, 10),
    [201, 200, 199, 198, 197, 196, 195, 194, 193, 192],
  );
});

test("validates actual seat labels against their row", () => {
  assert.equal(isActualSeatNumber(0, 1, 10), true);
  assert.equal(isActualSeatNumber(0, 10, 10), true);
  assert.equal(isActualSeatNumber(0, 11, 10), false);
  assert.equal(isActualSeatNumber(2, 21, 10), true);
  assert.equal(isActualSeatNumber(2, 13, 10), false);
  assert.equal(isActualSeatNumber(3, 21, 10), false);
  assert.equal(isActualSeatNumber(13, 131, 10), false);
  assert.equal(isActualSeatNumber(14, 122, 10), true);
  assert.equal(isActualSeatNumber(21, 192, 10), true);
  assert.equal(isActualSeatNumber(20, 192, 10), false);
});

test("keeps the virtual wheelchair row outside regular hall capacity", () => {
  assert.deepEqual(getSeatNumbers(0, 3), [1, 2, 3]);
  assert.equal(getBookableSeatCount(10, 10), 99);
});

test("maps 20 physical rows around the row-13 label gap", () => {
  assert.deepEqual(
    getSeatRowNumbers(10),
    Array.from({ length: 10 }, (_, index) => index + 1),
  );
  assert.deepEqual(
    getSeatNumbers(10, 10),
    [101, 100, 99, 98, 97, 96, 95, 94, 93, 92],
  );
  assert.deepEqual(
    getSeatRowNumbers(20),
    [
      ...Array.from({ length: 12 }, (_, index) => index + 1),
      ...Array.from({ length: 8 }, (_, index) => index + 14),
    ],
  );
  assert.equal(isSeatRowNumber(13, 20), false);
  assert.equal(isSeatRowNumber(21, 20), true);
  assert.equal(isSeatRowNumber(22, 20), false);
  assert.equal(
    getSeatRowNumbers(10).reduce(
      (count, row) => count + getSeatNumbers(row, 10).length,
      0,
    ),
    100,
  );
  assert.equal(
    getSeatRowNumbers(20).reduce(
      (count, row) => count + getSeatNumbers(row, 10).length,
      0,
    ),
    200,
  );
});

test("counts only seats that customers can select on the seat map", () => {
  assert.equal(getBookableSeatCount(10, 10), 99);
  assert.equal(getBookableSeatCount(20, 10), 199);
});
