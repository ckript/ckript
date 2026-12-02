import User from "../models/User.js";
import { canonicalPhone, samePhonePattern } from "./phoneMatch.js";

/*
 * One phone number, one account. Sign-up and every screen that edits a phone number ask the same
 * question here, so the rule cannot drift between them.
 *
 * `field` names the input to put the message beside, and `phoneInUse` lets a client recognise the
 * refusal without matching the sentence.
 */
export const PHONE_IN_USE = Object.freeze({
  message: "This phone number is already linked to another Ckript account. Use a different number, or log in to that account.",
  field: "phone",
  phoneInUse: true,
});

/* The same refusal for someone already signed in, who has no other account to "log in to". */
export const PHONE_IN_USE_ON_PROFILE = Object.freeze({
  message: "This phone number is already linked to another Ckript account. Please use a different number.",
  field: "phone",
  phoneInUse: true,
});

/*
 * Whether another live account already holds this number, however it was spelled (see phoneMatch.js).
 * Only accounts that finished signing up count: an abandoned sign-up whose email was never verified,
 * or a deleted account, does not hold its number — otherwise one mistyped email would lock a person
 * out of their own phone for good.
 */
export const isPhoneTaken = async (phone, exceptUserId = null) => {
  const pattern = samePhonePattern(phone);
  if (!pattern) return false;
  const owner = await User.exists({
    ...(exceptUserId ? { _id: { $ne: exceptUserId } } : {}),
    phone: { $regex: pattern },
    isDeactivated: { $ne: true },
    $or: [{ emailVerified: true }, { googleId: { $exists: true, $nin: [null, ""] } }],
  });
  return Boolean(owner);
};

/*
 * Whether a profile save actually gives the account a different number. Profile screens send the
 * phone back on every save, so checking an unchanged (or merely respelled) number would stop anyone
 * who already shares a number from saving their profile at all. Clearing the number is not a change
 * that needs checking either.
 */
export const isNewPhoneNumber = (currentPhone, nextPhone) => {
  const next = canonicalPhone(nextPhone);
  return next !== "" && next !== canonicalPhone(currentPhone);
};
