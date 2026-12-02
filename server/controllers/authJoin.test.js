// Sign-up refusals for an email or phone number that is already registered: what the person is told,
// and that a number counts as taken however it is spelled. The User model is stubbed with a small
// in-memory set of accounts, so this runs the real handler without a database.
import { test, describe, mock, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import User from "../models/User.js";
import { join } from "./authController.js";

const PASSWORD = "Str0ng!Passw0rd";

let users;
let created;

/** Just enough of MongoDB's filter language for the queries sign-up makes. */
const pick = (doc, path) => path.split(".").reduce((value, key) => value?.[key], doc);
const matches = (doc, filter) => Object.entries(filter).every(([key, cond]) => {
  if (key === "$or") return cond.some((branch) => matches(doc, branch));
  const actual = pick(doc, key);
  if (cond && typeof cond === "object" && !(cond instanceof RegExp)) {
    if ("$regex" in cond) return typeof actual === "string" && cond.$regex.test(actual);
    if ("$ne" in cond) return String(actual) !== String(cond.$ne);
    if ("$exists" in cond) {
      if ((actual !== undefined) !== cond.$exists) return false;
      return !(cond.$nin || []).includes(actual);
    }
  }
  return actual === cond;
});

const respond = () => ({
  statusCode: 200,
  body: undefined,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const signUp = async (body) => {
  const res = respond();
  await join({ body: { name: "Asha Rao", password: PASSWORD, role: "creator", ...body }, headers: {}, ip: "127.0.0.1" }, res);
  return res;
};

beforeEach(() => {
  users = [
    { _id: "u-verified", email: "taken@example.com", emailVerified: true, phone: "+91 98765 43210" },
    { _id: "u-abandoned", email: "typo@example.con", emailVerified: false, phone: "+91 90000 11111" },
    { _id: "u-deleted", email: "gone@example.com", emailVerified: true, isDeactivated: true, phone: "9888877777" },
    { _id: "u-google", email: "g@example.com", emailVerified: false, googleId: "g-123", phone: "+1 415 555 0100" },
  ];
  created = [];
  mock.method(User, "findOne", async (filter) => users.find((u) => matches(u, filter)) || null);
  mock.method(User, "exists", async (filter) => {
    const hit = users.find((u) => matches(u, filter));
    return hit ? { _id: hit._id } : null;
  });
  // Reaching create means every refusal was passed. Stop there: what follows (codes, sessions) is
  // not what these tests are about, and it would need the database.
  mock.method(User, "create", async (doc) => {
    created.push(doc);
    throw new Error("stop: create reached");
  });
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
  mock.method(console, "warn", () => {});
});

afterEach(() => mock.restoreAll());

describe("sign-up with an email that is already registered", () => {
  test("is refused with a message that says so and points at log in", async () => {
    const res = await signUp({ email: "Taken@Example.com" });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "An account with this email already exists. Please log in instead.");
    assert.equal(res.body.field, "email");
    assert.equal(res.body.emailInUse, true);
    assert.equal(created.length, 0);
  });

  test("a race past the lookup is caught by the unique index and gets the same message", async () => {
    User.create.mock.mockImplementation(async () => {
      throw Object.assign(new Error("E11000 duplicate key error collection: ckript.users index: email_1"), {
        code: 11000, keyPattern: { email: 1 },
      });
    });
    const res = await signUp({ email: "new@example.com" });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.emailInUse, true);
    assert.doesNotMatch(JSON.stringify(res.body), /E11000|duplicate key|users/);
  });
});

describe("sign-up with a phone number that is already registered", () => {
  test("is refused however the number is spelled", async () => {
    for (const phone of ["+91 98765 43210", "+919876543210", "098765-43210", "9876543210"]) {
      const res = await signUp({ email: `new-${phone.replace(/\D/g, "")}@example.com`, phone });
      assert.equal(res.statusCode, 409, phone);
      assert.equal(res.body.message, "This phone number is already linked to another Ckript account. Use a different number, or log in to that account.");
      assert.equal(res.body.field, "phone");
      assert.equal(res.body.phoneInUse, true);
    }
    assert.equal(created.length, 0);
  });

  test("a number on a Google account counts as taken", async () => {
    const res = await signUp({ email: "new@example.com", phone: "+1 415-555-0100" });
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.phoneInUse, true);
  });

  test("a number left on an abandoned, never-verified sign-up does not block its owner", async () => {
    const res = await signUp({ email: "real@example.com", phone: "9000011111" });
    assert.notEqual(res.statusCode, 409);
    assert.equal(created.length, 1);
  });

  test("a number on a deleted account is free again", async () => {
    const res = await signUp({ email: "real@example.com", phone: "+91 98888 77777" });
    assert.notEqual(res.statusCode, 409);
    assert.equal(created.length, 1);
  });

  test("an unused number goes through", async () => {
    const res = await signUp({ email: "real@example.com", phone: "+91 91234 56789" });
    assert.notEqual(res.statusCode, 409);
    assert.equal(created.length, 1);
  });

  test("an email registered AND a number taken: the email refusal comes first", async () => {
    const res = await signUp({ email: "taken@example.com", phone: "+91 98765 43210" });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.emailInUse, true);
  });
});

describe("finishing an earlier, unverified sign-up", () => {
  test("cannot take another account's number", async () => {
    const res = await signUp({ email: "typo@example.con", phone: "98765 43210" });
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.phoneInUse, true);
  });

  test("keeps its own number without tripping over itself", async () => {
    // Its own record must not count as "another account". A resend cool-down is the first thing
    // after the phone check, so reaching it proves the check passed.
    const own = users.find((u) => u._id === "u-abandoned");
    own.emailVerificationResendAvailableAt = new Date(Date.now() + 60_000);
    const res = await signUp({ email: "typo@example.con", phone: "+91 90000 11111" });
    assert.equal(res.statusCode, 429);
  });
});

describe("whatever goes wrong", () => {
  test("a database error is never shown to the person signing up", async () => {
    User.create.mock.mockImplementation(async () => {
      throw new Error("connection to cluster0.x9mv4pb.mongodb.net closed");
    });
    const res = await signUp({ email: "real@example.com" });
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "We couldn't create your account right now. Please try again in a moment.");
  });

  test("the password is never written to the logs", async () => {
    await signUp({ email: "taken@example.com", phone: "+91 98765 43210" });
    await signUp({ email: "real@example.com", phone: "+91 91234 56789" });
    const logged = [...console.log.mock.calls, ...console.error.mock.calls, ...console.warn.mock.calls]
      .map((call) => JSON.stringify(call.arguments, (k, v) => (v instanceof Error ? v.message : v)))
      .join("\n");
    assert.doesNotMatch(logged, new RegExp(PASSWORD.replace(/[!]/g, "\\!")));
  });
});
