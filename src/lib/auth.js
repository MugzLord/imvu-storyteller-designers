import { runtime } from "./env.js";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_HOURS = 24 * 30; // 30 days; Discord membership is still rechecked every 5 minutes.

function secret() {
  const s = runtime().secret;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is missing or too short");
  return s;
}

const hmac = (body) => createHmac("sha256", secret()).update(body).digest("base64url");

export function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return body + "." + hmac(body);
}

export function verify(token) {
  if (!token) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const a = Buffer.from(sig), b = Buffer.from(hmac(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

export function readCookies(req) {
  const out = {};
  (req.headers.get("cookie") || "").split(";").forEach((c) => {
    const i = c.indexOf("=");
    if (i > 0) out[c.slice(0, i).trim()] = c.slice(i + 1).trim();
  });
  return out;
}

export const getUser = (req) => verify(readCookies(req).dtod_session);

export const derive = (purpose) => createHmac('sha256', secret()).update(purpose).digest();

export function encryptGrant(grant) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derive('hub/oauth-grants'), nonce);
  const data = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(grant), 'utf8')), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64url');
}

export function decryptGrant(value) {
  const data = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', derive('hub/oauth-grants'), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]));
}

export const cookie = (name, value, maxAge) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
