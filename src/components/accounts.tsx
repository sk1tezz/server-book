"use client";
import { useState, useEffect } from "react";
import { Download, Shield, MessageCircle, KeyRound, Plus } from "lucide-react";
import {
  api,
  useUI,
  useLoad,
  Field,
  Button,
  brand,
  Theme,
  Heading,
  Table,
  date,
  Wait,
  useBook,
  type Account,
} from "./ui";

function NewPassword({ invite = false }: { invite?: boolean }) {
  return (
    <>
      <Field
        label={invite ? "Пароль" : "Новый пароль"}
        minLength={12}
        maxLength={128}
        name={invite ? "password" : "newPassword"}
        type="password"
        autoComplete="new-password"
        hint="Минимум 12 символов"
      />
      <Field
        label="Повторите пароль"
        type="password"
        name={invite ? "passwordConfirm" : "newPasswordConfirm"}
        autoComplete="new-password"
      />
    </>
  );
}
const credentials = (
  <Field
    label="Логин"
    name="login"
    minLength={3}
    maxLength={64}
    pattern="[a-zA-Z0-9._\-]+"
    autoComplete="username"
  />
);
export function Entry({ path }: { path: string }) {
  const invite = path.startsWith("invite/"),
    reset = path === "reset-password";
  const { data, error } = useLoad<{ valid: boolean }>(
    invite ? "invites/" + path.split("/")[1] : null,
  );
  const [methods, setMethods] = useState<string[]>([]),
    [method, setMethod] = useState(""),
    [done, setDone] = useState(false),
    [wait, setWait] = useState(0),
    [err, setError] = useState(""),
    [name, setName] = useState("");
  const { run, busy } = useUI();
  useEffect(() => {
    if (wait) {
      const timer = setTimeout(() => setWait(wait - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [wait]);
  const title = invite
    ? "Приглашение в ServerBook"
    : reset
      ? "Сброс пароля"
      : method
        ? "Подтверждение входа"
        : "Вход в аккаунт";
  const invalid =
    (invite && data && !data.valid) ||
    (reset && !new URLSearchParams(location.search).get("token"));
  return (
    <>
      <div className="auth-theme">
        <a href="/" className="btn ghost">
          К серверам
        </a>
        <Theme />
      </div>
      <main className="auth">
        <div className="auth-card">
          {brand}
          <h1>{title}</h1>
          <p className="intro">
            {invite
              ? "Создайте аккаунт участника команды."
              : reset
                ? "Установите новый пароль аккаунта."
                : method
                  ? "Вход в аккаунт " + name
                  : "Доступы к серверам — в одном месте"}
          </p>
          {invalid ? (
            <p className="alert error">
              Ссылка недействительна или истекла. Обратитесь к администратору.
            </p>
          ) : invite && !data ? (
            <Wait error={error} />
          ) : done ? (
            <p className="alert success">
              Пароль изменён. Войдите с новым паролем.
            </p>
          ) : (
            <form
              className="stack"
              key={method}
              onSubmit={(e) => {
                e.preventDefault();
                const body = Object.fromEntries(new FormData(e.currentTarget));
                setError("");
                void run(async () => {
                  try {
                    if (invite)
                      await api(
                        "invites/" + path.split("/")[1] + "/accept",
                        body,
                      );
                    else if (reset) {
                      await api("auth/reset-password", {
                        ...body,
                        token: new URLSearchParams(location.search).get(
                          "token",
                        ),
                      });
                      history.replaceState(null, "", "/login");
                      setDone(true);
                      return;
                    } else if (method)
                      await api("auth/2fa/verify", { ...body, method });
                    else {
                      const result = await api<{ methods?: string[] }>(
                        "auth/login",
                        body,
                      );
                      if (result.methods) {
                        setMethods(result.methods);
                        setName(String(body.login));
                        setMethod(result.methods[0]);
                        return;
                      }
                    }
                    location.replace("/");
                  } catch (e) {
                    setError(
                      e instanceof Error && !(e instanceof TypeError)
                        ? e.message
                        : "Не удалось подключиться к серверу.",
                    );
                  }
                });
              }}
            >
              {err && (
                <div id="entry-error" className="alert error" role="alert">
                  {err}
                </div>
              )}
              {method ? (
                <>
                  {method !== "recovery" && (
                    <div className="tabs">
                      {methods.map((m) => (
                        <button
                          key={m}
                          className={m === method ? "active" : ""}
                          type="button"
                          onClick={() => {
                            setMethod(m);
                            setError("");
                          }}
                        >
                          {m === "totp" ? "Приложение" : "Telegram"}
                        </button>
                      ))}
                    </div>
                  )}
                  {method === "telegram" && (
                    <Button
                      className="btn"
                      type="button"
                      disabled={!!wait}
                      onClick={() =>
                        run(async () => {
                          await api("auth/2fa/telegram/send", {});
                          setWait(30);
                        }, "Код отправлен")
                      }
                    >
                      {wait
                        ? "Повторить через " + wait + " с"
                        : "Отправить код"}
                    </Button>
                  )}
                  <Field
                    name="code"
                    label={
                      method === "totp"
                        ? "Код из приложения"
                        : method === "telegram"
                          ? "Код из Telegram"
                          : "Резервный код"
                    }
                    autoComplete="one-time-code"
                    placeholder={
                      method === "recovery" ? "XXXXX-XXXXX" : "000000"
                    }
                    aria-invalid={!!err}
                    aria-describedby={err ? "entry-error" : undefined}
                  />
                </>
              ) : (
                <>
                  {!reset && credentials}
                  {invite || reset ? (
                    <NewPassword invite={invite} />
                  ) : (
                    <Field
                      label="Пароль"
                      type="password"
                      name="password"
                      placeholder="Введите пароль"
                      autoComplete="current-password"
                      aria-invalid={!!err}
                      aria-describedby={err ? "entry-error" : undefined}
                    />
                  )}
                </>
              )}
              <Button>
                {busy
                  ? "Подождите…"
                  : invite
                    ? "Создать аккаунт"
                    : reset
                      ? "Сохранить пароль"
                      : method
                        ? "Подтвердить"
                        : "Войти"}
              </Button>
              {method && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    setMethod(method === "recovery" ? methods[0] : "recovery")
                  }
                >
                  {method === "recovery"
                    ? "Другой способ"
                    : "Использовать резервный код"}
                </button>
              )}
            </form>
          )}
          <div className="foot">
            {method || invite || reset ? (
              <a href="/login" className="link">
                Назад ко входу
              </a>
            ) : (
              <>
                Нет аккаунта? Попросите администратора пригласить вас.
                <br />
                Забыли пароль? Обратитесь к администратору.
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
export function Logout() {
  const { run } = useUI();
  return (
    <Button
      className="btn danger"
      onClick={() =>
        run(async () => {
          await api("auth/logout", {});
          location.replace("/login");
        })
      }
    >
      Выйти
    </Button>
  );
}
function useFactors() {
  const { show, refresh, close, copy, run } = useUI();
  function submit(path: string, body = {}) {
    return run(async () => {
      const result = await api<{ recoveryCodes?: string[] } | undefined>(
        "me/2fa/" + path,
        body,
      );
      close();
      refresh();
      if (result?.recoveryCodes) {
        const list = result.recoveryCodes;
        show(
          "Резервные коды",
          <>
            <p>Каждый код одноразовый. Сохраните их сейчас в надёжном месте.</p>
            <div className="codes mono">
              {list.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </div>
            <button className="btn" onClick={() => copy(list.join("\n"))}>
              Скопировать коды
            </button>
            <button className="btn primary" onClick={close}>
              Готово
            </button>
          </>,
        );
      }
    }, "Настройки обновлены");
  }
  function password(path: string, title: string) {
    show(
      title,
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(path, Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <Field label="Текущий пароль" name="password" type="password" />
        <Button>Подтвердить</Button>
      </form>,
    );
  }
  return { submit, password };
}
export function Setup({ telegram = false }: { telegram?: boolean }) {
  const { submit } = useFactors(),
    { refresh, close } = useUI();
  const [result, set] = useState<{
      secret: string;
      qrDataUrl: string;
      deepLink: string;
    }>(),
    [error, fail] = useState(""),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const start = setTimeout(
      () =>
        api<NonNullable<typeof result>>(
          "me/2fa/" + (telegram ? "telegram/link" : "totp/setup"),
          {},
          "POST",
          controller.signal,
        )
          .then((r) => {
            if (active) set(r);
          })
          .catch((e) => {
            if (active)
              fail(
                e instanceof TypeError
                  ? "Нет подключения к серверу."
                  : e.message,
              );
          }),
      50,
    );
    const timer = setTimeout(() => {
      if (active) {
        set(undefined);
        fail("Время настройки истекло.");
      }
    }, 600000);
    return () => {
      active = false;
      clearTimeout(start);
      clearTimeout(timer);
      controller.abort();
    };
  }, [telegram, attempt]);
  useEffect(() => {
    if (!telegram || !result) return;
    const timer = setInterval(
      () =>
        api<Account>("me/2fa")
          .then((r) => {
            if (r.telegramLinked) {
              clearInterval(timer);
              close();
              refresh();
            }
          })
          .catch(() => {}),
      3000,
    );
    return () => clearInterval(timer);
  }, [telegram, result, refresh, close]);
  if (error)
    return (
      <>
        <p className="alert error">{error}</p>
        <button
          className="btn"
          onClick={() => {
            fail("");
            retry(attempt + 1);
          }}
        >
          Повторить
        </button>
      </>
    );
  if (!result) return <Wait />;
  if (telegram)
    return (
      <>
        <p>
          Откройте чат и нажмите «Запустить». После привязки включите коды в
          профиле.
        </p>
        <a
          className="btn primary"
          href={result.deepLink}
          rel="noreferrer"
          target="_blank"
        >
          Открыть Telegram
        </a>
        <p>Ожидаем подключения…</p>
      </>
    );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(
          "totp/enable",
          Object.fromEntries(new FormData(e.currentTarget)),
        );
      }}
    >
      <p>
        Отсканируйте QR-код в приложении-аутентификаторе или введите ключ
        вручную.
      </p>
      <img
        className="mx-auto"
        width={200}
        src={result.qrDataUrl}
        alt="QR-код для приложения"
      />
      <code>{result.secret}</code>
      <Field
        label="Код из приложения"
        name="code"
        inputMode="numeric"
        pattern="[0-9]{6}"
      />
      <Button>Включить</Button>
    </form>
  );
}
export function Profile() {
  const { user: u, install } = useBook(),
    { run, show, ask } = useUI(),
    { password, submit } = useFactors();
  return (
    <>
      <Heading
        title="Профиль и безопасность"
        desc="Управляйте аккаунтом и защитой доступа."
      />
      <div className="stack">
        <section className="panel stack">
          <h2>Аккаунт</h2>
          <div className="row">
            <span className="avatar">{u.login[0].toUpperCase()}</span>
            <div className="grow">
              <b>{u.login}</b>
              <p className="small secondary">
                {u.isAdmin ? "Администратор" : "Участник"}
              </p>
            </div>
            <small>Создан {date(u.createdAt)}</small>
            <button
              className="btn"
              disabled={!install}
              title={install ? "" : "Установка недоступна в этом браузере"}
              onClick={install}
            >
              <Download />
              Установить приложение
            </button>
          </div>
        </section>
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            void run(async () => {
              await api("auth/password", Object.fromEntries(new FormData(f)));
              f.reset();
            }, "Пароль изменён");
          }}
        >
          <h2>Смена пароля</h2>
          <Field
            label="Текущий пароль"
            type="password"
            name="currentPassword"
          />
          <NewPassword />
          <div>
            <Button>Сменить пароль</Button>
          </div>
        </form>
        <section className="panel">
          <h2>Двухфакторная аутентификация</h2>
          <div className="listrow">
            <Shield />
            <div className="grow">
              Приложение-аутентификатор
              <p className="small secondary">
                {u.totpEnabled ? "TOTP · Включено" : "Выключено"}
              </p>
            </div>
            {u.totpEnabled ? (
              <button
                className="btn danger"
                onClick={() => password("totp/disable", "Выключить TOTP")}
              >
                Выключить
              </button>
            ) : (
              <button
                className="btn"
                onClick={() => show("Настройка 2FA", <Setup />)}
              >
                Настроить
              </button>
            )}
          </div>
          <div className="listrow">
            <MessageCircle />
            <div className="grow">
              Коды в Telegram
              <p className="secondary small">
                {!u.telegramAvailable
                  ? "Telegram-коды не настроены администратором"
                  : u.telegramLinked
                    ? u.telegramUsername || "Подключён"
                    : "Не подключено"}
              </p>
            </div>
            {u.telegramLinked ? (
              <>
                <button
                  className="btn"
                  disabled={!u.telegramEnabled && !u.telegramAvailable}
                  onClick={() =>
                    u.telegramEnabled
                      ? ask(
                          "Выключить коды?",
                          "Вход по Telegram станет недоступен.",
                          () => api("me/2fa/telegram/disable", {}),
                        )
                      : submit("telegram/enable")
                  }
                >
                  {u.telegramEnabled ? "Выключить" : "Включить"}
                </button>
                <button
                  className="btn danger"
                  onClick={() =>
                    password("telegram/unlink", "Отвязать Telegram")
                  }
                >
                  Отвязать
                </button>
              </>
            ) : (
              <button
                className="btn"
                disabled={!u.telegramAvailable}
                onClick={() => show("Подключить Telegram", <Setup telegram />)}
              >
                Подключить Telegram
              </button>
            )}
          </div>
          <div className="listrow">
            <KeyRound />
            <div className="grow">
              Резервные коды
              <p className="secondary small">
                Осталось {u.recoveryRemaining} из 10
              </p>
            </div>
            <button
              className="btn"
              disabled={!u.totpEnabled && !u.telegramEnabled}
              onClick={() =>
                password("recovery/regenerate", "Заменить резервные коды")
              }
            >
              Сгенерировать новые
            </button>
          </div>
        </section>
        <div>
          <Logout />
        </div>
      </div>
    </>
  );
}
type Invite = {
  id: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  acceptedByLogin?: string;
};
export function Users() {
  const users = useLoad<Account[]>("admin/users"),
    invites = useLoad<Invite[]>("admin/invites"),
    [tab, set] = useState(false);
  const { ask, copy, show, run, refresh } = useUI();
  function link(path: string) {
    return run(async () => {
      const { url, expiresAt } = await api<{ url: string; expiresAt: string }>(
        path,
        {},
      );
      refresh();
      show(
        "Одноразовая ссылка",
        <>
          <p>Действует до {date(expiresAt)}</p>
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
          <button className="btn primary" onClick={() => copy(url)}>
            Скопировать ссылку
          </button>
        </>,
      );
    });
  }
  const statuses: Record<string, string> = {
    pending: "Ожидает",
    accepted: "Принято",
    revoked: "Отозвано",
    expired: "Истекло",
  };
  return (
    <>
      <Heading
        title="Пользователи и приглашения"
        desc="Управление доступом к командному блокноту."
      >
        <Button onClick={() => link("admin/invites")}>
          <Plus />
          Создать приглашение
        </Button>
      </Heading>
      <section className="panel stack">
        <div className="tabs">
          <button className={!tab ? "active" : ""} onClick={() => set(false)}>
            Пользователи
          </button>
          <button className={tab ? "active" : ""} onClick={() => set(true)}>
            Приглашения
          </button>
        </div>
        {!users.data || !invites.data ? (
          <Wait error={users.error || invites.error} />
        ) : tab ? (
          <Table
            headers={[
              "Создано",
              "Статус",
              "Действует до",
              "Принял",
              "Действия",
            ]}
            rows={invites.data.map((i) => [
              date(i.createdAt),
              statuses[i.status],
              date(i.expiresAt),
              i.acceptedByLogin || "—",
              i.status === "pending" ? (
                <button
                  key={i.id}
                  className="btn danger"
                  onClick={() =>
                    ask(
                      "Отозвать приглашение?",
                      "Ссылка перестанет действовать.",
                      () => api("admin/invites/" + i.id, {}, "DELETE"),
                    )
                  }
                >
                  Отозвать
                </button>
              ) : (
                "—"
              ),
            ])}
          />
        ) : (
          <Table
            headers={[
              "Логин",
              "Роль",
              "2FA",
              "Создан",
              "Последний вход",
              "Действия",
            ]}
            rows={users.data.map((u) => {
              const path = "admin/users/" + u.id;
              return [
                u.login,
                u.isAdmin ? "Администратор" : "Участник",
                [u.totpEnabled && "TOTP", u.telegramEnabled && "Telegram"]
                  .filter(Boolean)
                  .join(", ") || "Выключено",
                date(u.createdAt),
                date(u.lastLoginAt),
                <button
                  key={u.id}
                  className="btn sm"
                  onClick={() =>
                    show(
                      u.login,
                      <>
                        <button
                          className="btn"
                          onClick={() => link(path + "/password-reset-link")}
                        >
                          Ссылка для сброса пароля
                        </button>
                        <button
                          className="btn"
                          onClick={() =>
                            ask("Сбросить 2FA?", u.login, () =>
                              api(path + "/reset-2fa", {}),
                            )
                          }
                        >
                          Сбросить 2FA
                        </button>
                        {!u.isAdmin && (
                          <button
                            className="btn danger"
                            onClick={() =>
                              ask(
                                "Удалить пользователя?",
                                u.login +
                                  " потеряет доступ. Карточки останутся.",
                                () => api(path, {}, "DELETE"),
                              )
                            }
                          >
                            Удалить пользователя
                          </button>
                        )}
                      </>,
                    )
                  }
                >
                  Действия
                </button>,
              ];
            })}
          />
        )}
      </section>
    </>
  );
}
