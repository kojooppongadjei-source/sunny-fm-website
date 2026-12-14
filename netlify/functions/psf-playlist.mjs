// PSF Listener's Playlist — listeners pick the songs for Positive Soul Food (weekdays 2:05pm)
// and every pick is an entry into that week's giveaway draw. The segment airs on Fridays.
// Route: /api/psf-playlist   Storage: Netlify Blobs (store "psf-playlist"), one record per week (Saturday to Friday, Ghana time = UTC)
//
// Netlify environment variable:
//   PSF_ADMIN_KEY   password for /psf-playlist/admin/ (falls back to FAIR_ADMIN_KEY if not set)

import { getStore } from "@netlify/blobs";

export const config = { path: "/api/psf-playlist" };

const MAX_PICKS_PER_WEEK = 3; // songs one phone number can pick per week

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const store = () => getStore({ name: "psf-playlist", consistency: "strong" });

// Week runs Saturday 00:00 to Friday 23:59 Ghana time (UTC), so picks build up to Friday's show.
function weekKey(d = new Date()) {
  const day = (d.getUTCDay() + 1) % 7; // 0 = Saturday
  const saturday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return saturday.toISOString().slice(0, 10);
}
const docKey = (week) => "week-" + week;
const emptyWeek = () => ({ entries: [], winners: [], played: [] });

async function readWeek(s, week) {
  const r = await s.getWithMetadata(docKey(week), { type: "json" });
  return r ? { data: { ...emptyWeek(), ...r.data }, etag: r.etag } : { data: emptyWeek(), etag: null };
}

// Read-modify-write with optimistic locking so two requests at once don't overwrite each other.
async function mutate(s, week, fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data, etag } = await readWeek(s, week);
    const result = await fn(data);
    if (result.error) return result;
    const opts = etag ? { onlyIfMatch: etag } : { onlyIfNew: true };
    const w = await s.setJSON(docKey(week), data, opts);
    if (w.modified) return { ...result, data };
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 200));
  }
  return { error: "We're busy right now. Please try again in a moment.", status: 503 };
}

const clean = (v, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
// Ghana numbers to 0XXXXXXXXX; other countries keep + and digits.
function normPhone(p) {
  let d = clean(p, 30).replace(/[^\d+]/g, "");
  if (d.startsWith("+233")) d = "0" + d.slice(4);
  else if (d.startsWith("233") && d.length === 12) d = "0" + d.slice(3);
  return d;
}
const validPhone = (p) => /^0\d{9}$/.test(p) || (p.startsWith("+") && p.replace(/\D/g, "").length >= 10 && p.replace(/\D/g, "").length <= 15);
const songKey = (song, artist) =>
  (song + "|" + artist).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\b(feat|ft)\b.*$/g, "").replace(/[^a-z0-9|]/g, "");
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Public view of a person: first name + last 3 digits of phone, never the full number.
const publicName = (e) => `${(e.name || "Listener").split(" ")[0]} (…${e.phone.slice(-3)})`;

function chart(data) {
  const map = new Map();
  for (const e of data.entries) {
    const k = songKey(e.song, e.artist);
    if (!map.has(k)) map.set(k, { key: k, song: e.song, artist: e.artist, votes: 0, first: e.createdAt });
    map.get(k).votes++;
  }
  return [...map.values()]
    .map((x) => ({ ...x, played: data.played.includes(x.key) }))
    .sort((a, b) => b.votes - a.votes || a.first.localeCompare(b.first));
}

function isAdmin(req) {
  const key = process.env.PSF_ADMIN_KEY || process.env.FAIR_ADMIN_KEY;
  return key && req.headers.get("x-admin-key") === key;
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);
  const week = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("week") || "") ? url.searchParams.get("week") : weekKey();

  if (req.method === "GET") {
    const action = url.searchParams.get("action") || "chart";
    const { data } = await readWeek(s, week);
    if (action === "chart") {
      return json({
        week,
        listeners: new Set(data.entries.map((e) => e.phone)).size,
        picks: data.entries.length,
        songs: chart(data).slice(0, 20).map(({ song, artist, votes, played }) => ({ song, artist, votes, played })),
        winners: data.winners.map((w) => ({ name: publicName(w), at: w.at })),
      });
    }
    if (action === "list") {
      if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);
      return json({ week, thisWeek: weekKey(), songs: chart(data), entries: data.entries.slice().reverse(), winners: data.winners });
    }
    return json({ error: "Unknown action" }, 400);
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  // ---- public: pick a song
  if (body.action === "pick") {
    if (clean(body.website)) return json({ ok: true, votes: 1, rank: 1 }); // honeypot
    const e = {
      song: clean(body.song, 100),
      artist: clean(body.artist, 100),
      why: clean(body.why, 200),
      name: clean(body.name, 80),
      phone: normPhone(body.phone),
      location: clean(body.location, 80),
    };
    if (e.song.length < 1) return json({ error: "Enter the name of the song." }, 400);
    if (e.artist.length < 1) return json({ error: "Enter the artist who sings it." }, 400);
    if (!e.name) return json({ error: "Enter your name so we can call it on air." }, 400);
    if (!validPhone(e.phone)) return json({ error: "Enter a phone number like 024 123 4567 so we can reach you if you win." }, 400);
    const k = songKey(e.song, e.artist);
    const thisWeek = weekKey();
    const result = await mutate(s, thisWeek, (data) => {
      const mine = data.entries.filter((x) => x.phone === e.phone);
      if (mine.some((x) => songKey(x.song, x.artist) === k))
        return { error: "You've already picked this song this week. Pick a different one, or share it so friends can pick it too.", status: 409 };
      if (mine.length >= MAX_PICKS_PER_WEEK)
        return { error: `You've picked ${MAX_PICKS_PER_WEEK} songs this week, the most allowed. A new week starts on Saturday.`, status: 409 };
      data.entries.push({ ...e, id: newId(), createdAt: new Date().toISOString() });
      return {};
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    const c = chart(result.data);
    const idx = c.findIndex((x) => x.key === k);
    return json({ ok: true, votes: c[idx].votes, rank: idx + 1, song: c[idx].song, artist: c[idx].artist });
  }

  // ---- admin
  if (!isAdmin(req)) return json({ error: "Wrong admin key." }, 401);

  if (body.action === "draw") {
    const result = await mutate(s, week, (data) => {
      const won = new Set(data.winners.map((w) => w.phone));
      const pool = [...new Map(data.entries.filter((x) => !won.has(x.phone)).map((x) => [x.phone, x])).values()];
      if (!pool.length) return { error: data.entries.length ? "Everyone who picked a song this week has already won." : "No one has picked a song this week yet.", status: 400 };
      // Each pick is one entry, so listeners who picked more songs have a better chance.
      const tickets = data.entries.filter((x) => !won.has(x.phone));
      const t = tickets[Math.floor(Math.random() * tickets.length)];
      const w = { name: t.name, phone: t.phone, location: t.location, song: t.song, artist: t.artist, at: new Date().toISOString() };
      data.winners.push(w);
      return { winner: w };
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true, winner: result.winner });
  }

  if (body.action === "undoWinner") {
    const result = await mutate(s, week, (data) => {
      const i = data.winners.findIndex((w) => w.phone === body.phone && w.at === body.at);
      if (i < 0) return { error: "Winner not found.", status: 404 };
      data.winners.splice(i, 1);
      return {};
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true });
  }

  if (body.action === "played") {
    const result = await mutate(s, week, (data) => {
      const k = clean(body.key, 300);
      data.played = data.played.filter((x) => x !== k);
      if (body.played) data.played.push(k);
      return {};
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true });
  }

  if (body.action === "remove") {
    const result = await mutate(s, week, (data) => {
      const before = data.entries.length;
      data.entries = data.entries.filter((x) => x.id !== body.id);
      if (data.entries.length === before) return { error: "Entry not found.", status: 404 };
      return {};
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
};
