"use client";
import { ru } from "../messages/ru";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useId,
  type ReactNode,
  type InputHTMLAttributes,
  type ButtonHTMLAttributes,
} from "react";
import { Eye, EyeOff, Sun, Moon, X, Server } from "lucide-react";
export type Named = { id: string; name: string; count?: number };
export type Account = {
  id: string;
  login: string;
  isAdmin: boolean;
  createdAt: string;
  lastLoginAt: string;
  totpEnabled: boolean;
  telegramEnabled: boolean;
  telegramAvailable: boolean;
  telegramLinked: boolean;
  telegramUsername?: string;
  recoveryRemaining: number;
};
export type Item = Named & {
  protocol: "SSH" | "RDP" | "OTHER" | "ANYDESK";
  host: string | null;
  port: number | null;
  login: string | null;
  anydeskId: string | null;
  hasAnydeskPassword: boolean;
  folder: Named | null;
  tags: Named[];
  favorite: boolean;
  createdByLogin: string;
  updatedByLogin: string;
  updatedAt: string;
  createdAt: string;
  deletedAt: string;
  autoDeleteAt: string;
  deletedByLogin: string;
};
export type Page<T> = {
  items: T[];
  total: number;
  totalPages: number;
  page: number;
  retentionDays?: number;
};
export type Feed = {
  id: string;
  title: string;
  actorUserId: string;
  actorLogin: string;
  action: string;
  subjectLabel: string;
  serverId: string;
  serverState: string;
  createdAt: string;
  read: boolean;
  details: Record<string, unknown>;
  ip: string;
  userAgent: string;
};
export const go = (url: string) => location.assign(url);
export const date = (v: string, seconds = false) =>
  v
    ? new Date(v).toLocaleString("ru-RU", {
        dateStyle: "short",
        timeStyle: seconds ? "medium" : "short",
      })
    : "—";
export function relative(v: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(v)) / 60000);
  if (minutes < 1) return ru.justNow;
  if (minutes >= 1440) return date(v);
  return new Intl.RelativeTimeFormat("ru").format(
    minutes < 60 ? -minutes : -Math.floor(minutes / 60),
    minutes < 60 ? "minute" : "hour",
  );
}
export async function api<T = unknown>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
  signal?: AbortSignal,
): Promise<T> {
  const file = body instanceof FormData;
  const r = await fetch("/api/" + path, {
    method,
    body: file ? body : JSON.stringify(body),
    headers: file ? {} : { "Content-Type": "application/json" },
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(180000),
  });
  if (!r.ok) {
    if (
      r.status === 401 &&
      !path.startsWith("auth/login") &&
      !path.startsWith("auth/2fa")
    )
      location.replace("/login");
    const msg = await r.json().catch(() => null);
    throw Error(msg?.error?.message || ru.failed);
  }
  if (r.headers.has("content-disposition")) {
    const url = URL.createObjectURL(await r.blob()),
      a = document.createElement("a");
    a.href = url;
    a.download = r.headers.get("content-disposition")!.split("filename=")[1];
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return undefined as T;
  }
  return r.status === 204 ? (undefined as T) : r.json();
}
type Modal = { title: string; content: ReactNode; style?: string };
type Tools = {
  version: number;
  refresh: () => void;
  show: (title: string, content: ReactNode, style?: string) => void;
  close: () => void;
  copy: (text: string) => Promise<void>;
  run: (fn: () => Promise<unknown>, success?: string) => Promise<void>;
  ask: (title: string, text: string, fn: () => Promise<unknown>) => void;
  busy: boolean;
};
export const UI = createContext<Tools>(null!);
export function useUI() {
  return useContext(UI);
}
export const Book = createContext<{
  user: Account;
  folders: Named[];
  tags: Named[];
  total: number;
  stars: number;
  trash: number;
  install?: () => void;
}>(null!);
export const useBook = () => useContext(Book);
function Dialog({ modal, close }: { modal: Modal; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      aria-labelledby="dialogTitle"
      ref={ref}
      className={modal.style}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="stack">
        <div className="dialog-head">
          <h2 id="dialogTitle">{modal.title}</h2>
          <Icon title={ru.close} onClick={close}>
            <X />
          </Icon>
        </div>
        {modal.content}
      </div>
    </dialog>
  );
}
export function Provider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0),
    [modal, set] = useState<Modal>(),
    [toast, notify] = useState(""),
    [busy, start] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function message(s: string) {
    clearTimeout(timer.current);
    notify(s);
    timer.current = setTimeout(() => notify(""), 4500);
  }
  function show(title: string, content: ReactNode, style?: string) {
    set({ title, content, style });
  }
  function close() {
    set(undefined);
  }
  async function run(fn: () => Promise<unknown>, success?: string) {
    start(true);
    try {
      await fn();
      if (success) message(success);
    } catch (e) {
      message(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : ru.offlineRetry,
      );
    } finally {
      start(false);
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      message(ru.copied);
    } catch {
      show(
        ru.copyFailed,
        <>
          <p>{ru.selectManually}</p>
          <textarea readOnly onFocus={(e) => e.target.select()} value={text} />
        </>,
      );
    }
  }
  const refresh = () => setVersion((v) => v + 1);
  function ask(title: string, text: string, fn: () => Promise<unknown>) {
    show(
      title,
      <>
        <p>{text}</p>
        <div className="dialog-actions">
          <button className="btn ghost" onClick={close}>
            {ru.cancel}
          </button>
          <Button
            className="btn danger"
            onClick={() =>
              run(async () => {
                const invalidate = await fn();
                close();
                if (invalidate !== false) refresh();
              })
            }
          >
            {ru.confirm}
          </Button>
        </div>
      </>,
    );
  }
  const status = (
    <div role="status" aria-live="polite" className={toast ? "toast" : ""}>
      {toast}
    </div>
  );
  return (
    <UI.Provider
      value={{ version, show, close, run, refresh, copy, ask, busy }}
    >
      {children}
      {modal ? (
        <Dialog
          key={modal.title}
          modal={{
            ...modal,
            content: (
              <>
                {modal.content}
                {status}
              </>
            ),
          }}
          close={close}
        />
      ) : (
        status
      )}
    </UI.Provider>
  );
}
export function useLoad<T>(path: string | null, delay = 0) {
  const { version } = useUI();
  const [result, set] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        api<T>(path, undefined, "GET", ctrl.signal)
          .then((data) => set({ path, data }))
          .catch((e) => {
            if (!ctrl.signal.aborted)
              set({
                path,
                error: e instanceof TypeError ? ru.offline : e.message,
              });
          }),
      delay,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [path, version, delay]);
  return result && result.path === path
    ? result
    : { data: undefined, error: undefined };
}
export function Wait({ error }: { error?: string }) {
  const { refresh } = useUI();
  return error ? (
    <div className="alert error" role="alert">
      {error}
      <button className="link" onClick={refresh}>
        {ru.retry}
      </button>
    </div>
  ) : (
    <div aria-label={ru.loading} className="grid">
      {[1, 2, 3].map((i) => (
        <div key={i} className="skeleton" />
      ))}
    </div>
  );
}
export function Button({
  className = "btn primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { busy } = useUI();
  return (
    <button
      className={className}
      {...props}
      disabled={busy || props.disabled}
    />
  );
}
export function Icon({
  title,
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={"icon " + className}
      {...p}
    />
  );
}
export function Field({
  label,
  hint,
  ...p
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const [shown, toggle] = useState(false),
    id = useId(),
    secret = p.type === "password";
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={secret ? "inputgroup" : ""}>
        <input
          id={id}
          required
          aria-describedby={hint ? id + "h" : undefined}
          {...p}
          type={secret && shown ? "text" : p.type}
        />
        {secret && (
          <Icon
            title={shown ? ru.hide : ru.reveal}
            aria-pressed={shown}
            onClick={() => toggle(!shown)}
          >
            {shown ? <EyeOff /> : <Eye />}
          </Icon>
        )}
      </div>
      {hint && (
        <small id={id + "h"} className="hint">
          {hint}
        </small>
      )}
    </div>
  );
}
export function Theme() {
  const [light, set] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.dataset.theme === "light",
  );
  return (
    <Icon
      title={ru.theme}
      aria-pressed={light}
      onClick={() => {
        const t = light ? "dark" : "light";
        set(!light);
        document.documentElement.dataset.theme = t;
        try {
          localStorage.setItem("serverbook-theme", t);
        } catch {}
      }}
    >
      {light ? <Moon /> : <Sun />}
    </Icon>
  );
}
export const brand = (
  <a className="brand" href="/">
    <img src="/icons/icon.svg" alt="" />
    ServerBook
  </a>
);
export function Heading({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading between">
      <div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {children}
    </div>
  );
}
export function Empty({
  text,
  children,
}: {
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Server />
      <h2>{text}</h2>
      {children}
    </div>
  );
}
export function Pager({
  data,
  change,
}: {
  data: Page<unknown>;
  change: (n: number) => void;
}) {
  return (
    <div className="pagination">
      <span>
        {ru.shown}
        {data.items.length}
        {ru.of} {data.total}
      </span>
      <div className="row">
        <button
          className="btn sm"
          disabled={data.page === 1}
          onClick={() => change(data.page - 1)}
        >
          {ru.previous}
        </button>
        <span className="badge">{data.page}</span>
        <button
          className="btn sm"
          disabled={data.page >= data.totalPages}
          onClick={() => change(data.page + 1)}
        >
          {ru.next}
        </button>
      </div>
    </div>
  );
}
export function useFilters() {
  const [value, set] = useState(() => location.search.slice(1));
  const q = new URLSearchParams(value);
  function change(k: string, v: string) {
    if (k !== "page") q.delete("page");
    if (v) q.set(k, v);
    else q.delete(k);
    history.replaceState(null, "", location.pathname + "?" + q);
    set(q.toString());
  }
  return { q, change };
}
export function Table({
  headers,
  rows,
}: {
  headers: string[];
  rows: ReactNode[][];
}) {
  return rows.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j} data-label={headers[j]}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty text={ru.noRows} />
  );
}
