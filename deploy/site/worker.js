// range.charlesbee.org: the rebuilt game, served from the files tools/release.mjs makes.
//
// Everything under /game/ is named by its content and goes out as it is, without this script, under the headers in the
// build's own _headers file. This script answers the rest: the pages, the link preview's media, and whatever is not there,
// a file under /game/ too, so that a miss is never kept for a year.
// Taking the older game's place and giving it back are in MAINTENANCE.md.

// The addresses that are answered, and the file each stands for. /social/ holds the link preview's media.
const PAGES = {
  "/": "/index.html", "/index.html": "/index.html", "/mobile.html": "/mobile.html", "/mobile": "/mobile.html",
  "/credits.html": "/credits.html", "/apple-touch-icon.png": "/apple-touch-icon.png",
  "/app.webmanifest": "/app.webmanifest",
};

// The set every site here sends. The phone flies by tilt, so the two motion sensors are allowed for this origin.
// Strict-Transport-Security is max-age=0 on purpose: a proxy that opens TLS then leaves a warning that can be passed, not a wall.
// The pages carry their own Content-Security-Policy, since its hashes belong to the scripts written in each.
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(self), gyroscope=(self)",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=0",
};
const secure = (headers) => {
  for (const [k, v] of Object.entries(SECURITY)) headers.set(k, v);
  return headers;
};

// A page is asked about again on every visit, and answered 304 when it has not changed, so a new release is seen at once.
const PAGE_CACHE = "no-cache";
// A file in /social/ has its date in its name and never changes under it.
const SOCIAL_CACHE = "public, max-age=31536000, immutable";

// The byte-range server below is shared with the other sites' Workers (MEDIA, parseRange,
// ifRangeAllows, sliceStream and serveRange are copied unchanged). Messages and Safari will not take
// a video from a server that cannot answer a Range request with 206.
const MEDIA = /\.(mp4|m4v|mov|webm)$/i;

export function parseRange(header, size) {
  // Returns {start, end} (inclusive), "unsatisfiable", or null when the header is to be ignored.
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || "").trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] === "") {
    const n = Number(m[2]);                       // suffix: the last n bytes
    if (n === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] === "" ? size - 1 : Number(m[2]);
  if (m[2] !== "" && end < start) return null;    // invalid first-last pair
  if (start >= size) return "unsatisfiable";
  return { start, end: Math.min(end, size - 1) };
}

function ifRangeAllows(value, headers) {
  const v = value.trim();
  if (v.startsWith('"') || v.startsWith("W/")) {  // an entity tag: strong comparison only
    const etag = headers.get("ETag");
    return !!etag && !etag.startsWith("W/") && !v.startsWith("W/") && etag === v;
  }
  const lm = headers.get("Last-Modified");        // an HTTP date: exact match with Last-Modified
  return !!lm && Date.parse(lm) === Date.parse(v);
}

function sliceStream(body, start, end) {
  // Passes bytes start..end (inclusive) of the body through, then stops reading the source.
  let pos = 0;
  return body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      const from = pos;
      pos += chunk.byteLength;
      if (pos <= start) return;
      controller.enqueue(chunk.subarray(Math.max(start, from) - from, Math.min(end + 1, pos) - from));
      if (pos > end) controller.terminate();
    },
  }));
}

// Canonical copy: E:\claude-projects\do-less\deploy\worker.js (registered in _tools\README.md).
// Change it there first, run _tools\check-serve-range.mjs, then copy.
// serveRange() is the byte-range server itself, for any source of the whole file: the static
// assets here, an upstream fetch in RANGE's proxy. fetchWhole(headers) is called once, with the
// request's headers minus Range and If-Range, and resolves to the source's full response. A 200 is
// sliced; any other status (304, 404) is passed through unchanged.
export async function serveRange(request, fetchWhole) {
  const rangeHeader = request.headers.get("Range");
  const ifRange = request.headers.get("If-Range");
  // Ask the source for the whole file: the assets ignore Range, and without it they send their
  // usual ETag and Cache-Control on the response we slice.
  const upstreamHeaders = new Headers(request.headers);
  upstreamHeaders.delete("Range");
  upstreamHeaders.delete("If-Range");
  const res = await fetchWhole(upstreamHeaders);
  if (res.status !== 200) return res;

  const full = new Headers(res.headers);
  full.set("Accept-Ranges", "bytes");
  const whole = () => new Response(request.method === "HEAD" ? null : res.body, { status: 200, headers: full });
  if (request.method !== "GET" || !rangeHeader) return whole();

  let size = Number(res.headers.get("Content-Length"));
  let buf = null;
  if (!res.headers.has("Content-Length") || !Number.isFinite(size)) {
    buf = await res.arrayBuffer();               // length unknown: the only case that buffers
    size = buf.byteLength;
  }
  const range = parseRange(rangeHeader, size);
  if (range === null || (ifRange && !ifRangeAllows(ifRange, res.headers))) {
    return new Response(buf || res.body, { status: 200, headers: full });
  }
  if (range === "unsatisfiable") {
    if (!buf) res.body?.cancel();
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" } });
  }
  const h = new Headers(res.headers);
  h.set("Accept-Ranges", "bytes");
  h.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  h.set("Content-Length", String(range.end - range.start + 1));
  let body;
  if (buf) {
    body = buf.slice(range.start, range.end + 1);
  } else {
    body = sliceStream(res.body, range.start, range.end);
    if (typeof FixedLengthStream === "function") {
      // The Workers runtime ignores a hand-set Content-Length on a streamed body and sends it chunked;
      // only a FixedLengthStream carries its length. (Node has none, so the plain stream is used there.)
      // The pipe is not awaited: the response starts as soon as the first bytes arrive.
      const fixed = new FixedLengthStream(range.end - range.start + 1);
      body.pipeTo(fixed.writable).catch(() => {});
      body = fixed.readable;
    }
  }
  return new Response(body, { status: 206, headers: h });
}

const NOT_FOUND = `<!doctype html><html lang="en-GB"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found · RANGE</title>
<style>html{background:#141b20;color:#eceded;font:16px/1.6 Arial,Helvetica,sans-serif}
main{max-width:32em;margin:18vh auto;padding:0 24px}h1{font-weight:400;letter-spacing:.17em;margin:0 0 12px}
a{color:#eceded}</style>
<main><h1>RANGE</h1><p>There is nothing at this address. <a href="/">Play RANGE</a>.</p></main>`;

const notFound = (request) => new Response(request.method === "HEAD" ? null : NOT_FOUND, {
  status: 404,
  headers: secure(new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })),
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cfv = request.headers.get("cf-visitor") || "";
    if (url.protocol === "http:" || cfv.includes('"scheme":"http"')) {
      url.protocol = "https:";
      return new Response(null, { status: 301, headers: secure(new Headers({ Location: url.toString() })) });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: secure(new Headers({ Allow: "GET, HEAD" })) });
    }
    const social = url.pathname.startsWith("/social/");
    const file = social ? url.pathname : Object.hasOwn(PAGES, url.pathname) ? PAGES[url.pathname] : null;
    if (!file) return notFound(request);

    // The path only: what follows it is read in the browser.
    const at = new URL(file, url.origin);
    const fetchWhole = (headers) => env.ASSETS.fetch(new Request(at, { method: request.method, headers }));
    const res = social && MEDIA.test(file) ? await serveRange(request, fetchWhole) : await fetchWhole(request.headers);
    if (res.status === 404) return notFound(request);

    const headers = secure(new Headers(res.headers));
    if (social) {
      // A 416 answers one request's range, not the file.
      headers.set("Cache-Control", res.status === 416 ? "no-store" : SOCIAL_CACHE);
      headers.set("Access-Control-Allow-Origin", "*");
    } else headers.set("Cache-Control", PAGE_CACHE);
    if (file.endsWith(".webmanifest")) headers.set("Content-Type", "application/manifest+json");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },
};
