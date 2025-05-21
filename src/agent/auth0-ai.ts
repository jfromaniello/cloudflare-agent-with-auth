import { Auth0AI } from "@auth0/ai-vercel";
import { getCurrentAgent } from "agents";
import { type Chat } from "./chat";

const auth0AI = new Auth0AI({
  auth0: {
    domain: new URL(process.env.OIDC_ISSUER_URL).host,
    clientId: process.env.OIDC_CLIENT_ID,
    clientSecret: process.env.OIDC_CLIENT_SECRET,
  },
});

export const withGoogleCalendar = auth0AI.withTokenForConnection({
  refreshToken: async () => {
    const { agent } = getCurrentAgent<Chat>();
    const credentials = agent?.getCredentials();
    return credentials?.refresh_token;
  },
  connection: "google-oauth2",
  scopes: ["https://www.googleapis.com/auth/calendar.freebusy"],
});
