Part of the [project-management](../project-management/README.md) system.

# range -- maintenance

RANGE, the self-contained three.js flight demo over Jersey, as a live site.

- Live: https://range.charlesbee.org and https://ccwbee.github.io/range/ (the phone build is
  `mobile.html` beside each; the offline zip is `RANGE.zip`)
- Repo: CCWBee/range (public), branch `master`
- Listed on the hub: charlesbee.org (`charlesbee-home/public/index.html`, the `PROJECTS` array)

## Stack & hosting

- GitHub Pages is the host. `.github/workflows/pages.yml` installs `tools/requirements.txt`, runs
  `node tools/test_flight.mjs` and `python tools/test_build.py`, then `python tools/build.py`, and publishes `dist/` (plus `RANGE.zip`)
  on every push to `master` that changes anything but the notes (`STATE.md`, `MAINTENANCE.md`, `CLAUDE.md`, `docs/`, `concepts/`,
  `screenshots/`, `deploy/`): a push of only those starts no run, so returning visitors keep their cached page. `README.md` is not
  on that list, since the build reads its credits, and a run can always be started by hand (`workflow_dispatch`). It
  only runs while the repo variable `PAGES_ENABLED` is `true`.
- `range.charlesbee.org` is the Cloudflare Worker `range-charlesbee` (source `deploy/worker/`), a
  thin proxy that fetches `https://ccwbee.github.io/range/<path>` and streams it back. It exists
  because `dist/index.html` was 29,672,355 bytes (28.3 MiB; `dist/mobile.html` about 11.1 MB), over
  the 25 MiB per-file cap on Workers assets and Pages, so Cloudflare could not host the file directly.
  The December 2026 build-weight pass (opaque skins as JPEG, the settlement's unused uv dropped,
  minified three.js) took it to 23,555,636 bytes (22.5 MiB) and `dist/mobile.html` to 10,906,179; with
  the world batch's terrain and texture cuts landed beside it (`land/2026-11-28`) the pair was 23,256,626
  and 10,834,437 bytes; with the rebuilt Wyvern and its painted skin it is 25,244,519 and 11,672,283, which is 969,881 bytes under
  the cap (26,214,400), so the cap no longer forces the proxy; keeping it is Charles's call (audit item R13).
  It 301s http to https, answers only `/`, `/index.html`, `/mobile.html`, `/mobile`,
  `/apple-touch-icon.png`, `/RANGE.zip` and anything under `/social/` (the og:video and its poster;
  every other path is the local 404 page with no upstream fetch), allows GET and HEAD
  only (anything else is a 405 with `Allow: GET, HEAD`), forwards `If-None-Match` and `If-Modified-Since` (so a revisit is a 304 rather than the
  whole file again; `Range` is deliberately not forwarded, because GitHub cut ranges from its gzip
  stream and the client got compressed bytes under a wrong total, so a range request for a page gets the
  full 200; for the mp4 under `/social/` the Worker fetches the whole file and cuts the 206 itself), keys the upstream on the path only (the query is read in
  the browser), rewrites GitHub's `Location` headers onto the charlesbee.org host, drops GitHub's
  edge headers but keeps `Age`, sets HSTS `max-age=0` (the charlesbee.org guardrail), sets the
  security headers below, serves a plain RANGE 404 instead of GitHub's branded page, and caches the
  HTML at the edge for 600 s, matching Pages' own `max-age=600` (`cacheEverything: true`, because
  Cloudflare treats `.html` as uncacheable by default: before this a visit fetched the whole file
  from GitHub again, and a second request is now `CF-Cache-Status: HIT`). The zone's Browser Cache TTL raises non-HTML files (the zip,
  the touch icon) to `max-age=14400` in the browser, and the page as well: a GET of `/` on 27 December 2026 answered `Cache-Control: max-age=14400`, not the 600 the
  Worker is sent. `https://ccwbee.github.io/range/` is not behind the zone.
- The Worker is on the same Cloudflare account and `charlesbee.org` zone as the hub and Caesar.
  `custom_domain = true` in `deploy/worker/wrangler.toml` makes wrangler own the DNS record and
  the certificate.

## Link preview (og:video)

`index.html` carries the `og:` and `twitter:` tags for both bundles; the media live in `social/` and
publish to `/social/` through `tools/build.py`. Every `/social/*` response below 400, and a 416, carries
`Cache-Control: public, max-age=31536000, immutable` and `Access-Control-Allow-Origin: *` (a 404 or
an upstream error does not, so a miss is never pinned for a year), and the edge holds a file for a year, so a file is never changed under its name: add a new dated name and change
the URLs in `index.html`. The mp4 is answered with byte ranges by `serveRange`, which Safari and
Messages need; it is the shared copy from `do-less\deploy\worker.js` (guard:
`node E:\claude-projects\_tools\check-serve-range.mjs`). Check after a deploy:
`curl.exe -s -o NUL -w "%{http_code} %{size_download}" -H "Range: bytes=0-1" https://range.charlesbee.org/social/og-range-card-2026-11-04.mp4`
returns `206 2`.

## Security headers

The Worker sends the set in `E:\claude-projects\_tools\security-headers.md` on every response it
makes (pages, media, 301, 404 and 405): `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` and
`Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(self), gyroscope=(self)`.
The two sensors are the exception to the standard value: the phone version flies by tilt.

There is deliberately no `Content-Security-Policy` from the Worker, which is an exception to that
file. The single-file bundle inlines its textures and code as `data:` and `blob:` URLs, so a policy
tight enough to mean anything would block them and leave a blank page, and a loose one buys nothing.
The page carries its own `<meta>` policy with `connect-src 'none'`. If a Worker policy is ever added,
check it in Brave with the console open before deploying.

## Deploy

- The demo: push to `master`. CI tests, builds and publishes; both addresses serve the new build
  within about ten minutes (the Worker's edge copy expires after 600 s). A browser that opened range.charlesbee.org in the last four hours
  may go on showing its own copy until those are up, or until the page is reloaded.
- The proxy (only when `deploy/worker/` changes), logged into Cloudflare:

```powershell
cd E:\claude-projects\range\deploy\worker
npx wrangler deploy
```

- Check: `curl.exe -sI https://range.charlesbee.org/` returns 200, `text/html`,
  `Strict-Transport-Security: max-age=0` and the security headers above, and a second request shows
  `CF-Cache-Status: HIT`; `curl.exe -s -o NUL -w "%{http_code}" https://range.charlesbee.org/anything-else`
  returns 404 and a POST returns 405; `node deploy/worker/test-worker.mjs` runs the same behaviour
  offline against a stubbed upstream; `curl.exe -s -o NUL -w "%{size_download}" https://range.charlesbee.org/`
  matches the same for `https://ccwbee.github.io/range/`; the same request with
  `-H "If-Modified-Since: <its Last-Modified>"` returns 304 and 0 bytes.

## The rebuilt game: release, check, go back

**Live now, since 1 January 2027, 4:36pm:** build `ed2f29f0165a`, Worker version `914e323e-4ac5-40d3-8df2-4bc4421aa168`. Back to the one before: `npx wrangler rollback a91029f1-d52f-4c9a-aacd-c73cdbd7ef20 --cwd deploy/site` (live from 4:39pm on 31 December 2026).

**Before those, from 30 December 2026, about 5:35pm:** build `70003b7bb144` from `19dba05`, Worker version `b09b0c16-4d19-44eb-8f08-e7fe0afeb296`, with the picture held to the phone and the seconds to impact in the phone's sound card. Back: `npx wrangler rollback 66d46362-25a8-496f-a3a8-7a1c7396b39e --cwd deploy/site`. The release check passed at the address, 34 of 34, on its second run: the first asked for one file before it had spread.

**Before it, from 29 December 2026, 9:12am:** build `3439f1edfff4` from `9c9ea92`, Worker version `624ca975-66d3-46a8-bbde-bf9569248058`, with the island tour and the iPhone screen. The rebuilt game's first release, 28 December 2026, about 9:53pm: build `a0db17d10831` from `4d4ae01`, Worker version `ea5e5603-7eea-4a1a-939b-73619f3a3e39`. What is said above about the bundle and the proxy describes the older game, which GitHub Pages still serves at ccwbee.github.io/range/. The proxy version it replaced is `68e9c9e0-acd5-4c22-859e-5e8ef7e33e5c`; neither way back has been tried.

**What it is.** `node tools/release.mjs` writes `dist/site`: the pages `index.html`, `mobile.html` and `credits.html`, `social/`, the home-screen
icon, and `game/` with every script and data file under a name that holds part of its hash (1,636 files, 92.2 MB, the largest the 8.3 MB of map data that only the credits page links to, on
27 December 2026; before ENTER a visit loaded 19 MB on the phone level and 33 MB on the desktop's before the frame rate pass, which cut it by about a tenth and has not been measured since; more comes as it flies). No Python is
needed. The files are found by what the page asks for (the head of the script says how), so new code or landmarks need no change to it; a
missing file stops the build and is named. If a new kind of file is brought in during flight by a table of its own, add the table to `STREAMS`
there. `tools/test_release.mjs` is in the test chain.

**Where it goes.** `deploy/site` is a Worker with static assets, chosen over GitHub Pages behind the proxy: one part in place of two, no
wait for a second cache, files under `/game/` go out without running a script (free and not counted) and are kept a year by the browser,
pages are asked about on every visit (`no-cache`) so a release is seen at once, all but the first, and one command goes back. Pages could hold the files too, but would
still need the Worker for the headers, the video's ranges and the address. It has the same Worker name as `deploy/worker`, so whichever folder
was deployed last serves range.charlesbee.org. A push to `master` still builds the older game for GitHub Pages and changes nothing at
range.charlesbee.org once the new one is there.

**Release**, from a clean checkout of what is to go live, logged into Cloudflare, once the owner has said yes:

```powershell
node tools/test_flight.mjs
node tools/release.mjs
# in a second window, stopped afterwards:
npx wrangler dev --cwd deploy/site --local --port 8799 --local-protocol https
node tools/release_check.mjs https://127.0.0.1:8799
npx wrangler deploy --cwd deploy/site
node tools/release_check.mjs https://range.charlesbee.org
```

**The first change-over is slower.** The page live now tells browsers to keep it for four hours (above), so whoever opened it shortly before may go on getting the older game for up to four hours. A reload
brings the new one. Nothing at the server can shorten that. `release_check.mjs` shows whether the zone leaves the new pages' `no-cache` alone; if it does not, the same four hours hold for every release, and the zone's Browser Cache TTL has to be set to respect the site's own headers.

Before a release that changes the game, also play it through the compute oracle (the job builds it itself):
`node tools/release.mjs && node tools/qa_release.mjs --out out/release` opens every address on both levels, and
`node tools/release.mjs && node tools/qa_sortie.mjs --out DIR --site dist/site [--tier phone]` flies a whole sortie on the built files. `node tools/release.mjs && node tools/qa_moved.mjs --out DIR` takes the game's files away under an open page.

**Check.** `release_check.mjs` reads every file from the address and compares it byte for byte with the build in `dist/site`, then the headers, the
video's ranges, the 404s and the refusals; `--pages` leaves the game's own files out. The zone's Browser Cache TTL may raise a cache time: a
`FAIL` that shows another `cache-control` is that. Then open it on a phone, allow the tilt sensors and take off.

**The map data.** The credits page offers `game/rebuild/game/map-data.<hash>.zip`, made in each build by `tools/map_data.mjs` from the OpenStreetMap extract and the tables worked out from it, with a README that gives the licence. The Open
Database Licence 1.0, 4.6, asks that whoever gets the game can have the derived database, or a file of the changes, free and in a form a program can read. A new file made from the map goes in the list in that script. This is the agent's
reading of the licence and not legal advice.

**Go back**, one command:

- A bad release, to the one before it, files and all: `npx wrangler rollback --cwd deploy/site`. Not yet tried on this Worker: after the first use, run
  `release_check.mjs --pages` and reload the game. If a file is missing, check out the earlier commit, build and deploy it.
- The older game, which is also the way back from the first release: `npx wrangler deploy --cwd deploy/worker`. (Cloudflare may have
  deleted a version over 30 days old, so do not count on a rollback for this.)

After either, and after any release, a page already open may ask for a file the version now live does not have. After six such files it stops asking for new ones, but for a few after a minute, a few more after two and so
on up to every five, and the flight shows NEW VERSION OUT · RELOAD THE PAGE once a sortie. Ground it had not fetched stays coarse until the page is reloaded. A miss is never cached. Each one runs the
Worker and counts towards the account's daily allowance (100,000 requests a day on the free plan, shared by all its Workers), which is why the page stops.

**What is different for a visitor.** `/`, `/index.html` and `/mobile.html` open the new game, `/mobile.html` always at the phone's level and the
others by the device; `?tier=desktop` or `?tier=phone` chooses, and the older `?desktop=1` still works. `/RANGE.zip` is a 404: the new game has
no offline file. The Wyvern and the heritage skin are not in the new game.

**On an iPhone.** Safari there has no full screen for a page, so in a tab the browser's bars stay whatever the game asks for. Opened from the Home Screen (Share, Add to Home Screen) the page has the whole screen. `rebuild/game/app.webmanifest` is what a phone reads for that; the build puts it at `/app.webmanifest`, and the page's policy has to name it (`manifest-src`) or it is blocked without a word. `node tools/release.mjs && node tools/qa_phone_screen.mjs --out DIR` (oracle) checks the layout inside a notch and home indicator, the order of what ENTER asks, turning, and the manifest, in a desktop browser. Only an iPhone shows the rest:

- The picture reaches all four edges after opening upright and turning. Opened, or come back to, already sideways, iOS 27.3 has been reported to leave a band 59 points high until the phone is turned upright and back (WebKit bug 336512, open in December 2026, no cure known from a page's side). The game takes the right size as soon as the phone gives it.
- The tilt question comes at ENTER and the aircraft answers, in both landscapes.
- ISLAND TOUR on the pause screen: it goes on by itself and the screen stays awake for the whole lap (about 8 minutes 40 seconds), a tap anywhere ends it on the same pause screen, and RESUME then flies on from there.
- CREDITS: whether it opens in the same view or a sheet, and that there is a way back. The map download is not offered there, since a download can end on a screen with no way out (WebKit bug 290847).
- An icon added before a release keeps some of what it read then: remove it and add it again before judging.

The game keeps its picture still in the hand, and there are two ways to play it. Try both, in each landscape.

- **Portrait Orientation Lock on.** The page stays upright and the game draws itself sideways, loading and start screens included. Press ENTER with the phone upright and then turn it: the aircraft waits for the turn, takes level from the picture and does not jerk. Held upright for 2 s of flight, the hint line asks for the turn. No bank, however steep, moves the picture or pauses the flight. The clock and battery stay at the phone's top edge, which is now one side of the picture: they must lie over nothing the game shows.
- **Portrait Orientation Lock off.** iOS turns the page as the phone banks and the game turns its picture back. Look at what iOS's own turn looks like over it, whether the picture is blank or jumps afterwards, whether the tilt stops answering while the page turns, and that PORTRAIT LOCK STOPS THE SCREEN TURNING is said once a sortie and not for turning the phone to the start picture. Look whether the clock and battery come and go at an edge, and whether anything is under them when they do.

The test version ("The test address and its recorder") writes down what a flight on the phone cannot be trusted to remember: the screen at each turn and the longest picture after it, tilt readings by the second, the lock's answer and the sound's state. It offers no manifest, so opened from the Home Screen it relies on iOS keeping the key in the address it saves; if the start screen there says nothing is being recorded, it did not.

**In the first minute after a release** some files are 404s while they spread over Cloudflare's network (91 of 1,632 on 28 December 2026, all there on the second look about two minutes later). A 404 is never kept. Run `release_check.mjs` again before taking it for a fault.

**Two things Cloudflare does to the page.** The zone's Web Analytics adds its own script to every page sent to a browser, which the game's policy blocks, so a console error naming `static.cloudflareinsights.com` is not the game's, and RANGE has no visitor count from it. The other sites on the zone block it too. The page also loses its `ETag`, so an unchanged page is sent again whole (22 KB) and not as a 304.

## The test address and its recorder

Prepared, not live. The rebuilt game at an address of its own that nothing links to, with a recorder that says how it ran. The live game has no recorder:
`tools/release.mjs` knows nothing of it, and `tools/release_playtest.mjs` makes `dist/playtest` out of the finished release by adding one script, one line on the
start screen and the `noindex` marks. Every other game file is the release's own, and the build number recorded is the release's.

**Where.** `deploy/playtest`, a Worker named `range-playtest` on the account's `workers.dev` address, with a D1 database of the same name. No DNS record, one secret (the key below), and nothing shared
with range.charlesbee.org except the code that serves files (`deploy/playtest/worker.js` imports `deploy/site/worker.js`). The address is unlisted, not locked: the name is in this
repository, so once the branch is pushed to the public repository anyone who reads it can guess the address and play. **Only the link with the key records.** The link ends in `#key=` and 32 letters and figures; what follows a `#` is not sent when a page is
opened, and the recorder sends it with each record. Without it, or with an old one, the start screen says that nothing is being recorded. Whoever is given the link can record, so it goes only to people who are meant to test. The key is held
by Cloudflare as the Worker's secret `KEY` and in `out/playtest/link.txt` on this machine, which git ignores.

**What is recorded**, every five seconds: frame times (middle, 75th, 95th and 99th in a hundred, longest, and a count by length so that a whole flight can be added up; none while a pause or the start screen stands still), the time to make a picture, the size drawn, where the aircraft was and what was on
screen; once: build, level, window size, whether the touch layout is in use, the browser's name for the graphics chip, load time and bytes, whether the page runs from the Home Screen and whether the browser has a screen lock; and play events, errors, a lost view, the page put out of sight and seen again, and a page the browser ended. For the phone: the page's size, the screen's size, the four insets and the angle at the start and at each change of them or of the picture's hold and turn, with the longest picture in the second after a change; how many tilt readings came in each second and the longest gap (never what they said); what the browser answered when the game asked for the screen lock (the landscape lock); and the sound's state each time it changes. Each record is kept with the time it arrived. It begins as the page opens, so the words stand under the title while the game loads. A session is
a number made afresh at each load. The tab keeps the last one for half an hour and the next session names it, so that a page the browser ended can be told from one that was left. No name, network address, browser
name or place is kept. Of an error's text, an address is cut to its last name and whatever follows a `?` or `#` goes, with the folders of a Windows path and the link's key; an error from a browser extension is not recorded at all. The start screen names all of this (`SAYS` in `tools/release_playtest.mjs`); change it with what is recorded. The network address is used for one minute to count requests and is put in no record of ours. The Worker's own log is off (`deploy/playtest/wrangler.toml`), but Cloudflare handles the address as the host, and what it keeps itself has not been checked, so the start screen says only that it sees it.

**Limits.** 16 kB a record, 30 records a minute from one address, or one /64 block of IPv6 (Cloudflare counts this at each of its places, so it is not exact), 12 MB a day over everybody who has the link, 1,500 records a session.
A record sent twice is kept and charged once. Without the key nothing is read, counted or stored, so finding the address is not enough to fill the day; someone who has the link still could, and a new key shuts them out.
Records older than 30 days are deleted at 3:17am UTC each day. D1 keeps its own restore history, 7 days on the free plan and 30 on the paid one (Cloudflare's Time Travel page, read 27 December 2026), so a deleted record can be brought
back by the account's owner for that long. The start screen says up to 30. Requests to it count towards the account's daily Worker allowance.

**Put it up**, logged into Cloudflare, once the owner has said yes:

```powershell
node tools/release_playtest.mjs
npx wrangler deploy --cwd deploy/playtest
npx wrangler d1 migrations apply range-playtest --remote --cwd deploy/playtest
node tools/playtest.mjs key https://ADDRESS-THE-DEPLOY-PRINTED
```

Not yet tried on the account: that the first deploy makes the database, and that the third line finds it by name; if either fails, make it with `npx wrangler d1 create range-playtest` and put its id in `wrangler.toml`. The fourth line makes the key, gives it to the Worker and writes the link to `out/playtest/link.txt`; it does not print it, and running it again makes a new key and ends the old link. It has been tried only against a stand-in. Until the last two lines have run, records are refused and the page keeps them and tries again. Then open the link in that file, fly for a minute, and read the session.

**Read it**: `node tools/playtest.mjs list`, then `node tools/playtest.mjs page SESSION`, which writes one page to `out/playtest/`. Nothing at the address can be read; this goes through
the Cloudflare login on this machine.

**Take it down**, one command: `node tools/playtest.mjs down --yes`. It deletes the address and then every record. Deleting the Worker alone would leave the records with
nothing to delete them after 30 days. A page still open then stops recording and plays on. Tried only against stand-ins, never on the account.

**Check it**, through the compute oracle: `node tools/release_playtest.mjs && node tools/qa_playtest.mjs --out out/ptqa` serves it with `wrangler dev`, reads the words on the start screen from the first moment of loading, refuses bad, oversized and too
frequent records, flies the sortie at phone size, holds what was recorded against what the page was seen to do, turns the page under a flight and reads back what was written of the screen, the tilt, the lock and the sound, ends a page, weighs the recorder and cuts the line.
`tools/test_playtest.mjs` is in the test chain.

## External dependencies & accounts

| Service | Purpose | Account | Cost |
| --- | --- | --- | --- |
| GitHub Pages + Actions | Build and host | GitHub CCWBee | Free (public repo) |
| Cloudflare Workers | range.charlesbee.org proxy, DNS and TLS | Charles's Cloudflare account (the `charlesbee.org` zone) | Free tier |
| Git LFS | `assets/RANGE.blend` | GitHub CCWBee | Free quota |

No secrets, no APIs, no analytics. The page's own CSP is `connect-src 'none'`. CI installs the
Python build dependencies from `tools/requirements.txt` (exact Pillow and numpy versions), so a
rebuild does not drift with PyPI; bump the pins deliberately.

## Known fragilities & gotchas

- Never set a custom domain in the repo's Pages settings. GitHub would then 301
  `ccwbee.github.io/range` to `range.charlesbee.org`, and the proxy would fetch its own redirect.
- Making the repo private deletes its Pages config (the qr-decoder outage of 28 July 2026), which
  takes down both addresses.
- The per-file cap is why this was a proxy. The desktop bundle is now under 25 MiB (25,244,519 bytes on `feat/wyvern`, 22 December 2026, 969,881 to spare: another skin of that size would pass it),
  so an assets Worker could host `dist/` directly and the proxy could go; that is Charles's decision (audit item R13).
- Not built: meshopt compression of the library. Measured on 5 December 2026 on the bytes each page embeds, as base64
  then gzip: 0.93 MB less on the desktop page and 0.40 MB less on the phone's (0.3 MB less in brotli), against a
  1 MB bar and a decoder to vendor. Dropping the normals would save 0.30 MB, the colour channel 0.03 MB.
- Two owner decisions are still open (see `STATE.md` and `PROJECTS.md`): a licence file, and
  whether the Crown-copyright Typhoon adaptation may stay in a public repo.
