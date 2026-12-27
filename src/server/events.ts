import { Prisma, type Audit } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { actions } from "../messages/ru";
import { uuid } from "../lib/input";
import { audit, check, type Context, type Routes } from "./api";
import { paging } from "./servers";
const changes = Object.keys(actions).filter((a) =>
  /^(server|tag|folder)\.(created|updated|renamed|deleted|restored|purged)$/.test(
    a,
  ),
);
const orderBy: Prisma.AuditOrderByWithRelationInput[] = [
  { createdAt: "desc" },
  { id: "desc" },
];
const filters = paging(50, 200).extend({
  serverId: uuid.optional(),
  actorUserId: uuid.optional(),
  actor: z.literal("system").optional(),
  action: z
    .string()
    .max(64)
    .regex(/^[\w.]+$/)
    .optional(),
  category: z
    .enum([
      "all",
      "server",
      "auth",
      "folder",
      "tag",
      "data",
      "user",
      "invite",
      "system",
    ])
    .default("all"),
  period: z.enum(["all", "1d", "7d", "30d"]).default("7d"),
});
export function period(key: string, now = Date.now()) {
  return key === "all" ? undefined : new Date(now - parseInt(key) * 86400000);
}
async function feed(
  c: Context,
  where: Prisma.AuditWhereInput,
  take: number,
  skip = 0,
) {
  const rows = await c.t.audit.findMany({ where, orderBy, take, skip });
  const states = new Map(
    (
      await c.t.server.findMany({
        where: {
          id: { in: rows.flatMap((r) => (r.serverId ? [r.serverId] : [])) },
        },
        select: { id: true, deletedAt: true },
      })
    ).map((s) => [s.id, s.deletedAt ? "trashed" : "active"]),
  );
  return rows.map((r) => {
    const details = r.details as Prisma.JsonObject;
    const title =
      r.action === "data.imported"
        ? "Импорт данных · добавлено " +
          details.added +
          ", обновлено " +
          details.updated
        : (actions[r.action] || r.action) +
          " · " +
          (details.name ?? r.subjectLabel) +
          (details.passwordChanged ? " (пароль)" : "");
    return {
      ...r,
      title,
      serverState: r.serverId
        ? (states.get(r.serverId) ?? "purged")
        : undefined,
    };
  });
}
export function csv(rows: Audit[]) {
  const escape = (s: string) => {
    const text = /^[=+@\-\t\r]/.test(s) ? "'" + s : s;
    return /[;"\n\r]/.test(text)
      ? '"' + text.replaceAll('"', '""') + '"'
      : text;
  };
  return (
    "\ufeffid;created_at;actor_login;action;entity_type;entity_id;server_id;subject_label;details_json;ip;user_agent\r\n" +
    rows
      .map((r) =>
        [
          r.id,
          r.createdAt.toISOString(),
          r.actorLogin,
          r.action,
          r.entityType,
          r.entityId ?? "",
          r.serverId ?? "",
          r.subjectLabel,
          JSON.stringify(r.details),
          r.ip ?? "",
          r.userAgent ?? "",
        ]
          .map(escape)
          .join(";"),
      )
      .join("\r\n")
  );
}
async function journal(c: Context, download = false) {
  const f = filters.parse(c.q),
    { page, pageSize, ...params } = f;
  const where: Prisma.AuditWhereInput = {
    actorUserId: f.actor ? null : f.actorUserId,
    actorLogin: f.actor,
    serverId: f.serverId,
    action: f.action,
    entityType: f.category === "all" ? undefined : f.category,
    createdAt: { gte: period(f.period) },
  };
  const total = await c.t.audit.count({ where });
  if (download) {
    check(total <= 100000, 400, "Больше 100 000 событий. Сузьте период.");
    const rows = await c.t.audit.findMany({ where, orderBy });
    await audit(c, "audit.exported", undefined, "CSV", {
      filters: params,
      rows: total,
    });
    return new NextResponse(csv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          "attachment; filename=ServerBook-audit-" +
          new Date().toISOString().slice(0, 10) +
          ".csv",
      },
    });
  }
  return {
    items: await feed(c, where, pageSize, (page - 1) * pageSize),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
    filters: params,
    actors: await c.t
      .$queryRaw`SELECT DISTINCT ON (actor_user_id) actor_user_id AS id, actor_login AS login FROM audit_events WHERE actor_user_id IS NOT NULL ORDER BY actor_user_id, created_at DESC`,
    subjects: await c.t
      .$queryRaw`SELECT DISTINCT ON (server_id) server_id AS id, details->>'name' AS name FROM audit_events WHERE server_id IS NOT NULL AND details ? 'name' ORDER BY server_id, created_at DESC`,
  };
}
async function notifications(c: Context, only = false) {
  const lastReadAt = c.user.notificationsLastReadAt;
  const where: Prisma.AuditWhereInput = {
    action: { in: [...changes, "data.imported", "admin.invite.accepted"] },
    OR: [{ actorUserId: null }, { actorUserId: { not: c.user.id } }],
  };
  // Missing JSON keys are SQL NULL. Match exclusions explicitly.

  where.AND = {
    OR: [
      { action: "data.imported" },
      { details: { path: ["source"], equals: Prisma.DbNull } },
      { details: { path: ["source"], not: "import" } },
    ],
  };
  const unreadCount = await c.t.audit.count({
    where: { ...where, createdAt: lastReadAt ? { gt: lastReadAt } : undefined },
  });
  if (only) return { unreadCount };
  return {
    unreadCount,
    lastReadAt,
    items: (await feed(c, where, 50)).map((r) => ({
      ...r,
      read: !!lastReadAt && r.createdAt <= lastReadAt,
    })),
  };
}
export const events: Routes = {
  "GET audit": (c) => journal(c),
  "GET audit/export.csv": (c) => journal(c, true),
  "GET recent-changes": async (c) => ({
    items: await feed(
      c,
      { action: { in: changes } },
      z.coerce.number().int().min(1).max(20).default(10).parse(c.q.limit),
    ),
  }),
  "GET servers/:id/recent": async (c) => ({
    items: await feed(c, { action: { in: changes }, serverId: c.id }, 5),
  }),
  "GET notifications": (c) => notifications(c),
  "GET notifications/unread-count": (c) => notifications(c, true),
  "POST notifications/read-all": async (c) => {
    const lastReadAt = new Date();
    await c.t.user.update({
      where: { id: c.user.id },
      data: { notificationsLastReadAt: lastReadAt },
    });
    return { unreadCount: 0, lastReadAt };
  },
};
