// Listeners' Top 10 of 2026: year-end listener vote, then live "Who's No. 1?" predictions during the countdown show.
// Route: /api/vote   Pages: /vote/ (public), /vote/admin/ (studio)   Storage: Netlify Blobs (store "listeners-top-10-2026")
//
//   state                 dates, write-in fixes, the locked Top 10 and how many songs have been revealed on air
//   ballot/<id>           one voter's ballot (id = hash of phone number, so one ballot per number)
//   tally/<songs>/<id>    the same ballot as a bare key, so counting only needs a key listing
//   write/<slug>          the wording of a song that listeners typed in
//   guess/<id>            one listener's No. 1 prediction (they can change it until the last two songs)
//   gtally/<song>/<id>    the same prediction as a bare key
//
// Netlify environment variable:
//   STUDIO_ADMIN_KEY   password for /vote/admin/, the same one as /studio (falls back to FAIR_ADMIN_KEY)
//
// The stages run themselves: voting is open until voteClose, then the studio locks the Top 10, which opens predictions,
// then the studio reveals songs one at a time from No. 10 to No. 1. The running order is never sent to the public page.

import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

export const config = { path: "/api/vote" };

const MAX_PICKS = 5;
const TOP = 10;

// Defaults. Both times are Ghana time (UTC) and can be changed on /vote/admin/ without a deploy.
const DEFAULTS = {
  voteClose: "2026-12-29T23:59:00Z",
  airAt: "2027-01-01T18:00:00Z",
};

// The shortlist: 2026 releases from this year's Top 10 Gospel Countdown charts, plus new songs rising in December.
const SONGS = [
  ["great-change", "Great Change (Nsesaeɛ Kɛseɛ)", "Piesie Esther"],
  ["okokroko", "Okokroko", "Joe Mettle ft Kweku Teye"],
  ["faithful", "Faithful", "Joe Mettle"],
  ["menye-wo-den-nie", "Menye Wo Den Nie (Live)", "Vessel Chordrick ft Team Eternity Ghana"],
  ["yahweh", "Yahweh", "Joe Mettle ft Oncemore Six"],
  ["woye-ohen", "Woye Ohen", "Christiana Attafuah"],
  ["hallelujah-medley", "Hallelujah Medley", "Wake Up Music (Pastor Elvis Agyemang)"],
  ["obiaa-wayeyi-nwom", "Obiaa × Wayeyi Nwom", "Wake Up Music (Pastor Elvis Agyemang)"],
  ["obiaa-yesu-te-ase-daa", "Obiaa Yesu Te Ase Daa", "Wake Up Music (Pastor Elvis Agyemang)"],
  ["jehovah", "Jehovah", "Joe Mettle ft Hle & Prophet Edem"],
  ["my-sanctuary", "My Sanctuary", "Team Eternity Ghana"],
  ["the-hope-medley", "The Hope Medley", "Vessel Chordrick"],
  ["highly-lifted", "Highly Lifted", "Celestine Donkor"],
  ["ghana-worship-medley", "Ghana Worship Medley", "Siisi Baidoo ft Kweku Teye, Carl Clottey, Perez Musik & Omari Kissi Jnr"],
  ["prayer-praise-africa", "Prayer Praise Africa", "Siisi Baidoo"],
  ["esther-smith-tribute", "Esther Smith Tribute I", "Team Eternity Ghana"],
  ["nyame-banbofo", "Nyame Banbofo (God the Protector)", "Diana Hamilton"],
  ["nyame-aboa-me", "Nyame Aboa Me", "Adom Kiki"],
  ["ateene", "Atɛɛne (Overturned)", "Piesie Esther"],
  ["bue-mani", "Bue M'ani", "Daughters of Glorious Jesus ft Sandra Boakye-Duah"],
  ["yedi-adee", "Yɛdi Adeɛ (Afro)", "Daughters of Glorious Jesus ft E'mPraise Inc."],
  ["this-year", "This Year", "Joe Mettle"],
  ["calvary-sunsum", "Calvary Sunsum", "Kweku Teye & Piesie Esther"],
  ["victory-song", "Victory Song", "The Keeper's Music ft Tansy"],
  ["touch-of-heaven", "Touch Of Heaven", "Kingsley Amiah"],
  ["the-faith-medley", "The Faith Medley", "Brian Kuffour ft Luigi Maclean"],
  ["oguama", "Oguama (The Lamb)", "Perez Musik ft Daughters of Glorious Jesus"],
  ["aseda-nwom", "Aseda Nwom (Worship Medley)", "Emmanuel Awortwe"],
].map(([id, song, artist]) => ({ id, song, artist }));
const SHORT = new Map(SONGS.map((s) => [s.id, s]));

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const store = () => getStore({ name: "listeners-top-10-2026", consistency: "strong" });

const clean = (v, max = 100) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
function normPhone(p) {
  let d = clean(p, 30).replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (d.startsWith("+233")) d = "0" + d.slice(4).replace(/^0/, "");
  else if (d.startsWith("233") && d.length === 12) d = "0" + d.slice(3);
  return d;
}
const validPhone = (p) => /^0\d{9}$/.test(p) || /^\+[1-9]\d{8,14}$/.test(p);
const idFor = (phone) => createHash("sha256").update("sunny-vote-2026|" + phone).digest("hex").slice(0, 24);
const slug = (s) => s.toLowerCase().replace(/ɛ/g, "e").replace(/ɔ/g, "o").normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/\b(feat|ft)\b.*$/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

async function readState(s) {
  const r = await s.getWithMetadata("state", { type: "json" });
  return { state: { ...DEFAULTS, alias: {}, top: null, revealed: 0, ...(r ? r.data : {}) }, etag: r ? r.etag : null };
}
async function changeState(s, fn) {
  for (let i = 0; i < 6; i++) {
    const { state, etag } = await readState(s);
    const out = (await fn(state)) || {};
    if (out.error) return out;
    const w = await s.setJSON("state", state, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (w.modified) return { state };
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 200));
  }
  return { error: "We're busy right now. Please try again in a moment.", status: 503 };
}

function stage(st) {
  if (!st.top) return Date.now() < Date.parse(st.voteClose) ? "vote" : "closed";
  if (st.revealed >= st.top.length) return "done";
  return st.revealed > 0 ? "live" : "predict";
}
// Predictions close when two songs are left, so the last reveal can't give the answer away.
const guessesOpen = (st) => !!st.top && st.top.length - st.revealed > 2;

async function keys(s, prefix) {
  const { blobs } = await s.list({ prefix }); // follows every page
  return blobs.map((b) => b.key);
}

async function count(s, st) {
  const [ballots, writes] = await Promise.all([keys(s, "tally/"), keys(s, "write/")]);
  const texts = new Map();
  await Promise.all(writes.map(async (k) => { const v = await s.get(k, { type: "json" }); if (v) texts.set("w-" + k.slice(6), v); }));
  const votes = new Map(SONGS.map((x) => [x.id, 0]));
  const raw = new Map();
  for (const k of ballots) {
    const mine = new Set();
    for (const id of k.split("/")[1].split(".")) {
      if (id.startsWith("w-")) raw.set(id, (raw.get(id) || 0) + 1);
      const to = id in st.alias ? st.alias[id] : id;
      if (to) mine.add(to);
    }
    for (const id of mine) votes.set(id, (votes.get(id) || 0) + 1);
  }
  const order = new Map(SONGS.map((x, i) => [x.id, i]));
  const songs = [...votes].map(([id, n]) => ({ id, ...(SHORT.get(id) || texts.get(id) || { song: id, artist: "" }), votes: n }))
    .sort((a, b) => b.votes - a.votes || (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
  const writeIns = [...raw].map(([id, n]) => ({ id, ...(texts.get(id) || { song: id, artist: "" }), votes: n, countAs: id in st.alias ? st.alias[id] : id }))
    .sort((a, b) => b.votes - a.votes);
  return { ballots: ballots.length, songs, writeIns };
}

async function guesses(s, top) {
  const all = (await keys(s, "gtally/")).map((k) => k.split("/")[1]).filter((id) => top.some((x) => x.id === id));
  const by = {};
  for (const id of all) by[id] = (by[id] || 0) + 1;
  return { total: all.length, by };
}

function isAdmin(req) {
  const key = process.env.STUDIO_ADMIN_KEY || process.env.FAIR_ADMIN_KEY;
  return key && req.headers.get("x-admin-key") === key;
}

async function studioView(s) {
  const { state } = await readState(s);
  const c = await count(s, state);
  const g = state.top ? await guesses(s, state.top) : { total: 0, by: {} };
  let right = [];
  if (state.top && state.revealed >= state.top.length) {
    const no1 = state.top[0].id;
    const ids = (await keys(s, `gtally/${no1}/`)).map((k) => k.split("/")[2]);
    right = (await Promise.all(ids.slice(0, 500).map((id) => s.get("guess/" + id, { type: "json" }))))
      .filter((x) => x && x.pick === no1).sort((a, b) => a.at.localeCompare(b.at))
      .slice(0, 50).map(({ name, phone, location, at }) => ({ name, phone, location, at }));
  }
  return { stage: stage(state), voteClose: state.voteClose, airAt: state.airAt, top: state.top, revealed: state.revealed, guessesOpen: guessesOpen(state), guesses: g, right, shortlist: SONGS, ...c };
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("action") === "studio") {
      if (!isAdmin(req)) return json({ error: "Wrong password." }, 401);
      return json(await studioView(s));
    }
    // Public page. Shared for a few seconds between listeners so a busy show doesn't hammer the store.
    const { state } = await readState(s);
    const st = stage(state);
    const out = { stage: st, voteClose: state.voteClose, airAt: state.airAt, maxPicks: MAX_PICKS };
    if (st === "vote") out.songs = SONGS;
    if (state.top) {
      const n = state.top.length;
      const shown = state.revealed > 0 ? state.top.slice(n - state.revealed) : [];
      const g = await guesses(s, state.top);
      const pct = (id) => (g.total ? Math.round(((g.by[id] || 0) / g.total) * 100) : 0);
      out.size = n;
      out.guessesOpen = guessesOpen(state);
      out.guessTotal = g.total;
      out.revealed = shown.map((x, i) => ({ rank: n - state.revealed + i + 1, id: x.id, song: x.song, artist: x.artist, pct: pct(x.id) }));
      // Songs still to come go out in A to Z order: the order must not hint at the result.
      out.left = state.top.slice(0, n - state.revealed).map((x) => ({ id: x.id, song: x.song, artist: x.artist, pct: pct(x.id) }))
        .sort((a, b) => a.song.localeCompare(b.song));
    }
    return json(out, 200, { "cache-control": "public, max-age=0, must-revalidate", "netlify-cdn-cache-control": "public, max-age=5, stale-while-revalidate=10" });
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  if (body.action === "vote" || body.action === "guess") {
    if (clean(body.website)) return json({ ok: true }); // honeypot
    const who = { name: clean(body.name, 80), phone: normPhone(body.phone), location: clean(body.location, 80) };
    if (!who.name) return json({ error: "Enter your name." }, 400);
    if (!validPhone(who.phone)) return json({ error: "Enter a phone number like 024 123 4567. If you're outside Ghana, start with + and your country code." }, 400);
    const id = idFor(who.phone);
    const { state } = await readState(s);
    const now = new Date().toISOString();

    if (body.action === "vote") {
      if (stage(state) !== "vote") return json({ error: "Voting has closed. Listen to the countdown to hear the result." }, 409);
      const picks = [...new Set((Array.isArray(body.picks) ? body.picks : []).map(String).filter((x) => SHORT.has(x)))];
      const own = { song: clean(body.ownSong), artist: clean(body.ownArtist) };
      if (own.song || own.artist) {
        const a = slug(own.song), b = slug(own.artist);
        if (!a || !b) return json({ error: "Enter both the song and the artist for the one you typed in." }, 400);
        const k = `${a}--${b}`;
        await s.setJSON("write/" + k, own, { onlyIfNew: true });
        picks.push("w-" + k);
      }
      if (!picks.length) return json({ error: "Pick at least one song." }, 400);
      if (picks.length > MAX_PICKS) return json({ error: `Pick up to ${MAX_PICKS} songs.` }, 400);
      const w = await s.setJSON("ballot/" + id, { ...who, picks, at: now }, { onlyIfNew: true });
      if (!w.modified) return json({ error: "This phone number has already voted. Share the page so your friends can vote too." }, 409);
      try { await s.set(`tally/${picks.join(".")}/${id}`, "1"); }
      catch (e) { await s.delete("ballot/" + id); return json({ error: "Your vote didn't save. Please try again." }, 503); }
      return json({ ok: true });
    }

    if (!state.top) return json({ error: "Predictions open when the Top 10 is announced." }, 409);
    if (!guessesOpen(state)) return json({ error: "Predictions have closed. Keep listening for the No. 1." }, 409);
    const pick = String(body.pick || "");
    const left = state.top.slice(0, state.top.length - state.revealed);
    if (!left.some((x) => x.id === pick)) return json({ error: "That song has already been played. Pick one that's still to come." }, 409);
    const old = await s.get("guess/" + id, { type: "json" });
    if (old && old.pick === pick) return json({ ok: true, pick });
    await s.set(`gtally/${pick}/${id}`, "1");
    await s.setJSON("guess/" + id, { ...who, pick, at: now });
    if (old) await s.delete(`gtally/${old.pick}/${id}`);
    return json({ ok: true, pick });
  }

  // ---- studio
  if (!isAdmin(req)) return json({ error: "Wrong password." }, 401);
  let r;
  if (body.action === "dates") {
    const a = Date.parse(body.voteClose), b = Date.parse(body.airAt);
    if (!a || !b) return json({ error: "Enter both dates." }, 400);
    if (b <= a) return json({ error: "The show must come after voting closes." }, 400);
    r = await changeState(s, (st) => { st.voteClose = new Date(a).toISOString(); st.airAt = new Date(b).toISOString(); });
  } else if (body.action === "countAs") {
    const id = String(body.id || ""), to = String(body.to || "");
    if (!id.startsWith("w-") || (to && to !== id && !SHORT.has(to))) return json({ error: "Bad song" }, 400);
    r = await changeState(s, (st) => {
      if (st.top) return { error: "The Top 10 is already locked. Unlock it first.", status: 409 };
      if (to === id) delete st.alias[id]; else st.alias[id] = to;
    });
  } else if (body.action === "lock") {
    r = await changeState(s, async (st) => {
      if (st.top) return { error: "The Top 10 is already locked.", status: 409 };
      if (Date.now() < Date.parse(st.voteClose)) return { error: "Voting is still open.", status: 409 };
      const { songs } = await count(s, st);
      const top = songs.filter((x) => x.votes > 0).slice(0, TOP);
      if (top.length < 3) return { error: "Not enough songs have votes yet.", status: 409 };
      st.top = top; st.revealed = 0;
    });
  } else if (body.action === "unlock") {
    r = await changeState(s, (st) => {
      if (st.revealed > 0) return { error: "Songs have already been revealed.", status: 409 };
      st.top = null;
    });
  } else if (body.action === "reveal") {
    // "from" is the count the presenter's screen showed, so a double tap can't reveal two songs.
    r = await changeState(s, (st) => {
      if (!st.top) return { error: "Lock the Top 10 first.", status: 409 };
      if (st.revealed !== body.from) return { error: "The screen was out of date. Check it and tap again.", status: 409 };
      const next = st.revealed + (body.undo ? -1 : 1);
      if (next < 0 || next > st.top.length) return { error: "Nothing more to reveal.", status: 409 };
      st.revealed = next;
    });
  } else return json({ error: "Unknown action" }, 400);
  if (r.error) return json({ error: r.error }, r.status || 400);
  return json(await studioView(s));
};
