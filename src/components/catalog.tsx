"use client";
import { useState, useEffect } from "react";
import {
  Server,
  Folder,
  Star,
  Plus,
  Copy,
  Eye,
  EyeOff,
  Search,
  Trash2,
  X,
  Monitor,
  Terminal,
  Ellipsis,
  Pencil,
} from "lucide-react";
import {
  api,
  useBook,
  useUI,
  useLoad,
  useFilters,
  go,
  date,
  Empty,
  Field,
  Heading,
  Button,
  Icon,
  Wait,
  Pager,
  type Item,
  type Page,
  type Named,
} from "./ui";
import { Activity } from "./feed";
import { defaults, generate } from "../lib/cards";
export const protocols = { SSH: "SSH", RDP: "RDP", OTHER: "Другое" };
export function useTaxonomy() {
  const { show, run, refresh, close, ask } = useUI();
  return function manage(
    group: string,
    row?: Named,
    onSave?: (r: Named) => void,
  ) {
    const tag = group === "tags",
      word = tag ? "тег" : "папку",
      path = group + (row ? "/" + row.id : "");
    show(
      (row ? "Переименовать " : "Создать ") + word,
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => {
            const r = await api<Named>(path, body, row ? "PATCH" : "POST");
            onSave?.(r);
            refresh();
            close();
          });
        }}
      >
        <Field
          name="name"
          label="Название"
          maxLength={tag ? 32 : 64}
          defaultValue={row?.name}
        />
        <div className="dialog-actions">
          {row && (
            <button
              type="button"
              className="btn danger"
              onClick={() =>
                ask(
                  "Удалить " + word + " «" + row.name + "»?",
                  tag
                    ? "Он исчезнет у всех карточек."
                    : "Карточек без папки станет больше на " +
                        row.count +
                        ". Сами карточки останутся.",
                  () => api(path, {}, "DELETE"),
                )
              }
            >
              Удалить
            </button>
          )}
          <Button>{row ? "Сохранить" : "Создать"}</Button>
        </div>
      </form>,
    );
  };
}
export function Taxonomy() {
  const { folders, tags } = useBook(),
    manage = useTaxonomy();
  return (
    <>
      <Heading
        title="Папки и теги"
        desc="Организуйте карточки по категориям."
      />
      <div className="pair">
        {[folders, tags].map((rows, i) => {
          const group = i ? "tags" : "folders";
          return (
            <section key={group} className="panel">
              <div className="between">
                <h2>{i ? "Теги" : "Папки"}</h2>
                <button className="btn" onClick={() => manage(group)}>
                  <Plus />
                  Создать
                </button>
              </div>
              {rows.length ? (
                rows.map((r) => (
                  <div key={r.id} className="listrow">
                    <a
                      className="grow"
                      href={"/?" + (i ? "tagId" : "folderId") + "=" + r.id}
                    >
                      {r.name}
                    </a>
                    <span>{r.count}</span>
                    <Icon title="Изменить" onClick={() => manage(group, r)}>
                      <Pencil />
                    </Icon>
                  </div>
                ))
              ) : (
                <Empty text="Пока пусто" />
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
export function Trash() {
  const { q, change } = useFilters(),
    { run, refresh, ask } = useUI();
  const { data, error } = useLoad<Page<Item>>("trash?" + q);
  if (!data) return <Wait error={error} />;
  return (
    <>
      <Heading
        title="Корзина"
        desc={
          data.retentionDays
            ? "Срок хранения в днях — " + data.retentionDays
            : "Хранение без ограничения срока."
        }
      >
        <button
          className="btn danger"
          disabled={!data.total}
          onClick={() =>
            ask(
              "Очистить корзину?",
              "Восстановить карточки будет невозможно.",
              () => api("trash/empty", {}),
            )
          }
        >
          Очистить корзину
        </button>
      </Heading>
      <section className="panel">
        {data.items.length ? (
          data.items.map((s) => (
            <div className="listrow" key={s.id}>
              <div className="grow">
                <b>{s.name}</b>
                <p className="mono small">
                  {s.host}:{s.port} · {s.login}
                </p>
                <p className="secondary small">
                  {s.deletedByLogin} · {date(s.deletedAt)}{" "}
                  {s.autoDeleteAt && " · Автоудаление " + date(s.autoDeleteAt)}
                </p>
              </div>
              <button
                className="btn"
                onClick={() =>
                  run(async () => {
                    await api("servers/" + s.id + "/restore", {});
                    refresh();
                  }, "Сервер восстановлен")
                }
              >
                Восстановить
              </button>
              <button
                className="btn danger"
                onClick={() =>
                  ask("Удалить навсегда?", s.name, () =>
                    api("servers/" + s.id + "/permanent", {}, "DELETE"),
                  )
                }
              >
                Удалить навсегда
              </button>
            </div>
          ))
        ) : (
          <Empty text="Корзина пуста" />
        )}
        <Pager data={data} change={(n) => change("page", String(n))} />
      </section>
    </>
  );
}
function Card({ s, detail = false }: { s: Item; detail?: boolean }) {
  const { show, copy, run, ask, refresh } = useUI();
  const [password, set] = useState(""),
    path = "servers/" + s.id;
  useEffect(() => {
    if (password) {
      const hide = () => set(""),
        timer = setTimeout(hide, 30000);
      window.addEventListener("pagehide", hide);
      document.addEventListener("visibilitychange", hide);
      return () => {
        clearTimeout(timer);
        window.removeEventListener("pagehide", hide);
        document.removeEventListener("visibilitychange", hide);
      };
    }
  }, [password]);
  const badge = (
    <span className={"badge " + s.protocol.toLowerCase()}>
      {protocols[s.protocol]}
    </span>
  );
  const star = (
    <Icon
      title={s.favorite ? "Убрать из избранного" : "В избранное"}
      aria-pressed={s.favorite}
      className={"star " + (s.favorite ? "on" : "")}
      onClick={() =>
        run(async () => {
          await api(path + "/favorite", {}, s.favorite ? "DELETE" : "PUT");
          refresh();
        })
      }
    >
      <Star fill={s.favorite ? "currentColor" : "none"} />
    </Icon>
  );
  const reveal = (
    <Icon
      title={password ? "Скрыть пароль" : "Показать пароль"}
      onClick={() =>
        password
          ? set("")
          : run(async () =>
              set(
                (await api<{ password: string }>(path + "/reveal", {}))
                  .password,
              ),
            )
      }
    >
      {password ? <EyeOff /> : <Eye />}
    </Icon>
  );
  const secret = password && (
    <div className="mono small">
      {password}
      <p className="hint">Скроется через 30 секунд</p>
    </div>
  );
  const chips = (
    <div className="chips">
      <span className="chip">{s.folder?.name || "Без папки"}</span>
      {s.tags.map((t) => (
        <span className="chip" key={t.id}>
          #{t.name}
        </span>
      ))}
    </div>
  );
  const open = s.protocol !== "OTHER" && (
    <button
      title="Открыть в клиенте"
      aria-label="Открыть в клиенте"
      className={detail ? "btn wide" : "icon"}
      onClick={() =>
        run(async () => {
          const { uri } = await api<{ uri: string }>(path + "/open", {});
          show(
            "Открыть в клиенте",
            <>
              <p>
                Если приложение не открылось, скопируйте адрес. Пароль
                скопируйте отдельно.
              </p>
              <code>{uri}</code>
              <button className="btn primary" onClick={() => copy(uri)}>
                Скопировать адрес
              </button>
            </>,
          );
          location.href = uri;
        })
      }
    >
      {s.protocol === "SSH" ? <Terminal /> : <Monitor />}
      {detail && "Открыть в клиенте"}
    </button>
  );
  function clipboard(kind: string, label: string, full = false) {
    return (
      <button
        className={full ? (kind === "both" ? "btn primary" : "btn") : "icon"}
        title={label}
        aria-label={label}
        onClick={() =>
          run(async () => {
            const v = await api<{ login: string; password: string }>(
              path + "/copy",
              { kind },
            );
            await copy(
              kind === "both"
                ? v.login + "\n" + v.password
                : kind === "login"
                  ? v.login
                  : v.password,
            );
          })
        }
      >
        <Copy />
        {full && label}
      </button>
    );
  }
  if (detail)
    return (
      <div className="detail-wrap stack">
        <div className="breadcrumb">
          <a href="/">Серверы</a> / {s.name}
        </div>
        <article className="panel stack">
          <div className="between">
            {badge}
            <div className="row">
              {star}
              <a className="icon" href="/" aria-label="Закрыть">
                <X />
              </a>
            </div>
          </div>
          <h1>{s.name}</h1>
          <div className="detail-field">
            <label>Хост / IP и порт</label>
            <div className="between mono">
              {s.host}:{s.port}
              <Icon
                title="Скопировать адрес"
                onClick={() => copy(s.host + ":" + s.port)}
              >
                <Copy />
              </Icon>
            </div>
          </div>
          <div className="detail-field">
            <label>Логин</label>
            <div className="between mono">
              {s.login}
              {clipboard("login", "Скопировать логин")}
            </div>
          </div>
          <div className="detail-field">
            <label>Пароль</label>
            <div className="between">
              {secret || "••••••••••••"}
              <div className="row">
                {reveal}
                {clipboard("password", "Скопировать пароль")}
              </div>
            </div>
          </div>
          <div className="detail-field">
            <label>Папка и теги</label>
            {chips}
          </div>
          <div className="row">
            {clipboard("login", "Скопировать логин", true)}
            {clipboard("password", "Скопировать пароль", true)}
            {clipboard("both", "Скопировать оба", true)}
          </div>
          {open}
          <small className="muted">
            Пароль не передаётся в клиент — скопируйте его отдельно.
          </small>
          <div className="between">
            <small className="secondary">
              Создал {s.createdByLogin} · {date(s.createdAt)}
              <br />
              Изменил {s.updatedByLogin} · {date(s.updatedAt)}
            </small>
            <div className="row">
              <a className="btn" href={"/" + path + "/edit"}>
                <Pencil />
                Редактировать
              </a>
              <button
                className="btn danger"
                onClick={() =>
                  ask("Переместить в корзину?", s.name, async () => {
                    await api(path, {}, "DELETE");
                    go("/");
                  })
                }
              >
                <Trash2 />
                Удалить
              </button>
            </div>
          </div>
        </article>
        <Activity id={s.id} />
      </div>
    );
  return (
    <article
      className="card"
      onClick={(e) => {
        if (!(e.target as Element).closest("button,a")) go("/" + path);
      }}
    >
      <div className="between">
        {badge}
        {star}
      </div>
      <div>
        <h3>
          <a href={"/" + path}>{s.name}</a>
        </h3>
        <div className="mono address">
          {s.host}:{s.port}
        </div>
      </div>
      <div className="credential">
        <span className="mono small secondary">{s.login}</span>
        {clipboard("login", "Скопировать логин")}
      </div>
      {chips}
      {secret}
      <div className="card-actions">
        {reveal}
        {clipboard("password", "Скопировать пароль")}
        {clipboard("both", "Скопировать оба")}
        {open}
        <a className="icon" aria-label="Открыть карточку" href={"/" + path}>
          <Ellipsis />
        </a>
      </div>
    </article>
  );
}
export function Dashboard() {
  const { q, change } = useFilters(),
    { total, stars, folders, tags } = useBook();
  const { data, error } = useLoad<Page<Item>>("servers?" + q, 250);
  return (
    <>
      <Heading title="Серверы" desc="Общие доступы вашей команды">
        <a href="/servers/new" className="btn primary">
          <Plus />
          Добавить сервер
        </a>
      </Heading>
      <div className="dashboard-grid">
        <section className="min-w-0">
          <div className="overview">
            {[<Server key="s" />, <Star key="f" />, <Folder key="d" />].map(
              (icon, i) => (
                <div className="metric" key={i}>
                  <span className="metric-icon">{icon}</span>
                  <div>
                    <strong>{[total, stars, folders.length][i]}</strong>
                    <small className="muted">
                      {["Серверов", "Избранных", "Папки"][i]}
                    </small>
                  </div>
                </div>
              ),
            )}
          </div>
          <div className="search">
            <Search />
            <input
              aria-label="Поиск серверов"
              placeholder="Поиск по названию, IP, логину, тегам…"
              maxLength={120}
              value={q.get("q") || ""}
              onChange={(e) => change("q", e.target.value)}
            />
            <Icon title="Очистить поиск" onClick={() => change("q", "")}>
              <X />
            </Icon>
          </div>
          <div className="filters">
            {Object.entries({
              protocol: { "": "Все протоколы", ...protocols },
              folderId: {
                "": "Все папки",
                ...Object.fromEntries(folders.map((f) => [f.id, f.name])),
                none: "Без папки",
              },
              tagId: {
                "": "Все теги",
                ...Object.fromEntries(tags.map((t) => [t.id, t.name])),
              },
              sort: {
                updated_desc: "Сначала изменённые",
                name_asc: "По названию А–Я",
                created_desc: "Сначала новые",
              },
            }).map(([k, values], i) => (
              <select
                key={k}
                aria-label={["Протокол", "Папка", "Теги", "Сортировка"][i]}
                value={q.get(k) || Object.keys(values)[0]}
                onChange={(e) => change(k, e.target.value)}
              >
                {Object.entries(values).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            ))}
          </div>
          <div className="between mb-3">
            <span className="small muted">Найдено {data?.total ?? "…"}</span>
            {!!q.size && (
              <a className="btn ghost sm" href="/">
                Сбросить фильтры
              </a>
            )}
          </div>
          {!data ? (
            <Wait error={error} />
          ) : (
            <>
              {data.items.length ? (
                <div className="grid">
                  {data.items.map((s) => (
                    <Card key={s.id} s={s} />
                  ))}
                </div>
              ) : (
                <Empty
                  text={
                    q.size ? "Ничего не найдено" : "Пока нет ни одного сервера"
                  }
                >
                  <a className="link" href={q.size ? "/" : "/servers/new"}>
                    {q.size ? "Сбросить фильтры" : "Добавить сервер"}
                  </a>
                </Empty>
              )}
              <Pager data={data} change={(n) => change("page", String(n))} />
            </>
          )}
        </section>
        <Activity />
      </div>
    </>
  );
}
export function ServerPage({ id, edit }: { id: string; edit: boolean }) {
  const { data, error } = useLoad<Item>(id === "new" ? null : "servers/" + id);
  if (id === "new") return <Editor />;
  if (!data) return <Wait error={error} />;
  return edit ? <Editor s={data} /> : <Card detail s={data} />;
}
function Generator({ use }: { use: (s: string) => void }) {
  const [length, size] = useState(20),
    [enabled, set] = useState([true, true, true, true, true]),
    [value, update] = useState(() =>
      generate(20, [true, true, true, true], true),
    );
  const { copy, close } = useUI();
  const valid = enabled.slice(0, 4).some(Boolean);
  function change(n: number, a: boolean[]) {
    size(n);
    set(a);
    update(a.slice(0, 4).some(Boolean) ? generate(n, a, a[4]) : "");
  }
  return (
    <>
      <label>
        Длина — {length}
        <input
          type="range"
          min={12}
          max={64}
          value={length}
          onChange={(e) => change(+e.target.value, enabled)}
        />
      </label>
      {[
        "Заглавные",
        "Строчные",
        "Цифры",
        "Символы",
        "Исключить похожие 0O1lI",
      ].map((t, i) => (
        <label className="check" key={i}>
          <input
            type="checkbox"
            checked={enabled[i]}
            onChange={() =>
              change(
                length,
                enabled.map((b, j) => (j === i ? !b : b)),
              )
            }
          />
          {t}
        </label>
      ))}
      <code>{value}</code>
      <p>
        {!valid
          ? "Выберите хотя бы один класс"
          : length >= 20
            ? "Очень надёжный"
            : length >= 16
              ? "Надёжный"
              : "Средний"}
      </p>
      <div className="row">
        <button
          disabled={!valid}
          className="btn"
          onClick={() => change(length, enabled)}
        >
          Сгенерировать ещё
        </button>
        <button disabled={!valid} className="btn" onClick={() => copy(value)}>
          Скопировать
        </button>
      </div>
      <div className="dialog-actions">
        <button className="btn ghost" onClick={close}>
          Отмена
        </button>
        <button
          disabled={!valid}
          className="btn primary"
          onClick={() => {
            use(value);
            close();
          }}
        >
          Использовать
        </button>
      </div>
    </>
  );
}
function Editor({ s }: { s?: Item }) {
  const { folders, tags } = useBook(),
    manage = useTaxonomy(),
    { run, show } = useUI();
  const [host, H] = useState(s?.host || ""),
    [login, L] = useState(s?.login || ""),
    [password, P] = useState(""),
    [protocol, set] = useState<Item["protocol"]>(s?.protocol ?? "SSH"),
    [port, num] = useState(String(s?.port ?? 22)),
    [folder, F] = useState(s?.folder?.id || ""),
    [ids, T] = useState(s?.tags.map((t) => t.id) || []),
    [search, Q] = useState("");
  const { data } = useLoad<{ items: Item[] }>(
    host && login && port
      ? "servers/duplicates?" +
          new URLSearchParams({
            host,
            login,
            port,
            ...(s ? { excludeId: s.id } : {}),
          })
      : null,
    250,
  );
  const back = s ? "/servers/" + s.id : "/";
  return (
    <form
      className="panel stack detail-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void run(async () => {
          const { server } = await api<{ server: Item }>(
            "servers" + (s ? "/" + s.id : ""),
            {
              name: f.get("name"),
              host,
              login,
              password,
              port: +port,
              protocol,
              folderId: folder || null,
              tagIds: ids,
              favorite: f.has("favorite"),
            },
            s ? "PATCH" : "POST",
          );
          go("/servers/" + server.id);
        });
      }}
    >
      <div className="between">
        <h1>{s ? "Редактировать сервер" : "Добавить сервер"}</h1>
        <a className="icon" href={back} aria-label="Закрыть">
          <X />
        </a>
      </div>
      <Field
        label="Название *"
        name="name"
        defaultValue={s?.name}
        placeholder="prod-api-02"
        maxLength={120}
      />
      <label className="field">
        Протокол *
        <select
          value={protocol}
          onChange={(e) => {
            const v = e.target.value as Item["protocol"];
            if (!port || +port === defaults[protocol])
              num(String(defaults[v] ?? ""));
            set(v);
          }}
        >
          {Object.entries(protocols).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <div className="pair">
        <Field
          label="Хост / IP *"
          value={host}
          onChange={(e) => H(e.target.value)}
          maxLength={255}
          placeholder="10.0.0.10 или server.ru"
        />
        <Field
          label="Порт *"
          type="number"
          min={1}
          max={65535}
          value={port}
          onChange={(e) => num(e.target.value)}
        />
      </div>
      <Field
        label="Логин *"
        value={login}
        onChange={(e) => L(e.target.value)}
        maxLength={128}
        placeholder="deploy"
      />
      {!!data?.items.length && (
        <div className="alert warning" role="status">
          Похожая карточка уже есть — {data.items.map((t) => t.name).join(", ")}
          . Сохранение разрешено.
        </div>
      )}
      <Field
        label={s ? "Новый пароль" : "Пароль *"}
        type="password"
        autoComplete="new-password"
        required={!s}
        value={password}
        onChange={(e) => P(e.target.value)}
        maxLength={512}
        placeholder={s ? "Оставьте пустым, чтобы не менять" : "Введите пароль"}
      />
      <button
        type="button"
        className="btn"
        onClick={() => show("Генератор пароля", <Generator use={P} />)}
      >
        Сгенерировать пароль
      </button>
      <label className="field">
        Папка
        <select value={folder} onChange={(e) => F(e.target.value)}>
          <option value="">Без папки</option>
          {folders.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn ghost"
        onClick={() => manage("folders", undefined, (r) => F(r.id))}
      >
        <Plus />
        Создать папку
      </button>
      <Field
        label="Теги"
        placeholder="Поиск тегов"
        required={false}
        value={search}
        onChange={(e) => Q(e.target.value)}
      />
      <div className="chips">
        {tags
          .filter(
            (t) =>
              ids.includes(t.id) ||
              t.name.toLowerCase().includes(search.toLowerCase()),
          )
          .map((t) => (
            <label className="chip" key={t.id}>
              <input
                type="checkbox"
                checked={ids.includes(t.id)}
                disabled={ids.length >= 20 && !ids.includes(t.id)}
                onChange={() =>
                  T(
                    ids.includes(t.id)
                      ? ids.filter((i) => i !== t.id)
                      : [...ids, t.id],
                  )
                }
              />
              {t.name}
            </label>
          ))}
      </div>
      <button
        type="button"
        className="btn ghost"
        disabled={ids.length >= 20}
        onClick={() => manage("tags", undefined, (r) => T([...ids, r.id]))}
      >
        <Plus />
        Создать тег
      </button>
      <label className="check">
        <input name="favorite" type="checkbox" defaultChecked={s?.favorite} />
        Добавить в избранное
      </label>
      <div className="dialog-actions">
        <a className="btn ghost" href={back}>
          Отмена
        </a>
        <Button>{s ? "Сохранить" : "Создать сервер"}</Button>
      </div>
    </form>
  );
}
