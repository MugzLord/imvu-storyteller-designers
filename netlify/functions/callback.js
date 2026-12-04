import { cookie, readCookies, sign, SESSION_HOURS } from "../lib/auth.js";
import { createSession, exchangeCode, siteScope } from '../lib/discord.js';
import { HttpError } from '../lib/policy.js';

const page = (msg) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Access</title>
<body style="font:16px system-ui;background:#111319;color:#eceef5;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px;text-align:center">
<div><h1>Access not granted</h1><p>${msg}</p><p><a style="color:#a9c5ff" href="/">Back</a></p></div>`,
    { status: 403, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } }
  );

export default async (req, context) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = readCookies(req).dtod_state;
  if (!code || !state || !saved || state !== saved) return page("The login expired. Please try again.");

  let token;
  try {
    token = sign(await createSession(siteScope(req, context), await exchangeCode(code, url.origin)));
  } catch (error) {
    return page(error instanceof HttpError ? error.message : 'Sign-in is temporarily unavailable. Please try again.');
  }

  const headers = new Headers({ location: "/", "cache-control": "no-store", "referrer-policy": "no-referrer" });
  headers.append("set-cookie", cookie("dtod_session", token, SESSION_HOURS * 3600));
  headers.append("set-cookie", cookie("dtod_state", "", 0));
  return new Response(null, { status: 302, headers });
};

export const config = { path: "/api/callback" };
