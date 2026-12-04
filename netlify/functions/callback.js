import { cookie, readCookies, sign, list, SESSION_HOURS } from "../lib/auth.js";

const page = (msg) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Access</title>
<body style="font:16px system-ui;background:#111319;color:#eceef5;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px;text-align:center">
<div><h1>Access not granted</h1><p>${msg}</p><p><a style="color:#a9c5ff" href="/">Back</a></p></div>`,
    { status: 403, headers: { "content-type": "text/html; charset=utf-8" } }
  );

export default async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = readCookies(req).dtod_state;
  if (!code || !state || !saved || state !== saved) return page("The login expired. Please try again.");

  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID,
      client_secret: process.env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: url.origin + "/api/callback",
    }),
  });
  if (!tokenRes.ok) return page("Discord login failed. Please try again.");
  const { access_token } = await tokenRes.json();

  const memberRes = await fetch(
    `https://discord.com/api/users/@me/guilds/${process.env.DISCORD_GUILD_ID}/member`,
    { headers: { authorization: "Bearer " + access_token } }
  );
  if (!memberRes.ok) return page("You are not a member of the required Discord server.");
  const member = await memberRes.json();

  const id = member.user.id;
  const admins = list(process.env.ADMIN_DISCORD_IDS);
  const roles = list(process.env.DISCORD_ROLE_IDS);
  const isAdmin = admins.includes(id);
  const hasRole = roles.length === 0 || (member.roles || []).some((r) => roles.includes(r));
  if (!isAdmin && !hasRole) return page("Your Discord account doesn’t have the required role.");

  const name = member.nick || member.user.global_name || member.user.username;
  const token = sign({ id, name, admin: isAdmin, exp: Date.now() + SESSION_HOURS * 3600e3 });

  const headers = new Headers({ location: "/" });
  headers.append("set-cookie", cookie("dtod_session", token, SESSION_HOURS * 3600));
  headers.append("set-cookie", cookie("dtod_state", "", 0));
  return new Response(null, { status: 302, headers });
};

export const config = { path: "/api/callback" };
