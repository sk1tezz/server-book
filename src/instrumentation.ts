export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  const { cleanup } = await import("./server/servers");
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await cleanup();
    } catch {
      console.error(JSON.stringify({ error: "trash_cleanup" }));
    } finally {
      running = false;
    }
  }
  void tick();
  setInterval(tick, 3600000).unref();
}
