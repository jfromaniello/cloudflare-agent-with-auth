import { Hono } from "hono";
import { agentsMiddleware } from "hono-agents";
import {
  auth,
  requiresAuth,
  type OIDCVariables,
  type UserInfo,
} from "hono-openid-connect";
import { logger } from "hono/logger";
import { createNewChat, getChat, listChats } from "./chats";

export { Chat } from "./agent";

export type HonoEnv = {
  Bindings: Env;
  Variables: OIDCVariables<{
    user: UserInfo | null;
  }>;
};

// @ts-ignore
process.version = "cloudflare-worker";

const app = new Hono<HonoEnv>();

app.use(logger());

app.use(
  auth({
    authRequired: false,
    idpLogout: true,
    forwardAuthorizationParams: [
      "scope",
      "access_type",
      "prompt",
      "connection",
      "connection_scope",
    ],
  })
);

app.get("/user", async (c): Promise<Response> => {
  const session = c.get("session");
  if (!c.get("oidc")?.isAuthenticated) {
    session?.set("user", null);
    return c.json({ error: "User not authenticated" }, 401);
  }
  let userInfo = session?.get("user");
  if (!userInfo) {
    userInfo = await c.var.oidc?.fetchUserInfo();
    if (!userInfo) {
      return c.json({ error: "User not authenticated" }, 401);
    }
    session?.set("user", userInfo);
  }
  return c.json(userInfo);
});

app.get("/check-open-ai-key", async (c) => {
  return c.json({
    success: process.env.OPENAI_API_KEY !== undefined,
  });
});

app.get("/close", async (c) => {
  return c.html(`
    <html>
      <head>
        <title>Close</title>
        <script>
          window.close();
        </script>
      </head>
      <body>
        <h1>You can now close this window.</h1>
      </body>
    </html>
  `);
});

app.post("/api/chats", requiresAuth(), async (c) => {
  const id = await createNewChat({
    userID: c.var.oidc?.claims?.sub as string,
    env: c.env,
  });
  return c.json({ id });
});

app.get("/api/chats", requiresAuth(), async (c) => {
  const chats = await listChats({
    userID: c.var.oidc?.claims?.sub as string,
    env: c.env,
  });
  return c.json(chats);
});
app.get("/api/chats/:chatID", requiresAuth(), async (c) => {
  const chat = await getChat({
    userID: c.var.oidc?.claims?.sub as string,
    env: c.env,
    chatID: c.req.param("chatID"),
  });
  if (!chat) {
    return c.json({ error: "Chat not found" }, 404);
  }
  return c.json(chat);
});

app.get("/c/new", requiresAuth(), async (c) => {
  const id = await createNewChat({
    userID: c.var.oidc?.claims?.sub as string,
    env: c.env,
  });
  return c.redirect(`/c/${id}`);
});

app.get("/c/:chadID", requiresAuth(), async (c) => {
  const res = await c.env.ASSETS.fetch(new URL("/", c.req.url));
  return new Response(res.body, res);
});

app.use("/agents/*", requiresAuth("error"), async (c, next) => {
  const tokenSet = c.var.oidc?.tokens;
  const addToken = (req: Request) => {
    const accessToken = tokenSet?.access_token as string;
    req.headers.set("Authorization", `Bearer ${accessToken}`);
    if (tokenSet?.refresh_token) {
      req.headers.set("x-refresh-token", tokenSet?.refresh_token as string);
    }
    return req;
  };
  return agentsMiddleware({
    options: {
      prefix: `agents`,
      async onBeforeRequest(req) {
        return addToken(req);
      },
      async onBeforeConnect(req, lobby) {
        return addToken(req);
      },
    },
    // @ts-ignore
  })(c, next);
});

app.use("*", async (c, next) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  return new Response(res.body, res);
});

export default app;
