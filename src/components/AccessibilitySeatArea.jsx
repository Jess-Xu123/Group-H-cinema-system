// Virtual row 0 keeps these extra wheelchair seats independent of numbered rows.
const MAX_WHEELCHAIR_SPACES = 10;

export default function AccessibilitySeatArea({
  wheelchairLimit,
  occupiedKeys,
  selectedKeys,
  strandedGapKeys,
  isBookingClosed,
  onToggleSeat,
}) {
  const spaceCount = Math.min(
    MAX_WHEELCHAIR_SPACES,
    Math.max(0, Math.floor(Number(wheelchairLimit) || 0)),
  );
  const spaceLabel = spaceCount === 1 ? "space" : "spaces";

  if (spaceCount === 0) return null;

  return (
    <section
      id="accessibility-seat-area"
      className="booking-accessibility-area"
      aria-label={`Accessibility area with ${spaceCount} extra wheelchair ${spaceLabel}`}
    >
      <div
        className="booking-accessibility-spaces"
        role="group"
        aria-label="Select a wheelchair space"
      >
        {Array.from({ length: spaceCount }, (_, index) => {
          const spaceNumber = index + 1;
          const key = `0-${spaceNumber}`;
          const isBooked = occupiedKeys.has(key);
          const isSelected = selectedKeys.has(key);
          const isStrandedGap = strandedGapKeys.has(key);

          return (
            <button
              className={`seat booking-accessibility-space ${
                isSelected
                  ? "is-selected"
                  : isBooked
                    ? "is-unavailable"
                    : isStrandedGap
                      ? "seat-gap-warning"
                      : ""
              }`}
              key={key}
              type="button"
              disabled={isBooked || isBookingClosed}
              aria-pressed={isSelected}
              aria-label={`Wheelchair space W${spaceNumber}${
                isBooked
                  ? ", booked"
                  : isSelected
                    ? ", selected"
                    : isStrandedGap
                      ? ", selecting may leave a single space"
                      : ", available"
              }`}
              title={`Wheelchair space W${spaceNumber}`}
              onClick={() => onToggleSeat(0, spaceNumber, spaceNumber)}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 18 18"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M4.68051 8.37C4.14839 8.70893 3.70078 9.165 3.37185 9.70336C3.04292 10.2417 2.84139 10.8481 2.78264 11.4763C2.72389 12.1044 2.80948 12.7377 3.03287 13.3277C3.25626 13.9178 3.61155 14.4489 4.07159 14.8807C4.53163 15.3124 5.08425 15.6333 5.68726 15.8188C6.29026 16.0043 6.92768 16.0495 7.55084 15.9511C8.17401 15.8526 8.76642 15.613 9.28284 15.2506C9.79925 14.8882 10.226 14.4125 10.5305 13.86"
                  strokeWidth="1.71"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="#E3B757"
                />
                <path
                  d="M6.8407 4.32002C7.7354 4.32002 8.4607 3.59472 8.4607 2.70002C8.4607 1.80532 7.7354 1.08002 6.8407 1.08002C5.946 1.08002 5.2207 1.80532 5.2207 2.70002C5.2207 3.59472 5.946 4.32002 6.8407 4.32002Z"
                  fill="#E3B757"
                />
                <path
                  d="M7.38086 7.20001H10.8009"
                  strokeWidth="1.71"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="#E3B757"
                />
                <path
                  d="M6.93066 5.66998L7.65066 10.53H11.6107L14.1307 14.58L16.0207 13.68"
                  strokeWidth="1.98"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="#E3B757"
                />
              </svg>
            </button>
          );
        })}
      </div>
      <p className="booking-accessibility-label">
        Accessibility Area · {spaceCount} extra wheelchair {spaceLabel}
      </p>
    </section>
  );
}
