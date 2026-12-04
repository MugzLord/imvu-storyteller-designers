import { cookie } from "../lib/auth.js";
import { revokeSession, siteScope } from '../lib/discord.js';

export default async (req, context) => {
  if (req.method !== 'POST' || req.headers.get('origin') !== new URL(req.url).origin) return new Response(null, { status: 403 });
  await revokeSession(req, siteScope(req, context));
  return new Response(null, {
    status: 302,
    headers: { location: "/", "set-cookie": cookie("dtod_session", "", 0), "cache-control": "no-store", "clear-site-data": '"cache"' },
  });
};

export const config = { path: "/api/logout" };
