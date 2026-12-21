# Encore

A personal log of every live event you've been to: concerts, festivals, sports, theatre, classical,
comedy and more. It's built as an installable web app (PWA) for iPhone, the same way as the Net Worth app.
Open it in Safari, then Share → Add to Home Screen.

## Features

- **Globe map**: every venue pinned on a 3D globe, coloured by event type (concert pink, festival
  purple, sports green, theatre amber, classical blue, comedy orange). Filter by type; tap a pin for
  every visit to that venue. The minimal map is built in and works offline; "Detailed" adds streets
  and labels from OpenFreeMap.
- **Event details**: performers (headliners and support), tour, date/time (multi-day for festivals),
  venue, seat (section, row, seat, gate, or GA), price paid and where you bought it, who you went
  with, a 1–5 rating and notes. Sports: league, home/away teams and which side you cheered for.
- **Setlists from setlist.fm**: search by artist and date (or whole year), pick the show, and the
  artist, date, venue, tour and full setlist (sets, encores, covers, guests, tape intros) fill in.
  You can also type or paste a setlist yourself.
- **Box scores from ESPN**: pick the league and date, choose the game, and the teams, venue, final
  score, line score by period (R/H/E for baseball), team stats, scoring summary, leaders and
  attendance are saved with the event. NFL, college football, NBA, WNBA, college basketball, MLB, NHL,
  MLS, Premier League, Bundesliga (+ 2. Bundesliga, DFB-Pokal), LaLiga, Serie A, Ligue 1, Champions
  League, Europa League, FA Cup, A-League, World Cup, Euros, friendlies and AFL. For anything else,
  type the final score.
- **Passport**: totals by type and year, venues, cities, countries (with flags), most-seen
  performers, favourite venues, songs heard most often, your teams' win–loss record, who you go with
  most, and what you've spent. Filter by year. Spending is totalled in your currency (Settings →
  Currency), converting other currencies at the ECB rate on each event's date (Frankfurter API,
  cached on the device).
- **Appearance**: System, Light or Dark (Settings → Appearance), kept per device.
- **Search** across artists, teams, venues, cities, songs, friends and notes.
- **Backup**: automatic backups to a private GitHub repository, optional passphrase encryption
  (AES-256-GCM), JSON export/restore and a CSV export for spreadsheets.

## Data and privacy

Everything is stored on the device in IndexedDB; the app has no server of its own. The GitHub token
and backup passphrase stay on the device and are never put in backups.

## GitHub backup

Settings → Backup. You need a **private** repository and a fine-grained token limited to it with
**Contents**, **Actions** and **Workflows** set to *Read and write* (only Contents is needed for
backups; the other two let the app install and start the setlist lookup job).

The app writes `encore/backups/YYYY-MM-DD.json` on launch, ~20 seconds after each change and when
it goes to the background, if anything changed. Everything lives under `encore/`, so an existing
private backup repository (e.g. the Net Worth one) can be shared.

## Setlists: the lookup job

setlist.fm's API doesn't accept requests from web pages, so the app can't call it directly. Instead
it starts a small GitHub Actions workflow in your private backup repository, which fetches the
setlist with your API key and leaves the answer in `encore/lookups/` for the app to collect (and
delete). A lookup takes about 20–40 seconds and uses well under a minute of Actions time.

1. Settings → Setlists & box scores → **Install it** (writes `.github/workflows/encore-lookup.yml`
   and `.github/encore/lookup.mjs`; or copy them by hand from [`scripts/`](scripts)).
2. Get a free API key at <https://www.setlist.fm/settings/api>.
3. Add it to the backup repository as the Actions secret `SETLISTFM_API_KEY`.

The job only fetches `api.setlist.fm` and ESPN addresses, and reads only `.github/encore` and
`encore/lookups`, never your backups.

ESPN is called straight from the phone. If that ever fails, the app falls back to the same lookup job.
ESPN's API is public but undocumented, so it can change without notice.

## Develop

```bash
npm install
npm run dev        # local dev server
npm test           # parser and stats tests
npm run build      # production build in dist/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

## Structure

```
src/core/    Pure TypeScript: data model (types.ts), setlist.fm and ESPN parsers, venue search
             (Nominatim), stats, backup format (io.ts), encryption, GitHub client, CSV, sample data.
src/state/   Zustand store persisted to IndexedDB; GitHub backup; lookups (ESPN direct, setlist.fm
             via the GitHub job).
src/ui/      React screens: map (MapLibre globe), events, event detail, passport, settings.
scripts/     The lookup job (lookup.mjs + workflow) that the app installs in the backup repository.
```

Data sources: setlist.fm, ESPN, OpenStreetMap (Nominatim, OpenFreeMap), Natural Earth (via world-atlas).
