import { z } from "zod";
import { label, uuid } from "./input";
export const protocol = z.enum(["SSH", "RDP", "OTHER", "ANYDESK"]);
export const defaults = {
  SSH: 22,
  RDP: 3389,
  OTHER: undefined,
  ANYDESK: undefined,
};
export const credentials = z.object({
  host: label(255).regex(/^[^\s/\\]+$/),
  port: z.number().int().min(1).max(65535),
  login: label(128),
});
export const anydeskId = z
  .string()
  .trim()
  .max(64)
  .regex(/^[0-9 ]+$/)
  .transform((s) => s.replaceAll(" ", ""));
const secret = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[^\r\n]*$/);
export const cardFields = z.object({
  protocol,
  name: label(120),
  host: credentials.shape.host.nullish(),
  port: credentials.shape.port.nullish(),
  login: credentials.shape.login.nullish(),
  password: secret.nullish(),
  anydeskId: anydeskId.nullish(),
  anydeskPassword: secret.nullish(),
  folderId: uuid.nullable().optional(),
  tagIds: z
    .array(uuid)
    .max(20)
    .refine((a) => a.length === new Set(a).size)
    .optional(),
  favorite: z.boolean().optional(),
});
type Access = Pick<
  z.infer<typeof cardFields>,
  | "protocol"
  | "host"
  | "port"
  | "login"
  | "password"
  | "anydeskId"
  | "anydeskPassword"
>;
export function validAccess(s: Access) {
  const hasPassword = !!s.password;
  const hasAnyDesk = !!s.anydeskPassword;
  if (!!s.anydeskId !== hasAnyDesk) return false;
  if (s.protocol === "ANYDESK")
    return hasAnyDesk && !s.host && !s.port && !s.login && !hasPassword;
  return !!(s.host && s.port && s.login && hasPassword);
}
export const card = cardFields.refine((s) => validAccess(s));
export function uri(
  s: Pick<Access, "host" | "port" | "login" | "anydeskId"> & {
    protocol: string;
  },
) {
  if (s.protocol === "ANYDESK")
    return "anydesk:" + anydeskId.parse(s.anydeskId);
  if (!s.host || !s.port || !s.login) throw Error("Missing credentials");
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
