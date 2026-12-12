# aus-status

Live **1–10 Australian state-of-affairs meter**, CLI/JSON API, SVG badge, and rolling historical trend tracker built on Vercel Serverless Functions and Vercel Blob.

Open it in a browser for a mobile-first dark dashboard, or hit the same URL from `curl` for an instant terminal readout.

## How It Works

```mermaid
flowchart LR
  RSS["5 Public Australian RSS Feeds<br/>(ABC, Guardian AU, BBC AU, 7NEWS, The Age)"] --> Fetch["lib/feeds.js<br/>Fetch (5.5s timeout, 2MB cap)<br/>+ RSS/Atom parser"]
  Fetch --> Analyzer["lib/analyzer.js<br/>24h window · AU relevance filter<br/>5 weighted categories · lexicon scoring"]
  Analyzer --> Formatters["lib/formatters.js<br/>HTML · TXT · Short · Number<br/>JSON · Markdown · SVG Badge"]
  Analyzer --> Blob["Vercel Blob (history/daily.json)<br/>Daily Cron (12:00 UTC) + hourly fallback<br/>Stores all + noSports series (400 days)"]
  Blob --> Rollups["lib/history.js<br/>7D · 30D · 12W · 1Y rollups<br/>+ ASCII sparkline"]
  Rollups --> Formatters
```

### 1. News Ingestion (`lib/feeds.js`)

On demand (cached for 15 minutes at the Vercel edge, with a 5-minute stale-while-revalidate window), `aus-status` fetches five public Australian RSS/Atom feeds in parallel:

- **ABC News** (`abc.net.au`)
- **The Guardian Australia** (`guardian.co.uk/world/australia/rss`)
- **BBC News - Australia** (`feeds.bbci.co.uk/news/world/australia/rss.xml`)
- **7NEWS.com.au** (`7news.com.au/feed/`)
- **The Age** (`theage.com.au/rss/feed.xml`)

Each feed fetch enforces a **5.5-second abort timeout** and a **2 MB response cap**. Both RSS 2.0 and Atom XML are parsed without external XML libraries, HTML tags/entities are stripped and safely decoded, and article links are validated to `http:` / `https:` only.

### 2. Filtering, Categorisation & Scoring (`lib/analyzer.js`)

1. **Time Window:** Keeps articles with a valid publication timestamp inside the requested window (default **24 hours**, configurable `1–72h` via `?hours=`).
2. **Australian Relevance Filter:** Rejects lifestyle/shopping fluff and foreign-only stories (e.g. US/UK/EU domestic headlines with no Australian signal) while retaining stories referencing Australian places, institutions, leaders, or Australia-section URLs.
3. **Deduplication:** Normalises headlines to 72 alphanumeric characters so syndicated stories appearing across multiple outlets are counted once.
4. **Category Weighting:** Classifies each headline into one of five buckets with tuned weights:
   - `finance` — **Finance & Economy** (`1.4×`)
   - `government` — **Government & Politics** (`1.3×`)
   - `weather` — **Weather & Disasters** (`1.25×`)
   - `general` — **General** (`1.0×`)
   - `sports` — **Sports** (`0.85×`, optionally excluded via cookie or `?sports=0`)
5. **Sentiment Lexicon & Calibration:**
   - Matches curated positive and negative Australian news phrase patterns (headlines carry `1.25×` weight, summaries `0.55×`, individual stories clamped to `[-4, +4]`).
   - Headline mitigators (e.g. *eases*, *averts*, *contained*, *downgraded*) soften non-fatal negative matches by `75%`.
   - Mild recency decay emphasises newer stories (`1.25×` down to `0.75×` across the window), and neutral filler carries lighter weight (`0.65×`).
   - Category influence scales softly by `sqrt(articleCount)` (capped at `3.5`) so a single noisy category cannot drown out the rest.
   - Maps average sentiment onto the `1.0–10.0` scale (`5.5 + (avg + 0.22) * 1.65`) to account for the baseline negative lean of daily news wires, then rounds to an integer `1–10`.
6. **Top Headlines:** Selects up to **5 Bright Spots** and **5 Rough Patches**. When a grim day yields fewer than 5 strictly positive headlines (especially with Sports hidden), Bright Spots backfills with the freshest non-crime neutral stories without ever overlapping Rough Patches (and vice versa on unusually calm days).

### 3. The 1–10 Australian Scale (`lib/scale.js`)

| Score | Label | Tier |
| :---: | :--- | :--- |
| **10** | Fark Yeah! | `peak` |
| **9** | Bloody Ripper! | `excellent` |
| **8** | Bonza | `great` |
| **7** | Fair Dinkum Good | `good` |
| **6** | Not Too Shabby | `decent` |
| **5** | She'll Be Right | `neutral` |
| **4** | A Bit Dicey | `shaky` |
| **3** | Bit Grim, Mate | `poor` |
| **2** | Proper Cooked | `severe` |
| **1** | C\*\*t's F\*\*ked! | `critical` |

### 4. Daily Trend History & Rollups (`lib/history.js` & `api/snapshot.js`)

- **Storage:** A single private JSON file (`history/daily.json`, ~20 KB per year, capped at 400 days) stored in **Vercel Blob**. Each daily entry (`YYYY-MM-DD` in `Australia/Sydney` time) saves **both** `all` and `noSports` scores so the trend chart always matches the active Sports preference.
- **Daily Capture:**
  - Scheduled daily via Vercel Cron (`0 12 * * *` UTC = 10pm AEST / 11pm AEDT) calling `/api/snapshot`.
  - Automatic hourly live-visit fallback in `/api/status` refreshes today's point on standard 24-hour visits if the cron has not run yet.
- **On-the-fly Rollups:**
  - **7D:** Daily vertical pill bars (shows collected days + dashed upcoming slots during days 1–6).
  - **30D:** Continuous scale-gradient SVG line chart (unlocks at 8+ days logged).
  - **12W:** ISO weekly averages with vertical min–max range whiskers (unlocks at 3+ weeks logged).
  - **1Y:** Monthly averages with vertical min–max range whiskers (unlocks at 2+ months logged).

### 5. Mobile-First UI (`lib/formatters.js`)

Zero frontend frameworks or chart libraries — pure server-rendered HTML, inline CSS, inline SVG, and vanilla JS:

- **Parallax Collapsing Stack:** Scrolling morphs the Hero into a slim pinned top bar with quick section jump dots while earlier cards recede into stacked summary headers. Tap any stacked header to unfold it, or tap an active header to collapse it.
- **Interactive Status Trend Card:** Touch-friendly `7D / 30D / 12W / 1Y` tabs (`44px` tap targets), tap/drag point scrubbing with a pinned readout bar above the chart so fingers never cover values, and a 3-stat summary strip (`Avg + delta`, `Best`, `Lowest`).
- **Hidden Settings Menu:** A compact sliders icon in the Hero opens the **Sports news** toggle, persisted in the `aus_sports` cookie (`SameSite=Lax`, `Secure` on HTTPS, 1-year max-age).
- **Anchored Tail:** `The 1–10 Scale` and a collapsed-by-default `API & curl` drawer anchor cleanly at the end of the scroll with dynamic end padding.

---

## Endpoints & API Usage

Requests to `/` automatically negotiate format based on `Accept` and `User-Agent` headers (`curl` / CLI tools receive plain text; browsers receive HTML). You can also pick a route or pass `?format=` explicitly.

| Endpoint / Query | Output |
| :--- | :--- |
| `GET /` (browser) | Interactive HTML dashboard |
| `GET /` (`curl`) or `/status.txt` | Plain-text report with ASCII bar, sparkline, categories, and top stories |
| `GET /?format=short` | Single line, e.g. `5/10 She'll Be Right` |
| `GET /?format=number` | Integer score only (`1`–`10`) |
| `GET /status.json` or `/?format=json` | Full structured JSON payload (current status + categories + drivers + trend) |
| `GET /history.json` | Historical daily records and `7d`, `30d`, `12w`, `1y` rollups |
| `GET /status.md` or `/?format=md` | Markdown summary with category table and story links |
| `GET /badge.svg` or `/?format=svg` | Color-coded SVG status badge |
| `GET /api/snapshot` | Triggers a daily Blob snapshot (scheduled by Vercel Cron; rate-limited / `CRON_SECRET`-protected) |

### Query Parameters

- `sports=0` (or `false`, `off`, `no`, or `exclude=sports`): Excludes sports stories and recalculates the score, categories, top stories, and trend series. Overrides the `aus_sports` cookie.
- `sports=1` (or `true`, `on`, `yes`): Forces sports included even if `aus_sports=0` cookie is set.
- `hours=1..72`: Changes the lookback window in hours (default `24`).
- `category=all|government|finance|sports|weather|general`: Filters scoring to a single category.
- `format=html|text|short|number|json|md|svg`: Forces output format.

### Response Headers

- `X-Aus-Score`: Current integer score (`1`–`10`)
- `X-Aus-Status`: Current slang label
- `X-Aus-Sports`: `included` or `excluded`
- `Cache-Control`: `public, s-maxage=900, stale-while-revalidate=300` for public requests; `private, no-store` when personalized by the `aus_sports` cookie.

---

## Project Structure

```text
.
├── api/
│   ├── status.js       # Main handler (/, /status.*, /badge.svg), content negotiation & headers
│   ├── history.js      # /history.json endpoint serving Blob trend rollups
│   └── snapshot.js     # /api/snapshot endpoint for Vercel Cron daily captures
├── lib/
│   ├── feeds.js        # Public AU RSS feed list, safe XML/Atom parser, bounded fetcher
│   ├── analyzer.js     # Relevance filtering, category classification, sentiment scoring
│   ├── scale.js        # 1-10 Australian scale definitions, colors, and contrast inks
│   ├── history.js      # Vercel Blob read/write, daily normalization, 7D/30D/12W/1Y rollups
│   └── formatters.js   # HTML/CSS/SVG/JS UI + text, short, number, Markdown, SVG badge renderers
├── test/
│   └── status.test.mjs # Unit and security regression tests (Node built-in test runner)
├── vercel.json         # Clean URL rewrites and daily Cron schedule
├── .env.example        # Environment variable template (no real values)
└── package.json
```

---

## Local Development & Testing

Requires **Node.js 20+**.

```bash
npm install
npm test
```

All tests use Node's built-in `node:test` runner and mock feeds/storage so they run offline with zero credentials required.

To run the serverless routes locally with the Vercel CLI:

```bash
cp .env.example .env.local
# Optional: add BLOB_READ_WRITE_TOKEN to test persistence against a Blob store
npx vercel dev
```

Without `BLOB_READ_WRITE_TOKEN`, the app still runs live against the RSS feeds and renders today's score without persisting daily history.

---

## Deploying Your Own Copy to Vercel

1. Import this repository in Vercel (zero build step needed; Vercel detects the `api/` functions and `vercel.json` automatically).
2. In your Vercel project, go to **Storage → Create Database → Blob** (private access recommended, region `syd1` for lowest latency to Australian feeds) and connect it to the project so `BLOB_READ_WRITE_TOKEN` is injected automatically.
3. Add a `CRON_SECRET` environment variable in Vercel (**Settings → Environment Variables**, e.g. generated with `openssl rand -hex 32`) so Vercel Cron authenticates automatically to `/api/snapshot` and unauthenticated callers receive `401`.
4. Deploy to production — Vercel automatically registers the daily cron job (`0 12 * * *` UTC) defined in `vercel.json`.

---

## Security Notes

- **Untrusted Feed Sanitization:** All RSS/Atom titles and summaries are stripped of HTML tags and HTML-escaped before rendering. Article links are strictly validated against `http:` / `https:` protocols (`javascript:` and `data:` URIs are dropped). Numeric HTML entities validate Unicode codepoint ranges (`0x0..0x10FFFF`), and upstream feed reads are capped at 2 MB with a 5.5-second timeout.
- **XSS & Header Hardening:** Embedded JSON inside `<script>` escapes `<`, `>`, `&`, and line separators; client-side chart DOM rendering escapes all interpolated values. Responses set `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and HTML responses add `X-Frame-Options: DENY` plus a strict `Content-Security-Policy`.
- **Request & Cookie Safety:** `Host` / `X-Forwarded-Host` and `X-Forwarded-Proto` headers are strictly validated before URL construction. Cookie parsing uses null-prototype objects (`Object.create(null)`) and ignores prototype-polluting keys and oversized headers. The `aus_sports` preference cookie adds `Secure` on HTTPS.
- **Snapshot Endpoint Protection:** `/api/snapshot` uses SHA-256 constant-time comparison (`crypto.timingSafeEqual`) against `CRON_SECRET` when configured, and never allows an unauthenticated `x-vercel-cron` header to bypass the 10-minute write throttle.
- **No Secrets in Repository:** `.vercel/` and `.env*` (except `.env.example`) are gitignored; all runtime secrets live solely in Vercel environment variables.

## License

[MIT](LICENSE)
