/*
 * Which sign-up field a refusal from POST /auth/join belongs beside.
 *
 * Every desktop sign-up asks for email and phone on an earlier step than the one that creates the
 * account, so a refusal about either has to send the person back to that step — a message attached
 * to a field that is not on screen is a message nobody sees.
 *
 * The server names the field (`field`, with `emailInUse` / `phoneInUse` for "already registered");
 * the sentence is only a fallback for refusals that do not, such as a malformed phone number.
 */
export const SIGNUP_FALLBACK_MESSAGE = "Registration failed. Please try again.";

export function signupRefusal(error, fallback = SIGNUP_FALLBACK_MESSAGE) {
  const data = error?.response?.data || {};
  const message = String(data.message || "").trim() || fallback;

  let field = "";
  if (data.emailInUse || data.field === "email") field = "email";
  else if (data.phoneInUse || data.field === "phone") field = "phone";
  else if (/referral/i.test(message)) field = ""; // "Referral already used for this email." is about the code
  else if (/phone/i.test(message)) field = "phone";
  else if (/email/i.test(message)) field = "email";

  return { field, message };
}
