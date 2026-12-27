import { z } from "zod";
import type { User } from "@prisma/client";
import argon2 from "argon2";
import {
  after,
  audit,
  check,
  limit,
  limits,
  Problem,
  type Context,
  type Routes,
} from "./api";
import { account, actorFields, normalize, password, token } from "../lib/input";
import { digest, hash, matches, options, randomToken } from "../lib/crypto";
import { clearFactors } from "./bootstrap";
let dummy: Promise<string> | undefined;
export function profile(u: User) {
  const {
    id,
    login,
    isAdmin,
    createdAt,
    lastLoginAt,
    telegramEnabled,
    totpEnabled,
  } = u;
  return {
    id,
    login,
    isAdmin,
    createdAt,
    lastLoginAt,
    telegramEnabled,
    totpEnabled,
    telegramLinked: !!u.telegramChatId,
    has2fa: telegramEnabled || totpEnabled,
  };
}
export async function login(c: Context, u: User) {
  const value = randomToken(),
    ttl = 604800;
  await c.t.session.create({
    data: {
      tokenHash: digest(value),
      userId: u.id,
      expiresAt: after(ttl),
      ip: c.ip,
      userAgent: c.userAgent,
    },
  });
  c.cookies.set("sb_session", [value, ttl]);
  c.cookies.set("sb_2fa", ["", 0]);
  await c.t.user.update({
    where: { id: u.id },
    data: { lastLoginAt: new Date() },
  });
  await audit(c, "auth.login.success", u.id, u.login, {}, u);
  return { user: profile(u) };
}
export async function confirm(c: Context, p: unknown) {
  limit("confirm" + c.user.id, 10);
  check(
    typeof p === "string" && (await matches(c.user.passwordHash, p)),
    400,
    "Неверный текущий пароль.",
  );
}
async function change(c: Context, reset: boolean) {
  const { newPassword, newPasswordConfirm } = z
    .object({ newPassword: password, newPasswordConfirm: z.string() })
    .parse(c.body);
  check(newPassword === newPasswordConfirm, 400, "Пароли не совпадают.");
  let user = c.user;
  if (reset) {
    limit("reset" + c.ip, 10);
    const r = await c.t.reset.findUnique({
      where: { tokenHash: digest(token.parse(c.body.token)) },
      include: { user: true },
    });
    check(
      r && !r.usedAt && r.expiresAt > new Date(),
      410,
      "Ссылка недействительна или истекла.",
    );
    user = r.user;
  } else await confirm(c, c.body.currentPassword);
  const userId = user.id;
  await c.t.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hash(newPassword),
      passwordChangedAt: new Date(),
    },
  });
  await c.t.session.deleteMany({
    where: { userId, ...(!reset ? { id: { not: c.sessionId } } : {}) },
  });
  await c.t.challenge.deleteMany({ where: { userId } });
  await c.t.reset.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  await audit(
    c,
    reset ? "auth.password.reset" : "auth.password.changed",
    userId,
    user.login,
    {},
    user,
  );
}
async function invite(c: Context) {
  const i = await c.t.invite.findUnique({ where: { tokenHash: digest(c.id) } });
  const reason = !i
    ? "invalid"
    : i.revokedAt
      ? "revoked"
      : i.acceptedAt
        ? "used"
        : i.expiresAt <= new Date()
          ? "expired"
          : null;
  return { i, reason };
}
export const auth: Routes = {
  "POST auth/login": async (c) => {
    const loginName =
      typeof c.body.login === "string" ? c.body.login.trim().slice(0, 65) : "";
    const loginNormalized = normalize(loginName),
      key = "login" + c.ip + ":" + loginNormalized;
    limit(key, 10, 900);
    const u = await c.t.user.findUnique({ where: { loginNormalized } });
    const p = typeof c.body.password === "string" ? c.body.password : "";
    const ok = await matches(
      u?.passwordHash ?? (await (dummy ??= hash(randomToken()))),
      p,
    );
    if (!u || !ok) {
      const attempt = loginName.slice(0, 64).replaceAll("\0", "");
      await audit(
        c,
        "auth.login.failed",
        undefined,
        attempt,
        { login: attempt },
        { id: "", login: attempt },
      );
      return new Problem(401, "Неверный логин или пароль.");
    }
    limits.delete(key);
    if (argon2.needsRehash(u.passwordHash, options))
      await c.t.user.update({
        where: { id: u.id },
        data: { passwordHash: await hash(p) },
      });
    if (!profile(u).has2fa) return login(c, u);
    const value = randomToken();
    await c.t.challenge.create({
      data: {
        userId: u.id,
        tokenHash: digest(value),
        ip: c.ip,
        userAgent: c.userAgent,
        expiresAt: after(600),
      },
    });
    c.cookies.set("sb_2fa", [value, 600]);
    return {
      requires2fa: true,
      methods: [
        u.totpEnabled && "totp",
        u.telegramEnabled && "telegram",
      ].filter(Boolean),
    };
  },
  "GET auth/me": async (c) => ({ user: profile(c.user) }),
  "POST auth/logout": async (c) => {
    await c.t.session.delete({ where: { id: c.sessionId } });
    await c.t.challenge.deleteMany({
      where: { tokenHash: digest(c.req.cookies.get("sb_2fa")?.value || "") },
    });
    c.cookies.set("sb_session", ["", 0]);
    c.cookies.set("sb_2fa", ["", 0]);
    await audit(c, "auth.logout", c.user.id);
  },
  "POST auth/password": (c) => change(c, false),
  "POST auth/reset-password": (c) => change(c, true),
  "GET invites/:id": async (c) => {
    const { i, reason } = await invite(c);
    return reason
      ? { valid: false, reason }
      : { valid: true, expiresAt: i?.expiresAt };
  },
  "POST invites/:id/accept": async (c) => {
    limit("accept" + c.ip, 10);
    const { i, reason } = await invite(c);
    check(i && !reason, 410, "Приглашение недействительно или истекло.");
    const b = z
      .object({ login: account, password, passwordConfirm: z.string() })
      .parse(c.body);
    check(b.password === b.passwordConfirm, 400, "Пароли не совпадают.");
    const loginNormalized = normalize(b.login);
    check(
      !(await c.t.user.findUnique({ where: { loginNormalized } })),
      409,
      "Логин уже занят.",
    );
    const u = await c.t.user.create({
      data: {
        login: b.login,
        loginNormalized,
        passwordHash: await hash(b.password),
      },
    });
    await c.t.invite.update({
      where: { id: i.id, acceptedAt: null, revokedAt: null },
      data: {
        acceptedAt: new Date(),
        acceptedByUserId: u.id,
        acceptedLogin: u.login,
      },
    });
    await audit(
      c,
      "admin.invite.accepted",
      i.id,
      u.login,
      { inviteId: i.id },
      u,
    );
    c.status = 201;
    return login(c, u);
  },
  "GET admin/invites": async (c) =>
    (
      await c.t.invite.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
          revokedAt: true,
          acceptedAt: true,
          acceptedLogin: true,
        },
      })
    ).map((i) => ({
      ...i,
      acceptedByLogin: i.acceptedLogin,
      status: i.revokedAt
        ? "revoked"
        : i.acceptedAt
          ? "accepted"
          : i.expiresAt < new Date()
            ? "expired"
            : "pending",
    })),
  "POST admin/invites": async (c) => {
    const v = randomToken(),
      expiresAt = after(604800);
    const { id } = await c.t.invite.create({
      data: {
        createdByUserId: c.user.id,
        createdByLogin: c.user.login,
        tokenHash: digest(v),
        expiresAt,
      },
    });
    await audit(c, "admin.invite.created", id, "Приглашение", {
      inviteId: id,
      expiresAt: expiresAt.toISOString(),
    });
    c.status = 201;
    return { id, expiresAt, url: process.env.APP_URL + "/invite/" + v };
  },
  "DELETE admin/invites/:id": async (c) => {
    const r = await c.t.invite.updateMany({
      where: {
        id: c.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });
    check(r.count, 409, "Ссылка уже не действует.");
    await audit(c, "admin.invite.revoked", c.id, "Приглашение", {
      inviteId: c.id,
    });
  },
  "GET admin/users": async (c) =>
    (
      await c.t.user.findMany({
        select: { ...actorFields, telegramChatId: true },
        orderBy: { createdAt: "asc" },
      })
    ).map(({ telegramChatId, ...u }) => ({
      ...u,
      telegramLinked: !!telegramChatId,
    })),
  "DELETE admin/users/:id": (c) => admin(c, "deleted"),
  "POST admin/users/:id/reset-2fa": (c) => admin(c, "2fa_reset"),
  "POST admin/users/:id/password-reset-link": (c) =>
    admin(c, "password_reset_link"),
};
async function admin(c: Context, action: string) {
  const { id: userId, t } = c,
    u = await t.user.findUniqueOrThrow({ where: { id: userId } });
  await audit(c, "admin.user." + action, userId, u.login, {
    targetUserId: userId,
    targetLogin: u.login,
  });
  if (action === "deleted") {
    check(
      !u.isAdmin &&
        u.id !== c.user.id &&
        u.loginNormalized !== normalize(process.env.ADMIN_LOGIN!),
      403,
      "Нельзя удалить администратора.",
    );
    await t.invite.updateMany({
      where: { createdByUserId: userId, acceptedAt: null },
      data: { revokedAt: new Date() },
    });
    await t.reset.deleteMany({ where: { createdByUserId: userId } });
    await t.user.delete({ where: { id: userId } });
  } else if (action === "2fa_reset") {
    await t.user.update({ where: { id: userId }, data: clearFactors });
    await t.challenge.deleteMany({ where: { userId } });
    await t.recovery.deleteMany({ where: { userId } });
  } else {
    limit("issue" + c.user.id, 20);
    const v = randomToken(),
      expiresAt = after(3600);
    await t.user.update({
      where: { id: userId },
      data: { updatedAt: new Date() },
    });
    await t.reset.deleteMany({ where: { userId, usedAt: null } });
    await t.reset.create({
      data: {
        userId,
        tokenHash: digest(v),
        createdByUserId: c.user.id,
        expiresAt,
      },
    });
    c.status = 201;
    return {
      url: process.env.APP_URL + "/reset-password?token=" + v,
      expiresAt,
    };
  }
}
