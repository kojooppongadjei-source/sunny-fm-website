// Time with Ananse — Live on Stage (Parables Studio), 19 Dec 2026 — ticket sales API
// Route: /api/ananse   Storage: Netlify Blobs (store "time-with-ananse-2026")
//
// Netlify environment variables:
//   ANANSE_ADMIN_KEY             password for /time-with-ananse/admin (give this one to Parables)
//   ANANSE_PAYSTACK_PUBLIC_KEY   Paystack public key (pk_live_...) of Apt Communications' Paystack account (collects for Parables)
//   ANANSE_PAYSTACK_SECRET_KEY   Paystack secret key (sk_live_...) of the same account
// Online sales open only when both Paystack keys are set.

import { getStore } from "@netlify/blobs";

export const config = { path: "/api/ananse" };

const PRICES = { adult: 150, child: 100, group: 120, groupMin: 5 }; // GH₵, from the flyer
const SALES_CLOSE = Date.parse("2026-12-19T16:00:00Z");              // show starts 4:00pm

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const store = () => getStore({ name: "time-with-ananse-2026", consistency: "strong" });

async function readList(s) {
  const r = await s.getWithMetadata("orders", { type: "json" });
  return r ? { list: r.data.list || [], etag: r.etag } : { list: [], etag: null };
}
async function readSettings(s) {
  return (await s.get("settings", { type: "json" })) || { open: true };
}
async function mutate(s, fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { list, etag } = await readList(s);
    const result = await fn(list);
    if (result.error) return result;
    const w = await s.setJSON("orders", { list }, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (w.modified) return result;
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 200));
  }
  return { error: "Ticket sales are busy. Please try again in a moment.", status: 503 };
}

const clean = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const normPhone = (p) => clean(p, 30).replace(/[^\d+]/g, "");
const num = (v, min, max) => Math.max(min, Math.min(max, parseInt(v, 10) || 0));
// References use no look-alike characters (no 0/O, 1/I/L) so they are easy to read out and type.
const REF_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newRef = () => "TWA-" + Array.from({ length: 5 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join("");
// Older references may contain 0/O or 1/I/L: treat look-alikes as the same when searching.
const refKey = (r) => String(r).toUpperCase().replace(/\s+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
// Ghana numbers: 10 digits starting 0 (024...), or 233 + 9 digits. Other countries: + and 10-15 digits.
const validPhone = (p) => { const d = String(p).replace(/\D/g, ""); return /^0\d{9}$/.test(d) || /^233\d{9}$/.test(d) || (String(p).trim().startsWith("+") && d.length >= 10 && d.length <= 15); };
const last9 = (p) => String(p).replace(/\D/g, "").slice(-9);

// Groups of 5+: GH₵120 per head, but never more than a ticket's normal price (children stay at GH₵100).
function priceFor(adults, children) {
  const group = adults + children >= PRICES.groupMin;
  const a = group ? Math.min(PRICES.adult, PRICES.group) : PRICES.adult;
  const c = group ? Math.min(PRICES.child, PRICES.group) : PRICES.child;
  return { group, adultEach: a, childEach: c, total: adults * a + children * c };
}

const payReady = () => !!process.env.ANANSE_PAYSTACK_PUBLIC_KEY && !!process.env.ANANSE_PAYSTACK_SECRET_KEY;
const salesOpen = (settings) => settings.open !== false && Date.now() < SALES_CLOSE && payReady();
const paidOf = (o) => (o.payments || []).reduce((n, p) => n + p.amount, 0);
const info = (o) => ({ ref: o.ref, name: o.name, adults: o.adults, children: o.children, amount: o.amount,
  paid: paidOf(o), due: Math.max(0, o.amount - paidOf(o)), status: o.status,
  email: o.email || last9(o.phone) + "@tickets.sunnygh.com" });

async function paystackVerify(reference) {
  const r = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
    headers: { Authorization: "Bearer " + process.env.ANANSE_PAYSTACK_SECRET_KEY },
  });
  return r.json();
}

function isAdmin(req) {
  const key = process.env.ANANSE_ADMIN_KEY;
  return key && req.headers.get("x-admin-key") === key;
}

function totals(list) {
  const paid = list.filter((o) => o.status === "paid" || o.status === "checked-in");
  return {
    orders: paid.length,
    adults: paid.reduce((n, o) => n + o.adults, 0),
    children: paid.reduce((n, o) => n + o.children, 0),
    checkedIn: list.filter((o) => o.status === "checked-in").reduce((n, o) => n + o.adults + o.children, 0),
    collected: list.reduce((n, o) => n + paidOf(o), 0),
    unpaid: list.filter((o) => o.status === "pending").length,
  };
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);

  if (req.method === "GET") {
    const action = url.searchParams.get("action") || "status";
    if (action === "status") {
      const settings = await readSettings(s);
      return json({ open: salesOpen(settings), prices: PRICES,
        paystackKey: payReady() ? process.env.ANANSE_PAYSTACK_PUBLIC_KEY : null });
    }
    if (action === "list") {
      if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);
      const [{ list }, settings] = await Promise.all([readList(s), readSettings(s)]);
      return json({ open: settings.open !== false, totals: totals(list), orders: list.map((o) => ({ ...o, paid: paidOf(o) })) });
    }
    return json({ error: "Unknown action" }, 400);
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  // ---- start an order (paid by Paystack straight after)
  if (body.action === "order") {
    const settings = await readSettings(s);
    if (!salesOpen(settings)) return json({ error: "Online ticket sales are closed. Dial *889*1010# or call 024 651 8403." }, 403);
    if (clean(body.website)) return json({ ok: true, ref: newRef() }); // honeypot
    const o = {
      name: clean(body.name, 100), phone: normPhone(body.phone),
      email: clean(body.email, 120).toLowerCase(),
      adults: num(body.adults, 0, 30), children: num(body.children, 0, 30),
    };
    if (!o.name) return json({ error: "Enter your full name." }, 400);
    if (!validPhone(o.phone)) return json({ error: "Check the phone number: Ghana numbers have 10 digits, e.g. 024 123 4567." }, 400);
    if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) return json({ error: "Check the email address." }, 400);
    if (o.adults + o.children < 1) return json({ error: "Choose at least one ticket." }, 400);
    const p = priceFor(o.adults, o.children);
    const result = await mutate(s, (list) => {
      const order = { ...o, ref: newRef(), amount: p.total, group: p.group, status: "pending", payments: [], createdAt: new Date().toISOString() };
      list.push(order);
      return { order };
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true, ...info(result.order) });
  }

  // ---- find an order (to finish paying, or to show the ticket again)
  if (body.action === "lookup") {
    const { list } = await readList(s);
    const ref = clean(body.ref, 12).toUpperCase();
    const o = list.find((x) => refKey(x.ref) === refKey(ref) && last9(x.phone) === last9(normPhone(body.phone)));
    if (!o) return json({ error: "No order matches that reference and phone number." }, 404);
    if (o.status === "cancelled") return json({ error: "This order was cancelled. Call 024 651 8403." }, 400);
    return json({ ok: true, ...info(o) });
  }

  // ---- confirm a Paystack payment
  if (body.action === "verify") {
    if (!payReady()) return json({ error: "Online payment is not set up." }, 400);
    const ref = clean(body.ref, 12), reference = clean(body.reference, 100);
    const v = await paystackVerify(reference);
    const d = v?.data;
    if (!v?.status || d?.status !== "success") return json({ error: "Payment not confirmed by Paystack yet." }, 402);
    if (d.currency !== "GHS" || d.metadata?.order_ref !== ref) return json({ error: "This payment does not match the order." }, 400);
    const result = await mutate(s, (list) => {
      const o = list.find((x) => x.ref === ref);
      if (!o) return { error: "Order not found.", status: 404 };
      o.payments = o.payments || [];
      if (!o.payments.some((p) => p.reference === reference))
        o.payments.push({ reference, amount: d.amount / 100, paidAt: d.paid_at, channel: d.channel });
      if (o.status === "pending" || o.status === "part-paid") o.status = paidOf(o) >= o.amount ? "paid" : "part-paid";
      return { order: o };
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true, ...info(result.order) });
  }

  // ---- admin (Parables and Sunny)
  if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);

  if (body.action === "setStatus") {
    const allowed = ["pending", "part-paid", "paid", "checked-in", "cancelled"];
    if (!allowed.includes(body.status)) return json({ error: "Bad status" }, 400);
    const result = await mutate(s, (list) => {
      const o = list.find((x) => x.ref === body.ref);
      if (!o) return { error: "Order not found.", status: 404 };
      o.status = body.status;
      o.updatedAt = new Date().toISOString();
      return { order: o };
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
