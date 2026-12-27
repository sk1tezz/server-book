import { expect, it } from "vitest";
import { card, escapeLike, uri, generate } from "../src/lib/cards";
import { limits, limit } from "../src/server/api";
it("validates credentials and encodes addresses", () => {
  const s = card.parse({
    host: "::1",
    name: "a",
    protocol: "SSH",
    port: 22,
    login: "a@b",
    password: " ",
  });
  expect(uri(s)).toBe("ssh://a%40b@[::1]:22");
  expect(uri({ ...s, protocol: "RDP" })).toBe(
    "ms-rd://full%20address=s%3A%5B%3A%3A1%5D%3A22",
  );
  for (const bad of [
    { host: "https://a" },
    { port: 65536 },
    { password: "a\nb" },
    { login: "" },
    { protocol: "ftp" },
  ])
    expect(card.safeParse({ ...s, ...bad }).success).toBe(false);
  expect(escapeLike("%_")).toBe("\\%\\_");
});
it("generates passwords containing all selected classes", () => {
  for (let i = 0; i < 100; i++) {
    const v = generate(20, [true, true, true, true], true);
    expect(v).toHaveLength(20);
    for (const re of [/[A-Z]/, /[a-z]/, /\d/, /[^a-zA-Z0-9]/])
      expect(v).toMatch(re);
    expect(v).not.toMatch(/[0O1lI]/);
  }
  expect(() => generate(12, [], false)).toThrow();
});
it("expires limits at the edge of the window", () => {
  limits.clear();
  limit("t", 1, 2, 1);
  expect(() => limit("t", 1, 2, 2000)).toThrow();
  limit("t", 1, 2, 2001);
});
