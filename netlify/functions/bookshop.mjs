// Sunny Bookshop orders API
// Route: /api/bookshop   Storage: Netlify Blobs (store "sunny-bookshop", one entry per order)
// Flow: buyer pays Apt Communications for the books, then sends a delivery request.
// Delivery is charged separately and is never part of the amount paid here.
//
// Netlify environment variables:
//   BOOKSHOP_ADMIN_KEY             password for /for-sale/bookshop/admin/
//   BOOKSHOP_PAYSTACK_PUBLIC_KEY   optional; otherwise the Apt Communications keys already
//   BOOKSHOP_PAYSTACK_SECRET_KEY   set for Time with Ananse (ANANSE_PAYSTACK_...) are used
// Prices come from content/bookshop/books.json through the generated catalog file, never from the browser.

import { getStore } from "@netlify/blobs";
import CATALOG from "../bookshop-catalog.mjs";

export const config = { path: "/api/bookshop" };

// Always take both keys from the same account.
const keys = () => {
  const e = process.env;
  if (e.BOOKSHOP_PAYSTACK_PUBLIC_KEY && e.BOOKSHOP_PAYSTACK_SECRET_KEY) return { pub: e.BOOKSHOP_PAYSTACK_PUBLIC_KEY, sec: e.BOOKSHOP_PAYSTACK_SECRET_KEY };
  if (e.ANANSE_PAYSTACK_PUBLIC_KEY && e.ANANSE_PAYSTACK_SECRET_KEY) return { pub: e.ANANSE_PAYSTACK_PUBLIC_KEY, sec: e.ANANSE_PAYSTACK_SECRET_KEY };
  return null;
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const store = () => getStore({ name: "sunny-bookshop", consistency: "strong" });
const clean = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const REF_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => REF_CHARS[x % REF_CHARS.length]).join("");
const validRef = (r) => /^BK-[2-9A-Z]{6}$/.test(r);
const validPhone = (p) => { const d = p.replace(/\D/g, ""); return /^0\d{9}$/.test(d) || /^233\d{9}$/.test(d) || (p.startsWith("+") && d.length >= 10 && d.length <= 15); };
const last9 = (p) => String(p).replace(/\D/g, "").slice(-9);
const paidOf = (o) => o.payments.reduce((n, p) => n + p.pesewas, 0);

const info = (o) => ({
  ref: o.ref, name: o.name, phone: o.phone, items: o.items, status: o.status, delivery: o.delivery || null,
  amount: o.pesewas / 100, paid: paidOf(o) / 100, duePesewas: Math.max(0, o.pesewas - paidOf(o)),
  email: o.email || last9(o.phone) + "@orders.sunnygh.com", payRef: o.attempts[o.attempts.length - 1],
});

async function mutate(s, ref, fn) {
  for (let i = 0; i < 6; i++) {
    const r = await s.getWithMetadata("order/" + ref, { type: "json" });
    if (!r) return null;
    fn(r.data);
    const w = await s.setJSON("order/" + ref, r.data, { onlyIfMatch: r.etag });
    if (w.modified) return r.data;
    await new Promise((ok) => setTimeout(ok, 60 + Math.random() * 150));
  }
  throw new Error("busy");
}

// Ask Paystack about one payment; returns it only if it succeeded and belongs to this order.
async function checkPayment(o, reference) {
  const r = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), { headers: { Authorization: "Bearer " + keys().sec } });
  if (r.status >= 500 || r.status === 401) throw new Error("paystack " + r.status);
  const d = (await r.json().catch(() => null))?.data;
  if (d?.status !== "success" || d.currency !== "GHS" || d.metadata?.order_ref !== o.ref) return null;
  return { reference, pesewas: d.amount, paidAt: d.paid_at, channel: d.channel };
}

// Checks every payment attempt on the order, so a payment still counts if the buyer's browser closed.
async function settle(s, o) {
  if (o.status !== "pending" || !keys()) return o;
  const found = [];
  for (const a of o.attempts) if (!o.payments.some((p) => p.reference === a)) { const p = await checkPayment(o, a); if (p) found.push(p); }
  if (!found.length) return o;
  return mutate(s, o.ref, (x) => {
    for (const p of found) if (!x.payments.some((y) => y.reference === p.reference)) x.payments.push(p);
    if (x.status === "pending" && paidOf(x) >= x.pesewas) x.status = "paid";
  });
}

const isAdmin = (req) => !!process.env.BOOKSHOP_ADMIN_KEY && req.headers.get("x-admin-key") === process.env.BOOKSHOP_ADMIN_KEY;

async function handle(req) {
  const s = store();
  const action = new URL(req.url).searchParams.get("action");

  if (req.method === "GET") {
    if (action === "status") return json({ open: !!keys(), paystackKey: keys()?.pub || null });
    if (action === "list") {
      if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);
      const { blobs } = await s.list({ prefix: "order/" });
      const orders = [];
      for (let i = 0; i < blobs.length; i += 20) orders.push(...await Promise.all(blobs.slice(i, i + 20).map((b) => s.get(b.key, { type: "json" }))));
      return json({ orders: orders.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((o) => ({ ...info(o), createdAt: o.createdAt })) });
    }
    return json({ error: "Unknown action" }, 400);
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await req.json(); } catch { body = null; }
  if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);

  if (body.action === "order") {
    if (!keys()) return json({ error: "Online payment is not available right now. Please WhatsApp us instead." }, 503);
    if (clean(body.website)) return json({ error: "Invalid request" }, 400); // spam trap
    const name = clean(body.name, 100), phone = clean(body.phone, 30).replace(/[^\d+]/g, ""), email = clean(body.email, 120).toLowerCase();
    if (!name) return json({ error: "Enter your full name." }, 400);
    if (!validPhone(phone)) return json({ error: "Check the phone number: Ghana numbers have 10 digits, e.g. 024 123 4567." }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Check the email address." }, 400);
    const items = [];
    for (const [slug, q] of Object.entries(body.items || {}).slice(0, 100)) {
      const b = Object.hasOwn(CATALOG, slug) ? CATALOG[slug] : null, qty = Math.floor(Number(q));
      if (!b || !(qty >= 1 && qty <= 99)) return json({ error: "A book in your order is no longer available. Go back to the bookshop and check your order." }, 409);
      items.push({ slug, title: b.title, qty, pesewas: b.pesewas });
    }
    if (!items.length) return json({ error: "Your order is empty." }, 400);
    const pesewas = items.reduce((n, i) => n + i.pesewas * i.qty, 0);
    if (Number(body.expectedPesewas) !== pesewas) return json({ error: "A price has changed. Refresh this page to see the new total." }, 409);
    for (let i = 0; i < 5; i++) {
      const ref = "BK-" + rand(6);
      const o = { ref, name, phone, email, items, pesewas, status: "pending", payments: [], attempts: [`${ref}-${rand(8)}`], createdAt: new Date().toISOString() };
      const w = await s.setJSON("order/" + ref, o, { onlyIfNew: true });
      if (w.modified) return json(info(o));
    }
    throw new Error("busy");
  }

  // Everything below works on one order.
  const ref = clean(body.ref, 12).toUpperCase();
  let o = validRef(ref) ? await s.get("order/" + ref, { type: "json" }) : null;

  if (body.action === "setStatus") {
    if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);
    if (!["pending", "paid", "sent", "delivered", "cancelled"].includes(body.status)) return json({ error: "Bad status" }, 400);
    if (!o) return json({ error: "Order not found." }, 404);
    await mutate(s, ref, (x) => { x.status = body.status; x.updatedAt = new Date().toISOString(); });
    return json({ ok: true });
  }

  // Buyers must give the phone number used on the order.
  if (!o || last9(o.phone) !== last9(body.phone)) return json({ error: "No order matches that reference and phone number." }, 404);

  if (body.action === "check") return json(info(await settle(s, o)));

  if (body.action === "retry") {
    o = await settle(s, o);
    if (o.status !== "pending") return json(info(o));
    if (!keys()) return json({ error: "Online payment is not available right now." }, 503);
    if (o.attempts.length >= 15) return json({ error: "Too many payment attempts. Please WhatsApp us with your reference." }, 429);
    return json(info(await mutate(s, ref, (x) => { x.attempts.push(`${ref}-${rand(8)}`); })));
  }

  if (body.action === "delivery") {
    if (!["paid", "sent"].includes(o.status)) return json({ error: "Delivery can be requested once the books are paid for." }, 409);
    const area = clean(body.area, 120), address = clean(body.address, 400);
    if (!area || !address) return json({ error: "Enter your area and address." }, 400);
    return json(info(await mutate(s, ref, (x) => { x.delivery = { area, address, requestedAt: new Date().toISOString() }; })));
  }
  return json({ error: "Unknown action" }, 400);
}

export default async (req) => {
  try { return await handle(req); }
  catch (e) { console.error(e); return json({ error: "Something went wrong. Please try again in a moment." }, 503); }
};
