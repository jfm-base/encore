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
- **Festivals, day by day**: a festival lists once per day in Events. On its page, **Choose from
  the line-up** shows everyone setlist.fm has at the festival each day; tick who you saw and only
  those are added, each with their set and rating. Bulk lookups never add festival acts.
- **Openers get their own set**: every support act on a night has its own setlist (fetched from
  setlist.fm or typed in) and its own rating, on the same event as the headliner. The night counts
  once for shows, spending and the map; openers count in Passport's artists seen, most seen and
  songs heard. Openers you didn't list are found too: setlist.fm is searched for everyone who
  played that venue that night (only if your headliner is among them).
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
- **Import past events** from a spreadsheet (a row for an event you already have fills in what's
  missing, such as openers, without changing anything you entered), then fill in their setlists, box scores and venue
  locations in bulk (see below).

### Formula 1

Pick **Sports**, then **Formula 1** as the league. The form swaps the two teams for a Grand Prix name and a "Cheering for" driver or team (a surname, code like NOR, or team name). **Find the Grand Prix** lists the season, with the weekend that includes your date at the top. Picking one fills in the name and puts the circuit on the map. It also adds the results: the race, plus the sprint and qualifying when there were any. The event page shows the podium, how your driver did, and the full order, with your driver highlighted.

Results come from [Jolpica](https://github.com/jolpica/jolpica-f1), the free successor to the Ergast F1 API, fetched straight from the phone (no key or lookup job). Any date during the weekend works, practice days included. In a spreadsheet import, use `League` = `F1` (or `Formula 1`) and put the Grand Prix in `Event`. **Fill in details → Formula 1 results** then finds the results for every past race at once.

### Folding

Tap a section header, or the title of a card, to fold it away; tap again to open it. What's folded
is remembered on each device.

### Artists, people, venues

Tap an artist's name (on an event, in Passport, or in **All artists**) for every night you saw them, openers included. The page shows the songs you've heard most, with first and last time, and who you went with. **Compared with their recent shows** fetches their last ~60 setlists through the lookup job. It lists the rare songs you heard (in at most 1 in 8 recent shows) and the regulars you've never heard live (in at least 1 in 3). People under "Went with" have pages too. Venue pages show your visits and rating, with where you sat each time. "Teams you cheered for" shows each team's record when you were there.

### Upcoming shows

An upcoming event shows a countdown, the night's running order (doors and each act's set time, set in Edit), **Calendar** (Apple Calendar, Google Calendar, or a calendar file; with a reminder three hours before), and **Directions** in Maps.

On iPhone, a Home Screen app can't open calendar files and Calendar isn't in the share sheet, so
**Apple Calendar** opens a small page (`calendar.html`) in Safari that hands the event to Calendar's
Add screen. The event travels in the address after `#`, so it never reaches a server. The page makes
the file itself (a `text/calendar` blob), because Safari won't open `data:` links.

### Year in review

Passport → **Your year in review** shows the year's events, artists new to you, songs, places, money and distance travelled. Distance needs **Settings → Home**, a town rather than an address. **Share as an image** makes a card for Messages or Instagram.

### Checklists

Passport → **Checklists** tracks the MLB, NFL, NBA, NHL and Premier League (2025–26 clubs) grounds, plus this season's F1 circuits from the calendar. A ground counts once you've been to any event there, matched by name (including former names) or by your venue's position. The map shows the ones still to go in grey.

### Tour alerts

**Settings → Tour alerts** (or the banner on Events) checks Ticketmaster for upcoming shows by the artists you've seen. It keeps the ones within a distance of home and of the cities you've been to twice. Tickets, **Add** (puts it in your events) and **Mute** are on each date. After the first check, it checks again by itself every few days when you open the app. Setup:

1. Get a free key: sign up at [developer.ticketmaster.com](https://developer.ticketmaster.com), open **My Apps** and copy the **Consumer Key**.
2. In the backup repository, add it as the Actions secret `TICKETMASTER_API_KEY` (Settings → Secrets and variables → Actions).
3. In the app, **Settings → Setlists & box scores → Update it**, so the lookup job knows Ticketmaster (job v3). The job adds the key itself and removes it from anything it saves.

## Data and privacy

Everything is stored on the device in IndexedDB; the app has no server of its own. The GitHub token
and backup passphrase stay on the device and are never put in backups.

## GitHub backup

Settings → Backup. You need a **private** repository and a fine-grained token limited to it with
**Contents**, **Actions** and **Workflows** set to *Read and write* (only Contents is needed for
backups; the other two let the app install and start the setlist lookup job).

### Sync between devices

The same backup keeps your phone and a computer (or any browser at the app's address) in step.
Connect each device to the same repository; a new device pulls your events in as it connects.
Each sync downloads the latest backup, merges it with the device's data and uploads the result
if the backup is missing anything. It runs on launch, when you return to the app, every five
minutes while it's open, ~20 seconds after a change and when the app goes to the background.

- Events and venues merge one by one. When both devices changed the same event, each keeps its
  own changes field by field (a seat changed on the phone and a setlist added on the computer both
  survive); a field both changed goes to the newer edit.
- Offline (a flight) is fine: changes stay on the device, Settings shows how many are waiting, and
  they sync as soon as the connection is back. An upload only replaces the backup if no other device
  wrote it in the meantime; otherwise the app merges again first.
- Deleted events are remembered, so a delete reaches the other device (unless it was edited there later).
- The same venue added on both devices becomes one.
- Restoring or importing a backup replaces the data on every device, not just this one, except
  changes another device hadn't synced yet, which it keeps.
- Settings that travel (currency, home, …) follow the device that changed them last; the theme,
  token and passphrase stay on each device. An encrypted backup needs the passphrase on each device.
- **Erase all events** pauses sync on that device, so the data doesn't come straight back.

On iPhone, a Home Screen app keeps its data to itself: removing the icon erases it, including the
GitHub connection. To get it back, add the app again and connect the same repository and token
(or a new token): sync brings your events back. An empty or sample-only app never uploads.

The app writes `encore/backups/YYYY-MM-DD.json` (the newest file, so earlier days stay as they were).
Everything lives under `encore/`, so an existing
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

## Importing past events

Settings → Import past events → **Import spreadsheet (CSV)**. One row per event; the first row
names the columns. Use **Get a template**, or export your events to CSV to see the format: an
exported file imports back unchanged.

- **Date** is required, plus a performer (**Headliners**) or, for games, **Away** and **Home**.
- Dates like `2019-08-14`, `14.08.2019`, `14 Aug 2019`, `Aug 14, 2019` or `14/08/2019` all work.
  For slash dates that read both ways (03/04/2019) the preview asks day-first or month-first.
- Common column names are understood: Artist/Band → Headliners, Opener → Support, Price/Cost →
  Paid, Stadium/Location → Venue, Visitor → Away, and so on. Unknown columns are listed and ignored.
- Several names in one cell (support acts, friends) are separated by `;`.
- **Type** is guessed when blank: rows with teams or a league are Sports, the rest Concerts.
  **League** (e.g. `MLB`, `Premier League`, `Bundesliga`) is needed to fetch a box score.
- A `£`, `€` or `$` in **Paid** sets the currency if there's no **Currency** column.
- Events already in Encore (same day and headliner, or the same two teams) are skipped, so the same
  file can be imported again after adding rows.

A good way to build the file from ticket emails: search your mail for "your tickets", "order
confirmation", "e-ticket" and the like from Ticketmaster, AXS, See Tickets, Eventim, StubHub, Dice
and so on, and add a row per show. Order emails usually have the date, venue, section/row/seat and
price.

### Filling in details

After an import, **Fill in setlists, scores & venues** looks up everything that's missing for past
events:

- **Setlists & openers**: one setlist.fm search per concert for its venue that night finds every
  act's set and any openers you didn't list; acts still missing are then searched by artist and
  date. One GitHub job run per 200 searches. The app writes the list of searches to
  `encore/lookups/<id>.request.json`, the job fetches them from setlist.fm (about 1.5 a second, under
  its limit of 2) and saves all the answers in one file. Where an artist played twice that day, the
  show in the event's city is chosen. setlist.fm keys allow about 1,440 requests a day; if that runs
  out the rest are left for the next run. Needs the lookup job at v2: Settings shows **Update it**
  if an older one is installed.
- **Box scores**: from ESPN, matching both team names on the event's date and league.
- **Venues**: placed using OpenStreetMap, one per second. A result is only used if it's in the
  venue's city or country; venues that can't be found are pinned at their city.

Events that were looked up and not found are remembered, so running it again only asks about new
ones (tick "Also try again" to retry them).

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
