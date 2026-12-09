// Start Right Conference 2027 — attendee registration API
// Route: /api/start-right   Storage: Netlify Blobs (store "start-right-2027")
//
// Netlify environment variables:
//   START_RIGHT_ADMIN_KEY   password for /start-right/admin (falls back to FAIR_ADMIN_KEY if not set)

import { getStore } from "@netlify/blobs";

export const config = { path: "/api/start-right" };

const HEARD = ["Sunny 88.7 FM", "Sunny TV", "Facebook", "Instagram", "WhatsApp", "TikTok", "Church", "A friend", "Other"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const store = () => getStore({ name: "start-right-2027", consistency: "strong" });

async function readList(s) {
  const r = await s.getWithMetadata("registrations", { type: "json" });
  return r ? { list: r.data.list || [], etag: r.etag } : { list: [], etag: null };
}
async function readSettings(s) {
  return (await s.get("settings", { type: "json" })) || { open: true };
}

// Read-modify-write with optimistic locking so two registrations at once don't overwrite each other.
async function mutate(s, fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { list, etag } = await readList(s);
    const result = await fn(list);
    if (result.error) return result;
    const opts = etag ? { onlyIfMatch: etag } : { onlyIfNew: true };
    const w = await s.setJSON("registrations", { list }, opts);
    if (w.modified) return result;
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 200));
  }
  return { error: "Registration is busy. Please try again in a moment.", status: 503 };
}

const clean = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const normPhone = (p) => clean(p, 30).replace(/[^\d+]/g, "");
const num = (v, min, max) => Math.max(min, Math.min(max, parseInt(v, 10) || 0));
const newRef = () => "SR-" + Math.random().toString(36).slice(2, 7).toUpperCase();
const active = (r) => r.status !== "cancelled";

function isAdmin(req) {
  const key = process.env.START_RIGHT_ADMIN_KEY || process.env.FAIR_ADMIN_KEY;
  return key && req.headers.get("x-admin-key") === key;
}

function totals(list) {
  const a = list.filter(active);
  return {
    registrations: a.length,
    adults: a.reduce((n, r) => n + r.adults, 0),
    juniors: a.reduce((n, r) => n + r.juniors, 0),
  };
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);

  if (req.method === "GET") {
    const action = url.searchParams.get("action") || "status";
    if (action === "status") {
      const settings = await readSettings(s);
      return json({ open: settings.open !== false, heard: HEARD });
    }
    if (action === "list") {
      if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);
      const [{ list }, settings] = await Promise.all([readList(s), readSettings(s)]);
      return json({ open: settings.open !== false, totals: totals(list), registrations: list });
    }
    return json({ error: "Unknown action" }, 400);
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  // ---- public registration
  if (body.action === "register") {
    const settings = await readSettings(s);
    if (settings.open === false) return json({ error: "Registration is closed. Call or WhatsApp 054 522 3324 for help." }, 403);
    if (clean(body.website)) return json({ ok: true, ref: newRef() }); // honeypot

    const r = {
      name: clean(body.name, 100),
      phone: normPhone(body.phone),
      whatsapp: normPhone(body.whatsapp),
      email: clean(body.email, 120).toLowerCase(),
      church: clean(body.church, 120),
      adults: num(body.adults, 0, 20),
      juniors: num(body.juniors, 0, 10),
      heard: HEARD.includes(body.heard) ? body.heard : "",
    };
    if (!r.name) return json({ error: "Enter your full name." }, 400);
    if (r.phone.replace(/\D/g, "").length < 9) return json({ error: "Enter a valid phone number." }, 400);
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return json({ error: "Check the email address." }, 400);
    if (r.adults + r.juniors < 1) return json({ error: "Register at least one person." }, 400);

    const result = await mutate(s, (list) => {
      const dup = list.find((x) => active(x) && x.phone === r.phone);
      if (dup) return { error: `This phone number is already registered (ref ${dup.ref}). Call 054 522 3324 to change it.`, status: 409 };
      const reg = { ...r, ref: newRef(), status: "registered", createdAt: new Date().toISOString() };
      list.push(reg);
      return { reg };
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    const { ref, adults, juniors, name } = result.reg;
    return json({ ok: true, ref, adults, juniors, name });
  }

  // ---- admin
  if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);

  if (body.action === "setStatus") {
    const allowed = ["registered", "confirmed", "attended", "cancelled"];
    if (!allowed.includes(body.status)) return json({ error: "Bad status" }, 400);
    const result = await mutate(s, (list) => {
      const reg = list.find((x) => x.ref === body.ref);
      if (!reg) return { error: "Registration not found.", status: 404 };
      reg.status = body.status;
      if (body.note !== undefined) reg.note = clean(body.note, 300);
      reg.updatedAt = new Date().toISOString();
      return { reg };
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true });
  }

  if (body.action === "settings") {
    const settings = await readSettings(s);
    if (typeof body.open === "boolean") settings.open = body.open;
    await s.setJSON("settings", settings);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
};
