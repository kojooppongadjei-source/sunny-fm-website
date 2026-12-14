// Listener pages: prayer requests (/pray), shout-outs (/shoutout) and the daily code word contest (/win),
// plus the presenter dashboard (/studio).
// Route: /api/listener   Storage: Netlify Blobs (store "listener")
//   q-prayer, q-shoutout      queues (handled items are kept 30 days, then pruned)
//   contest-YYYY-MM-DD        that day's contest entries (Ghana time = UTC)
//
// Netlify environment variable:
//   STUDIO_ADMIN_KEY   password for /studio (falls back to FAIR_ADMIN_KEY if not set)

import { getStore } from "@netlify/blobs";

export const config = { path: "/api/listener" };

const KINDS = ["prayer", "shoutout", "contest"];
const KEEP_DAYS = 30;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const store = () => getStore({ name: "listener", consistency: "strong" });
const today = () => new Date().toISOString().slice(0, 10);
const keyFor = (kind, day = today()) => (kind === "contest" ? "contest-" + day : "q-" + kind);

async function read(s, key) {
  const r = await s.getWithMetadata(key, { type: "json" });
  return r ? { list: r.data.list || [], etag: r.etag } : { list: [], etag: null };
}
// Read-modify-write with optimistic locking so two submissions at once don't overwrite each other.
async function mutate(s, key, fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { list, etag } = await read(s, key);
    const result = await fn(list);
    if (result.error) return result;
    const w = await s.setJSON(key, { list: result.list || list }, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (w.modified) return result;
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 200));
  }
  return { error: "We're busy right now. Please try again in a moment.", status: 503 };
}

const clean = (v, max = 80) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
function ghPhone(v) {
  let d = String(v || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+233")) d = "0" + d.slice(4);
  else if (d.startsWith("233") && d.length === 12) d = "0" + d.slice(3);
  return /^0\d{9}$/.test(d) ? d : null;
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isoDay = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

function isAdmin(req) {
  const key = process.env.STUDIO_ADMIN_KEY || process.env.FAIR_ADMIN_KEY;
  return key && req.headers.get("x-admin-key") === key;
}

// Validate and shape a public submission. Mirrors the checks the forms already make in the browser.
function build(kind, b) {
  const d = b.details || {};
  const row = { name: clean(b.name), location: clean(b.location) || null, phone: null, message: null, details: {} };
  if (b.phone) { row.phone = ghPhone(b.phone); if (!row.phone) return { error: "Enter a Ghana phone number like 024 123 4567." }; }
  if (kind === "prayer") {
    row.message = String(b.message || "").trim().slice(0, 600);
    if (row.message.length < 3) return { error: "Write your prayer request before sending." };
    if (!row.name) row.name = "Anonymous";
    row.details = { topic: clean(d.topic, 40) || "Prayer", anonymous: !!d.anonymous };
  } else if (kind === "shoutout") {
    row.message = String(b.message || "").trim().slice(0, 300);
    if (row.message.length < 3) return { error: "Write your message before sending." };
    if (!row.name) return { error: "Enter your name." };
    const forDate = /^\d{4}-\d{2}-\d{2}$/.test(d.for_date) ? d.for_date : today();
    if (forDate < isoDay(-1) || forDate > isoDay(61)) return { error: "Pick a date within the next two months." };
    row.details = { occasion: clean(d.occasion, 30) || "Just because", recipient: clean(d.recipient), for_date: forDate, show: clean(d.show, 20) || "Any time" };
    if (!row.details.recipient) return { error: "Tell us who the shout-out is for." };
  } else {
    if (row.name.length < 2) return { error: "Enter your full name." };
    if (!row.phone) return { error: "Enter a Ghana phone number like 024 123 4567 so we can call you if you win." };
    if (!row.location) return { error: "Tell us where you're listening from." };
    const code = String(d.code || "").toUpperCase().replace(/\s+/g, " ").trim().slice(0, 30);
    if (!code) return { error: "Enter the code word you heard on Sunny 88.7 FM." };
    row.details = { code };
  }
  return { row };
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (!isAdmin(req)) return json({ error: "Wrong password." }, 401);
    const action = url.searchParams.get("action");
    if (action === "check") return json({ ok: true });
    if (action === "queue") {
      const kind = url.searchParams.get("kind");
      if (kind !== "prayer" && kind !== "shoutout") return json({ error: "Bad kind" }, 400);
      const { list } = await read(s, keyFor(kind));
      let rows = list.filter((r) => r.status === "new");
      if (kind === "shoutout") rows = rows.filter((r) => (r.details.for_date || "") <= today());
      return json({ rows });
    }
    if (action === "contest") {
      const { list } = await read(s, keyFor("contest"));
      return json({ total: list.length, rows: list });
    }
    return json({ error: "Unknown action" }, 400);
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  // ---- public submission
  if (body.action === "submit") {
    const kind = body.kind;
    if (!KINDS.includes(kind)) return json({ error: "Bad kind" }, 400);
    if (clean(body.website)) return json({ ok: true }); // honeypot
    const built = build(kind, body);
    if (built.error) return json({ error: built.error }, 400);
    const row = { id: newId(), kind, created_at: new Date().toISOString(), status: "new", read_at: null, ...built.row };
    const cutoff = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
    const result = await mutate(s, keyFor(kind), (list) => {
      if (kind === "contest" && list.some((r) => r.phone === row.phone))
        return { error: "This phone number has already entered today. Come back tomorrow for a new code word.", status: 409, code: "23505" };
      if (list.length > 3000) return { error: "We're receiving a lot right now. Please try again later.", status: 429 };
      const kept = kind === "contest" ? list : list.filter((r) => r.status === "new" || (r.read_at || r.created_at) > cutoff);
      kept.push(row);
      return { list: kept };
    });
    if (result.error) return json({ error: result.error, code: result.code }, result.status || 400);
    return json({ ok: true });
  }

  // ---- studio
  if (!isAdmin(req)) return json({ error: "Wrong password." }, 401);

  if (body.action === "mark") {
    const kind = body.kind;
    if (!KINDS.includes(kind)) return json({ error: "Bad kind" }, 400);
    if (!["read", "skipped", "winner", "new"].includes(body.status)) return json({ error: "Bad status" }, 400);
    const result = await mutate(s, keyFor(kind), (list) => {
      const r = list.find((x) => x.id === body.id);
      if (!r) return { error: "Not found. It may already have been handled.", status: 404 };
      r.status = body.status; r.read_at = new Date().toISOString();
      return {};
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
};
