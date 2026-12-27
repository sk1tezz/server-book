import { data } from "@/server/data";
import { events } from "@/server/events";
import { servers } from "@/server/servers";
import { router } from "@/server/api";
import { auth } from "@/server/auth";
import { factors } from "@/server/factors";
const handle = router({ ...servers, ...events, ...data, ...auth, ...factors }, [
  "POST auth/login",
  "POST auth/reset-password",
  "GET invites/:id",
  "POST invites/:id/accept",
  "POST telegram/webhook",
  "POST auth/2fa/verify",
  "POST auth/2fa/telegram/send",
]);
export {
  handle as GET,
  handle as POST,
  handle as PATCH,
  handle as DELETE,
  handle as PUT,
};
