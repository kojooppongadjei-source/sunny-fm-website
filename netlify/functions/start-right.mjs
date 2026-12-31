// Start Right Conference 2027 — attendee registration API
// Route: /api/start-right   Storage: Netlify Blobs (store "start-right-2027")
//
// Netlify environment variables:
//   START_RIGHT_ADMIN_KEY            password for /start-right/admin (falls back to FAIR_ADMIN_KEY if not set)
//
// TICKETS: prices in GH₵. Payment is by RPay (*887*11#), outside the website. The team checks each
// payment in RPay, then sets the registration to "paid" in /start-right/admin.

import { getStore } from "@netlify/blobs";

export const config = { path: "/api/start-right" };

const TICKETS = {
  adult: 850,   // per person
  junior: 400,  // per child, Junior Edition
};

const RPAY = { dial: "*887*11#", terminal: "29040" };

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
// Ghana numbers: 10 digits starting 0 (024...), or 233 + 9 digits. Other countries: + and 10-15 digits.
const validPhone = (p) => { const d = String(p).replace(/\D/g, ""); return /^0\d{9}$/.test(d) || /^233\d{9}$/.test(d) || (String(p).trim().startsWith("+") && d.length >= 10 && d.length <= 15); };
const num = (v, min, max) => Math.max(min, Math.min(max, parseInt(v, 10) || 0));
// References use no look-alike characters (no 0/O, 1/I/L) so they are easy to read out and type.
const REF_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newRef = () => "SR-" + Array.from({ length: 5 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join("");
// Older references may contain 0/O or 1/I/L: treat look-alikes as the same when searching.
const refKey = (r) => String(r).toUpperCase().replace(/\s+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
const active = (r) => r.status !== "cancelled";

// ---- payments
const priceOf = (r) =>
  TICKETS.adult == null ? null : r.adults * TICKETS.adult + r.juniors * (TICKETS.junior || 0);
const paidOf = (r) => (r.payments || []).reduce((n, p) => n + p.amount, 0);
const amountOf = (r) => (r.amount != null ? r.amount : priceOf(r));

function payInfo(r) {
  const amount = amountOf(r), paid = paidOf(r);
  return { ref: r.ref, name: r.name, adults: r.adults, juniors: r.juniors, status: r.status,
    amount, paid, due: amount == null ? null : Math.max(0, amount - paid) };
}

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
    collected: a.reduce((n, r) => n + paidOf(r), 0),
  };
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);

  if (req.method === "GET") {
    const action = url.searchParams.get("action") || "status";
    if (action === "status") {
      const settings = await readSettings(s);
      return json({
        open: settings.open !== false, heard: HEARD,
        tickets: TICKETS.adult == null ? null : TICKETS,
        rpay: RPAY,
      });
    }
    if (action === "list") {
      if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);
      const [{ list }, settings] = await Promise.all([readList(s), readSettings(s)]);
      return json({ open: settings.open !== false, tickets: TICKETS, totals: totals(list),
        registrations: list.map((r) => ({ ...r, amount: amountOf(r), paid: paidOf(r) })) });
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
    if (!validPhone(r.phone)) return json({ error: "Check the phone number: Ghana numbers have 10 digits, e.g. 024 123 4567." }, 400);
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return json({ error: "Check the email address." }, 400);
    if (r.adults + r.juniors < 1) return json({ error: "Register at least one person." }, 400);

    const result = await mutate(s, (list) => {
      const dup = list.find((x) => active(x) && x.phone === r.phone);
      if (dup) return { error: `This phone number is already registered (ref ${dup.ref}). Call 054 522 3324 to change it.`, status: 409 };
      const reg = { ...r, ref: newRef(), status: "registered", amount: priceOf(r), payments: [], createdAt: new Date().toISOString() };
      list.push(reg);
      return { reg };
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true, ...payInfo(result.reg) });
  }

  // ---- find a registration to pay later (ref + phone)
  if (body.action === "lookup") {
    const { list } = await readList(s);
    const phone = normPhone(body.phone), ref = clean(body.ref, 12).toUpperCase();
    const r = list.find((x) => refKey(x.ref) === refKey(ref) && x.phone.replace(/\D/g, "").slice(-9) === phone.replace(/\D/g, "").slice(-9));
    if (!r) return json({ error: "No registration matches that reference and phone number." }, 404);
    if (r.status === "cancelled") return json({ error: "This registration was cancelled. Call 054 522 3324." }, 400);
    return json({ ok: true, ...payInfo(r) });
  }

  // ---- admin
  if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);

  if (body.action === "setStatus") {
    const allowed = ["registered", "confirmed", "part-paid", "paid", "attended", "cancelled"];
    if (!allowed.includes(body.status)) return json({ error: "Bad status" }, 400);
    const result = await mutate(s, (list) => {
      const reg = list.find((x) => x.ref === body.ref);
      if (!reg) return { error: "Registration not found.", status: 404 };
      reg.status = body.status;
      // Marking "paid" records the outstanding balance as received by RPay; going back undoes it.
      if (reg.amount == null) reg.amount = priceOf(reg);
      reg.payments = reg.payments || [];
      if (body.status === "registered" || body.status === "part-paid") reg.payments = reg.payments.filter((p) => p.channel !== "rpay");
      if (body.status === "paid" && paidOf(reg) < reg.amount)
        reg.payments.push({ reference: "RPAY-" + reg.ref, amount: reg.amount - paidOf(reg), paidAt: new Date().toISOString(), channel: "rpay" });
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
