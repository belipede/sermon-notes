# Sermon Notes

A personal sermon notes and Bible journal web app (PWA) for 2027. Phone-first, works offline, feels like a paper journal.

## What's in v1
- Sermon and study notes: date, service, title, speaker, series, setlist
- Verse lookup ("heb 11:1-3") with pointer notes under each verse
- Journal blocks: free text, finger sketches (pen colours, highlighter, eraser), photos
- CGM tab: discussion questions with my thoughts and what others shared
- Takeaways, call to action with a done tick, references, tags
- Lined / dotted / plain paper, handwriting fonts, dark mode for service
- Offline: notes saved on the device (IndexedDB); app cached by a service worker
- Search, JSON export / import (a full backup including photos; importing never overwrites a newer copy)
- Per-note export (⤴ in a note): PDF via print, share as text, or Markdown file

## Bible translations
KJV, WEB, ASV, BBE, YLT work with no setup (bible-api.com).
NKJV needs a free API.Bible key (scripture.api.bible) and the NKJV Bible ID from your dashboard, entered in Settings. Until then lookups fall back to KJV.

## Cloud sync (Supabase)
- Notes save on the phone first, then sync. The dot in the header shows the state: green synced, amber waiting, grey offline, red failed, hollow not signed in. Tap it to sync now.
- The server stamps each saved note with its own clock, and devices pull by that stamp, so notes written offline are never missed.
- If one note is edited on two devices, the newer edit wins and the other is kept as a "(conflict copy)" note.
- Photos are stored once in a private Supabase Storage bucket (`photos/<user id>/<photo id>.jpg`). Notes only hold the photo's id.
- A GitHub Action pings the database every 3 days so the free project isn't paused for inactivity.

Database setup: a new project runs `supabase/schema.sql`, then every file in `supabase/migrations/` in date order. An existing project runs only the migrations it hasn't run yet. Run a migration **before** the app version that needs it goes live.

## Data format
Each note has a version number (`v`). When the format changes, bump `NOTE_VERSION` in `js/model.js` and add a step to `migrateNote`. Old notes, imported backups and other devices then upgrade themselves.
Sermon notes carry `church` and a `sermonKey` (church|date|service), which will later match friends' notes on the same sermon.

## Run locally
Any static server, e.g. `python3 -m http.server` then open http://localhost:8000.

## Tests
`npm install` once, then `npm test`. They cover sync (offline edits, conflicts, deletes, edits during a sync), photo upload, note upgrades and the database upgrade. The app itself needs no build step.

## Roadmap
- AI summary and themes per sermon (Claude API via a server function)
- Monthly and yearly rollups: done (📊 on the home screen). Next: PDF export of the year
