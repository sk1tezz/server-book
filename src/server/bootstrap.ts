import { z } from "zod";
import { db } from "./db";
import { account, normalize, password } from "../lib/input";
import { hash, setting, decodeKey } from "../lib/crypto";
export const clearFactors = {
  totpEnabled: false,
  totpLastUsedStep: null,
  totpSecretEncrypted: null,
  totpPendingSecretEncrypted: null,
  totpPendingExpiresAt: null,
  telegramEnabled: false,
  telegramChatId: null,
  telegramUsername: null,
  telegramLinkTokenHash: null,
  telegramLinkExpiresAt: null,
};
export async function bootstrap(
  name = process.env.ADMIN_LOGIN,
  reset?: string,
) {
  decodeKey();
  const config = z
    .object({
      APP_URL: z.url().refine((v) => new URL(v).origin === v),
      APP_DOMAIN: z.string().min(1),
      DATABASE_URL: z.url(),
      TRASH_RETENTION_DAYS: z.coerce
        .number()
        .int()
        .min(0)
        .max(36500)
        .optional(),
      ADMIN_LOGIN: account,
    })
    .safeParse({ ...process.env, ADMIN_LOGIN: name });
  if (!config.success)
    throw Error(
      "Проверьте " + config.error.issues.map((i) => i.path[0]).join(", "),
    );
  const login = config.data.ADMIN_LOGIN,
    loginNormalized = normalize(login);
  return db.$transaction(async (t) => {
    const found = await t.user.findUnique({ where: { loginNormalized } });
    const p = reset ?? (!found ? setting("ADMIN_INITIAL_PASSWORD") : "");
    if ((!found || reset !== undefined) && !password.safeParse(p).success)
      throw Error("ADMIN_INITIAL_PASSWORD должен содержать 12–128 символов");
    await t.user.updateMany({
      where: { isAdmin: true },
      data: { isAdmin: false },
    });
    if (!found)
      return t.user.create({
        data: {
          login,
          loginNormalized,
          isAdmin: true,
          passwordHash: await hash(p),
        },
      });
    const userId = found.id;
    if (reset !== undefined) {
      await t.session.deleteMany({ where: { userId } });
      await t.challenge.deleteMany({ where: { userId } });
      await t.reset.deleteMany({ where: { userId } });
      await t.recovery.deleteMany({ where: { userId } });
      await t.audit.create({
        data: {
          actorLogin: "system",
          action: "auth.password.reset",
          subjectLabel: login,
          entityType: "user",
          entityId: userId,
        },
      });
    }
    return t.user.update({
      where: { id: userId },
      data: {
        isAdmin: true,
        ...(reset !== undefined
          ? {
              ...clearFactors,
              passwordChangedAt: new Date(),
              passwordHash: await hash(p),
            }
          : {}),
      },
    });
  });
}
