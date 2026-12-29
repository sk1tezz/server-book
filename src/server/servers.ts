import { ru } from "../messages/ru";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db, type Tx } from "./db";
import { audit, check, limit, type Context, type Routes } from "./api";
import {
  anydeskId,
  cardFields,
  validAccess,
  credentials,
  defaults,
  escapeLike,
  protocol,
  uri,
} from "../lib/cards";
import { label, normalize, uuid } from "../lib/input";
import { seal, unseal } from "../lib/crypto";

const days = () => Number(process.env.TRASH_RETENTION_DAYS ?? 30);
const named = { select: { id: true, name: true } };
export const relations = (userId: string) => ({
  folder: named,
  tags: { include: { tag: named } },
  favorites: { where: { userId }, select: { userId: true } },
});
export type Row = Prisma.ServerGetPayload<{
  include: ReturnType<typeof relations>;
}>;
export function snapshot(s: Row) {
  const { name, protocol, host, port, login } = s;
  return {
    name,
    protocol,
    host,
    port,
    login,
    anydeskId: s.anydeskId,
    folder: s.folder?.name ?? null,
    tags: s.tags.map((t) => t.tag.name).sort(),
  };
}
export function dto(s: Row) {
  const {
    id,
    name,
    protocol,
    host,
    port,
    login,
    folder,
    folderId,
    createdAt,
    updatedAt,
    createdByLogin,
    updatedByLogin,
    deletedByLogin,
    deletedAt,
  } = s;
  return {
    id,
    name,
    protocol,
    host,
    port,
    login,
    folder,
    folderId,
    tags: s.tags.map((r) => r.tag),
    hasPassword: !!s.passwordCiphertext,
    anydeskId: s.anydeskId,
    hasAnydeskPassword: !!s.anydeskPasswordCiphertext,
    favorite: !!s.favorites.length,
    createdAt,
    updatedAt,
    createdByLogin,
    updatedByLogin,
    deletedByLogin,
    deletedAt,
    autoDeleteAt:
      deletedAt && days() ? new Date(+deletedAt + days() * 86400000) : null,
  };
}
export const subject = (s: Row) =>
  s.protocol === "ANYDESK"
    ? [s.name, "AnyDesk", s.anydeskId].join(" · ")
    : [s.name, s.protocol, s.host + ":" + s.port, s.login].join(" · ");
export function diff(a: Row, b: Row) {
  const before = snapshot(a),
    after = snapshot(b);
  return Object.fromEntries(
    (Object.keys(before) as (keyof typeof before)[])
      .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      .map((k) => [k, { from: before[k], to: after[k] }]),
  );
}
async function duplicates(
  t: Tx,
  s: Partial<Pick<Row, "host" | "port" | "login" | "anydeskId">>,
  excludeId?: string,
) {
  return t.server.findMany({
    where: {
      deletedAt: null,
      id: excludeId ? { not: excludeId } : undefined,
      ...(s.anydeskId && !s.host
        ? { anydeskId: s.anydeskId }
        : {
            port: s.port,
            host: { equals: s.host, mode: "insensitive" },
            login: { equals: s.login, mode: "insensitive" },
          }),
    },
    select: {
      id: true,
      name: true,
      protocol: true,
      host: true,
      login: true,
      port: true,
      anydeskId: true,
      folder: named,
    },
  });
}
async function get(c: Context, trash = false) {
  return c.t.server.findFirstOrThrow({
    where: { id: c.id, deletedAt: trash ? { not: null } : null },
    include: relations(c.user.id),
  });
}
async function favorite(c: Context, serverId: string, on: boolean) {
  const userId = c.user.id;
  if (on)
    await c.t.favorite.upsert({
      where: { userId_serverId: { userId, serverId } },
      create: { userId, serverId },
      update: {},
    });
  else await c.t.favorite.deleteMany({ where: { userId, serverId } });
}
async function save(c: Context, body: Record<string, unknown>, old?: Row) {
  const b = cardFields
    .partial()
    .strict()
    .extend({
      password: z.string().optional(),
      anydeskPassword: z.string().nullish(),
      name: z.string().trim().optional(),
    })
    .parse(body);
  for (const value of [b.password, b.anydeskPassword])
    if (value && /[\r\n]/.test(value)) check(false, 400, ru.lineBreak);
  const protocol = b.protocol ?? old?.protocol;
  const only = protocol === "ANYDESK";
  const idValue = b.anydeskId === undefined ? old?.anydeskId : b.anydeskId;
  const autoName = only && idValue ? "AnyDesk " + idValue : undefined;
  const name =
    b.name ??
    (old?.name === "AnyDesk " + old?.anydeskId && only ? autoName : old?.name);
  const input = cardFields.parse({
    ...(only ? {} : old),
    ...b,
    protocol,
    name: name || autoName,
    anydeskId: idValue,
    port:
      b.port === undefined && !only
        ? (old?.port ?? (protocol && defaults[protocol]))
        : b.port,
    password: b.password || undefined,
    anydeskPassword: b.anydeskPassword || undefined,
  });
  const { folderId, tagIds } = input;
  const passwordCiphertext = input.password
    ? seal(input.password)
    : only
      ? null
      : (old?.passwordCiphertext ?? null);
  const anydeskPasswordCiphertext = input.anydeskPassword
    ? seal(input.anydeskPassword)
    : input.anydeskId && b.anydeskPassword !== null
      ? (old?.anydeskPasswordCiphertext ?? null)
      : null;
  check(
    validAccess({
      ...input,
      password: passwordCiphertext,
      anydeskPassword: anydeskPasswordCiphertext,
    }),
  );
  const data = {
    name: input.name,
    host: input.host ?? null,
    port: input.port ?? null,
    protocol: input.protocol,
    login: input.login ?? null,
    anydeskId: input.anydeskId ?? null,
    passwordCiphertext,
    anydeskPasswordCiphertext,
    folderId,
    updatedByUserId: c.user.id,
    updatedByLogin: c.user.login,
  };
  const { id } = old
    ? await c.t.server.update({
        where: { id: old.id, deletedAt: null },
        data,
      })
    : await c.t.server.create({
        data: {
          ...data,
          createdByLogin: c.user.login,
          createdByUserId: c.user.id,
        },
      });
  if (tagIds) {
    await c.t.serverTag.deleteMany({ where: { serverId: id } });
    if (tagIds.length)
      await c.t.serverTag.createMany({
        data: tagIds.map((tagId) => ({ tagId, serverId: id })),
      });
  }
  if (input.favorite !== undefined) await favorite(c, id, input.favorite);
  const s = await c.t.server.findUniqueOrThrow({
    where: { id },
    include: relations(c.user.id),
  });
  await audit(c, old ? "server.updated" : "server.created", id, subject(s), {
    ...(old
      ? {
          changes: diff(old, s),
          passwordChanged:
            old.passwordCiphertext !== passwordCiphertext ||
            old.anydeskPasswordCiphertext !== anydeskPasswordCiphertext,
        }
      : snapshot(s)),
  });
  return s;
}
async function write(c: Context, edit = false) {
  const s = await save(c, c.body, edit ? await get(c) : undefined);
  c.status = edit ? 200 : 201;
  return { server: dto(s), duplicates: await duplicates(c.t, s, s.id) };
}
export const paging = (size: number, max: number) =>
  z.object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    pageSize: z.coerce.number().int().min(1).max(max).default(size),
  });
async function list(c: Context, trash = false) {
  const {
    page,
    pageSize,
    q,
    sort,
    protocol: p,
    folderId,
    tagId,
    favorite,
  } = paging(24, 48)
    .extend({
      q: z.string().trim().max(120).optional(),
      sort: z
        .enum(["name_asc", "created_desc", "updated_desc"])
        .default("updated_desc"),
      protocol: protocol.optional(),
      folderId: z.union([uuid, z.literal("none")]).optional(),
      tagId: uuid.optional(),
      favorite: z.literal("1").optional(),
    })
    .parse(c.q);
  const clauses = [
    trash
      ? Prisma.sql`s.deleted_at IS NOT NULL`
      : Prisma.sql`s.deleted_at IS NULL`,
  ];
  if (p)
    clauses.push(
      p === "ANYDESK"
        ? Prisma.sql`s.anydesk_id IS NOT NULL`
        : Prisma.sql`s.protocol::text=${p}`,
    );
  if (folderId)
    clauses.push(
      folderId === "none"
        ? Prisma.sql`s.folder_id IS NULL`
        : Prisma.sql`s.folder_id=${folderId}::uuid`,
    );
  if (tagId)
    clauses.push(
      Prisma.sql`EXISTS (SELECT FROM server_tags WHERE server_id=s.id AND tag_id=${tagId}::uuid)`,
    );
  if (favorite)
    clauses.push(
      Prisma.sql`EXISTS (SELECT FROM favorites WHERE server_id=s.id AND user_id=${c.user.id}::uuid)`,
    );
  if (q) {
    const like = "%" + escapeLike(q) + "%";
    clauses.push(
      Prisma.sql`((s.name ILIKE ${like} OR s.anydesk_id ILIKE ${like.replaceAll(" ", "")} OR s.host ILIKE ${like} OR s.port::text ILIKE ${like} OR s.login ILIKE ${like} OR f.name ILIKE ${like} OR EXISTS(SELECT FROM server_tags st JOIN tags t ON st.tag_id=t.id WHERE st.server_id=s.id AND t.name ILIKE ${like})))`,
    );
  }
  const from = Prisma.sql`FROM servers s LEFT JOIN folders f ON s.folder_id=f.id WHERE ${Prisma.join(clauses, " AND ")}`;
  const order = trash
    ? Prisma.sql`s.deleted_at DESC`
    : sort === "name_asc"
      ? Prisma.sql`lower(s.name)`
      : sort === "created_desc"
        ? Prisma.sql`s.created_at DESC`
        : Prisma.sql`s.updated_at DESC`;
  const [{ total }] = await c.t.$queryRaw<
    { total: number }[]
  >`SELECT count(*)::int AS total ${from}`;
  const ids = await c.t.$queryRaw<
    { id: string }[]
  >`SELECT s.id ${from} ORDER BY ${order},s.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  const rows = await c.t.server.findMany({
    where: { id: { in: ids.map((x) => x.id) } },
    include: relations(c.user.id),
  });
  return {
    items: ids.map((x) => dto(rows.find((r) => r.id === x.id)!)),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
    retentionDays: days(),
  };
}
async function secret(c: Context, type: string) {
  limit("secret" + c.user.id, 60);
  const s = await get(c);
  const anydesk =
    z.boolean().optional().parse(c.body.anydesk) ?? s.protocol === "ANYDESK";
  const ciphertext = anydesk
    ? s.anydeskPasswordCiphertext
    : s.passwordCiphertext;
  const kind =
    type === "copy"
      ? z.enum(["password", "login", "both"]).parse(c.body.kind)
      : type;
  if (anydesk) check(s.anydeskId);
  if (!anydesk || (kind !== "open" && kind !== "login")) check(ciphertext);
  const action =
    kind === "open"
      ? "client.opened"
      : kind === "reveal"
        ? "password.revealed"
        : (kind === "both" ? "credentials" : kind) + ".copied";
  await audit(
    c,
    (anydesk ? "server.anydesk." : "server.") + action,
    s.id,
    subject(s),
    snapshot(s),
  );
  if (kind === "open") {
    if (anydesk) {
      const target = { protocol: "ANYDESK", anydeskId: s.anydeskId };
      return { protocol: target.protocol, uri: uri(target) };
    }
    check(s.protocol === "SSH" || s.protocol === "RDP");
    return { protocol: s.protocol, uri: uri(s) };
  }
  return {
    ...(kind === "login" || kind === "both"
      ? { login: anydesk ? s.anydeskId : s.login }
      : {}),
    ...(kind === "login" ? {} : { password: unseal(ciphertext!) }),
  };
}
async function trash(c: Context, restore = false) {
  const s = await get(c, restore);
  const row = await c.t.server.update({
    where: { id: s.id },
    data: restore
      ? { deletedAt: null, deletedByLogin: null, deletedByUserId: null }
      : {
          deletedAt: new Date(),
          deletedByLogin: c.user.login,
          deletedByUserId: c.user.id,
        },
    include: relations(c.user.id),
  });
  await audit(
    c,
    restore ? "server.restored" : "server.deleted",
    s.id,
    subject(s),
    snapshot(s),
  );
  if (restore) return { server: dto(row) };
}
async function purge(t: Tx, where: Prisma.ServerWhereInput, c?: Context) {
  const servers = await t.server.findMany({
    where,
    include: {
      folder: named,
      tags: { include: { tag: named } },
      favorites: { take: 1, select: { userId: true } },
    },
  });

  if (servers.length)
    await t.audit.createMany({
      data: servers.map((s) => ({
        actorUserId: c?.user.id,
        actorLogin: c?.user.login ?? "system",
        action: "server.purged",
        entityType: "server",
        serverId: s.id,
        entityId: s.id,
        subjectLabel: subject(s).slice(0, 255),
        details: {
          ...snapshot(s),
          ...(!c
            ? { automatic: true }
            : where.id
              ? {}
              : { via: "trash_empty" }),
        },
        ip: c?.ip,
        userAgent: c?.userAgent,
      })),
    });
  await t.server.deleteMany({ where });
}
export async function cleanup(now = new Date(), retention = days()) {
  if (!retention) return;
  await db.$transaction(
    (t) =>
      purge(t, { deletedAt: { lt: new Date(+now - retention * 86400000) } }),
    { isolationLevel: "RepeatableRead", timeout: 120000 },
  );
}
export const servers: Routes = {
  "GET servers": (c) => list(c),
  "GET servers/duplicates": async (c) => ({
    items: await duplicates(
      c.t,
      c.q.anydeskId !== undefined
        ? { anydeskId: anydeskId.parse(c.q.anydeskId) }
        : credentials
            .extend({ port: z.coerce.number().int().min(1).max(65535) })
            .parse(c.q),
      uuid.optional().parse(c.q.excludeId),
    ),
  }),
  "GET servers/:id": async (c) => dto(await get(c)),
  "POST servers": (c) => write(c),
  "PATCH servers/:id": (c) => write(c, true),
  "DELETE servers/:id": (c) => trash(c),
  "POST servers/:id/restore": (c) => trash(c, true),
  "DELETE servers/:id/permanent": async (c) => {
    const s = await c.t.server.findUniqueOrThrow({ where: { id: c.id } });
    check(s.deletedAt, 409, ru.trashFirst);
    await purge(c.t, { id: c.id, deletedAt: { not: null } }, c);
  },
  "GET trash": (c) => list(c, true),
  "POST trash/empty": (c) => purge(c.t, { deletedAt: { not: null } }, c),
  "PUT servers/:id/favorite": async (c) => favorite(c, (await get(c)).id, true),
  "DELETE servers/:id/favorite": async (c) =>
    favorite(c, (await get(c)).id, false),
  "POST servers/:id/reveal": (c) => secret(c, "reveal"),
  "POST servers/:id/copy": (c) => secret(c, "copy"),
  "POST servers/:id/open": (c) => secret(c, "open"),
};
for (const group of ["folder", "tag"] as const) {
  const path = group + "s";
  servers["GET " + path] = async (c) => {
    const rows =
      group === "folder"
        ? await c.t.folder.findMany({
            include: {
              _count: { select: { servers: { where: { deletedAt: null } } } },
            },
            orderBy: { nameNormalized: "asc" },
          })
        : await c.t.tag.findMany({
            include: {
              _count: {
                select: { servers: { where: { server: { deletedAt: null } } } },
              },
            },
            orderBy: { nameNormalized: "asc" },
          });
    return rows.map(({ id, name, _count }) => ({
      id,
      name,
      count: _count.servers,
    }));
  };
  for (const method of ["POST", "PATCH", "DELETE"]) {
    servers[method + " " + path + (method === "POST" ? "" : "/:id")] = async (
      c,
    ) => {
      const table = c.t[group] as typeof c.t.folder;
      const where = { id: c.id },
        old =
          method === "POST" ? null : await table.findUniqueOrThrow({ where });
      if (method === "DELETE" && old) {
        const affectedServers = await c.t.server.count({
          where:
            group === "folder"
              ? { folderId: c.id }
              : { tags: { some: { tagId: c.id } } },
        });
        await table.delete({ where });
        await audit(c, group + ".deleted", c.id, old.name, { affectedServers });
        return;
      }
      const name = label(group === "folder" ? 64 : 32).parse(c.body.name),
        nameNormalized = normalize(name);
      const found = await table.findUnique({ where: { nameNormalized } });
      check(
        !found || found.id === old?.id,
        409,
        group === "folder" ? ru.folderExists : ru.tagExists,
      );
      const row = old
        ? await table.update({ where, data: { name, nameNormalized } })
        : await table.create({
            data: { name, nameNormalized, createdByUserId: c.user.id },
          });
      await audit(
        c,
        group + (old ? ".renamed" : ".created"),
        row.id,
        name,
        old ? { old: old.name, new: name } : { name },
      );
      if (!old) c.status = 201;
      return { id: row.id, name };
    };
  }
}
servers["GET overview"] = async (c) => ({
  folders: await servers["GET folders"](c),
  tags: await servers["GET tags"](c),
  total: await c.t.server.count({ where: { deletedAt: null } }),
  stars: await c.t.favorite.count({
    where: { userId: c.user.id, server: { deletedAt: null } },
  }),
  trash: await c.t.server.count({ where: { deletedAt: { not: null } } }),
});
