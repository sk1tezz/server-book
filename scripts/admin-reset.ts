import "dotenv/config";
import { parseArgs } from "node:util";
import { bootstrap } from "../src/server/bootstrap";
import { db } from "../src/server/db";
import { randomToken } from "../src/lib/crypto";
const { values } = parseArgs({
  options: { login: { type: "string" }, password: { type: "string" } },
});
const p = values.password ?? randomToken();
if (!values.login) throw Error("Укажите --login");
bootstrap(values.login, p)
  .then(() => {
    if (!values.password) console.log(p);
  })
  .catch(() => {
    console.error(
      "Ошибка восстановления. Проверьте логин, пароль и настройки базы.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
