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
- Search, JSON export / import
- Per-note export (⤴ in a note): PDF via print, share as text, or Markdown file

## Bible translations
KJV, WEB, ASV, BBE, YLT work with no setup (bible-api.com).
NKJV needs a free API.Bible key (scripture.api.bible) and the NKJV Bible ID from your dashboard, entered in Settings. Until then lookups fall back to KJV.

## Run locally
Any static server, e.g. `python3 -m http.server` then open http://localhost:8000.

## Roadmap
- Cloud sync: Supabase (Tokyo, free). Sign in with email + password in Settings; supabase/schema.sql holds the table + security rules
- AI summary and themes per sermon (Claude API via a server function)
- Monthly and yearly rollups: done (📊 on the home screen). Next: PDF export of the year
