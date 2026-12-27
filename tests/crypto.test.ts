import { expect, it } from "vitest";
import { seal, unseal, decodeKey, randomToken } from "../src/lib/crypto";
import { randomBytes } from "node:crypto";
it("seals fields with independent IVs and verifies key, context and tag", () => {
  const k = randomBytes(32),
    v = randomToken(),
    a = seal(v, k);
  expect(unseal(a, k)).toBe(v);
  expect(a).not.toEqual(seal(v, k));
  expect(() => unseal(a, randomBytes(32))).toThrow();
  expect(() => unseal(a, k, "other")).toThrow();
  expect(() => unseal(a.replace(a.split(":")[2], "AA=="), k)).toThrow();
  expect(() => decodeKey(v)).toThrow();
  expect(decodeKey(k.toString("base64"))).toEqual(k);
});
