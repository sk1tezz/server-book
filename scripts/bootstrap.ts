import "dotenv/config";
import { bootstrap } from "../src/server/bootstrap";
import { db } from "../src/server/db";
bootstrap()
  .catch((e) => {
    console.error(
      e.constructor === Error
        ? e.message
        : "Проверьте подключение к базе и файлы секретов",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
