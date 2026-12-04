import { getStore } from "@netlify/blobs";

export const STATUSES = ["Available", "Provisional", "Assigned", "In progress", "Submitted"];

// Starting data (used only until the first change is saved)
const SEED = [
  ["Pinkmas Princess", 3, "2026-12-07", "XxAngeliteX", "Assigned"],
  ["Scrooge Status", 3, "2026-12-07", "Adhira", "Provisional"],
  ["Candy Wonderland", 3, "2026-12-07", "BellaQuinn", "Assigned"],
  ["Krampus Couture", 3, "2026-12-07", "BellaQuinn", "Provisional"],
  ["Holiday Bound", 4, "2026-12-14", "Adhira", "Assigned"],
  ["Caroling", 4, "2026-12-14", "", "Available"],
  ["Tropical Holiday", 4, "2026-12-14", "Kris", "Assigned"],
  ["Under the Mistletoe", 4, "2026-12-14", "Adhira", "Submitted"],
  ["Reflection", 5, "2026-12-21", "", "Available"],
  ["Manifest", 5, "2026-12-21", "BellaQuinn", "Assigned"],
  ["Cosmic Countdown", 5, "2026-12-21", "Claire", "Assigned"],
  ["Time Machine", 5, "2026-12-21", "", "Available"],
].map(([name, week, deadline, designer, status], i) => ({
  id: "t" + String(i + 1).padStart(2, "0"), name, week, deadline, designer, status,
}));

export const DEFAULT_BOARDS = [
  { id: "dtod", name: "DTOD" },
  { id: "shopping", name: "Shopping Guide" },
];

export const seed = () => structuredClone(SEED);

function normalize(d) {
  d.boards = Array.isArray(d.boards) && d.boards.length ? d.boards : structuredClone(DEFAULT_BOARDS);
  d.themes = (d.themes || []).map((t) => ({ ...t, board: t.board || "dtod" }));
  return d;
}

async function load() {
  const store = getStore("dtod");
  const r = await store.getWithMetadata("state", { type: "json" });
  if (!r) return { data: normalize({ themes: seed() }), etag: null };
  return { data: normalize(r.data), etag: r.etag };
}

export async function read() {
  return (await load()).data;
}

// Read-modify-write with a conditional save, so two people saving at once don't overwrite each other.
export async function mutate(fn) {
  const store = getStore("dtod");
  for (let i = 0; i < 5; i++) {
    const { data, etag } = await load();
    const next = fn(structuredClone(data));
    const res = etag
      ? await store.setJSON("state", next, { onlyIfMatch: etag })
      : await store.setJSON("state", next, { onlyIfNew: true });
    if (res.modified) return next;
  }
  throw new Error("Too many simultaneous edits, try again");
}
