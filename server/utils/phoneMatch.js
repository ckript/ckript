/**
 * When two phone numbers are the same number.
 *
 * Sign-up stores the number as typed, so one handset arrives spelled many ways: "+91 98765 43210",
 * "+919876543210", "098765-43210" and "9876543210" all ring the same phone. Comparing the typed strings
 * would let the same number open a second account just by adding a space, so numbers are compared by
 * their digits, with the Indian prefixes people add or leave off (+91, a leading 0) set aside.
 *
 * A number with another country code is compared on all its digits.
 */

export const phoneDigits = (value) => String(value ?? "").replace(/\D/g, "");

/** The digits that identify the number: an Indian number loses its +91 or trunk 0. */
export const canonicalPhone = (value) => {
  const digits = phoneDigits(value);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
};

/**
 * A pattern matching every stored spelling of the same number — separators anywhere, and for a
 * 10-digit number an optional +91 / 0 in front. Built from digits only, so nothing a user types can
 * reach the regex syntax. Null for something too short to be a phone number.
 */
export const samePhonePattern = (value) => {
  const canonical = canonicalPhone(value);
  if (canonical.length < 7) return null;
  const body = canonical.split("").join("\\D*");
  const prefix = canonical.length === 10 ? "(?:9\\D*1\\D*|0\\D*)?" : "";
  return new RegExp(`^\\D*${prefix}${body}\\D*$`);
};
