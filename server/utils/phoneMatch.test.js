// One handset, many spellings: sign-up must treat them as one number.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { canonicalPhone, samePhonePattern } from "./phoneMatch.js";

describe("canonicalPhone", () => {
  test("an Indian number loses its +91 or trunk 0", () => {
    for (const spelling of ["+91 98765 43210", "+919876543210", "919876543210", "098765-43210", "9876543210", "(+91) 98765.43210"]) {
      assert.equal(canonicalPhone(spelling), "9876543210", spelling);
    }
  });

  test("a number with another country code keeps all its digits", () => {
    assert.equal(canonicalPhone("+1 (415) 555-0100"), "14155550100");
    assert.equal(canonicalPhone("+44 20 7946 0958"), "442079460958");
  });
});

describe("samePhonePattern", () => {
  const stored = ["+91 98765 43210", "+919876543210", "098765-43210", "9876543210", "91 98765 43210"];

  test("matches every stored spelling of the number being registered", () => {
    for (const typed of stored) {
      const pattern = samePhonePattern(typed);
      for (const existing of stored) assert.ok(pattern.test(existing), `${typed} should match ${existing}`);
    }
  });

  test("does not match a different number", () => {
    const pattern = samePhonePattern("+91 98765 43210");
    for (const other of ["+91 98765 43211", "8876543210", "+91 98765 4321", "98765432100", ""]) {
      assert.equal(pattern.test(other), false, other);
    }
  });

  test("a 10-digit number that itself starts with 91 still matches itself", () => {
    const pattern = samePhonePattern("9123456789");
    assert.ok(pattern.test("9123456789"));
    assert.ok(pattern.test("+91 91234 56789"));
    assert.equal(pattern.test("+91 91234 56788"), false);
  });

  test("an international number matches its own spellings only", () => {
    const pattern = samePhonePattern("+1 (415) 555-0100");
    assert.ok(pattern.test("+14155550100"));
    assert.ok(pattern.test("1 415 555 0100"));
    assert.equal(pattern.test("+91 4155550100"), false);
  });

  test("nothing a user types reaches the regex syntax", () => {
    assert.equal(samePhonePattern("abc"), null);
    assert.equal(samePhonePattern("12"), null);
    assert.equal(samePhonePattern(".*"), null);
    assert.equal(String(samePhonePattern("+91 (98765) 43210").source).replace(/\\D\*|\(\?:9|\|0|\)\?|\^|\$|1/g, "").replace(/\d/g, ""), "");
  });
});
