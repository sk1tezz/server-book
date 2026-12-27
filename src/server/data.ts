import { randomBytes, scrypt } from "node:crypto";
import { z } from "zod";
import { NextResponse } from "next/server";
import { card } from "../lib/cards";
import { label, normalize, account } from "../lib/input";
import { seal, unseal } from "../lib/crypto";
import { audit, check, limit, Problem, type Context, type Routes } from "./api";
import { relations, snapshot, save } from "./servers";

const phrase = z.string().min(8).max(128);
const folder = label(64),
  tag = label(32);
const payload = z.strictObject({
  exportedBy: account,
  folders: z.array(z.strictObject({ name: folder })).max(500),
  tags: z.array(z.strictObject({ name: tag })).max(1000),
  servers: z
    .array(
      card
        .omit({ folderId: true, tagIds: true, favorite: true })
        .extend({ folder: folder.nullable(), tags: z.array(tag).max(20) })
        .strict(),
    )
    .max(10000),
});
const params = { N: 32768, r: 8, p: 1, keyLength: 32 } as const;
const aad = "serverbook-export:v1";
function derive(phrase: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      phrase,
      Buffer.from(salt, "base64"),
      32,
      { ...params, maxmem: 67108864 },
      (err, k) => (err ? reject(err) : resolve(k)),
    ),
  );
}
export async function pack(data: unknown, password: string) {
  const salt = randomBytes(16).toString("base64");
  const [, iv, tag, ciphertext] = seal(
    JSON.stringify(data),
    await derive(password, salt),
    aad,
  ).split(":");
  return {
    format: "serverbook-export",
    version: 1,
    createdAt: new Date().toISOString(),
    kdf: { name: "scrypt", salt, ...params },
    cipher: { name: "aes-256-gcm", iv, tag },
    ciphertext,
  };
}
const bytes = (size: number) =>
  z.base64().refine((x) => Buffer.from(x, "base64").length === size);
const wrapper = z.strictObject({
  format: z.literal("serverbook-export"),
  version: z.literal(1),
  createdAt: z.iso.datetime(),
  ciphertext: z.base64(),
  cipher: z.strictObject({
    name: z.literal("aes-256-gcm"),
    iv: bytes(12),
    tag: bytes(16),
  }),
  kdf: z.strictObject({
    name: z.literal("scrypt"),
    salt: bytes(16),
    N: z.literal(32768),
    r: z.literal(8),
    p: z.literal(1),
    keyLength: z.literal(32),
  }),
});
export async function unpack(raw: string, password: string) {
  try {
    const { cipher, kdf, ciphertext } = wrapper.parse(JSON.parse(raw));
    return payload.parse(
      JSON.parse(
        unseal(
          ["v1", cipher.iv, cipher.tag, ciphertext].join(":"),
          await derive(password, kdf.salt),
          aad,
        ),
      ),
    );
  } catch {
    throw new Problem(
      422,
      "Проверьте парольную фразу, формат и содержимое файла.",
    );
  }
}
async function download(c: Context) {
  limit("export" + c.user.id, 10);
  const password = phrase.parse(c.body.passphrase);
  check(
    password === c.body.passphraseConfirm,
    400,
    "Парольные фразы не совпадают.",
  );
  const folders = await c.t.folder.findMany({ select: { name: true } }),
    tags = await c.t.tag.findMany({ select: { name: true } });
  const rows = await c.t.server.findMany({
    where: { deletedAt: null },
    include: relations(c.user.id),
  });
  const servers = rows.map((s) => ({
    ...snapshot(s),
    password: unseal(s.passwordCiphertext),
  }));
  const file = await pack(
    { exportedBy: c.user.login, folders, tags, servers },
    password,
  );
  await audit(c, "data.exported", undefined, "JSON", {
    folders: folders.length,
    tags: tags.length,
    servers: servers.length,
  });
  return NextResponse.json(file, {
    headers: {
      "Content-Disposition":
        "attachment; filename=serverbook-export-" +
        file.createdAt.slice(0, 10) +
        ".json",
    },
  });
}
function distinct(names: string[]) {
  const result = new Map<string, string>();
  for (const name of names)
    if (!result.has(normalize(name))) result.set(normalize(name), name);
  return result;
}
async function taxonomy(
  c: Context,
  kind: "folder" | "tag",
  names: string[],
  commit: boolean,
) {
  const table = c.t[kind] as typeof c.t.folder,
    all = distinct(names);
  check(
    all.size <= (kind === "tag" ? 1000 : 500),
    422,
    "Слишком много папок или тегов.",
  );
  const ids = new Map(
    (await table.findMany()).map((t) => [t.nameNormalized, t.id]),
  );
  const missing = Array.from(all).filter(([key]) => !ids.has(key));
  if (commit && missing.length) {
    const rows = await table.createManyAndReturn({
      data: missing.map(([nameNormalized, name]) => ({
        nameNormalized,
        name,
        createdByUserId: c.user.id,
      })),
    });
    for (const r of rows) ids.set(r.nameNormalized, r.id);
    await c.t.audit.createMany({
      data: rows.map((r) => ({
        actorUserId: c.user.id,
        actorLogin: c.user.login,
        ip: c.ip,
        userAgent: c.userAgent,
        entityId: r.id,
        entityType: kind,
        subjectLabel: r.name,
        action: kind + ".created",
        details: { name: r.name, source: "import" },
      })),
    });
  }
  return {
    ids,
    counts: { new: missing.length, existing: all.size - missing.length },
  };
}
const key = (s: { host: string; login: string; port: number }) =>
  JSON.stringify([normalize(s.host), s.port, normalize(s.login)]);
async function upload(c: Context, commit: boolean) {
  limit("import" + c.user.id, 10);
  const { file, passphrase } = c.body,
    mode = z.enum(["skip", "update"]).default("skip").parse(c.body.mode);
  check(
    file instanceof File && file.type === "application/json",
    400,
    "Выберите файл JSON.",
  );
  check(file.size <= 10 * 1024 * 1024, 413, "Размер файла превышает 10 МБ.");
  const p = await unpack(await file.text(), phrase.parse(passphrase));
  const folders = await taxonomy(
    c,
    "folder",
    [
      ...p.folders.map((t) => t.name),
      ...p.servers.flatMap((s) => (s.folder ? [s.folder] : [])),
    ],
    commit,
  );
  const tags = await taxonomy(
    c,
    "tag",
    [...p.tags.map((t) => t.name), ...p.servers.flatMap((s) => s.tags)],
    commit,
  );
  const rows = await c.t.server.findMany({
    where: { deletedAt: null },
    include: relations(c.user.id),
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
  });
  const index = new Map(rows.map((r) => [key(r), r]));
  const conflicts = [];
  let updated = 0,
    added = 0,
    skipped = 0;
  for (const s of p.servers) {
    const old = index.get(key(s));
    if (old) {
      const { name, protocol, host, login, port } = s;
      conflicts.push({
        name,
        protocol,
        host,
        login,
        port,
        existingId: old.id,
        existingName: old.name,
      });
      if (mode === "skip") {
        skipped++;
        continue;
      }
    }
    if (!commit) continue;
    const { folder, tags: labels, ...fields } = s;
    const row = await save(
      c,
      {
        ...fields,
        folderId: folder ? folders.ids.get(normalize(folder)) : null,
        tagIds: Array.from(distinct(labels).keys()).map((k) => tags.ids.get(k)),
      },
      old,
      true,
    );
    if (old) {
      updated++;
      index.set(key(s), row);
    } else added++;
  }
  if (!commit)
    return {
      folders: folders.counts,
      tags: tags.counts,
      servers: {
        new: p.servers.length - conflicts.length,
        conflicts: conflicts.length,
      },
      conflicts: conflicts.slice(0, 100),
    };
  const summary = {
    added,
    updated,
    skipped,
    conflicts: conflicts.length,
    foldersCreated: folders.counts.new,
    tagsCreated: tags.counts.new,
    mode,
  };
  await audit(c, "data.imported", undefined, "JSON", summary);
  return summary;
}
export const data: Routes = {
  "POST data/export": download,
  "POST data/import/preview": (c) => upload(c, false),
  "POST data/import/commit": (c) => upload(c, true),
};
