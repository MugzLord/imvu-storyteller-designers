import { runtime } from "./env.js";
import { createHmac, timingSafeEqual } from "node:crypto";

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

// AES-GCM with WebCrypto (works on every Cloudflare version). Stored as nonce(12) + tag(16) + data, same as before.
const grantKey = () => crypto.subtle.importKey('raw', derive('hub/oauth-grants'), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encryptGrant(grant) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await grantKey(),
    new TextEncoder().encode(JSON.stringify(grant))));
  const data = sealed.subarray(0, sealed.length - 16), tag = sealed.subarray(sealed.length - 16);
  return Buffer.concat([nonce, tag, data]).toString('base64url');
}

export async function decryptGrant(value) {
  const raw = Buffer.from(value, 'base64url');
  const nonce = raw.subarray(0, 12), tag = raw.subarray(12, 28), data = raw.subarray(28);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await grantKey(), Buffer.concat([data, tag]));
  return JSON.parse(new TextDecoder().decode(plain));
}

export const cookie = (name, value, maxAge) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
