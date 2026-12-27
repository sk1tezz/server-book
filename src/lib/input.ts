import { z } from "zod";
export const normalize = (s: string) => s.trim().toLowerCase();
export const account = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]{3,64}$/);
export const password = z.string().min(12).max(128);
export const uuid = z.uuid();
export const token = z.string().regex(/^[\w-]{43}$/);
export const label = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((x) => !/[\p{Cc}]/u.test(x));
export const actorFields = {
  id: true,
  login: true,
  isAdmin: true,
  createdAt: true,
  lastLoginAt: true,
  totpEnabled: true,
  telegramEnabled: true,
} as const;
