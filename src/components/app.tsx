"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Server,
  Star,
  Folder,
  Tags,
  Trash2,
  Clock,
  Menu,
  Bell,
  ChevronDown,
  Plus,
  Ellipsis,
  Download,
} from "lucide-react";
import {
  api,
  Book,
  brand,
  Empty,
  Icon,
  Provider,
  Theme,
  useBook,
  useUI,
  useLoad,
  Wait,
  type Account,
  type Named,
} from "./ui";
import { Entry, Profile, Users, Logout } from "./accounts";
import { Dashboard, Taxonomy, Trash, ServerPage, useTaxonomy } from "./catalog";
import { Journal, Notifications } from "./feed";
import { Transfer } from "./transfer";
type Prompt = Event & { prompt: () => Promise<void> };
const subscribe = () => () => {};
export default function App({ path }: { path: string }) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [prompt, set] = useState<Prompt>();
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    const capture = (e: Event) => {
      e.preventDefault();
      set(e as Prompt);
    };
    window.addEventListener("beforeinstallprompt", capture);
    const clear = () => set(undefined);
    window.addEventListener("appinstalled", clear);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", clear);
    };
  }, []);
  return ready ? (
    <Provider>
      {path === "login" ||
      path === "reset-password" ||
      path.startsWith("invite/") ? (
        <Entry path={path} />
      ) : (
        <Workspace
          path={path}
          install={
            prompt
              ? () => {
                  void prompt.prompt();
                  set(undefined);
                }
              : undefined
          }
        />
      )}
    </Provider>
  ) : null;
}
function Workspace({ path, install }: { path: string; install?: () => void }) {
  const { show, version } = useUI();
  const account = useLoad<Account>("me/2fa");
  const overview = useLoad<{
    folders: Named[];
    tags: Named[];
    total: number;
    stars: number;
    trash: number;
  }>(account.data ? "overview" : null);
  const [count, set] = useState(0);
  useEffect(() => {
    if (!account.data) return;
    const poll = () =>
      api<{ unreadCount: number }>("notifications/unread-count")
        .then((v) => set(v.unreadCount))
        .catch(() => {});
    void poll();
    const timer = setInterval(poll, 30000);
    window.addEventListener("focus", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", poll);
    };
  }, [account.data, version]);
  if (!account.data || !overview.data)
    return (
      <main className="main">
        <Wait error={account.error || overview.error} />
      </main>
    );
  const user = account.data,
    book = { user, ...overview.data, install };
  return (
    <Book.Provider value={book}>
      <header className="header">
        <div className="row">
          <Icon
            className="drawer-open"
            title="Открыть меню"
            onClick={() =>
              show(
                "Меню",
                <Book.Provider value={book}>
                  <Side path={path} drawer />
                </Book.Provider>,
                "drawer",
              )
            }
          >
            <Menu />
          </Icon>
          {brand}
        </div>
        <div className="headers">
          <a className="btn ghost audit-link" href="/audit">
            <Clock />
            Журнал
          </a>
          {install && (
            <Icon
              title="Установить приложение"
              className="install"
              onClick={install}
            >
              <Download />
            </Icon>
          )}
          <div className="bell">
            <Icon
              title="Уведомления"
              onClick={() =>
                show("Уведомления", <Notifications />, "popup notices")
              }
            >
              <Bell />
            </Icon>
            {count > 0 && (
              <span className="badge-count">{count > 99 ? "99+" : count}</span>
            )}
          </div>
          <Theme />
          <button
            className="btn ghost"
            aria-label="Меню профиля"
            onClick={() =>
              show(
                user.login,
                <>
                  <a className="navitem" href="/profile">
                    Профиль и безопасность
                  </a>
                  {user.isAdmin && (
                    <a className="navitem" href="/users">
                      Пользователи и приглашения
                    </a>
                  )}
                  <a className="navitem" href="/data">
                    Данные
                  </a>
                  <Logout />
                </>,
                "popup",
              )
            }
          >
            <span className="avatar">{user.login[0].toUpperCase()}</span>
            <span className="username">{user.login}</span>
            <ChevronDown />
          </button>
        </div>
      </header>
      <div className="layout">
        <Side path={path} />
        <main className="main">
          {!path ? (
            <Dashboard />
          ) : path === "folders" ? (
            <Taxonomy />
          ) : path === "trash" ? (
            <Trash />
          ) : path === "audit" ? (
            <Journal />
          ) : path === "profile" ? (
            <Profile />
          ) : path === "data" ? (
            <Transfer />
          ) : path === "notifications" ? (
            <Notifications />
          ) : path === "users" ? (
            user.isAdmin ? (
              <Users />
            ) : (
              <Empty text="Недостаточно прав" />
            )
          ) : (
            <ServerPage id={path.split("/")[1]} edit={path.endsWith("/edit")} />
          )}
        </main>
      </div>
    </Book.Provider>
  );
}
function Side({ path, drawer = false }: { path: string; drawer?: boolean }) {
  const { folders, tags, total, stars, trash } = useBook(),
    manage = useTaxonomy();
  const q = new URLSearchParams(location.search);
  return (
    <aside className={drawer ? "stack" : "sidebar"}>
      <nav className="stack tight">
        <a href="/" className={"navitem " + (!path && !q.size ? "active" : "")}>
          <Server />
          <span>Все серверы</span>
          {total}
        </a>
        <a
          href="/?favorite=1"
          className={"navitem " + (q.has("favorite") ? "active" : "")}
        >
          <Star />
          <span>Избранное</span>
          {stars}
        </a>
      </nav>
      <div>
        <div className="between">
          <span className="section-label">Папки</span>
          <Icon title="Создать папку" onClick={() => manage("folders")}>
            <Plus />
          </Icon>
        </div>
        {folders.map((f) => (
          <div className="folder-line" key={f.id}>
            <a
              className={
                "navitem " + (q.get("folderId") === f.id ? "active" : "")
              }
              href={"/?folderId=" + f.id}
            >
              <Folder />
              <span>{f.name}</span>
              <small>{f.count}</small>
            </a>
            <Icon
              title={"Изменить " + f.name}
              onClick={() => manage("folders", f)}
            >
              <Ellipsis />
            </Icon>
          </div>
        ))}
      </div>
      <div>
        <div className="between">
          <span className="section-label">Теги</span>
          <Icon title="Создать тег" onClick={() => manage("tags")}>
            <Plus />
          </Icon>
        </div>
        <div className="chips">
          {tags.map((t) => (
            <a className="chip" key={t.id} href={"/?tagId=" + t.id}>
              #{t.name}
            </a>
          ))}
        </div>
      </div>
      <nav className="stack tight">
        <a className="navitem" href="/folders">
          <Tags />
          <span>Папки и теги</span>
        </a>
        <a className="navitem" href="/trash">
          <Trash2 />
          <span>Корзина</span>
          {trash}
        </a>
        <a className="navitem" href="/audit">
          <Clock />
          Журнал действий
        </a>
      </nav>
      <small className="muted mt-auto">ServerBook</small>
    </aside>
  );
}
