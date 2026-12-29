import { createServer } from "node:http";
import { test, expect, type Page } from "@playwright/test";
import { db } from "../../src/server/db";
import { bootstrap } from "../../src/server/bootstrap";
import { randomToken } from "../../src/lib/crypto";
import { generate } from "otplib";
import { readFile } from "node:fs/promises";
const login = process.env.ADMIN_LOGIN!,
  password = process.env.ADMIN_INITIAL_PASSWORD!;
test.beforeAll(async () => {
  if (
    !new URL(process.env.DATABASE_URL!).pathname.endsWith("_test") ||
    !/^http:\/\/localhost[:/]/.test(process.env.APP_URL!)
  )
    throw Error("Только для localhost и *_test");
  await db.$executeRawUnsafe(
    "TRUNCATE users, servers, folders, tags, audit_events, invites CASCADE",
  );
  await bootstrap();
});
test.afterAll(async () => {
  await db.$disconnect();
});
const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function enter(p: Page) {
  await p.goto("/login");
  await p.locator("input[name=login]").fill(login);
  await p.locator("input[name=password]").fill(password);
  await btn(p, "Войти").click();
}
async function snapshot(p: Page, n: string, all = false) {
  if (!process.env.SHOTS) return;
  await p.evaluate(() => document.fonts.ready);
  for (const theme of all ? ["dark", "light"] : ["dark"]) {
    await p.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of all ? [1440, 1024, 390] : [1440]) {
      await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
      await p.waitForTimeout(100);
      expect(
        await p.evaluate(() => document.documentElement.scrollWidth),
        n,
      ).toBeLessThanOrEqual(width);
      await p.screenshot({
        path: "docs/screenshots/" + theme + "/" + width + "/" + n + ".png",
        fullPage: true,
        animations: "disabled",
        maskColor: "#263548",
        mask: [p.locator("dialog code,dialog img")],
      });
    }
  }
  await p.setViewportSize({ width: 1440, height: 960 });
  await p.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
}
test("team workflow and visual acceptance", async ({ page: p, browser }) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.name));
  await p.goto("/login");
  await btn(p, "Войти").waitFor();
  await snapshot(p, "01-login", true);
  await enter(p);
  await p.locator("h1").filter({ hasText: "Серверы" }).waitFor();
  const post = async (path: string, data = {}) => {
    const r = await p.request.post("/api/" + path, {
      data,
      headers: { Origin: process.env.APP_URL! },
    });
    expect(r.ok(), path).toBe(true);
    return r.status() === 204 ? null : r.json();
  };
  const folder = await post("folders", { name: "Production" }),
    tag = await post("tags", { name: "prod" });
  for (const [i, name] of [
    "prod-web-01",
    "prod-db-01",
    "win-finance",
    "staging-api",
    "office-gateway",
    "backup",
    "internal-git",
    "prod-web-02",
    "monitoring",
  ].entries()) {
    await post("servers", {
      name,
      protocol: i === 2 ? "RDP" : i === 5 ? "OTHER" : "SSH",
      port: i === 2 ? 3389 : 22,
      login: "deploy",
      host: "10.10.1." + (10 + i),
      folderId: folder.id,
      tagIds: [tag.id],
      favorite: i % 4 === 0,
      password: randomToken(),
    });
  }
  await p.reload();
  await p.locator("article.card").first().waitFor();
  await snapshot(p, "04-dashboard", true);
  for (const width of [360, 390, 1024, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (width < 1280) {
      await btn(p, "Открыть меню").click();
      await p.locator("dialog").waitFor();
      await p.keyboard.press("Escape");
      await expect(btn(p, "Открыть меню")).toBeFocused();
    }
  }
  await p.getByLabel("Поиск серверов").fill("finance");
  await expect(p.locator("article.card")).toHaveCount(1);
  await p.getByRole("link", { name: "Добавить сервер" }).click();
  await btn(p, "Создать сервер").waitFor();
  await snapshot(p, "06-server-form", true);
  await p.getByLabel("Название *", { exact: true }).fill("web-duplicate");
  await p.getByLabel("Хост / IP *", { exact: true }).fill("10.10.1.10");
  await p.getByLabel("Логин *", { exact: true }).fill("deploy");
  await p.locator(".warning").waitFor();
  await btn(p, "Сгенерировать пароль").click();
  await btn(p, "Использовать").click();
  const secret = await p.locator("input[type=password]").inputValue();
  expect(secret.length).toBe(20);
  await btn(p, "Создать сервер").click();
  await p.getByRole("heading", { name: "web-duplicate" }).waitFor();
  await snapshot(p, "05-server-detail", true);
  await btn(p, "Показать пароль").click();
  await expect
    .poll(
      async () =>
        await p
          .locator("article")
          .innerText()
          .then((t) => t.includes(secret)),
    )
    .toBe(true);
  await btn(p, "Скрыть пароль").click();
  await btn(p, "Скопировать оба").click();
  await expect
    .poll(
      async () =>
        await p
          .evaluate(() => navigator.clipboard.readText())
          .then((t) => t.replaceAll("\r\n", "\n") === "deploy\n" + secret),
    )
    .toBe(true);
  await btn(p, "Открыть в клиенте").click();
  await expect(p.locator("dialog code")).toHaveText(
    "ssh://deploy@10.10.1.10:22",
  );
  await p.keyboard.press("Escape");
  await p.getByRole("link", { name: "Редактировать" }).click();
  await btn(p, "Сохранить").click();
  await btn(p, "Удалить").click();
  await btn(p, "Подтвердить").click();
  await p.waitForURL("**/");
  await p.goto("/trash");
  await btn(p, "Восстановить").waitFor();
  await snapshot(p, "08-trash");
  await btn(p, "Восстановить").click();
  await p.getByText("Корзина пуста").waitFor();
  await p.goto("/folders");
  await p.locator("main .listrow").first().waitFor();
  await snapshot(p, "07-folders-tags");
  await p.goto("/audit");
  await p.locator("tbody").waitFor();
  await snapshot(p, "09-audit", true);
  await btn(p, "За 1 день").click();
  const download = p.waitForEvent("download");
  await btn(p, "Экспорт CSV").click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await p.goto("/users");
  await p.locator("tbody").waitFor();
  await snapshot(p, "11-users-invites", true);
  await btn(p, "Создать приглашение").click();
  const link = await p.locator("dialog input").inputValue();
  await p.keyboard.press("Escape");
  const member = await browser.newPage();
  await member.goto(link);
  await btn(member, "Создать аккаунт").waitFor();
  await snapshot(member, "13-invite-accept");
  const other = randomToken();
  await member.locator("input[name=login]").fill("maria");
  await member.locator("input[name=password]").fill(other);
  await member.locator("input[name=passwordConfirm]").fill(other);
  await btn(member, "Создать аккаунт").click();
  await member.locator("article.card").first().waitFor();
  await p.goto("/notifications");
  await p.locator(".event").first().waitFor();
  await snapshot(p, "10-notifications");
  await btn(p, "Отметить все прочитанными").click();
  await expect(btn(p, "Отметить все прочитанными")).toBeDisabled();
  await p.goto("/users");
  await p
    .getByRole("row")
    .filter({ hasText: "maria" })
    .getByRole("button")
    .click();
  await btn(p, "Ссылка для сброса пароля").click();
  const reset = await p.locator("dialog input").inputValue();
  await member.goto(reset);
  await btn(member, "Сохранить пароль").waitFor();
  await snapshot(member, "14-reset-password");

  const replacement = randomToken();
  await member.locator("input[name=newPassword]").fill(replacement);
  await member.locator("input[name=newPasswordConfirm]").fill(replacement);
  await btn(member, "Сохранить пароль").click();
  await member.locator(".alert.success").waitFor();
  await member.close();
  await p.goto("/data");
  await btn(p, "Скачать JSON").waitFor();
  await snapshot(p, "15-data-export-import");
  const phrase = randomToken();
  await p.locator("input[name=passphrase]").first().fill(phrase);
  await p.locator("input[name=passphraseConfirm]").fill(phrase);
  const file = p.waitForEvent("download");
  await btn(p, "Скачать JSON").click();
  await p.locator("input[type=file]").setInputFiles({
    name: "file.json",
    mimeType: "application/json",
    buffer: await readFile(await (await file).path()),
  });
  await p.locator("input[name=passphrase]").last().fill(phrase);
  await btn(p, "Проверить файл").click();
  await btn(p, "Импортировать").click();
  await p.locator(".alert.success").waitFor();
  await p.goto("/profile");
  await btn(p, "Настроить").waitFor();
  await snapshot(p, "12-profile-security", true);
  await btn(p, "Переключить тему").click();
  await p.reload();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "light");
  await btn(p, "Переключить тему").click();
  await btn(p, "Настроить").click();
  await p.locator("dialog code").waitFor();
  await snapshot(p, "03-2fa-setup");
  const key = await p.locator("dialog code").innerText();
  await p.locator("input[name=code]").fill(await generate({ secret: key }));
  await btn(p, "Включить").click();
  const backup = await p.locator(".codes span").first().innerText();
  await btn(p, "Готово").click();
  await btn(p, "Выйти").click();
  await p.waitForURL("**/login");
  await enter(p);
  await btn(p, "Использовать резервный код").waitFor();
  await snapshot(p, "02-2fa", true);
  await btn(p, "Использовать резервный код").click();
  await p.locator("input[name=code]").fill(backup);
  await btn(p, "Подтвердить").click();
  await p.locator("article.card").first().waitFor();

  await p.goto("/profile");
  await btn(p, "Выключить").click();
  await p.locator("dialog input[type=password]").fill(password);
  await btn(p, "Подтвердить").click();
  await btn(p, "Настроить").waitFor();
  let code = "";
  const mock = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    code = JSON.parse(raw).text.match(/\d{6}/)?.[0] || "";
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise<void>((resolve, reject) => {
    mock.once("error", reject);
    mock.listen(38351, "127.0.0.1", resolve);
  });
  try {
    await btn(p, "Подключить Telegram").click();
    const href = await p.locator("dialog a").getAttribute("href");
    const hook = await p.request.post("/api/telegram/webhook", {
      headers: {
        "X-Telegram-Bot-Api-Secret-Token":
          "mock-webhook-secret-for-loopback-only",
      },
      data: {
        message: {
          text: "/start " + new URL(href!).searchParams.get("start"),
          chat: { id: 100, type: "private" },
        },
      },
    });
    expect(hook.status()).toBe(200);
    await btn(p, "Включить").click();
    await btn(p, "Готово").click();
    await btn(p, "Выйти").click();
    await p.waitForURL("**/login");
    await enter(p);
    await btn(p, "Отправить код").click();
    await expect.poll(() => code.length).toBe(6);
    await p.locator("input[name=code]").fill(code);
    await btn(p, "Подтвердить").click();
    await p.locator("article.card").first().waitFor();
    await p.goto("/profile");
    await btn(p, "Отвязать").click();
    await p.locator("dialog input[type=password]").fill(password);
    await btn(p, "Подтвердить").click();
    await btn(p, "Подключить Telegram").waitFor();
  } finally {
    mock.close();
  }
  await p.goto("/missing");
  await p.getByText("404").waitFor();
  await p.goto("/");
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  expect(
    await p.evaluate(async () => {
      const keys = await caches.keys();
      for (const k of keys)
        if (
          (await (await caches.open(k)).keys()).some((r) =>
            r.url.includes("/api/"),
          )
        )
          return true;
      return false;
    }),
  ).toBe(false);
  await p.context().setOffline(true);
  await p.goto("/profile");
  await p.getByText("Нет подключения к серверу.").waitFor();
  await snapshot(p, "16-system-states");
  await p.context().setOffline(false);
  expect(errors).toEqual([]);
});

test("AnyDesk alone on mobile and alongside SSH on desktop", async ({
  page: p,
}) => {
  const remote = randomToken(),
    ssh = randomToken();
  // Keep the browser from asking a local AnyDesk installation to connect.
  const targets: string[] = [];
  await p.route("**/api/servers/*/open", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    targets.push(data.uri);
    await route.fulfill({
      response,
      json: { ...data, uri: "test-" + data.uri },
    });
  });
  async function openAnydesk() {
    await btn(p, "Открыть в AnyDesk").click();
    await expect(p.locator("dialog code")).toHaveText("test-anydesk:123456789");
    expect(targets.pop()).toBe("anydesk:123456789");
    await p
      .locator("dialog")
      .getByRole("button", { name: "Скопировать ID AnyDesk" })
      .click();
    await expect
      .poll(() =>
        p.evaluate(
          async () => (await navigator.clipboard.readText()) === "123456789",
        ),
      )
      .toBe(true);
    await p.keyboard.press("Escape");
  }
  const fits = async () =>
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  await enter(p);
  await p.getByRole("link", { name: "Добавить сервер" }).click();
  await p.setViewportSize({ width: 360, height: 800 });
  await p.getByLabel("Протокол *").selectOption("ANYDESK");
  await expect(p.getByLabel("Хост / IP *")).toHaveCount(0);
  await p.getByLabel("ID AnyDesk *").fill("123 456 789");
  await expect(p.getByLabel("Пароль AnyDesk (необязательно)")).toHaveValue("");
  await fits();
  await btn(p, "Создать сервер").click();
  await p.getByRole("heading", { name: "AnyDesk 123456789" }).waitFor();
  await expect(btn(p, "Открыть в клиенте")).toHaveCount(0);
  await expect(p.getByText("Не сохранён", { exact: true })).toBeVisible();
  await expect(btn(p, "Показать пароль AnyDesk")).toHaveCount(0);
  await openAnydesk();
  await fits();
  await p.getByRole("link", { name: "Редактировать" }).click();
  await p.getByLabel("Пароль AnyDesk (необязательно)").fill(remote);
  await btn(p, "Сохранить").click();
  await btn(p, "Показать пароль AnyDesk").click();
  await expect
    .poll(async () => (await p.locator("article").innerText()).includes(remote))
    .toBe(true);
  await btn(p, "Скрыть пароль AnyDesk").click();
  await btn(p, "Скопировать ID и пароль AnyDesk").click();
  await expect
    .poll(
      async () =>
        (await p.evaluate(() => navigator.clipboard.readText())).replaceAll(
          "\r\n",
          "\n",
        ) ===
        "123456789\n" + remote,
    )
    .toBe(true);
  await p.setViewportSize({ width: 1440, height: 960 });
  await p.getByRole("link", { name: "Редактировать" }).click();
  await p.getByLabel("Протокол *").selectOption("SSH");
  await p.getByLabel("Название *").fill("workstation");
  await p.getByLabel("Хост / IP *").fill("office.local");
  await p.getByLabel("Логин *").fill("deploy");
  await p.getByLabel("Пароль *", { exact: true }).fill(ssh);
  await expect(p.getByLabel("Добавить доступ AnyDesk")).toBeChecked();
  await btn(p, "Сохранить").click();
  await p.getByRole("heading", { name: "workstation" }).waitFor();
  await expect(btn(p, "Открыть в клиенте")).toBeVisible();
  await openAnydesk();
  await btn(p, "Показать пароль").click();
  await expect
    .poll(async () => (await p.locator("article").innerText()).includes(ssh))
    .toBe(true);
  await btn(p, "Показать пароль AnyDesk").click();
  await expect
    .poll(async () => {
      const text = await p.locator("article").innerText();
      return text.includes(remote) && !text.includes(ssh);
    })
    .toBe(true);
  await p.getByRole("link", { name: "Редактировать" }).click();
  await p.getByLabel("Удалить сохранённый пароль AnyDesk").check();
  await btn(p, "Сохранить").click();
  await expect(p.getByText("Не сохранён", { exact: true })).toBeVisible();
  await expect(btn(p, "Показать пароль AnyDesk")).toHaveCount(0);
  await p.goto("/");
  await p.setViewportSize({ width: 360, height: 800 });
  await p.getByLabel("Поиск серверов").fill("123456789");
  await expect(p.locator("article.card")).toHaveCount(1);
  await btn(p, "Скопировать ID AnyDesk").waitFor();
  await fits();
  await openAnydesk();
  await expect(p.locator("article.card")).toHaveCount(1);
});
