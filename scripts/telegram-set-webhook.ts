import "dotenv/config";
import { telegram } from "../src/server/factors";
telegram("setWebhook", {
  url: process.env.APP_URL + "/api/telegram/webhook",
  secret_token: process.env.TELEGRAM_WEBHOOK_SECRET,
  allowed_updates: ["message"],
})
  .then(() => console.log("Webhook установлен"))
  .catch(() => {
    console.error(
      "Не удалось зарегистрировать webhook. Проверьте настройки Telegram.",
    );
    process.exitCode = 1;
  });
