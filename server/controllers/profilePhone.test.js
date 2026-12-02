// Changing the phone number on a profile follows the sign-up rule: one number, one account. The User
// model is stubbed with a small in-memory set of accounts, so this runs the real handlers without a
// database.
import { test, describe, mock, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import User from "../models/User.js";
import { updateUserProfile } from "./userController.js";
import { updateWriterProfile } from "./onboardingController.js";
import { isNewPhoneNumber } from "../utils/phoneOwnership.js";

const PHONE_IN_USE_MESSAGE = "This phone number is already linked to another Ckript account. Please use a different number.";

let users;
let me;
let saved;

/** Just enough of MongoDB's filter language for the queries these handlers make. */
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

const call = async (handler, body) => {
  const res = respond();
  await handler({ body, user: { _id: me._id }, headers: {} }, res);
  return res;
};

beforeEach(() => {
  me = {
    _id: "u-me",
    name: "Me",
    email: "me@example.com",
    emailVerified: true,
    phone: "+91 90000 22222",
    writerProfile: { diversity: { gender: "Prefer not to say", nationality: "Indian" } },
    markModified() {},
    // Reaching save means the phone check let the change through. Stop there: the rest of each
    // handler (response shaping, related writes) is not what these tests are about.
    async save() { saved.push(this.phone); throw new Error("stop: save reached"); },
  };
  users = [
    me,
    { _id: "u-other", email: "other@example.com", emailVerified: true, phone: "+91 98765 43210" },
    { _id: "u-abandoned", email: "typo@example.con", emailVerified: false, phone: "+91 90000 11111" },
    { _id: "u-deleted", email: "gone@example.com", emailVerified: true, isDeactivated: true, phone: "9888877777" },
  ];
  saved = [];
  mock.method(User, "findById", async (id) => users.find((u) => String(u._id) === String(id)) || null);
  mock.method(User, "exists", async (filter) => {
    const hit = users.find((u) => matches(u, filter));
    return hit ? { _id: hit._id } : null;
  });
  mock.method(console, "error", () => {});
  mock.method(console, "log", () => {});
});

afterEach(() => mock.restoreAll());

for (const [label, handler] of [["Profile settings (PUT /users/update)", updateUserProfile], ["Writer profile (PUT /onboarding/writer-profile)", updateWriterProfile]]) {
  describe(label, () => {
    test("refuses a number another account holds, however it is spelled", async () => {
      for (const phone of ["+91 98765 43210", "098765-43210", "9876543210"]) {
        const res = await call(handler, { phone });
        assert.equal(res.statusCode, 409, phone);
        assert.equal(res.body.message, PHONE_IN_USE_MESSAGE);
        assert.equal(res.body.field, "phone");
        assert.equal(res.body.phoneInUse, true);
      }
      assert.deepEqual(saved, [], "nothing is saved");
      assert.equal(me.phone, "+91 90000 22222", "the number on the account is unchanged");
    });

    test("saves a number nobody else holds", async () => {
      await call(handler, { phone: "+91 91234 56789" });
      assert.deepEqual(saved, ["+91 91234 56789"]);
    });

    test("keeps saving when the number is unchanged or only respelled", async () => {
      // Profile screens send the phone back on every save. Someone who already shares a number must
      // still be able to save the rest of their profile.
      users.push({ _id: "u-twin", email: "twin@example.com", emailVerified: true, phone: "9000022222" });
      await call(handler, { phone: "+91 90000 22222" });
      await call(handler, { phone: "090000-22222" });
      assert.equal(saved.length, 2);
    });

    test("a number on a never-verified or deleted account is free to take", async () => {
      await call(handler, { phone: "9000011111" });
      await call(handler, { phone: "+91 98888 77777" });
      assert.equal(saved.length, 2);
    });

    test("clearing the number is always allowed", async () => {
      await call(handler, { phone: "" });
      assert.equal(saved.length, 1);
    });
  });
}

describe("isNewPhoneNumber", () => {
  test("a respelling of the same number is not a change; a different number or a first number is", () => {
    assert.equal(isNewPhoneNumber("+91 98765 43210", "098765-43210"), false);
    assert.equal(isNewPhoneNumber("+91 98765 43210", "+91 98765 43211"), true);
    assert.equal(isNewPhoneNumber("", "+91 98765 43210"), true);
    assert.equal(isNewPhoneNumber(undefined, "+91 98765 43210"), true);
  });

  test("clearing the number is not a new number", () => {
    assert.equal(isNewPhoneNumber("+91 98765 43210", ""), false);
    assert.equal(isNewPhoneNumber("+91 98765 43210", "   "), false);
  });
});
