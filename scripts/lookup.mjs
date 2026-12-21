// Encore lookup job: fetches one setlist.fm or ESPN URL for the app and saves the
// answer to encore/lookups/<id>.json, which the app reads and then deletes.
// Installed by the app as .github/encore/lookup.mjs in the PRIVATE backup repository
// and run by .github/workflows/encore-lookup.yml. setlist.fm doesn't accept calls
// from web pages, so its API key lives here as the SETLISTFM_API_KEY secret.
import { mkdirSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'encore/lookups';
const ALLOWED = ['https://api.setlist.fm/rest/1.0/', 'https://site.api.espn.com/apis/', 'https://site.web.api.espn.com/apis/'];
const { LOOKUP_ID: id = '', LOOKUP_URL: url = '', SETLISTFM_API_KEY: key = '' } = process.env;

mkdirSync(DIR, { recursive: true });
// Tidy up answers older than a day that the app never collected.
for (const f of readdirSync(DIR)) {
  const p = join(DIR, f);
  if (Date.now() - statSync(p).mtimeMs > 86400000) rmSync(p);
}

const save = (o) => writeFileSync(join(DIR, `${id}.json`), JSON.stringify({ id, url, at: new Date().toISOString(), ...o }));

if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) { console.error('Bad lookup id'); process.exit(1); }
if (!ALLOWED.some((a) => url.startsWith(a))) { save({ ok: false, error: 'That address is not one the lookup job fetches.' }); process.exit(0); }

const setlist = url.startsWith('https://api.setlist.fm/');
if (setlist && !key) {
  save({ ok: false, error: 'Add your setlist.fm API key to the backup repository as the Actions secret SETLISTFM_API_KEY.' });
  process.exit(0);
}

const headers = { Accept: 'application/json', 'User-Agent': 'encore-events-lookup', ...(setlist ? { 'x-api-key': key, 'Accept-Language': 'en' } : {}) };
for (let attempt = 1; ; attempt++) {
  try {
    const r = await fetch(url, { headers });
    const text = await r.text();
    // setlist.fm allows ~2 requests a second; wait and retry when throttled.
    if (r.status === 429 && attempt < 3) { await new Promise((s) => setTimeout(s, 1500 * attempt)); continue; }
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    const error = r.ok ? undefined
      : r.status === 404 ? 'Nothing found.'
      : r.status === 403 || r.status === 401 ? (setlist ? 'setlist.fm rejected the API key in SETLISTFM_API_KEY.' : 'Access denied.')
      : `The service returned an error (${r.status}).`;
    save({ ok: r.ok, status: r.status, body, ...(error ? { error } : {}) });
  } catch (e) {
    save({ ok: false, error: `Could not reach the service: ${e.message}` });
  }
  break;
}
console.log(`Saved ${DIR}/${id}.json`);
