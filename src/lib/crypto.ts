import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync } from "node:fs";
import argon2 from "argon2";
export const randomToken = () => randomBytes(32).toString("base64url");
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const same = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
export const options = {
  type: argon2.argon2id as 2,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
export const hash = (p: string) => argon2.hash(p, options);
export const matches = (h: string, p: string) => argon2.verify(h, p);
export function setting(k: string) {
  const f = process.env[k + "_FILE"];
  return f ? readFileSync(f, "utf8").trimEnd() : process.env[k] || "";
}
export function decodeKey(value = setting("ENCRYPTION_KEY")) {
  const k = Buffer.from(value, "base64");
  if (k.length !== 32 || k.toString("base64") !== value)
    throw new Error("ENCRYPTION_KEY должен содержать 32 байта в base64");
  return k;
}
const aad = "serverbook:field:v1";
export function seal(value: string, key: Buffer = decodeKey(), context = aad) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    data.toString("base64"),
  ].join(":");
}
export function unseal(
  value: string,
  key: Buffer = decodeKey(),
  context = aad,
) {
  const [version, iv, tag, data, ...extra] = value.split(":");
  if (
    version !== "v1" ||
    extra.length ||
    Buffer.from(iv, "base64").length !== 12
  )
    throw Error("Invalid format");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64"),
    { authTagLength: 16 },
  );
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    cipher.update(data, "base64"),
    cipher.final(),
  ]).toString("utf8");
}
