import { ru } from "../../messages/ru";
export function GET() {
  return new Response(
    `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ServerBook</title><style>body{background:#0B0F14;color:#E6EDF3;font:16px/1.5 system-ui;display:grid;place-items:center;min-height:95vh;text-align:center}main{max-width:380px;background:#121821;padding:32px;border-radius:12px;border:1px solid #263548}button{font:inherit;font-weight:600;border:none;border-radius:10px;padding:12px 24px;background:#22C55E;color:#052E16;cursor:pointer}</style><main><img src="/icons/icon.svg" width="48" alt="ServerBook"><h2>${ru.offline}</h2><p>${ru.networkHelp}</p><button onclick="location.reload()">${ru.retry}</button></main></html>`,
    { headers: { "Content-Type": "text/html;charset=utf-8" } },
  );
}
