import "dotenv/config";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { db } from "../src/server/db";
import { decodeKey, seal, unseal } from "../src/lib/crypto";
const { values } = parseArgs({
  options: {
    "new-key-file": { type: "string" },
    "new-key": { type: "string" },
  },
});
async function rotate() {
  const old = decodeKey(),
    next = decodeKey(
      values["new-key-file"]
        ? readFileSync(values["new-key-file"], "utf8").trim()
        : (values["new-key"] ?? process.env.NEW_ENCRYPTION_KEY ?? ""),
    );
  if (old.equals(next)) throw Error();
  const change = (s: string) => seal(unseal(s, old), next);
  await db.$transaction(
    async (t) => {
      await t.$executeRawUnsafe(
        "LOCK TABLE servers, users IN ACCESS EXCLUSIVE MODE",
      );
      for (const s of await t.server.findMany({
        select: {
          id: true,
          passwordCiphertext: true,
          anydeskPasswordCiphertext: true,
          updatedAt: true,
        },
      }))
        await t.server.update({
          where: { id: s.id },
          data: {
            passwordCiphertext:
              s.passwordCiphertext && change(s.passwordCiphertext),
            anydeskPasswordCiphertext:
              s.anydeskPasswordCiphertext &&
              change(s.anydeskPasswordCiphertext),
            updatedAt: s.updatedAt,
          },
        });
      for (const u of await t.user.findMany()) {
        const { totpSecretEncrypted: a, totpPendingSecretEncrypted: b } = u;
        if (a || b)
          await t.user.update({
            where: { id: u.id },
            data: {
              totpSecretEncrypted: a && change(a),
              totpPendingSecretEncrypted: b && change(b),
            },
          });
      }
      await t.challenge.deleteMany();
    },
    { timeout: 300000 },
  );
}
rotate()
  .then(() =>
    console.log(
      "Обновите ENCRYPTION_KEY и пересоздайте app до возобновления работы.",
    ),
  )
  .catch(() => {
    console.error("Ротация отменена. Проверьте ключи и базу.");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
