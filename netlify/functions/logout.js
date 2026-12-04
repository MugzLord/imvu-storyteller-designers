import { cookie } from "../lib/auth.js";

export default async () =>
  new Response(null, {
    status: 302,
    headers: { location: "/", "set-cookie": cookie("dtod_session", "", 0) },
  });

export const config = { path: "/api/logout" };
