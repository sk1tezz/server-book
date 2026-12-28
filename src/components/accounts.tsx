"use client";
import { ru } from "../messages/ru";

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
        label={invite ? ru.password : ru.newPassword}
        minLength={12}
        maxLength={128}
        name={invite ? "password" : "newPassword"}
        type="password"
        autoComplete="new-password"
        hint={ru.minimum}
      />
      <Field
        label={ru.repeatPassword}
        type="password"
        name={invite ? "passwordConfirm" : "newPasswordConfirm"}
        autoComplete="new-password"
      />
    </>
  );
}
const credentials = (
  <Field
    label={ru.login}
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
    ? ru.invited
    : reset
      ? ru.reset
      : method
        ? ru.verify
        : ru.signIn;
  const invalid =
    (invite && data && !data.valid) ||
    (reset && !done && !new URLSearchParams(location.search).get("token"));
  return (
    <>
      <div className="auth-theme">
        <a href="/" className="btn ghost">
          {ru.backToServers}
        </a>
        <Theme />
      </div>
      <main className="auth">
        <div className="auth-card">
          {brand}
          <h1>{title}</h1>
          <p className="intro">
            {invite
              ? ru.joinHelp
              : reset
                ? ru.resetHelp
                : method
                  ? ru.signingIn + name
                  : ru.motto}
          </p>
          {invalid ? (
            <p className="alert error">{ru.invalidLink}</p>
          ) : invite && !data ? (
            <Wait error={error} />
          ) : done ? (
            <p className="alert success">{ru.resetDone}</p>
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
                        : ru.offlineError,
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
                          {m === "totp" ? ru.app : "Telegram"}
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
                        }, ru.sent)
                      }
                    >
                      {wait ? ru.retryIn + wait + ru.seconds : ru.sendCode}
                    </Button>
                  )}
                  <Field
                    name="code"
                    label={
                      method === "totp"
                        ? ru.totpCode
                        : method === "telegram"
                          ? ru.telegramCode
                          : ru.backupCode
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
                      label={ru.password}
                      type="password"
                      name="password"
                      placeholder={ru.enterPassword}
                      autoComplete="current-password"
                      aria-invalid={!!err}
                      aria-describedby={err ? "entry-error" : undefined}
                    />
                  )}
                </>
              )}
              <Button>
                {busy
                  ? ru.wait
                  : invite
                    ? ru.register
                    : reset
                      ? ru.savePassword
                      : method
                        ? ru.confirm
                        : ru.submit}
              </Button>
              {method && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    setMethod(method === "recovery" ? methods[0] : "recovery")
                  }
                >
                  {method === "recovery" ? ru.otherMethod : ru.useRecovery}
                </button>
              )}
            </form>
          )}
          <div className="foot">
            {method || invite || reset ? (
              <a href="/login" className="link">
                {ru.backLogin}
              </a>
            ) : (
              <>
                {ru.needInvite}
                <br />
                {ru.forgot}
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
      {ru.logout}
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
          ru.recoveryCodes,
          <>
            <p>{ru.saveCodes}</p>
            <div className="codes mono">
              {list.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </div>
            <button className="btn" onClick={() => copy(list.join("\n"))}>
              {ru.copyCodes}
            </button>
            <button className="btn primary" onClick={close}>
              {ru.done}
            </button>
          </>,
        );
      }
    }, ru.settingsSaved);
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
        <Field label={ru.currentPassword} name="password" type="password" />
        <Button>{ru.confirm}</Button>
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
            if (active) fail(e instanceof TypeError ? ru.offline : e.message);
          }),
      50,
    );
    const timer = setTimeout(() => {
      if (active) {
        set(undefined);
        fail(ru.setupExpired);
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
          {ru.retry}
        </button>
      </>
    );
  if (!result) return <Wait />;
  if (telegram)
    return (
      <>
        <p>{ru.telegramHelp}</p>
        <a
          className="btn primary"
          href={result.deepLink}
          rel="noreferrer"
          target="_blank"
        >
          {ru.openTelegram}
        </a>
        <p>{ru.waiting}</p>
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
      <p>{ru.scanQR}</p>
      <img
        className="mx-auto"
        width={200}
        src={result.qrDataUrl}
        alt={ru.qrAlt}
      />
      <code>{result.secret}</code>
      <Field
        label={ru.totpCode}
        name="code"
        inputMode="numeric"
        pattern="[0-9]{6}"
      />
      <Button>{ru.enable}</Button>
    </form>
  );
}
export function Profile() {
  const { user: u, install } = useBook(),
    { run, show, ask } = useUI(),
    { password, submit } = useFactors();
  return (
    <>
      <Heading title={ru.profile} desc={ru.securityHelp} />
      <div className="stack">
        <section className="panel stack">
          <h2>{ru.account}</h2>
          <div className="row">
            <span className="avatar">{u.login[0].toUpperCase()}</span>
            <div className="grow">
              <b>{u.login}</b>
              <p className="small secondary">
                {u.isAdmin ? ru.admin : ru.member}
              </p>
            </div>
            <small>
              {ru.created} {date(u.createdAt)}
            </small>
            <button
              className="btn"
              disabled={!install}
              title={install ? "" : ru.installUnavailable}
              onClick={install}
            >
              <Download />
              {ru.install}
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
            }, ru.passwordSaved);
          }}
        >
          <h2>{ru.passwordChange}</h2>
          <Field
            label={ru.currentPassword}
            type="password"
            name="currentPassword"
          />
          <NewPassword />
          <div>
            <Button>{ru.changePassword}</Button>
          </div>
        </form>
        <section className="panel">
          <h2>{ru.factors}</h2>
          <div className="listrow">
            <Shield />
            <div className="grow">
              {ru.authenticator}
              <p className="small secondary">
                {u.totpEnabled ? ru.totpOn : ru.off}
              </p>
            </div>
            {u.totpEnabled ? (
              <button
                className="btn danger"
                onClick={() => password("totp/disable", ru.disableTotp)}
              >
                {ru.disable}
              </button>
            ) : (
              <button className="btn" onClick={() => show(ru.setup, <Setup />)}>
                {ru.configure}
              </button>
            )}
          </div>
          <div className="listrow">
            <MessageCircle />
            <div className="grow">
              {ru.telegramCodes}
              <p className="secondary small">
                {!u.telegramAvailable
                  ? ru.telegramMissing
                  : u.telegramLinked
                    ? u.telegramUsername || ru.linked
                    : ru.unlinked}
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
                          ru.disableCodesQuestion,
                          ru.telegramUnavailable,
                          () => api("me/2fa/telegram/disable", {}),
                        )
                      : submit("telegram/enable")
                  }
                >
                  {u.telegramEnabled ? ru.disable : ru.enable}
                </button>
                <button
                  className="btn danger"
                  onClick={() => password("telegram/unlink", ru.unlinkTelegram)}
                >
                  {ru.unlink}
                </button>
              </>
            ) : (
              <button
                className="btn"
                disabled={!u.telegramAvailable}
                onClick={() => show(ru.connectTelegram, <Setup telegram />)}
              >
                {ru.connectTelegram}
              </button>
            )}
          </div>
          <div className="listrow">
            <KeyRound />
            <div className="grow">
              {ru.recoveryCodes}
              <p className="secondary small">
                {ru.remaining}
                {u.recoveryRemaining}
                {ru.ofTen}
              </p>
            </div>
            <button
              className="btn"
              disabled={!u.totpEnabled && !u.telegramEnabled}
              onClick={() => password("recovery/regenerate", ru.replaceCodes)}
            >
              {ru.regenerate}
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
        ru.singleUse,
        <>
          <p>
            {ru.until} {date(expiresAt)}
          </p>
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
          <button className="btn primary" onClick={() => copy(url)}>
            {ru.copyLink}
          </button>
        </>,
      );
    });
  }
  const statuses: Record<string, string> = {
    pending: ru.pending,
    accepted: ru.accepted,
    revoked: ru.revoked,
    expired: ru.expired,
  };
  return (
    <>
      <Heading title={ru.management} desc={ru.accessHelp}>
        <Button onClick={() => link("admin/invites")}>
          <Plus />
          {ru.createInvite}
        </Button>
      </Heading>
      <section className="panel stack">
        <div className="tabs">
          <button className={!tab ? "active" : ""} onClick={() => set(false)}>
            {ru.users}
          </button>
          <button className={tab ? "active" : ""} onClick={() => set(true)}>
            {ru.invites}
          </button>
        </div>
        {!users.data || !invites.data ? (
          <Wait error={users.error || invites.error} />
        ) : tab ? (
          <Table
            headers={[
              ru.createdAt,
              ru.status,
              ru.until,
              ru.acceptedBy,
              ru.actions,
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
                    ask(ru.revokeQuestion, ru.revokeWarning, () =>
                      api("admin/invites/" + i.id, {}, "DELETE"),
                    )
                  }
                >
                  {ru.revoke}
                </button>
              ) : (
                "—"
              ),
            ])}
          />
        ) : (
          <Table
            headers={[
              ru.login,
              ru.role,
              "2FA",
              ru.created,
              ru.lastLogin,
              ru.actions,
            ]}
            rows={users.data.map((u) => {
              const path = "admin/users/" + u.id;
              return [
                u.login,
                u.isAdmin ? ru.admin : ru.member,
                [u.totpEnabled && "TOTP", u.telegramEnabled && "Telegram"]
                  .filter(Boolean)
                  .join(", ") || ru.off,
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
                          {ru.resetLink}
                        </button>
                        <button
                          className="btn"
                          onClick={() =>
                            ask(ru.resetFactorQuestion, u.login, () =>
                              api(path + "/reset-2fa", {}),
                            )
                          }
                        >
                          {ru.resetFactor}
                        </button>
                        {!u.isAdmin && (
                          <button
                            className="btn danger"
                            onClick={() =>
                              ask(
                                ru.deleteUserQuestion,
                                u.login + ru.lostAccess,
                                () => api(path, {}, "DELETE"),
                              )
                            }
                          >
                            {ru.deleteUser}
                          </button>
                        )}
                      </>,
                    )
                  }
                >
                  {ru.actions}
                </button>,
              ];
            })}
          />
        )}
      </section>
    </>
  );
}
