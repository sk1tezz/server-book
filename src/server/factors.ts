import { generateSecret, verify } from "otplib";
import { randomInt, createHmac } from "node:crypto";
import qr from "qrcode";
import { z } from "zod";
import {
  after,
  audit,
  check,
  limit,
  Problem,
  type Context,
  type Routes,
} from "./api";
import { confirm, login, profile } from "./auth";
import {
  hash,
  matches,
  digest,
  randomToken,
  setting,
  seal,
  unseal,
  decodeKey,
  same,
} from "../lib/crypto";
const available = () =>
  !!(
    setting("TELEGRAM_BOT_TOKEN") &&
    process.env.TELEGRAM_BOT_USERNAME &&
    process.env.TELEGRAM_WEBHOOK_SECRET
  );
export async function telegram(method: string, data: object) {
  check(available(), 409, "Telegram-коды не настроены администратором.");
  try {
    const res = await fetch(
      (process.env.TELEGRAM_API_BASE || "https://api.telegram.org") +
        "/bot" +
        setting("TELEGRAM_BOT_TOKEN") +
        "/" +
        method,
      {
        method: "POST",
        body: JSON.stringify(data),
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
        redirect: "error",
      },
    );
    if (!res.ok || !(await res.json()).ok) throw Error();
  } catch {
    throw new Problem(502, "Telegram недоступен. Повторите позже.");
  }
}
async function recovery(c: Context) {
  const codes: string[] = [],
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
    userId = c.user.id;
  await c.t.recovery.deleteMany({ where: { userId } });
  for (let i = 0; i < 10; i++) {
    const group = () =>
      Array.from(
        { length: 5 },
        () => alphabet[randomInt(alphabet.length)],
      ).join("");
    const code = group() + "-" + group();
    codes.push(code);
    await c.t.recovery.create({ data: { userId, codeHash: await hash(code) } });
  }
  return { recoveryCodes: codes };
}
async function step(secret: string, code: unknown) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const result = await verify({
    secret: unseal(secret),
    token: code,
    epochTolerance: 30,
  });
  return result.valid && "epoch" in result && result.epoch !== undefined
    ? BigInt(Math.floor(result.epoch / 30))
    : null;
}
async function toggle(c: Context, action: string) {
  const u = c.user,
    userId = u.id,
    first = !profile(u).has2fa;
  const unlink = action === "telegram.unlinked",
    totp = action.startsWith("totp"),
    enable = action.endsWith("enabled");
  if (unlink || (totp && !enable)) await confirm(c, c.body.password);
  if (!totp && enable)
    check(
      available() && u.telegramChatId && !u.telegramEnabled,
      409,
      "Сначала подключите Telegram.",
    );
  let last = null;
  if (totp && enable) {
    limit("setup" + userId, 10, 600);
    check(
      !u.totpEnabled &&
        u.totpPendingSecretEncrypted &&
        u.totpPendingExpiresAt &&
        u.totpPendingExpiresAt > new Date(),
      409,
      "Начните настройку заново.",
    );
    last = await step(u.totpPendingSecretEncrypted, c.body.code);
    check(last !== null, 400, "Неверный код. Попробуйте ещё раз.");
  }
  const updated = await c.t.user.update({
    where: { id: userId },
    data: totp
      ? {
          totpEnabled: enable,
          totpPendingSecretEncrypted: null,
          totpPendingExpiresAt: null,
          totpLastUsedStep: last,
          totpSecretEncrypted: enable ? u.totpPendingSecretEncrypted : null,
        }
      : {
          telegramEnabled: enable,
          ...(unlink
            ? {
                telegramChatId: null,
                telegramUsername: null,
                telegramLinkTokenHash: null,
                telegramLinkExpiresAt: null,
              }
            : {}),
        },
  });
  await c.t.challenge.deleteMany({ where: { userId } });
  if (!profile(updated).has2fa)
    await c.t.recovery.deleteMany({ where: { userId } });
  await audit(c, "auth.2fa." + action, userId);
  if (enable) return { enabled: true, ...(first ? await recovery(c) : {}) };
}
async function challenge(c: Context) {
  const r = await c.t.challenge.findUnique({
    where: { tokenHash: digest(c.req.cookies.get("sb_2fa")?.value || "") },
    include: { user: true },
  });
  check(
    r && r.expiresAt > new Date(),
    401,
    "Время подтверждения истекло. Войдите заново.",
  );
  c.user = r.user;
  return r;
}
const mac = (id: string, code: string) =>
  createHmac("sha256", decodeKey())
    .update("telegram:" + id + ":" + code)
    .digest("hex");
export const factors: Routes = {
  "GET me/2fa": async (c) => ({
    ...profile(c.user),
    telegramAvailable: available(),
    telegramUsername: c.user.telegramUsername,
    recoveryRemaining: await c.t.recovery.count({
      where: { userId: c.user.id, usedAt: null },
    }),
  }),
  "POST me/2fa/totp/setup": async (c) => {
    check(!c.user.totpEnabled, 409, "Способ уже включён.");
    const secret = generateSecret({ length: 20 }),
      expiresAt = after(600),
      otpauthUri =
        "otpauth://totp/ServerBook:" +
        encodeURIComponent(c.user.login) +
        "?secret=" +
        secret +
        "&issuer=ServerBook&algorithm=SHA1&digits=6&period=30";
    await c.t.user.update({
      where: { id: c.user.id },
      data: {
        totpPendingSecretEncrypted: seal(secret),
        totpPendingExpiresAt: expiresAt,
      },
    });
    return {
      secret,
      expiresAt,
      otpauthUri,
      qrDataUrl: await qr.toDataURL(otpauthUri),
    };
  },
  "POST me/2fa/totp/enable": (c) => toggle(c, "totp.enabled"),
  "POST me/2fa/totp/disable": (c) => toggle(c, "totp.disabled"),
  "POST me/2fa/telegram/enable": (c) => toggle(c, "telegram.enabled"),
  "POST me/2fa/telegram/disable": (c) => toggle(c, "telegram.disabled"),
  "POST me/2fa/telegram/unlink": (c) => toggle(c, "telegram.unlinked"),
  "POST me/2fa/recovery/regenerate": async (c) => {
    check(profile(c.user).has2fa);
    await confirm(c, c.body.password);
    await c.t.user.update({
      where: { id: c.user.id },
      data: { updatedAt: new Date() },
    });
    await audit(c, "auth.2fa.recovery.regenerated", c.user.id);
    return recovery(c);
  },
  "POST me/2fa/telegram/link": async (c) => {
    check(
      available() && !c.user.telegramChatId,
      409,
      "Telegram недоступен или уже подключён.",
    );
    const value = randomToken(),
      expiresAt = after(600);
    await c.t.user.update({
      where: { id: c.user.id },
      data: {
        telegramLinkTokenHash: digest(value),
        telegramLinkExpiresAt: expiresAt,
      },
    });
    return {
      expiresAt,
      deepLink:
        "https://t.me/" + process.env.TELEGRAM_BOT_USERNAME + "?start=" + value,
    };
  },
  "POST telegram/webhook": async (c) => {
    check(
      available() &&
        same(
          c.req.headers.get("x-telegram-bot-api-secret-token") ?? "",
          process.env.TELEGRAM_WEBHOOK_SECRET!,
        ),
      403,
      "Недостаточно прав.",
    );
    const { message: m } = z
      .object({
        message: z
          .object({
            text: z.string().optional(),
            chat: z.object({
              id: z.number().int(),
              type: z.string().optional(),
              username: z.string().max(64).optional(),
            }),
          })
          .optional(),
      })
      .parse(c.body);
    if (
      m?.text?.startsWith("/start") &&
      (!m.chat.type || m.chat.type === "private")
    ) {
      const value = m.text.split(/\s+/)[1],
        chat_id = String(m.chat.id);
      let text = value
        ? "Ссылка недействительна или истекла"
        : "Откройте ссылку из настроек профиля ServerBook.";
      const u =
        value &&
        (await c.t.user.findUnique({
          where: { telegramLinkTokenHash: digest(value) },
        }));
      if (
        u &&
        u.telegramLinkExpiresAt &&
        u.telegramLinkExpiresAt > new Date()
      ) {
        await c.t.user.update({
          where: { id: u.id },
          data: {
            telegramChatId: chat_id,
            telegramUsername: m.chat.username ?? null,
            telegramLinkTokenHash: null,
            telegramLinkExpiresAt: null,
          },
        });
        await audit(c, "auth.2fa.telegram.linked", u.id, u.login, {}, u);
        text = "Telegram подключён к ServerBook для " + u.login;
      }
      await telegram("sendMessage", { chat_id, text });
    }
    return { ok: true };
  },
  "POST auth/2fa/telegram/send": async (c) => {
    const r = await challenge(c);
    check(r.user.telegramEnabled && r.user.telegramChatId);
    if (r.telegramCodeSentAt && r.telegramCodeSentAt > after(-30))
      throw new Problem(429, "Подождите перед повторной отправкой.", 30);
    limit("send" + r.id, 5, 900);
    if (r.telegramCodeSends >= 5)
      throw new Problem(429, "Слишком много запросов.", 900);
    const code = String(randomInt(1000000)).padStart(6, "0");
    await c.t.challenge.update({
      where: { id: r.id },
      data: {
        telegramCodeHash: mac(r.id, code),
        telegramCodeExpiresAt: after(300),
        telegramCodeAttempts: 0,
        telegramCodeSentAt: new Date(),
        telegramCodeSends: { increment: 1 },
      },
    });
    await telegram("sendMessage", {
      chat_id: r.user.telegramChatId,
      text: "Код для входа в ServerBook: " + code + ". Никому не сообщайте.",
    });
    return { sent: true, cooldownSeconds: 30, expiresInSeconds: 300 };
  },
  "POST auth/2fa/verify": async (c) => {
    const r = await challenge(c),
      u = r.user;
    limit("verify" + r.id + c.ip, 5, 600);
    const { method, code } = z
      .object({
        method: z.enum(["telegram", "totp", "recovery"]),
        code: z.string().max(64),
      })
      .parse(c.body);
    let ok = false;
    if (method === "totp" && u.totpEnabled && u.totpSecretEncrypted) {
      const s = await step(u.totpSecretEncrypted, code);
      if (s !== null && s > (u.totpLastUsedStep ?? 0n)) {
        await c.t.user.update({
          where: { id: u.id },
          data: { totpLastUsedStep: s },
        });
        ok = true;
      }
    } else if (method === "telegram") {
      ok = !!(
        u.telegramEnabled &&
        r.telegramCodeExpiresAt &&
        r.telegramCodeExpiresAt > new Date() &&
        r.telegramCodeAttempts < 5 &&
        r.telegramCodeHash &&
        same(r.telegramCodeHash, mac(r.id, code))
      );
    } else if (method === "recovery" && profile(u).has2fa) {
      for (const row of await c.t.recovery.findMany({
        where: { userId: u.id, usedAt: null },
      })) {
        if (await matches(row.codeHash, code.toUpperCase())) {
          await c.t.recovery.update({
            where: { id: row.id, usedAt: null },
            data: { usedAt: new Date() },
          });
          await audit(c, "auth.2fa.recovery.used", u.id);
          ok = true;
          break;
        }
      }
    }
    await audit(c, "auth.2fa." + (ok ? "success" : "failed"), u.id, u.login, {
      method,
    });
    if (ok || r.attempts >= 4)
      await c.t.challenge.delete({ where: { id: r.id } });
    else
      await c.t.challenge.update({
        where: { id: r.id },
        data: {
          attempts: { increment: 1 },
          telegramCodeAttempts: { increment: method === "telegram" ? 1 : 0 },
        },
      });
    if (!ok) return new Problem(401, "Неверный код. Попробуйте ещё раз.");
    return login(c, u);
  },
};

