import { NextRequest, NextResponse } from "next/server";
import { Prisma, type User } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { digest } from "../lib/crypto";
import { db, type Tx } from "./db";

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
    public retry?: number,
    public code = "HTTP_" + status,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  status = 400,
  message = "Проверьте введённые данные.",
): asserts ok {
  if (!ok) throw new Problem(status, message);
}
export const after = (seconds: number) => new Date(Date.now() + seconds * 1000);
export const limits = new Map<string, number[]>();
export function limit(key: string, n: number, seconds = 60, now = Date.now()) {
  const window = seconds * 1000;
  const hits = (limits.get(key) ?? []).filter((t) => t > now - window);
  if (hits.length >= n)
    throw new Problem(
      429,
      "Слишком много попыток. Попробуйте позже.",
      Math.ceil((hits[0] + window - now) / 1000),
    );
  hits.push(now);
  limits.set(key, hits);
  if (limits.size > 1000)
    for (const [k, v] of limits)
      if (v.at(-1)! <= now - 900000) limits.delete(k);
}
export type Context = {
  t: Tx;
  req: NextRequest;
  body: Record<string, unknown>;
  q: Record<string, string>;
  id: string;
  ip: string | null;
  userAgent: string | null;
  user: User;
  sessionId: string;
  cookies: Map<string, [string, number]>;
  status: number;
};
export type Routes = Record<string, (c: Context) => Promise<unknown>>;
export function audit(
  c: Pick<Context, "t" | "ip" | "userAgent"> & {
    user?: Pick<User, "id" | "login">;
  },
  action: string,
  entityId?: string,
  subjectLabel = c.user?.login ?? "system",
  details: Prisma.InputJsonObject = {},
  actor = c.user,
) {
  const [group, sub] = action.split("."),
    entityType = group === "admin" ? sub : group === "audit" ? "data" : group;
  return c.t.audit.create({
    data: {
      actorUserId: actor?.id || null,
      actorLogin: actor?.login ?? "system",
      action,
      entityType,
      entityId,
      serverId: group === "server" ? entityId : null,
      subjectLabel: subjectLabel.slice(0, 255),
      details,
      ip: c.ip,
      userAgent: c.userAgent,
    },
  });
}
async function parseBody(req: NextRequest, path: string) {
  if (req.method === "GET") return {};
  if (path !== "telegram/webhook") {
    const origin =
      req.headers.get("origin") ||
      URL.parse(req.headers.get("referer") || "")?.origin;
    check(
      origin && origin === process.env.APP_URL,
      403,
      "Недопустимый источник запроса.",
    );
  }
  const multipart = path.startsWith("data/import/");
  const max = multipart ? 11 * 1024 * 1024 : 65536;
  check(
    req.headers.get("content-type")?.split(";")[0] ===
      (multipart ? "multipart/form-data" : "application/json"),
  );
  const reader = req.body?.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  if (reader)
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      check(bytes <= max, 413, "Файл слишком большой.");
      parts.push(value);
    }
  try {
    const data = Buffer.concat(parts);
    if (multipart)
      return Object.fromEntries(
        await new Response(data, { headers: req.headers }).formData(),
      );
    return z
      .record(z.string(), z.unknown())
      .parse(bytes ? JSON.parse(data.toString()) : {});
  } catch {
    throw new Problem(400, "Некорректный запрос.");
  }
}
export function router(routes: Routes, open: string[]) {
  return async function handle(req: NextRequest) {
    const rid = randomUUID(),
      cookies = new Map<string, [string, number]>();
    const headers: Record<string, string> = {
      "Cache-Control": "no-store",
      "X-Request-Id": rid,
    };
    try {
      const path = req.nextUrl.pathname.slice(5),
        parts = path.split("/");
      let id = "";
      const key = Object.keys(routes).find((k) => {
        const [m, pattern] = k.split(" "),
          a = pattern.split("/");
        return (
          m === req.method &&
          parts.length === a.length &&
          a.every((s, i) => (s === ":id" ? !!(id = parts[i]) : s === parts[i]))
        );
      });
      check(key, 404, "Страница не найдена.");
      if (key.includes(":id") && !path.startsWith("invites/"))
        z.uuid().parse(id);
      const raw =
        req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "";
      const body = await parseBody(req, path);
      const c = {
        req,
        body,
        q: Object.fromEntries(req.nextUrl.searchParams),
        cookies,
        id,
        ip: isIP(raw) ? raw : null,
        userAgent: req.headers.get("user-agent")?.slice(0, 512) ?? null,
        status: 200,
      } as Context;
      const result = await db.$transaction(
        async (t) => {
          c.t = t;
          if (!open.includes(key)) {
            const s = await t.session.findUnique({
              where: {
                tokenHash: digest(req.cookies.get("sb_session")?.value || ""),
              },
              include: { user: true },
            });
            check(s && s.expiresAt > new Date(), 401, "Войдите в аккаунт.");
            c.user = s.user;
            c.sessionId = s.id;
            if (path.startsWith("admin/"))
              check(c.user.isAdmin, 403, "Недостаточно прав.");
          }
          return routes[key](c);
        },
        {
          timeout: path.startsWith("data/") ? 180000 : 15000,
          isolationLevel: "RepeatableRead",
        },
      );
      if (result instanceof Problem) throw result;
      const response =
        result instanceof NextResponse
          ? result
          : result === undefined
            ? new NextResponse(null, { status: 204 })
            : NextResponse.json(result, { status: c.status });
      for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
      for (const [key, [value, maxAge]] of cookies)
        response.cookies.set(key, value, {
          maxAge,
          path: "/",
          sameSite: "lax",
          httpOnly: true,
          secure:
            process.env.APP_URL?.startsWith("https:") ||
            process.env.NODE_ENV === "production",
        });
      return response;
    } catch (e) {
      let p = new Problem(500, "Не удалось выполнить операцию.");
      if (e instanceof Problem) p = e;
      if (e instanceof z.ZodError)
        p = new Problem(
          400,
          "Проверьте введённые данные.",
          undefined,
          "VALIDATION",
          Object.fromEntries(
            e.issues.map((i) => [
              String(i.path[0] ?? "form"),
              "Недопустимое значение.",
            ]),
          ),
        );
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2025") p = new Problem(404, "Запись не найдена.");
        if (["P2002", "P2034"].includes(e.code))
          p = new Problem(409, "Конфликт данных. Обновите страницу.");
        if (e.code === "P2003")
          p = new Problem(400, "Связанная запись не найдена.");
      }
      console.warn(
        JSON.stringify({
          requestId: rid,
          status: p.status,
          code: p.code,
          kind: e instanceof Error ? e.name : "unknown",
          db:
            e instanceof Prisma.PrismaClientKnownRequestError
              ? e.code
              : undefined,
        }),
      );
      if (p.retry) headers["Retry-After"] = String(p.retry);
      return NextResponse.json(
        { error: { code: p.code, message: p.message, fieldErrors: p.fields } },
        { status: p.status, headers },
      );
    }
  };
}
