import { createModeratorLoginRoute } from "../../moderator-login-route.mjs";
import { createModeratorSessionStatusHandler } from "../../moderator-session-status-route.mjs";

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/login" || path === "/logout") {
      const handle = createModeratorLoginRoute({
        db: env.DB,
        encryptionKey: env.MFA_ENCRYPTION_KEY,
        allowedOrigin: "https://pinkqueenplus-ads-preview.pages.dev",
        allowAttempt: async () => true
      });
      return handle(request);
    }
    if (path === "/status") {
      return createModeratorSessionStatusHandler({ db: env.DB })(request);
    }
    return new Response("Not found", { status: 404 });
  }
};
