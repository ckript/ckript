import { describe, expect, it } from "vitest";
import { SIGNUP_FALLBACK_MESSAGE, signupRefusal } from "./signupRefusal";

const refusal = (status, data) => ({ response: { status, data } });

describe("signupRefusal", () => {
  it("puts an already-registered email beside the email field", () => {
    expect(signupRefusal(refusal(400, {
      message: "An account with this email already exists. Please log in instead.", field: "email", emailInUse: true,
    }))).toEqual({ field: "email", message: "An account with this email already exists. Please log in instead." });
  });

  it("puts an already-registered phone number beside the phone field", () => {
    const { field, message } = signupRefusal(refusal(409, {
      message: "This phone number is already linked to another Ckript account. Use a different number, or log in to that account.",
      field: "phone",
      phoneInUse: true,
    }));
    expect(field).toBe("phone");
    expect(message).toMatch(/already linked to another Ckript account/);
  });

  it("trusts the server's flag over the wording", () => {
    expect(signupRefusal(refusal(409, { message: "That number belongs to someone else.", phoneInUse: true })).field).toBe("phone");
  });

  it("falls back to the wording for refusals without a field", () => {
    expect(signupRefusal(refusal(400, { message: "Please enter a valid phone number (e.g. +91 00000 00000)" })).field).toBe("phone");
    expect(signupRefusal(refusal(400, { message: "Please provide a valid email address." })).field).toBe("email");
  });

  it("keeps a referral refusal on the form, not on the email field", () => {
    expect(signupRefusal(refusal(400, { message: "Referral already used for this email." })).field).toBe("");
  });

  it("has something to say when the server says nothing", () => {
    expect(signupRefusal(new Error("Network Error"))).toEqual({ field: "", message: SIGNUP_FALLBACK_MESSAGE });
    expect(signupRefusal(new Error("Network Error"), "Account creation failed").message).toBe("Account creation failed");
  });
});
