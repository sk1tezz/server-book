"use client";
import { ru } from "../messages/ru";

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
  MonitorPlay,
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
export const protocols = {
  SSH: "SSH",
  RDP: "RDP",
  ANYDESK: "AnyDesk",
  OTHER: ru.other,
};
export function useTaxonomy() {
  const { show, run, refresh, close, ask } = useUI();
  return function manage(
    group: string,
    row?: Named,
    onSave?: (r: Named) => void,
  ) {
    const tag = group === "tags",
      word = tag ? ru.tagObject : ru.folderObject,
      path = group + (row ? "/" + row.id : "");
    show(
      (row ? ru.renameNamed : ru.createNamed) + word,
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
          label={ru.name}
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
                  ru.deleteNamed + word + " «" + row.name + "»?",
                  tag
                    ? ru.removeTagWarning
                    : ru.orphanCount + row.count + ru.keepCards,
                  () => api(path, {}, "DELETE"),
                )
              }
            >
              {ru.remove}
            </button>
          )}
          <Button>{row ? ru.save : ru.create}</Button>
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
      <Heading title={ru.taxonomy} desc={ru.organize} />
      <div className="pair">
        {[folders, tags].map((rows, i) => {
          const group = i ? "tags" : "folders";
          return (
            <section key={group} className="panel">
              <div className="between">
                <h2>{i ? ru.tags : ru.folders}</h2>
                <button className="btn" onClick={() => manage(group)}>
                  <Plus />
                  {ru.create}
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
                    <Icon title={ru.edit} onClick={() => manage(group, r)}>
                      <Pencil />
                    </Icon>
                  </div>
                ))
              ) : (
                <Empty text={ru.empty} />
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
        title={ru.trash}
        desc={
          data.retentionDays ? ru.retention + data.retentionDays : ru.unlimited
        }
      >
        <button
          className="btn danger"
          disabled={!data.total}
          onClick={() =>
            ask(ru.emptyQuestion, ru.emptyWarning, () => api("trash/empty", {}))
          }
        >
          {ru.emptyTrash}
        </button>
      </Heading>
      <section className="panel">
        {data.items.length ? (
          data.items.map((s) => (
            <div className="listrow" key={s.id}>
              <div className="grow">
                <b>{s.name}</b>
                <p className="mono small">
                  {s.host && `${s.host}:${s.port} · ${s.login}`}
                  {s.host && s.anydeskId && " · "}
                  {s.anydeskId && "AnyDesk " + s.anydeskId}
                </p>
                <p className="secondary small">
                  {s.deletedByLogin} · {date(s.deletedAt)}{" "}
                  {s.autoDeleteAt && ru.purgeAt + date(s.autoDeleteAt)}
                </p>
              </div>
              <button
                className="btn"
                onClick={() =>
                  run(async () => {
                    await api("servers/" + s.id + "/restore", {});
                    refresh();
                  }, ru.restored)
                }
              >
                {ru.restore}
              </button>
              <button
                className="btn danger"
                onClick={() =>
                  ask(ru.purgeQuestion, s.name, () =>
                    api("servers/" + s.id + "/permanent", {}, "DELETE"),
                  )
                }
              >
                {ru.purge}
              </button>
            </div>
          ))
        ) : (
          <Empty text={ru.trashEmpty} />
        )}
        <Pager data={data} change={(n) => change("page", String(n))} />
      </section>
    </>
  );
}
function Card({ s, detail = false }: { s: Item; detail?: boolean }) {
  const { show, copy, run, ask, refresh } = useUI();
  const [password, set] = useState<{ value: string; anydesk: boolean } | null>(
      null,
    ),
    only = s.protocol === "ANYDESK",
    path = "servers/" + s.id;
  useEffect(() => {
    if (password) {
      const hide = () => set(null),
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
      title={s.favorite ? ru.unstar : ru.star}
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
  function reveal(anydesk: boolean) {
    const visible = password?.anydesk === anydesk;
    return (
      <Icon
        title={
          anydesk
            ? visible
              ? ru.hideAnydesk
              : ru.revealAnydesk
            : visible
              ? ru.hide
              : ru.reveal
        }
        onClick={() =>
          visible
            ? set(null)
            : run(async () => {
                const result = await api<{ password: string }>(
                  path + "/reveal",
                  { anydesk },
                );
                set({ value: result.password, anydesk });
              })
        }
      >
        {visible ? <EyeOff /> : <Eye />}
      </Icon>
    );
  }
  const secret = (anydesk: boolean) =>
    password?.anydesk === anydesk && (
      <div className="mono small">
        {password.value}
        <p className="hint">{ru.autoHide}</p>
      </div>
    );
  const chips = (
    <div className="chips">
      <span className="chip">{s.folder?.name || ru.noFolder}</span>
      {s.tags.map((t) => (
        <span className="chip" key={t.id}>
          #{t.name}
        </span>
      ))}
    </div>
  );
  function openClient(anydesk: boolean) {
    const label = anydesk ? ru.openAnydesk : ru.openClient;
    return (
      <button
        title={label}
        aria-label={label}
        className={detail ? "btn wide" : "icon"}
        onClick={() =>
          run(async () => {
            const { uri } = await api<{ uri: string }>(path + "/open", {
              anydesk,
            });
            show(
              label,
              <>
                <p>{anydesk ? ru.anydeskClientHelp : ru.clientHelp}</p>
                <code>{uri}</code>
                {anydesk ? (
                  clipboard("login", true, true)
                ) : (
                  <button className="btn primary" onClick={() => copy(uri)}>
                    {ru.copyAddress}
                  </button>
                )}
              </>,
            );
            location.href = uri;
          })
        }
      >
        {anydesk ? (
          <MonitorPlay />
        ) : s.protocol === "SSH" ? (
          <Terminal />
        ) : (
          <Monitor />
        )}
        {detail && label}
      </button>
    );
  }
  const open =
    (s.protocol === "SSH" || s.protocol === "RDP") && openClient(false);
  const openAnydesk = s.anydeskId && openClient(true);
  function clipboard(
    kind: "login" | "password" | "both",
    anydesk: boolean,
    full = false,
  ) {
    const label = (
      anydesk
        ? {
            login: ru.copyAnydeskId,
            password: ru.copyAnydeskPassword,
            both: ru.copyAnydeskBoth,
          }
        : { login: ru.copyLogin, password: ru.copyPassword, both: ru.copyBoth }
    )[kind];
    return (
      <button
        className={full ? (kind === "both" ? "btn primary" : "btn") : "icon"}
        title={label}
        aria-label={label}
        onClick={() =>
          run(async () => {
            const v = await api<{ login: string; password: string }>(
              path + "/copy",
              { kind, anydesk },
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
  function access(anydesk: boolean) {
    const hasPassword = !anydesk || s.hasAnydeskPassword;
    return (
      <>
        <div className="detail-field">
          <label>{anydesk ? ru.anydeskId : ru.login}</label>
          <div className="between mono">
            {anydesk ? s.anydeskId : s.login}
            {clipboard("login", anydesk)}
          </div>
        </div>
        <div className="detail-field">
          <label>{anydesk ? ru.anydeskPassword : ru.password}</label>
          <div className="between">
            {hasPassword ? (
              <>
                {secret(anydesk) || "••••••••••••"}
                <div className="row">
                  {reveal(anydesk)}
                  {clipboard("password", anydesk)}
                </div>
              </>
            ) : (
              <span className="muted">{ru.noAnydeskPassword}</span>
            )}
          </div>
        </div>
        {hasPassword && (
          <div className="row">
            {!anydesk && clipboard("login", false, true)}
            {!anydesk && clipboard("password", false, true)}
            {clipboard("both", anydesk, true)}
          </div>
        )}
      </>
    );
  }
  if (detail)
    return (
      <div className="detail-wrap stack">
        <div className="breadcrumb">
          <a href="/">{ru.servers}</a> / {s.name}
        </div>
        <article className="panel stack">
          <div className="between">
            {badge}
            <div className="row">
              {star}
              <a className="icon" href="/" aria-label={ru.close}>
                <X />
              </a>
            </div>
          </div>
          <h1>{s.name}</h1>
          {!only && (
            <>
              <div className="detail-field">
                <label>{ru.hostPort}</label>
                <div className="between mono">
                  {s.host}:{s.port}
                  <Icon
                    title={ru.copyAddress}
                    onClick={() => copy(s.host + ":" + s.port)}
                  >
                    <Copy />
                  </Icon>
                </div>
              </div>
              {access(false)}
              {open}
              {open && <small className="muted">{ru.passwordHelp}</small>}
            </>
          )}
          {s.anydeskId && access(true)}
          {openAnydesk}
          <div className="detail-field">
            <label>{ru.classification}</label>
            {chips}
          </div>
          <div className="between">
            <small className="secondary">
              {ru.creator}
              {s.createdByLogin} · {date(s.createdAt)}
              <br />
              {ru.editor}
              {s.updatedByLogin} · {date(s.updatedAt)}
            </small>
            <div className="row">
              <a className="btn" href={"/" + path + "/edit"}>
                <Pencil />
                {ru.editCard}
              </a>
              <button
                className="btn danger"
                onClick={() =>
                  ask(ru.trashQuestion, s.name, async () => {
                    await api(path, {}, "DELETE");
                    go("/");
                    return false;
                  })
                }
              >
                <Trash2 />
                {ru.remove}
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
        {!only && (
          <div className="mono address">
            {s.host}:{s.port}
          </div>
        )}
      </div>
      {!only && (
        <div className="credential">
          <span className="mono small secondary">{s.login}</span>
          {clipboard("login", false)}
        </div>
      )}
      {s.anydeskId && (
        <>
          <div className="credential">
            <span className="mono small secondary">
              {only ? "ID" : "AnyDesk"} {s.anydeskId}
            </span>
            {clipboard("login", true)}
            {!only && s.hasAnydeskPassword && reveal(true)}
            {!only && s.hasAnydeskPassword && clipboard("password", true)}
            {!only && openAnydesk}
          </div>
          {secret(true)}
        </>
      )}
      {chips}
      {secret(false)}
      <div className="card-actions">
        {(!only || s.hasAnydeskPassword) && (
          <>
            {reveal(only)}
            {clipboard("password", only)}
            {clipboard("both", only)}
          </>
        )}
        {only ? openAnydesk : open}
        <a className="icon" aria-label={ru.openCard} href={"/" + path}>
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
      <Heading title={ru.servers} desc={ru.shared}>
        <a href="/servers/new" className="btn primary">
          <Plus />
          {ru.addServer}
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
                      {[ru.serverCount, ru.starCount, ru.folders][i]}
                    </small>
                  </div>
                </div>
              ),
            )}
          </div>
          <div className="search">
            <Search />
            <input
              aria-label={ru.search}
              placeholder={ru.searchHint}
              maxLength={120}
              value={q.get("q") || ""}
              onChange={(e) => change("q", e.target.value)}
            />
            <Icon title={ru.clearSearch} onClick={() => change("q", "")}>
              <X />
            </Icon>
          </div>
          <div className="filters">
            {Object.entries({
              protocol: { "": ru.allProtocols, ...protocols },
              folderId: {
                "": ru.allFolders,
                ...Object.fromEntries(folders.map((f) => [f.id, f.name])),
                none: ru.noFolder,
              },
              tagId: {
                "": ru.allTags,
                ...Object.fromEntries(tags.map((t) => [t.id, t.name])),
              },
              sort: {
                updated_desc: ru.updatedFirst,
                name_asc: ru.alphabetical,
                created_desc: ru.newest,
              },
            }).map(([k, values], i) => (
              <select
                key={k}
                aria-label={[ru.protocol, ru.folder, ru.tags, ru.sort][i]}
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
            <span className="small muted">
              {ru.found} {data?.total ?? "…"}
            </span>
            {!!q.size && (
              <a className="btn ghost sm" href="/">
                {ru.resetFilters}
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
                <Empty text={q.size ? ru.noMatch : ru.noServers}>
                  <a className="link" href={q.size ? "/" : "/servers/new"}>
                    {q.size ? ru.resetFilters : ru.addServer}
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
        {ru.length}
        {length}
        <input
          type="range"
          min={12}
          max={64}
          value={length}
          onChange={(e) => change(+e.target.value, enabled)}
        />
      </label>
      {[ru.upper, ru.lower, ru.digits, ru.symbols, ru.excludeSimilar].map(
        (t, i) => (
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
        ),
      )}
      <code>{value}</code>
      <p>
        {!valid
          ? ru.requireGroup
          : length >= 20
            ? ru.excellent
            : length >= 16
              ? ru.strong
              : ru.medium}
      </p>
      <div className="row">
        <button
          disabled={!valid}
          className="btn"
          onClick={() => change(length, enabled)}
        >
          {ru.again}
        </button>
        <button disabled={!valid} className="btn" onClick={() => copy(value)}>
          {ru.copy}
        </button>
      </div>
      <div className="dialog-actions">
        <button className="btn ghost" onClick={close}>
          {ru.cancel}
        </button>
        <button
          disabled={!valid}
          className="btn primary"
          onClick={() => {
            use(value);
            close();
          }}
        >
          {ru.use}
        </button>
      </div>
    </>
  );
}
function Editor({ s }: { s?: Item }) {
  const { folders, tags } = useBook(),
    manage = useTaxonomy(),
    { run, show } = useUI();
  const [host, setHost] = useState(s?.host || ""),
    [login, setLogin] = useState(s?.login || ""),
    [password, setPassword] = useState(""),
    [withAnydesk, setWithAnydesk] = useState(!!s?.anydeskId),
    [anydeskId, setAnydeskId] = useState(s?.anydeskId ?? ""),
    [anydeskPassword, setAnydeskPassword] = useState(""),
    [removeAnydeskPassword, setRemoveAnydeskPassword] = useState(false),
    [protocol, setProtocol] = useState<Item["protocol"]>(s?.protocol ?? "SSH"),
    [port, setPort] = useState(String(s ? (s.port ?? "") : 22)),
    [folder, setFolder] = useState(s?.folder?.id || ""),
    [ids, setTags] = useState(s?.tags.map((t) => t.id) || []),
    [search, setSearch] = useState("");
  const only = protocol === "ANYDESK";
  const hasServer = !!s && s.protocol !== "ANYDESK";
  const hasAnydesk = only || withAnydesk;
  const duplicateQuery: Record<string, string> | "" = only
    ? anydeskId.trim() && { anydeskId }
    : host && login && port && { host, login, port };
  const { data } = useLoad<{ items: Item[] }>(
    duplicateQuery
      ? "servers/duplicates?" +
          new URLSearchParams({
            ...duplicateQuery,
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
              ...(!only && { host, login, password, port: +port }),
              ...(hasAnydesk
                ? {
                    anydeskId,
                    anydeskPassword: removeAnydeskPassword
                      ? null
                      : anydeskPassword,
                  }
                : { anydeskId: null }),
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
        <h1>{s ? ru.editServer : ru.addServer}</h1>
        <a className="icon" href={back} aria-label={ru.close}>
          <X />
        </a>
      </div>
      <Field
        label={only ? ru.optionalName : ru.requiredName}
        required={!only}
        name="name"
        defaultValue={
          s?.protocol === "ANYDESK" && s.name === "AnyDesk " + s.anydeskId
            ? ""
            : s?.name
        }
        placeholder={only ? ru.anydeskNameHint : "prod-api-02"}
        maxLength={120}
      />
      <label className="field">
        {ru.requiredProtocol}
        <select
          value={protocol}
          onChange={(e) => {
            const v = e.target.value as Item["protocol"];
            if (!port || +port === defaults[protocol])
              setPort(String(defaults[v] ?? ""));
            setProtocol(v);
          }}
        >
          {Object.entries(protocols).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {only && hasServer && (
        <div className="alert warning">{ru.onlyAnydesk}</div>
      )}
      {!only && (
        <>
          <div className="pair">
            <Field
              label={ru.requiredHost}
              value={host}
              onChange={(e) => setHost(e.target.value)}
              maxLength={255}
              placeholder={ru.hostHint}
            />
            <Field
              label={ru.requiredPort}
              type="number"
              min={1}
              max={65535}
              value={port}
              onChange={(e) => setPort(e.target.value)}
            />
          </div>
          <Field
            label={ru.requiredLogin}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            maxLength={128}
            placeholder="deploy"
          />
        </>
      )}
      {!!data?.items.length && (
        <div className="alert warning" role="status">
          {ru.duplicate}
          {data.items.map((t) => t.name).join(", ")}
          {ru.allowDuplicate}
        </div>
      )}
      {!only && (
        <>
          <Field
            label={hasServer ? ru.newPassword : ru.requiredPassword}
            type="password"
            autoComplete="new-password"
            required={!hasServer}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={512}
            placeholder={hasServer ? ru.leaveBlank : ru.enterPassword}
          />
          <button
            type="button"
            className="btn"
            onClick={() => show(ru.generator, <Generator use={setPassword} />)}
          >
            {ru.generate}
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={withAnydesk}
              onChange={(e) => setWithAnydesk(e.target.checked)}
            />
            {ru.addAnydesk}
          </label>
          {!withAnydesk && s?.anydeskId && (
            <div className="alert warning">{ru.removeAnydesk}</div>
          )}
        </>
      )}
      {hasAnydesk && (
        <>
          <Field
            label={ru.anydeskId + " *"}
            value={anydeskId}
            onChange={(e) => setAnydeskId(e.target.value)}
            maxLength={64}
            placeholder="123 456 789"
            inputMode="numeric"
            pattern="[ ]*[0-9][0-9 ]*"
            hint={ru.anydeskHint}
          />
          <Field
            label={
              s?.hasAnydeskPassword
                ? ru.newAnydeskPassword
                : ru.optionalAnydeskPassword
            }
            type="password"
            autoComplete="new-password"
            required={false}
            disabled={removeAnydeskPassword}
            value={anydeskPassword}
            onChange={(e) => setAnydeskPassword(e.target.value)}
            maxLength={512}
            placeholder={
              s?.hasAnydeskPassword ? ru.leaveBlank : ru.enterPassword
            }
          />
          <button
            type="button"
            className="btn"
            disabled={removeAnydeskPassword}
            onClick={() =>
              show(ru.generator, <Generator use={setAnydeskPassword} />)
            }
          >
            {ru.generate} AnyDesk
          </button>
          {s?.hasAnydeskPassword && (
            <label className="check">
              <input
                type="checkbox"
                checked={removeAnydeskPassword}
                onChange={(e) => setRemoveAnydeskPassword(e.target.checked)}
              />
              {ru.removeAnydeskPassword}
            </label>
          )}
        </>
      )}
      <label className="field">
        {ru.folder}
        <select value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">{ru.noFolder}</option>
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
        onClick={() => manage("folders", undefined, (r) => setFolder(r.id))}
      >
        <Plus />
        {ru.createFolder}
      </button>
      <Field
        label={ru.tags}
        placeholder={ru.tagSearch}
        required={false}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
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
                  setTags(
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
        onClick={() =>
          manage("tags", undefined, (r) => setTags([...ids, r.id]))
        }
      >
        <Plus />
        {ru.createTag}
      </button>
      <label className="check">
        <input name="favorite" type="checkbox" defaultChecked={s?.favorite} />
        {ru.addFavorite}
      </label>
      <div className="dialog-actions">
        <a className="btn ghost" href={back}>
          {ru.cancel}
        </a>
        <Button>{s ? ru.save : ru.createServer}</Button>
      </div>
    </form>
  );
}
