import { createD1ModeratorSessionStore } from "../../moderator-session-d1-store.mjs";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/_test/seed") {
      const now = new Date().toISOString();
      await env.DB.prepare("INSERT INTO pp_users(id,status,email_verified_at) VALUES(?,?,?)")
        .bind("local_mod_123456", "active", now).run();
      await env.DB.prepare("INSERT INTO pp_user_mfa(user_id,enabled_at) VALUES(?,?)")
        .bind("local_mod_123456", now).run();
      await env.DB.prepare("INSERT INTO pp_moderator_access(user_id,granted_by) VALUES(?,?)")
        .bind("local_mod_123456", "local_test_admin").run();
      return Response.json({ seeded: true });
    }
    if (request.method === "POST" && url.pathname === "/_test/session") {
      const store = createD1ModeratorSessionStore(env.DB);
      const created = await store.create({
        userId: "local_mod_123456",
        mfaVerifiedAt: new Date().toISOString()
      });
      return Response.json({ cookieToken: created.cookieToken, sessionRecord: created.sessionRecord });
    }
    if (request.method === "POST" && url.pathname === "/_test/resolve") {
      const body = await request.json();
      const store = createD1ModeratorSessionStore(env.DB);
      const session = await store.resolve(body.tokenHash);
      return Response.json({ session });
    }
    if (request.method === "POST" && url.pathname === "/_test/revoke") {
      const body = await request.json();
      const store = createD1ModeratorSessionStore(env.DB);
      const revoked = await store.revoke(body.tokenHash);
      return Response.json({ revoked });
    }
    return new Response("Not found", { status: 404 });
  }
};
