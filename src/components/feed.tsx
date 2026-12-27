"use client";
import { ru } from "../messages/ru";

import { useState } from "react";
import { Clock, Download } from "lucide-react";
import {
  api,
  date,
  relative,
  Empty,
  Heading,
  Pager,
  Table,
  useLoad,
  useUI,
  Wait,
  useFilters,
  type Feed,
  type Page,
} from "./ui";
import { actions } from "../messages/ru";
const destination = (r: Feed) =>
  r.serverState === "active"
    ? "/servers/" + r.serverId
    : r.serverState === "trashed"
      ? "/trash"
      : "/audit?period=all&action=" + r.action;
function Entries({ items }: { items: Feed[] }) {
  return items.length ? (
    items.map((r) => (
      <a
        className={"event " + (r.read === false ? "fresh" : "")}
        key={r.id}
        href={destination(r)}
      >
        <span className="avatar">{r.actorLogin[0]?.toUpperCase()}</span>
        <div>
          <p>
            <b>{r.actorLogin}</b> · {r.title}
          </p>
          <time title={date(r.createdAt, true)}>{relative(r.createdAt)}</time>
        </div>
      </a>
    ))
  ) : (
    <p className="secondary">{ru.noEvents}</p>
  );
}
export function Activity({ id }: { id?: string }) {
  const { data, error } = useLoad<{ items: Feed[] }>(
    id ? "servers/" + id + "/recent" : "recent-changes",
  );
  return (
    <aside className="panel activity">
      <div className="between">
        <h2>{ru.recent}</h2>
        <Clock />
      </div>
      {data ? <Entries items={data.items} /> : <Wait error={error} />}
      <a
        className="link"
        href={"/audit" + (id ? "?period=all&serverId=" + id : "")}
      >
        {ru.openJournal}
      </a>
    </aside>
  );
}
export function Notifications() {
  const { version, run, refresh } = useUI();
  const { data, error } = useLoad<{ items: Feed[]; unreadCount: number }>(
    "notifications",
  );
  if (!data) return <Wait error={error} />;
  return (
    <div key={version}>
      <button
        className="link"
        disabled={!data.unreadCount}
        onClick={() =>
          run(async () => {
            await api("notifications/read-all", {});
            refresh();
          })
        }
      >
        {ru.readAll}
      </button>
      {data.items.length ? (
        <Entries items={data.items} />
      ) : (
        <Empty text={ru.noNotifications} />
      )}
    </div>
  );
}
export function Journal() {
  const { q, change } = useFilters(),
    { run, show } = useUI();
  const { data, error } = useLoad<
    Page<Feed> & {
      actors: { id: string; login: string }[];
      subjects: { id: string; name: string }[];
    }
  >("audit?" + q);
  const [extra, set] = useState(q.has("action"));
  const filters: Record<string, string> = {
    all: ru.allActions,
    auth: ru.security,
    server: ru.servers,
    folder: ru.folders,
    tag: ru.tags,
    invite: ru.invites,
    user: ru.users,
    data: ru.data,
  };
  return (
    <>
      <Heading title={ru.audit} desc={ru.auditHelp}>
        <button
          className="btn"
          onClick={() => run(() => api("audit/export.csv?" + q))}
        >
          <Download />
          {ru.exportCSV}
        </button>
      </Heading>
      <section className="panel stack">
        <div className="tabs">
          {["1d", "7d", "30d", "all"].map((p, i) => (
            <button
              key={p}
              className={(q.get("period") || "7d") === p ? "active" : ""}
              onClick={() => change("period", p)}
            >
              {[ru.oneDay, ru.week, ru.month, ru.forever][i]}
            </button>
          ))}
        </div>
        <div className="filters">
          <select
            aria-label={ru.server}
            value={q.get("serverId") || ""}
            onChange={(e) => change("serverId", e.target.value)}
          >
            <option value="">{ru.allServers}</option>
            {data?.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label={ru.user}
            value={q.get("actor") || q.get("actorUserId") || ""}
            onChange={(e) => {
              const system = e.target.value === "system";
              change(system ? "actorUserId" : "actor", "");
              change(system ? "actor" : "actorUserId", e.target.value);
            }}
          >
            <option value="">{ru.allUsers}</option>
            <option value="system">{ru.system}</option>
            {data?.actors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.login}
              </option>
            ))}
          </select>
          <select
            aria-label={ru.category}
            value={q.get("category") || "all"}
            onChange={(e) => change("category", e.target.value)}
          >
            {Object.entries(filters).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => set(!extra)}>
            {ru.action}
          </button>
          {(extra || q.has("action")) && (
            <select
              aria-label={ru.action}
              value={q.get("action") || ""}
              onChange={(e) => change("action", e.target.value)}
            >
              <option value="">{ru.allActions}</option>
              {Object.entries(actions).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <a className="btn ghost" href="/audit">
            {ru.clear}
          </a>
        </div>
        {data ? (
          <>
            <Table
              headers={[ru.time, ru.user, ru.action, ru.object, ru.description]}
              rows={data.items.map((r) => [
                date(r.createdAt, true),
                r.actorLogin,
                actions[r.action],
                r.serverId ? (
                  <a key={r.id} className="link" href={destination(r)}>
                    {r.subjectLabel}
                  </a>
                ) : (
                  r.subjectLabel
                ),
                <button
                  className="link"
                  key={r.id}
                  onClick={() =>
                    show(
                      actions[r.action],
                      <>
                        <p>
                          {date(r.createdAt, true)} · {r.actorLogin}
                        </p>
                        <p>{r.subjectLabel}</p>
                        <pre>{JSON.stringify(r.details, null, 2)}</pre>
                        <p className="secondary">
                          {r.ip} · {r.userAgent}
                        </p>
                      </>,
                    )
                  }
                >
                  {ru.details}
                </button>,
              ])}
            />
            <Pager data={data} change={(n) => change("page", String(n))} />
          </>
        ) : (
          <Wait error={error} />
        )}
      </section>
    </>
  );
}
