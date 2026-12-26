// The test version's address: the same pages and files as the game's own Worker serves, and one more path, which takes records and gives
// nothing back. There is no way to read a record here; the owner reads them from the database (MAINTENANCE.md).
import site from "../site/worker.js";
import { MOST, read } from "./record.js";

const DAY = 86400000, KEPT = 30 * DAY;
// All the records of a day together, so that nobody can fill the database: thirty such days fit in the 500 MB a free one may hold.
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

export async function take(request, env, now = Date.now()) {
  if (request.method !== "POST") return answer(405, { Allow: "POST" });
  if (request.headers.get("Origin") !== new URL(request.url).origin) return answer(403);
  if (!/^application\/json\b/.test(request.headers.get("Content-Type") || "")) return answer(415);
  // The address is what the limit counts by, for a minute, and is written nowhere.
  if (!(await env.RATE.limit({ key: request.headers.get("CF-Connecting-IP") || "none" })).success) return answer(429, { "Retry-After": "60" });
  const body = await bodyOf(request); if (body === null) return answer(413);
  const [record] = read(body); if (!record) return answer(400);
  const kept = JSON.stringify(record), room = await env.RECORDS.prepare(
    "INSERT INTO days (day, bytes) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET bytes = bytes + ?2 WHERE bytes + ?2 <= ?3 RETURNING bytes").bind(Math.floor(now / DAY), kept.length, A_DAY).first();
  if (!room) return answer(429, { "Retry-After": "3600" });
  // A record sent twice, because the answer to the first was lost, is kept once.
  await env.RECORDS.prepare("INSERT OR IGNORE INTO records (session, seq, at, body) VALUES (?1, ?2, ?3, ?4)").bind(record.id, record.seq, now, kept).run();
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
