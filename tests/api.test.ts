import { pack } from "../src/server/data";
import { vi, beforeAll, afterAll, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../src/app/api/[...path]/route";
import { bootstrap } from "../src/server/bootstrap";
import { db } from "../src/server/db";
import { cleanup } from "../src/server/servers";
import { randomToken } from "../src/lib/crypto";
import { limits } from "../src/server/api";
import { generate } from "otplib";
const url = process.env.APP_URL!,
  login = process.env.ADMIN_LOGIN!,
  password = process.env.ADMIN_INITIAL_PASSWORD!;
async function clean() {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
    throw Error("Требуется БД с суффиксом _test");
  await db.$executeRawUnsafe(
    "TRUNCATE users, folders, tags, servers, audit_events, invites CASCADE",
  );
  limits.clear();
}
beforeAll(async () => {
  await clean();
  await bootstrap();
});
afterAll(async () => {
  await clean();
  await db.$disconnect();
});
function client() {
  const jar = new Map<string, string>();
  return async (
    path: string,
    body?: object,
    method = body ? "POST" : "GET",
    status = 200,
    origin = url,
  ) => {
    const r = await GET(
      new NextRequest(url + "/api/" + path, {
        method,
        headers: {
          origin,
          cookie: Array.from(jar)
            .map(([k, v]) => k + "=" + v)
            .join("; "),
          ...(body instanceof FormData
            ? {}
            : { "Content-Type": "application/json" }),
        },
        body: body instanceof FormData ? body : JSON.stringify(body),
      }),
    );
    expect(r.status, path).toBe(status);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    for (const { name, value } of r.cookies.getAll()) jar.set(name, value);
    if (r.headers.has("content-disposition")) return r.arrayBuffer();
    if (status !== 204) return r.json();
  };
}
const a = client(),
  b = client(),
  member = randomToken().slice(0, 12),
  pass = randomToken();
it("bootstraps once, checks origin, rate limits invalid logins, accepts invite and enforces admin rights", async () => {
  await bootstrap();
  expect(await db.user.count()).toBe(1);
  await a("auth/me", undefined, "GET", 401);
  await a(
    "auth/login",
    { login, password },
    "POST",
    403,
    "https://invalid.test",
  );
  for (let i = 0; i < 11; i++)
    await a(
      "auth/login",
      { login: "invalid", password },
      "POST",
      i === 10 ? 429 : 401,
    );
  await a("auth/login", { login, password });
  const i = await a("admin/invites", {}, "POST", 201);
  const path = "invites/" + i.url.split("/").pop();
  expect((await b(path)).valid).toBe(true);
  await b(
    path + "/accept",
    { login: member, password: pass, passwordConfirm: pass },
    "POST",
    201,
  );
  expect((await b(path)).valid).toBe(false);
  await b("admin/users", undefined, "GET", 403);
});
it("stores encrypted credentials, handles search, personal stars, taxonomy and trash", async () => {
  const folder = await a("folders", { name: "Ops" }, "POST", 201);
  await a("folders", { name: "ops" }, "POST", 409);
  const tag = await a("tags", { name: "DB" }, "POST", 201);
  const { server: s } = await a(
    "servers",
    {
      name: "web_1",
      host: "::1",
      protocol: "SSH",
      login: member,
      password: pass,
      favorite: true,
      tagIds: [tag.id],
      folderId: folder.id,
    },
    "POST",
    201,
  );
  const path = "servers/" + s.id;
  expect(s.port).toBe(22);
  expect(JSON.stringify(await b(path))).not.toContain(pass);
  expect((await b(path)).favorite).toBe(false);
  for (const q of ["Ops", "22", "DB", "_"])
    expect((await a("servers?q=" + q)).total).toBe(1);
  expect((await a("servers?q=%25")).total).toBe(0);
  expect(
    (await b("servers/duplicates?host=::1&port=22&login=" + member)).items
      .length,
  ).toBe(1);
  await b(path, { password: "", name: "web" }, "PATCH");
  expect((await b(path + "/reveal", {})).password === pass).toBe(true);
  expect((await a(path + "/copy", { kind: "both" })).password === pass).toBe(
    true,
  );
  expect((await b(path + "/open", {})).uri).toContain("[::1]");
  await b(path, {}, "DELETE", 204);
  await a(path + "/reveal", {}, "POST", 404);
  await a("folders/" + folder.id, {}, "DELETE", 204);
  await a("tags/" + tag.id, {}, "DELETE", 204);
  expect((await b(path + "/restore", {})).server.folder).toBeNull();
  await a(path, {}, "DELETE", 204);
  await cleanup(new Date(Date.now() + 32 * 86400000), 0);
  expect((await a("trash")).total).toBe(1);
  await cleanup(new Date(Date.now() + 32 * 86400000), 30);
  expect((await a("trash")).total).toBe(0);
});
it("keeps standalone and additional AnyDesk credentials separate across edits and imports", async () => {
  const anydeskPassword = randomToken();
  const access = { anydeskId: "123 456 789", anydeskPassword };
  const only = { protocol: "ANYDESK", ...access };
  const ssh = {
    protocol: "SSH",
    name: "office",
    host: "office",
    login: member,
    password: pass,
  };
  for (const bad of [
    { ...only, anydeskId: " " },
    { ...only, anydeskId: null },
    { ...only, host: ssh.host },
    { ...ssh, anydeskPassword },
    { ...ssh, ...access, password: "" },
  ])
    await a("servers", bad, "POST", 400);

  const single = (
    await a("servers", { ...only, anydeskPassword: "" }, "POST", 201)
  ).server;
  const mixed = (await a("servers", ssh, "POST", 201)).server;
  const path = "servers/" + single.id,
    other = "servers/" + mixed.id;
  expect(single.name).toBe("AnyDesk 123456789");
  expect([single.host, single.port, single.login]).toEqual([null, null, null]);
  expect(single.hasAnydeskPassword).toBe(false);
  const target = { protocol: "ANYDESK", uri: "anydesk:123456789" };
  expect(await a(path + "/open", {})).toEqual(target);
  await a(other + "/open", { anydesk: true }, "POST", 400);
  await a(other, { anydeskId: access.anydeskId }, "PATCH");
  expect(await a(other + "/open", { anydesk: true })).toEqual(target);
  expect((await a(other + "/open", {})).protocol).toBe("SSH");
  for (const url of [path, other]) {
    expect((await a(url)).hasAnydeskPassword).toBe(false);
    expect(await a(url + "/copy", { kind: "login", anydesk: true })).toEqual({
      login: "123456789",
    });
    await a(url + "/reveal", { anydesk: true }, "POST", 400);
    await a(url + "/copy", { kind: "both", anydesk: true }, "POST", 400);
    await a(url, { anydeskPassword }, "PATCH");
    expect((await a(url)).hasAnydeskPassword).toBe(true);
  }
  expect(
    await db.audit.count({ where: { action: "server.anydesk.client.opened" } }),
  ).toBe(2);
  await a(other, { password: "", anydeskPassword: "" }, "PATCH");
  const list = await b("servers?protocol=ANYDESK&q=123%20456");
  expect(list.total).toBe(2);
  expect(JSON.stringify(list).includes(anydeskPassword)).toBe(false);
  expect((await b("servers/duplicates?anydeskId=123456789")).items.length).toBe(
    2,
  );
  const copied = await b(other + "/copy", { kind: "both", anydesk: true });
  expect(copied.login).toBe("123456789");
  expect(copied.password === anydeskPassword).toBe(true);
  expect((await b(other + "/reveal", {})).password === pass).toBe(true);
  const stored = await db.server.findMany();
  expect(
    stored.every((s) => s.anydeskPasswordCiphertext?.startsWith("v1:")),
  ).toBe(true);
  expect(
    stored[0].anydeskPasswordCiphertext !== stored[1].anydeskPasswordCiphertext,
  ).toBe(true);

  const passphrase = randomToken();
  const bytes = await a("data/export", {
    passphrase,
    passphraseConfirm: passphrase,
  });
  const form = new FormData();
  form.set(
    "file",
    new File([bytes], "backup.json", { type: "application/json" }),
  );
  form.set("passphrase", passphrase);
  form.set("mode", "update");
  await a(other, { anydeskId: null }, "PATCH");
  await a(other + "/reveal", { anydesk: true }, "POST", 400);
  await a(path, { anydeskPassword: randomToken() }, "PATCH");
  expect((await a("data/import/commit", form)).updated).toBe(2);
  for (const url of [other, path])
    expect(
      (await a(url + "/reveal", { anydesk: true })).password ===
        anydeskPassword,
    ).toBe(true);
  expect(
    Buffer.from(await a("audit/export.csv"))
      .toString()
      .includes(anydeskPassword),
  ).toBe(false);
  for (const url of [path, other]) {
    await a(url, { anydeskPassword: null }, "PATCH");
    expect((await a(url)).hasAnydeskPassword).toBe(false);
    expect(await a(url + "/open", { anydesk: true })).toEqual(target);
  }
  const withoutPasswords = await a("data/export", {
    passphrase,
    passphraseConfirm: passphrase,
  });
  form.set(
    "file",
    new File([withoutPasswords], "backup.json", { type: "application/json" }),
  );
  await a(other, { anydeskPassword }, "PATCH");
  expect((await a("data/import/commit", form)).updated).toBe(2);
  expect((await a(other)).hasAnydeskPassword).toBe(false);
  expect((await a(path)).hasAnydeskPassword).toBe(false);
  await a(other, { anydeskPassword }, "PATCH");
  await a(other, { protocol: "ANYDESK" }, "PATCH");
  await a(other + "/reveal", { anydesk: false }, "POST", 400);
  expect((await a(other + "/reveal", {})).password === anydeskPassword).toBe(
    true,
  );
  for (const url of [other, path]) await a(url, {}, "DELETE", 204);
});
it("enables TOTP and rejects replay, consumes one recovery code", async () => {
  const { secret } = await b("me/2fa/totp/setup", {});
  const code = await generate({ secret });
  const { recoveryCodes } = await b("me/2fa/totp/enable", { code });
  expect(recoveryCodes.length).toBe(10);
  await b("auth/logout", {}, "POST", 204);
  expect(
    (await b("auth/login", { login: member, password: pass })).requires2fa,
  ).toBe(true);
  await b("auth/2fa/verify", { method: "totp", code }, "POST", 401);
  await b("auth/2fa/verify", { method: "recovery", code: recoveryCodes[0] });
  expect((await b("me/2fa")).recoveryRemaining).toBe(9);
  await b("me/2fa/totp/disable", { password: pass }, "POST", 204);
});
it("filters events, marks notifications and protects the journal", async () => {
  const feed = await a("notifications");
  expect(feed.unreadCount).toBeGreaterThan(1);
  expect(
    feed.items.some((e: { actorLogin: string }) => e.actorLogin === login),
  ).toBe(false);
  await a("notifications/read-all", {});
  expect((await a("notifications/unread-count")).unreadCount).toBe(0);
  expect(
    (await b("audit?category=server&period=all&pageSize=2")).items,
  ).toHaveLength(2);
  const data = Buffer.from(await b("audit/export.csv")).toString();
  expect(data.startsWith("\ufeffid;created_at;")).toBe(true);
  expect(data.includes(pass)).toBe(false);
  await expect(
    db.$executeRawUnsafe("DELETE FROM audit_events"),
  ).rejects.toThrow();
});
it("round trips encrypted data with preview, skip and update", async () => {
  const { server } = await a(
    "servers",
    {
      name: "alpha",
      host: "db",
      protocol: "RDP",
      login: member,
      password: pass,
    },
    "POST",
    201,
  );
  const passphrase = randomToken();
  const bytes = await b("data/export", {
    passphrase,
    passphraseConfirm: passphrase,
  });
  expect(Buffer.from(bytes).toString().includes(pass)).toBe(false);
  const form = new FormData();
  form.set(
    "file",
    new File([bytes], "backup.json", { type: "application/json" }),
  );
  form.set("passphrase", randomToken());
  await a("data/import/preview", form, "POST", 422);
  form.set("passphrase", passphrase);
  expect((await a("data/import/preview", form)).servers.conflicts).toBe(1);
  expect((await a("data/import/commit", form)).skipped).toBe(1);
  await a("servers/" + server.id, { password: randomToken() }, "PATCH");
  form.set("mode", "update");
  await b("notifications/read-all", {});
  expect((await a("data/import/commit", form)).updated).toBe(1);
  expect((await b("notifications")).unreadCount).toBe(1);
  expect(
    (await a("servers/" + server.id + "/reveal", {})).password === pass,
  ).toBe(true);
  await a("servers/" + server.id, {}, "DELETE", 204);
  expect((await a("data/import/commit", form)).added).toBe(1);
});

it("links Telegram once, rejects wrong headers, enforces cooldown and verifies a mock code", async () => {
  const secret = randomToken();
  vi.stubEnv("TELEGRAM_BOT_TOKEN", randomToken());
  vi.stubEnv("TELEGRAM_BOT_USERNAME", "serverbook_test");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", secret);
  let code = "";
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const text = JSON.parse(String(init.body)).text;
    code = text.match(/\d{6}/)?.[0] || "";
    return Response.json({ ok: true });
  });
  try {
    const link = await b("me/2fa/telegram/link", {});
    const token = new URL(link.deepLink).searchParams.get("start");
    async function hook(header: string) {
      return GET(
        new NextRequest(url + "/api/telegram/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-telegram-bot-api-secret-token": header,
          },
          body: JSON.stringify({
            message: {
              chat: { id: 123, type: "private" },
              text: "/start " + token,
            },
          }),
        }),
      );
    }
    expect((await hook("invalid")).status).toBe(403);
    expect((await hook(secret)).status).toBe(200);
    expect((await b("me/2fa")).telegramLinked).toBe(true);
    expect((await b("me/2fa/telegram/enable", {})).recoveryCodes).toHaveLength(
      10,
    );
    await b("auth/logout", {}, "POST", 204);
    await b("auth/login", { login: member, password: pass });
    await b("auth/2fa/telegram/send", {});
    await b("auth/2fa/telegram/send", {}, "POST", 429);
    expect(code.length).toBe(6);
    await b("auth/2fa/verify", { method: "telegram", code });
    await b("me/2fa/telegram/disable", {}, "POST", 204);
    await b("me/2fa/telegram/unlink", { password: pass }, "POST", 204);
    expect((await b("me/2fa")).telegramLinked).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
it("invalidates old reset links and sessions, protects the admin and preserves history", async () => {
  const other = client(),
    me = await b("auth/me"),
    id = me.user.id;
  await other("auth/login", { login: member, password: pass });
  const fresh = randomToken();
  await b(
    "auth/password",
    { currentPassword: pass, newPassword: fresh, newPasswordConfirm: fresh },
    "POST",
    204,
  );
  await other("auth/me", undefined, "GET", 401);
  const path = "admin/users/" + id;
  const reset = async () =>
    new URL(
      (await a(path + "/password-reset-link", {}, "POST", 201)).url,
    ).searchParams.get("token");
  const first = await reset(),
    second = await reset();
  const apply = (token: string | null, status: number) =>
    other(
      "auth/reset-password",
      { token, newPassword: pass, newPasswordConfirm: pass },
      "POST",
      status,
    );
  await apply(first, 410);
  await apply(second, 204);
  await apply(second, 410);
  await b("auth/me", undefined, "GET", 401);
  await a(path + "/reset-2fa", {}, "POST", 204);
  await a("admin/users/" + (await a("auth/me")).user.id, {}, "DELETE", 403);
  await a(path, {}, "DELETE", 204);
  expect(await db.audit.count({ where: { actorUserId: id } })).toBeGreaterThan(
    0,
  );
  const i = await a("admin/invites", {}, "POST", 201);
  await a("admin/invites/" + i.id, {}, "DELETE", 204);
  expect((await other("invites/" + i.url.split("/").pop())).reason).toBe(
    "revoked",
  );
});

it("rolls back batches and imports a thousand rows with normalized tags", async () => {
  const passphrase = randomToken();
  const records = Array.from({ length: 1000 }, (_, i) => ({
    name: "batch-" + i,
    host: "import-" + i + ".local",
    port: 22,
    protocol: "SSH",
    login: "deploy",
    password: randomToken(),
    folder: "Import",
    tags: ["team", "Team"],
  }));
  const raw = await pack(
    { folders: [], tags: [], exportedBy: login, servers: records },
    passphrase,
  );
  const form = new FormData();
  form.set("passphrase", passphrase);
  form.set(
    "file",
    new File([JSON.stringify(raw)], "batch.json", { type: "application/json" }),
  );
  const commit = () => a("data/import/commit", form);
  await db.$executeRawUnsafe(
    "ALTER TABLE servers ADD CONSTRAINT rollback_fixture CHECK (name <> 'batch-300')",
  );
  try {
    await a("data/import/commit", form, "POST", 500);
    expect(await db.folder.count({ where: { name: "Import" } })).toBe(0);
    expect(await db.server.count({ where: { name: "batch-0" } })).toBe(0);
  } finally {
    await db.$executeRawUnsafe(
      "ALTER TABLE servers DROP CONSTRAINT rollback_fixture",
    );
  }
  const t = performance.now();
  expect((await commit()).added).toBe(1000);
  console.info("1000 inserts, ms", Math.round(performance.now() - t));
  const first = await a("servers?q=batch-&pageSize=10&sort=name_asc");
  expect(first.totalPages).toBe(100);
  expect(first.items[0].tags.length).toBe(1);
  form.set("mode", "update");
  expect((await commit()).updated).toBe(1000);
}, 90000);
it("changes the administrator on bootstrap and resets sessions", async () => {
  await expect(bootstrap("another", "short")).rejects.toThrow();
  await bootstrap("another", randomToken());
  await a("admin/users", undefined, "GET", 403);
  await bootstrap(login, randomToken());
  await a("auth/me", undefined, "GET", 401);
});
