import { z } from "zod";
import { label, uuid } from "./input";
export const protocol = z.enum(["SSH", "RDP", "OTHER"]);
export const defaults = { SSH: 22, RDP: 3389, OTHER: undefined };
export const credentials = z.object({
  host: label(255).regex(/^[^\s/\\]+$/),
  port: z.number().int().min(1).max(65535),
  login: label(128),
});
export const card = credentials.extend({
  protocol,
  name: label(120),
  password: z
    .string()
    .min(1)
    .max(512)
    .regex(/^[^\r\n]*$/),
  folderId: uuid.nullable().optional(),
  tagIds: z
    .array(uuid)
    .max(20)
    .refine((a) => a.length === new Set(a).size)
    .optional(),
  favorite: z.boolean().optional(),
});
export function uri(s: z.infer<typeof credentials> & { protocol: string }) {
  const host =
    s.host.includes(":") && !s.host.startsWith("[")
      ? "[" + s.host + "]"
      : s.host;
  const address = host + ":" + s.port;
  if (s.protocol === "RDP")
    return "ms-rd://full%20address=s%3A" + encodeURIComponent(address);
  if (s.protocol === "SSH")
    return (
      "ssh://" +
      encodeURIComponent(s.login) +
      "@" +
      address.replace(/[?#@%]/g, encodeURIComponent)
    );
  throw Error("Unsupported protocol");
}
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");
export function generate(length: number, enabled: boolean[], exclude: boolean) {
  const groups = [
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "abcdefghijklmnopqrstuvwxyz",
    "0123456789",
    "!@#$%&*+-_=?:",
  ]
    .filter((_, i) => enabled[i])
    .map((g) => (exclude ? g.replace(/[0O1lI]/g, "") : g));
  if (!groups.length || !Number.isInteger(length) || length < 12 || length > 64)
    throw RangeError();
  const chars = groups.join(""),
    max = 256 - (256 % chars.length);
  for (;;) {
    let result = "";
    while (result.length < length)
      for (const n of crypto.getRandomValues(new Uint8Array(length)))
        if (n < max && result.length < length)
          result += chars[n % chars.length];
    if (groups.every((g) => Array.from(result).some((x) => g.includes(x))))
      return result;
  }
}
