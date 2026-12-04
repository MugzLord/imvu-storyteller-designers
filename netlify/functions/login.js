import { randomBytes } from "node:crypto";
import { cookie } from "../lib/auth.js";

export default async (req) => {
  const origin = new URL(req.url).origin;
  const state = randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    redirect_uri: origin + "/api/callback",
    response_type: "code",
    scope: "identify guilds.members.read",
    state,
  });
  return new Response(null, {
    status: 302,
    headers: {
      location: "https://discord.com/oauth2/authorize?" + params,
      "set-cookie": cookie("dtod_state", state, 600),
      "cache-control": "no-store",
    },
  });
};

export const config = { path: "/api/login" };
