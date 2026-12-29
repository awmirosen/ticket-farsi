export const TICKET_NUMBER_MIN_SEQUENCE = 1;
export const TICKET_NUMBER_MAX_SEQUENCE = 999_999;

const tehranYearFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tehran",
  year: "numeric",
});

/**
 * Returns the Gregorian year in Asia/Tehran.
 *
 * Ticket numbers are scoped by this year even when the server runs in another
 * timezone. The year is formatted as four digits by formatTicketNumber.
 */
export function getTehranTicketYear(date: Date = new Date()): number {
  const yearPart = tehranYearFormatter.formatToParts(date).find((part) => part.type === "year");

  const year = Number(yearPart?.value ?? "NaN");
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError("Could not determine a valid ticket year");
  }

  return year;
}

/** Formats the canonical TF-YYYY-NNNNNN ticket number. */
export function formatTicketNumber(year: number, sequence: number): string {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError("Ticket year must be a four-digit integer");
  }

  if (
    !Number.isInteger(sequence) ||
    sequence < TICKET_NUMBER_MIN_SEQUENCE ||
    sequence > TICKET_NUMBER_MAX_SEQUENCE
  ) {
    throw new RangeError("Ticket sequence must be between 1 and 999999");
  }

  return `TF-${String(year).padStart(4, "0")}-${String(sequence).padStart(6, "0")}`;
}
