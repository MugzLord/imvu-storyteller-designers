import { getUser, json } from "../lib/auth.js";
import { read, mutate, STATUSES } from "../lib/store.js";

const clean = (s, n = 60) => String(s ?? "").trim().slice(0, n);

export default async (req) => {
  const user = getUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  const me = { id: user.id, name: user.name, admin: !!user.admin };

  if (req.method === "GET") {
    const data = await read();
    return json({ user: me, themes: data.themes, boards: data.boards });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!(req.headers.get("content-type") || "").includes("application/json")) return json({ error: "bad request" }, 400);

  let b;
  try { b = await req.json(); } catch { return json({ error: "bad json" }, 400); }

  try {
    const data = await mutate((d) => {
      if (b.action === "assign") {
        const t = d.themes.find((x) => x.id === b.id);
        if (!t) return d;
        let designer = clean(b.designer);
        let status = STATUSES.includes(b.status) ? b.status : "Available";
        if (!designer) status = "Available";
        else if (status === "Available") status = "Assigned";
        if (status === "Available") designer = "";
        t.designer = designer; t.status = status;
        return d;
      }
      if (!user.admin) throw Object.assign(new Error("admin only"), { code: 403 });
      if (b.action === "add") {
        const week = parseInt(b.week, 10), name = clean(b.name), deadline = clean(b.deadline, 10);
        const board = d.boards.some((x) => x.id === b.board) ? b.board : null;
        if (!board || !(week >= 1 && week <= 60) || !name || !/^\d{4}-\d{2}-\d{2}$/.test(deadline))
          throw Object.assign(new Error("invalid theme"), { code: 400 });
        d.themes.push({ id: "c" + Date.now().toString(36), name, week, deadline, board, designer: "", status: "Available" });
        return d;
      }
      if (b.action === "addBoard") {
        const name = clean(b.name, 30);
        if (!name) throw Object.assign(new Error("invalid board"), { code: 400 });
        let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "b" + Date.now().toString(36);
        if (d.boards.some((x) => x.id === id)) id += "-" + Date.now().toString(36).slice(-3);
        d.boards.push({ id, name });
        return d;
      }
      if (b.action === "remove") {
        d.themes = d.themes.filter((x) => x.id !== b.id);
        return d;
      }
      if (b.action === "clear") {
        d.themes.forEach((t) => { if (t.board === b.board) { t.designer = ""; t.status = "Available"; } });
        return d;
      }
      throw Object.assign(new Error("unknown action"), { code: 400 });
    });
    return json({ user: me, themes: data.themes, boards: data.boards });
  } catch (e) {
    return json({ error: e.message }, e.code || 500);
  }
};

export const config = { path: "/api/data" };
