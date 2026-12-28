// The test version's address: the same pages and files as the game's own Worker serves, and one more path, which takes records and gives
// nothing back. There is no way to read a record here; the owner reads them from the database (MAINTENANCE.md). A record is taken only with the
// key that is in the test link, so that nobody who merely finds the address can fill the day.
import site from "../site/worker.js";
import { MOST, read } from "./record.js";

const DAY = 86400000, KEPT = 30 * DAY;
// All the records of a day together, whoever has the link: thirty such days fit in the 500 MB a free database may hold.
const A_DAY = 12e6;

const answer = (status, more = {}) => new Response(null, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...more } });

// The body, or null when it is longer than it may be, whatever length it claimed. A little too much is read to its end and dropped, since an
// upload that is cut off can take the next request on the same line with it; a great deal is cut off.
async function bodyOf(request) {
  if (Number(request.headers.get("Content-Length")) > MOST) return null;
  if (!request.body) return "";
  const parts = []; let size = 0; const from = request.body.getReader();
  for (;;) {
    const { done, value } = await from.read(); if (done) break;
    size += value.byteLength; if (size > MOST * 16) { await from.cancel(); return null; }
    if (size <= MOST) parts.push(value);
  }
  if (size > MOST) return null;
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return new TextDecoder().decode(all);
}

// Compared as digests, so that how long it takes says nothing about how much of the key was right.
const digest = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].join();
const holds = async (given, key) => !!given && await digest(given) === await digest(key);

// Whom the limit counts: an address, or for IPv6 its first four groups, since one household has every address that begins with them.
export function asker(ip) {
  if (!ip) return "none"; if (!ip.includes(":")) return ip;
  const [before, after] = ip.split("::"), head = before ? before.split(":") : [], tail = after ? after.split(":") : [];
  const all = after === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
  return all.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":");
}

export async function take(request, env, now = Date.now()) {
  if (request.method !== "POST") return answer(405, { Allow: "POST" });
  if (request.headers.get("Origin") !== new URL(request.url).origin) return answer(403);
  if (!/^application\/json\b/.test(request.headers.get("Content-Type") || "")) return answer(415);
  // Until the key has been set nothing is taken, and the page waits.
  if (!env.KEY) return answer(503, { "Retry-After": "60" });
  if (!(await holds(request.headers.get("X-Record-Key"), env.KEY))) return answer(403);
  // The address is what the limit counts by, for a minute, and is put in no record.
  if (!(await env.RATE.limit({ key: asker(request.headers.get("CF-Connecting-IP")) })).success) return answer(429, { "Retry-After": "60" });
  const body = await bodyOf(request); if (body === null) return answer(413);
  const [record] = read(body); if (!record) return answer(400);
  // One statement, so that a record is kept and charged to its day together or not at all; the table charges the day for each row it gains.
  const kept = JSON.stringify(record), row = await env.RECORDS.prepare(
    "INSERT INTO records (session, seq, at, body) SELECT ?1, ?2, ?3, ?4 WHERE COALESCE((SELECT bytes FROM days WHERE day = ?5), 0) + ?6 <= ?7 ON CONFLICT (session, seq) DO NOTHING RETURNING seq")
    .bind(record.id, record.seq, now, kept, Math.floor(now / DAY), kept.length, A_DAY).first();
  // A record sent twice, because the answer to the first was lost, is there already. Otherwise the day is full.
  if (!row && !await env.RECORDS.prepare("SELECT seq FROM records WHERE session = ?1 AND seq = ?2").bind(record.id, record.seq).first()) return answer(429, { "Retry-After": "3600" });
  return answer(204);
}

export default {
  async fetch(request, env) {
    const response = new URL(request.url).pathname === "/record" ? await take(request, env) : await site.fetch(request, env);
    // The address is not listed anywhere, and search engines are asked to leave it out.
    const out = new Response(response.body, response); out.headers.set("X-Robots-Tag", "noindex, nofollow"); return out;
  },
  // Once a day: what is older than thirty days goes.
  async scheduled(event, env) {
    const now = event.scheduledTime || Date.now();
    await env.RECORDS.batch([env.RECORDS.prepare("DELETE FROM records WHERE at < ?1").bind(now - KEPT), env.RECORDS.prepare("DELETE FROM days WHERE day < ?1").bind(Math.floor((now - KEPT) / DAY))]);
  },
};
