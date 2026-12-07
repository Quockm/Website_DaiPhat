export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [
      { startDemo1CheckinBackgroundScheduler },
      { startAdminTelegramPoller },
    ] = await Promise.all([
      import("@/lib/testing-checkin-sync"),
      import("@/lib/admin-telegram"),
    ]);
    startDemo1CheckinBackgroundScheduler();
    startAdminTelegramPoller();
  }
}
