// encore-lookup v2
// Encore lookup job: fetches setlist.fm or ESPN addresses for the app and saves the
// answer to encore/lookups/<id>.json, which the app reads and then deletes.
// Installed by the app as .github/encore/lookup.mjs in the PRIVATE backup repository
// and run by .github/workflows/encore-lookup.yml. setlist.fm doesn't accept calls
// from web pages, so its API key lives here as the SETLISTFM_API_KEY secret.
//
// One address:  LOOKUP_URL=<url>
// A batch:      LOOKUP_URL=batch, and the app has written encore/lookups/<id>.request.json
//               as { "items": [{ "key": "...", "url": "..." }, …] }. The answer is
//               { ok, results: [{ key, ok, status, body, error }] }.
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'encore/lookups';
const ALLOWED = ['https://api.setlist.fm/rest/1.0/', 'https://site.api.espn.com/apis/', 'https://site.web.api.espn.com/apis/'];
const MAX_BATCH = 400;
// setlist.fm allows 2 requests a second; stay under it.
const GAP_MS = 650;
const { LOOKUP_ID: id = '', LOOKUP_URL: url = '', SETLISTFM_API_KEY: key = '' } = process.env;

mkdirSync(DIR, { recursive: true });
// Tidy up answers older than a day that the app never collected.
for (const f of readdirSync(DIR)) {
  const p = join(DIR, f);
  if (Date.now() - statSync(p).mtimeMs > 86400000) rmSync(p);
}

const save = (o) => writeFileSync(join(DIR, `${id}.json`), JSON.stringify({ id, url, at: new Date().toISOString(), ...o }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) { console.error('Bad lookup id'); process.exit(1); }

async function fetchOne(u) {
  if (!ALLOWED.some((a) => u.startsWith(a))) return { ok: false, error: 'That address is not one the lookup job fetches.' };
  const setlist = u.startsWith('https://api.setlist.fm/');
  if (setlist && !key) return { ok: false, fatal: true, error: 'Add your setlist.fm API key to the backup repository as the Actions secret SETLISTFM_API_KEY.' };
  const headers = { Accept: 'application/json', 'User-Agent': 'encore-events-lookup', ...(setlist ? { 'x-api-key': key, 'Accept-Language': 'en' } : {}) };
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(u, { headers });
      const text = await r.text();
      if (r.status === 429 && attempt < 4) { await sleep(2000 * attempt); continue; }
      let body = null;
      try { body = JSON.parse(text); } catch { /* not JSON */ }
      if (r.ok) return { ok: true, status: r.status, body };
      if (r.status === 404) return { ok: false, status: 404, error: 'Nothing found.' };
      if (r.status === 401 || r.status === 403) return { ok: false, status: r.status, fatal: setlist, error: setlist ? 'setlist.fm rejected the API key in SETLISTFM_API_KEY.' : 'Access denied.' };
      if (r.status === 429) return { ok: false, status: 429, fatal: true, error: "setlist.fm's request limit for today is used up. Try the rest tomorrow." };
      return { ok: false, status: r.status, error: `The service returned an error (${r.status}).` };
    } catch (e) {
      return { ok: false, error: `Could not reach the service: ${e.message}` };
    }
  }
}

if (url === 'batch') {
  const reqPath = join(DIR, `${id}.request.json`);
  if (!existsSync(reqPath)) { save({ ok: false, error: 'The batch request file is missing.' }); process.exit(0); }
  let items = [];
  try { items = JSON.parse(readFileSync(reqPath, 'utf8')).items ?? []; } catch { /* handled below */ }
  rmSync(reqPath);
  if (!Array.isArray(items) || !items.length) { save({ ok: false, error: 'The batch request was empty.' }); process.exit(0); }
  const results = [];
  let stopped;
  for (const [i, it] of items.slice(0, MAX_BATCH).entries()) {
    const u = String(it.url ?? '');
    // A setlist.fm stop (bad key, daily limit) skips the other setlist.fm addresses only.
    if (stopped && u.startsWith('https://api.setlist.fm/')) { results.push({ key: it.key, ok: false, skipped: true, error: stopped }); continue; }
    if (i > 0) await sleep(GAP_MS);
    const res = await fetchOne(u);
    if (res.fatal) stopped = res.error;
    results.push({ key: it.key, ...res });
    if ((i + 1) % 25 === 0) console.log(`${i + 1}/${Math.min(items.length, MAX_BATCH)}`);
  }
  save({ ok: true, results, ...(stopped ? { error: stopped } : {}) });
} else {
  const res = await fetchOne(url);
  save({ ok: res.ok, status: res.status, body: res.body, ...(res.error ? { error: res.error } : {}) });
}
console.log(`Saved ${DIR}/${id}.json`);
