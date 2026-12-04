# pandadraw — project plan

A coloring / drawing app for Android. You pick a template (line art with named,
fillable regions), paint it with a pen, eraser and fill bucket, and your
creations live in a personal library next to a browsable, searchable catalog of
everything available.

Current repo state: Tauri 2 + React 19 + TypeScript + Vite starter, named
`pandadraw`; `src-tauri/src/lib.rs` already has the `mobile_entry_point`
attribute, so the Android target is reachable without re-scaffolding.

## 0. Implementation status

Implemented in this repo (web target verified with `npm run build`):

- `src/i18n/` — English + German dictionaries, device-locale detection,
  persisted choice, every UI string through `t()` with interpolation.
- `src/format/` — validated `document.xml` parser and serializer, Path2D
  region hit-testing with geometry cache.
- `src/render/` — layered renderer (background → paint → outline), pattern
  tiles, full command replay for undo/redo and thumbnails.
- `src/editor/` — landscape canvas, pen/eraser/fill/eyedropper, 8 patterns,
  spectrum + hex color input, recolorable line art, undo/redo, child mode
  (large controls, fewer options), debounced autosave plus flush on exit.
  Fills replay in template region order and regions are opaque: a filled one
  shows its paint, an unfilled one shows the paper. Filling the sky therefore
  stops at the sun, hill or petals instead of coloring through them, and a tap
  on empty paper paints the page itself. Pen strokes always stay above fills.
  Tapping a line with the bucket colors that single outline; the Lines swatches
  recolor all line art at once. A tap on your own pen stroke fills the shape
  underneath rather than recoloring a template line that runs beneath it.
  Freehand strokes are midpoint-smoothed and sample coalesced pointer events,
  so fast circles stay round. A fill issued after a pen stroke of the same
  colour covers that stroke, so refilling an area with its own colour or
  pattern looks clean; strokes added afterwards stay visible. The paint layer
  renders at up to 2x the document resolution for a sharp result on high-DPI
  screens.
- Library previews are real screenshots of the editor canvas, saved with the
  artwork instead of re-rendering from the command list. Previews written by
  older builds are rebuilt once (`thumbVersion`) so transparent/black previews
  from previous versions are repaired automatically.
- `src/storage/` — library entries and settings (localStorage adapter; a Tauri
  fs adapter is the next storage step, keys and API stay the same).
- `src/catalog/` — manifest sync with ETag/cache, `.pdt` zip validation,
  offline cache, prefetch queue honouring the download cap, ranked search,
  AND-ed tag filters, NEW badge.
- `templates/` + `scripts/build-catalog.mjs` — source documents, generated
  `.pdt` archives, SVG card previews and `catalog.json` (15 live templates,
  including flowers in pots, a balloon, a plane, a beach ball and original
  rescue-pup line art).
- `src/render/export.ts` + export sheet — finished art leaves as PNG or JPEG
  (also the only export format; `.pdt` remains the template format).
- Screens: Library, Browse (+ preview sheet), Editor (+ export sheet), Settings.

The `.pdt` format is the app's template format only; finished artwork is
exported as PNG or JPEG. The Android project is generated in
`src-tauri/gen/android` (landscape-only via `sensorLandscape`, SDK 24+); build
with `npm run android:build` or debug with `-- --debug --target aarch64`. Not
yet: pinch zoom/pan, raster layers, `.pdt` import.

**Locked decisions (from Q&A):**
- Editor is a full-screen screen, not an OS window. Whole app is landscape.
- Templates come from a remote catalog (GitHub), not shipped in the APK; a
  ~4-template starter pack is bundled only as a first-run offline fallback.
- Layout targets phone landscape first, scales up to tablets.
- Fill uses region-aware hit-testing as the primary path (see §4 for why that's
  the fastest and cleanest option, not a compromise).
- Catalog lives in this repo — `github.com/mrpanda-12/PandaDraw`, `templates/`
  folder — and only that folder is fetched at runtime.
- "Newest" = recently added; a red **NEW** pill marks anything added in the
  last 48 hours.

---

## 1. Product shape

Three screens:

| Screen | Purpose |
| --- | --- |
| **Library** | Your creations. Grid of thumbnails, newest first, "browse" entry point. |
| **Browse** | Everything available. Search, scroll, big previews, newest first — synced from GitHub at startup (§5). |
| **Editor** | A template + drawing tools. Full screen, landscape. |

Tapping a card opens the **Editor** full-screen (Android can't open OS windows
from Tauri — §2), with a `‹ back` that returns to where you came from.

### Library

- Grid of creations: small preview + name; long-press for rename/delete/export.
- "New creation" → Browse. Empty state points at Browse too.
- Sorted by `updatedAt` desc, so whatever you touched last is first.

### Browse

```
┌───────────────────────────────────────────────────────────────┐
│  [🔍 Search templates…]                 ⟳ synced 2m ago  ⚙︎   │
│  All · New · Animals · Food · Space · Patterns …              │
├───────────────────────────────────────────────────────────────┤
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────┐   │
│  │                  │  │                  │  │            │   │
│  │   big preview    │  │   big preview    │  │   preview  │   │
│  │    (16:10)       │  │                  │  │            │   │
│  ├──────────────────┤  ├──────────────────┤  ├────────────┤   │
│  │ Napping Cat      │  │ Rocket           │  │ …          │   │
│  │ animals · 2d ago │  │ space · 5d ago   │  │            │   │
│  └──────────────────┘  └──────────────────┘  └────────────┘   │
└───────────────────────────────────────────────────────────────┘
```

- **Searchable**: title, tags and author, filtered as you type (~150ms
  debounce) against the cached catalog, so it works offline and stays instant.
  - Tokens are ANDed; each token prefix-matches a title word, a tag, or the
    author (case- and diacritic-insensitive) — `nap cat` and `cat` both find
    *Napping Cat*.
  - Results rank by field weight (title > tag > author), then newest, so an
    exact title match is always first.
  - The field is pinned at the top of Browse; there is no separate search
    screen.
  - Zero results → “No templates match `xyz`” with a one-tap clear.
- **Scrollable**: 2-column grid on a landscape phone, 3–4 on a tablet via
  container queries. Windowed/incremental rendering once the list passes ~120
  cards so a 1000-template repo doesn't stall.
- **Card**: big preview on top (fixed aspect box, lazy-loaded, decode async), then
  the **small name** and a one-line `tags · age` meta row.
- **Tap a card** → Editor, immediately (as specced).
- **Preview**: an eye/long-press opens a preview sheet with the template rendered
  large (vector-rendered if the file is already downloaded, else the catalog
  bitmap scaled), plus name, author, tags, canvas size and **Start drawing**.
  That is the "big preview" when the thumbnail isn't enough.
- **States**: loading skeleton, offline chip with the age of the cache, empty
  search result, sync error with retry. Never a blank white box.
- **Filters**: chips above the grid — **All**, **New** (last 48h), then one chip
  per tag in the catalog with counts (`animals 12`), sorted by frequency.
  Chips are multi-select and ANDed, scroll horizontally, and never reflow the
  grid.
- **NEW badge**: a red pill in the card's top-left corner for anything added in
  the last 48 hours. The meta row underneath still reads `tags · age` (`2d`,
  `3w`) so the badge and the age agree.

### Editor layout (landscape)

```
┌───────────────────────────────────────────────────────┐
│ ‹ back   title             undo  redo      ⋯  save    │  slim top bar
├───────────────────────────────────┬───────────────────┤
│                                   │  ✏  🩹  🪣        │  tool rail (right)
│                                   │ ───────────────── │
│           canvas                  │  color swatches   │
│      (pinch-zoom, pan)            │  ◯ size slider    │
│                                   │  ▦ patterns       │
│                                   │ ───────────────── │
│                                   │  fill history     │
├───────────────────────────────────┴───────────────────┤
│                    zoom level  •  autosaved  ✓        │  status strip
└───────────────────────────────────────────────────────┘
```

- **Pen**: color (swatch grid + HSV picker) *or* a pattern; stroke size slider;
  stylus pressure.
- **Eraser**: size slider; erases to transparent, not to white.
- **Fill bucket**: tap a region to fill it with the current color/pattern; tap
  again to replace; long-press clears. Background/outside taps use the freeform
  fallback (§4).
- Right rail is a fixed ~112 dp column: in landscape on a phone it's about an
  eighth of the width, and on a tablet it just gets breathing room. Nothing in
  the rail collapses into a bottom sheet in v1.

### Out of scope for v1

Accounts, sync of creations, sharing to social, multiple user layers, text tool,
shape tool, brush textures beyond the pattern set, template uploading from the
app. PNG export **is** in v1.

---

## 2. Platform reality check (Tauri 2 on Android)

1. **No multiple OS windows on mobile.** `WebviewWindow` creation is
   desktop-only, so the editor is a route inside the single Android WebView.
   Navigation is an in-app router (hash-based, no dependency), and the Android
   back button maps to router back before it maps to app exit.
2. **Orientation**: lock the whole app to `sensorLandscape` in
   `AndroidManifest.xml`. App-wide (per your answer) means no JS orientation
   plugin, no fullscreen hacks, one code path. In dev, the browser window is
   just resized.
3. **Rendering is a WebView canvas.** Android System WebView is Chromium, so
   Canvas2D, `Path2D`, `CanvasPattern`, `OffscreenCanvas` and stylus
   `event.pressure` are available. One `<canvas>` + pointer events; no DOM node
   per stroke.
4. **Network at startup**: the catalog sync (§5) needs `tauri-plugin-http`
   (or `fetch` — but the allow-list is cleaner and it gives us timeouts) plus
   `tauri-plugin-fs` for the cache. Both need entries in
   `src-tauri/capabilities/default.json`, which currently only has
   `core:default` and `opener:default`. Offline start must be fully functional
   from cache; sync failure is a chip, not an error screen.
5. **This environment can't build an APK** (no Android SDK/NDK/JDK, no Chrome).
   Canvas and tool logic are developed and tested in the browser + unit tests;
   `npx tauri android init` / `android build` happens on a machine with the SDK,
   documented in the README, verified at M5 on a real phone.

---

## 3. The file format (PDT)

**PDT = PandaDraw Template.** A `.pdt` is a zip container with one
`document.xml` inside (the DOCX/EPUB pattern): portable, inspectable and small
on the wire. Finished artwork is never stored as `.pdt` — the editor exports
PNG or JPEG. `templates/` in this repo is the only catalog the app fetches.

```
panda-face.pdt
└── document.xml      # canvas size, background, regions, outlines
```

### `document.xml` (v1)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<pdt version="1">
  <canvas width="1200" height="800" background="#ffffff" />

  <region id="sky" name="Sky" fillable="true" d="M 0 0 H 1200 V 600 H 0 Z" />
  <region id="window" fillable="false" d="M 580 380 a 20 20 0 1 0 40 0 a 20 20 0 1 0 -40 0 Z" />

  <outline d="M 0 600 H 1200" stroke="#334155" width="6" />
</pdt>
```

**The "special tag" is the region role:**

- `region fillable="true"` → a tappable, fillable object. Hit-testing is
  `isPointInPath` on its cached `Path2D`, so a fill can never leak across the
  outline.
- `region fillable="false"` → locked detail (eyes, highlights) that the bucket
  refuses to paint.
- `outline` → pure line art, drawn last, above all paint, and uneraseable.

`name` on a region is optional (paint history, accessibility). Paint is not
part of the template: the app keeps the user's command list separately and
replays it over the document, which is also how undo/redo and thumbnails work.

### Format rules

- Coordinates are document units, so art stays crisp at any screen size.
  Canvas 64–4096 px.
- Validator rejects: malformed XML, wrong root, duplicate/missing region ids,
  unusable paths, empty documents, >400 regions, >200 outlines. Artwork stored
  before the rename (root `<pdw>`) still parses.
- **Safety** (files come from the internet): `.pdt` suffix, 8 MB archive cap,
  `PK` zip magic, safe entry paths, 2 MB `document.xml` cap, a validating
  parser, and nothing from a template is ever executed.
- Code lives in `src/format/` (parse, serialize, hit-test); the catalog script
  validates sources with the same rules before writing a manifest.
- Runtime dependencies stay at one zip library (`fflate`); Canvas covers
  patterns, strokes and thumbnails.

### Export

**Export** in the editor flattens background + paint + outlines at up to
2400 px on the long edge and writes **PNG** (default, exact pixels) or **JPEG**
(92 %, smaller). The export sheet shows the result: browsers download it, and
in Tauri's Android webview the image can be saved with a long press.

---

## 4. Rendering & fill (the decision)

You asked for the best/most optimized approach, so: **region-aware fill is
primary, pixel flood fill is the fallback.** Region-first isn't the easy option
— it's the one that produces no leaks, no halos, and costs a handful of
`isPointInPath` calls per tap instead of a full-canvas pixel scan.

1. **Region fill (primary, default).** Tap → viewBox coords → iterate fillable
   regions top-down → `isPointInPath` → set the fill. Instant, leak-proof,
   zoom-independent, free undo, works with patterns. Covers ~95% of use.
2. **Paper fill.** Tap lands in no region (empty paper, or a template without
   a background region) → a `canvasFill` command paints the page below every
   region, so shapes stay paper-colored and keep their outlines. No pixel
   flood fill is needed: regions already bound every area, and treating them
   as opaque makes fills stop at every line that reaches the image edge.
3. **Freeform never runs inside a declared region** unless the user opts into
   freeform mode for that document — that's the mode that produces the classic
   white halo.

Layer stack, bottom to top:

```
page background → fillable regions (solid/pattern) → locked regions →
baked raster (freeform fills + committed strokes) → live gesture →
outline → selection/UI affordances
```

Perf tactics: one canvas at `min(devicePixelRatio, 2)`; committed work in
`OffscreenCanvas`; while a finger is down only the dirty segment redraws; React
never re-renders per pointermove (mutate refs, repaint in rAF, commit on
pointerup).

### Patterns

`CanvasPattern` built from a generated offscreen 32 px tile, so a pattern
scales with the drawing. Eight patterns ship: `dots`, `stripes`, `checker`,
`waves`, `grid`, `zigzag`, `confetti`, `bubbles`. Geometry is chosen to divide
the tile evenly (lattice dots, a 16/32 stripe offset, a 32 px wave period), so
repeats have no seam.

Swatches in the tool rail render the very same tile the canvas paints
(`patternTileUrl`), so a preview can never differ from the result. Each
pattern uses the current color as ink plus a chosen base color, applies to
region fills and pen strokes alike.

---

## 5. Catalog: GitHub, synced at startup

### Source of truth: a manifest, not the API crawl

The repo carries a generated `templates/catalog.json`:

```json
{
  "schema": 1,
  "generatedAt": "2026-12-04T09:12:00Z",
  "templates": [
    {
      "id": "cat-nap",
      "title": "Napping Cat",
      "author": "elias",
      "tags": ["animals", "cat"],
      "file": "templates/animals/cat-nap.pdt",
      "thumb": "templates/animals/cat-nap.thumb.png",
      "width": 1600, "height": 1000,
      "createdAt": "2026-12-02T18:04:00Z",
      "updatedAt": "2026-12-02T18:04:00Z",
      "sizeBytes": 184320
    }
  ]
}
```

Why a manifest instead of walking the GitHub API: one small request at startup,
no per-file requests, no `60 req/hour` unauthenticated rate-limit cliff, and it
is served from a CDN (`raw.githubusercontent.com` or jsDelivr), so a repo with
1000 templates costs the same as one with 3. A GitHub Action in this repo
regenerates it on every push that touches `templates/`, and fails if any `.pdt`
doesn't validate.

### Startup sync

1. Read `cache/catalog.json` from disk → Browse renders **immediately** from
   cache (offline-first, no spinner on a warm start).
2. Fire a conditional GET (`If-None-Match` / `If-Modified-Since`) in the
   background with a 5s timeout.
   - `200` → validate schema → write cache atomically → update Browse, keep
     scroll position.
   - `304` → nothing to do.
   - timeout/error → keep cache, show `offline · synced 2h ago` chip; never
     block the app.
3. On first run (no cache): attempt the same fetch; if it fails, fall back to
   the **bundled starter pack** (3–5 small templates inside the APK) so the app
   is never unusable, and say so in the UI.

### Hard rule: only the custom format

Every entry is filtered to `.pdt` (case-insensitive) by **path suffix** before
it is shown or downloaded. Anything else — `.svg`, `.png`, `.json`, `.zip`,
directories, editor backups like `foo.pdt~` — is ignored silently at the catalog
level and counted in a debug log. Belt and braces on download:

1. URL must end in `.pdt` (reject redirects to anything else).
2. First 4 bytes must be `PK\x03\x04` (a real zip).
3. `document.xml` must exist and pass the validator.
4. Size/entry-count caps from §3.

A file that fails any check is skipped with a toast, not a crash.

### Offline availability — automatic, no tapping

Downloading is automatic. You never have to tap "download" before drawing, and
you never hit a dead end offline for a template you've seen.

1. **Thumbnails** are fetched and cached (`cache/thumbs/`, LRU ~50 MB) as cards
   scroll into view. Offline, the grid still renders fully from cache.
2. **Template bodies** are prefetched in the background after startup, newest
   first, 2–3 concurrent, only while the app is foreground and idle (never while
   the editor has unsaved work). A PDT is typically 20–120 KB — vector paths
   plus a 256 px thumb — so a 100-template catalog is a few MB, not a download
   dialog.
3. **Budget and network rules**: stop at the cap configured in **Settings ›
   Maximum automatic download** — 50 / 100 / 200 / 500 MB or no limit, default
   **200 MB**; skip when `navigator.connection.type === "cellular"` unless
   "Download on mobile data" is enabled (default **off**); if the connection
   type is unknown, prefetch anyway, because the cost is negligible. Changing
   the cap re-runs the prefetcher immediately.
4. **Per-template state** shown in Browse: `cloud ↓` = not local (tap to grab
   now), spinner = fetching, `✓ offline` = local, `!` = failed (retried on next
   sync or tap). The Browse header reads `Offline · 18 of 24` and opens a sheet
   with total size, **Download all** and **Free up space**.
5. **Tapping a non-local template** opens the editor immediately in a loading
   state and fetches in parallel; the doc appears the moment it validates. If
   offline and missing → “Needs a connection once” with retry, never a blank
   screen.
6. **Retention**: a downloaded template stays cached while it exists in the
   catalog; entries removed upstream are pruned on the next sync unless a
   creation still references them (a copy is always made on first open, so art
   is never affected).
7. Downloaded files live in `templates/remote/<id>.pdt`, keyed by catalog `id` +
   `updatedAt`; a newer `updatedAt` replaces the cached copy. Creating from a
   template copies the document into `library/<uuid>/`, so catalog updates never
   mutate existing art.

### Repo and folder layout

App and templates share one repo: **`github.com/mrpanda-12/PandaDraw`**, branch
`main`. The app reads only the `templates/` folder — nothing else in the repo is
needed at runtime.

```
templates/
├── catalog.json                  # generated, committed
├── README.md                     # how to author + submit a template
├── sources/<id>/                 # meta.json + document.xml (source of truth)
├── animals/panda-face.pdt
├── food/ice-cream.pdt
├── nature/lighthouse.pdt
└── thumbs/<id>.svg               # card previews, referenced by the manifest
scripts/build-catalog.mjs         # sources → .pdt + previews + catalog.json
.github/workflows/catalog.yml     # runs it on any push touching templates/
```

Rules enforced by CI, and repeated by the app on download:

- Every match of `templates/**/*.pdt` must validate; one broken file fails the
  Action so the catalog can never ship a template the app can't open.
- Non-pdt files (`.svg`, `.png`, `.psd`, `.ai`, `foo.pdt~`, …) are ignored by the
  generator; cards use the committed `thumbs/<id>.svg` the manifest references.
- `createdAt` = the file's first commit date
  (`git log --diff-filter=A --format=%aI -- <path>`), so editing a template
  doesn't fake it as new.
- `updatedAt` = last commit date touching the file.
- Thumbnails: the build script writes `thumbs/<id>.svg` from the template's
  outlines, so every card always has a preview without an image toolchain.

Pinned in `src/config.ts`:

```ts
export const CATALOG = {
  owner: "mrpanda-12",
  repo: "PandaDraw",
  branch: "master",
  manifestPath: "templates/catalog.json",
  templatesRoot: "templates",
};
```

Every URL is derived from that, e.g.
`https://raw.githubusercontent.com/mrpanda-12/PandaDraw/master/templates/catalog.json`
(CDN, no token, no API key, no rate limit). One constant, later overridable from
a settings screen.

If the manifest is missing, a degraded path lists `templates/` through the
contents API, filters `.pdt`, and sorts alphabetically (no dates) — a "limited"
chip, documented as a fallback, not the plan.

### "Newest"

Catalog order is `createdAt` desc (recently **added** first, as you chose),
tie-broken by `updatedAt`. That single order drives three things:

- the **NEW** pill: red, card top-left, for anything added in the last **48h**;
- the **New** filter chip (same 48h window);
- the tag chips, derived from catalog tags and ordered by frequency.

Editing a template never moves it up and never fakes a NEW badge; the preview
sheet just shows a small "updated" note with that date.

---

## 6. App architecture

```
src/
├── app/
│   ├── router.tsx           # hash router: library | browse | editor/:id
│   ├── App.tsx              # shell, landscape, safe areas, theme
│   └── screens/{LibraryScreen,BrowseScreen,EditorScreen,PreviewSheet}.tsx
├── format/                  # PDT types, parse, serialize, validate, migrate, hit-test
├── render/
│   ├── DocumentRenderer.ts  # parsed doc → canvas (regions / outline / raster)
│   ├── paint.ts             # flood fill, pattern tiles, stroke rasterisation
│   └── zoomPan.ts
├── editor/
│   ├── useEditor.ts         # document + tool state + undo/redo command stack
│   ├── tools/{pen,eraser,fill}.ts
│   └── components/{ToolRail,ColorPanel,PatternPanel,TopBar}.tsx
├── catalog/
│   ├── sync.ts              # startup fetch, ETag, cache, validation
│   ├── store.ts             # in-memory catalog + derived tags/newest
│   └── prefetch.ts          # verified .pdt prefetch queue, caps, per-card state
├── storage/
│   ├── library.ts           # list/save/delete/rename, thumbnails, autosave
│   └── paths.ts             # app-data resolution via plugin-fs
└── ui/                      # Sheet, Slider, SwatchGrid, Toast, Skeleton
```

State: `useReducer` + typed command stack for undo/redo (`addFill`,
`removeFill`, `addStroke`, `removeStroke`, raster patch). One document at a
time; no global store library.

Rust side stays thin: `greet` gets deleted. Rust handles export paths and, later,
Android share intents. Everything else is TypeScript.

---

## 7. Storage layout on device

The current web build keeps state through `src/storage/local.ts` (keys
`pandadraw:library`, `pandadraw:offlineIndex`, `pandadraw:offline:<id>`,
`pandadraw:catalogCache`, `pandadraw:settings`, `pandadraw:language`). Inside
the Tauri webview that lives in the app's private data directory, so it already
survives restarts; the storage modules are shaped so the fs adapter can replace
the backend without touching screens. The tree below is the target for that
adapter.

```
<app data>/pandadraw/
├── library/<uuid>/artwork.pdt
├── library/index.json          # id, title, templateId, updatedAt, thumb
├── cache/catalog.json          # last good manifest (+ etag, fetchedAt)
├── cache/thumbs/<id>.png       # catalog thumbnails, LRU
├── templates/remote/<id>.pdt   # downloaded templates
├── templates/bundled/          # offline starter pack (read-only)
└── thumbs/<uuid>.png
```

Autosave: debounced 1.5s after the last edit, plus on back/blur. A creation gets
its `library/<uuid>` folder on first open, so a crash loses at most ~2s.

---

## 8. Milestones

| # | Milestone | Done test |
| --- | --- | --- |
| M0 | App shell | 3 screens wired by router, landscape lock in manifest, safe areas, `fs`/`http` plugins + capabilities, back button. Runs via `npm run dev`. |
| M1 | Format + renderer | Parse/validate/migrate `document.xml`; render a hand-made 3-region template; hit-test returns ids. Unit tests for all three. |
| M2 | Editor tools | Pen (color/size/pressure), eraser, region fill, freeform fallback, patterns, pinch-zoom/pan, undo/redo. Verified in desktop browser. |
| M3 | Library | Save/load artwork, thumbnails, grid, rename/delete, autosave, PNG export, bundled starter pack. |
| M4 | Browse + GitHub sync | `templates/` folder + `build-catalog.mjs` + Action in this repo; startup conditional fetch; ranked search; multi-select tag filters + NEW/48h; virtualised grid; preview sheet; format-verified downloads; background prefetcher with size cap and per-card offline state. |
| M5 | Android packaging | `android init`, icons/splash, orientation, back handling, APK on a real phone, touch/pressure sanity + perf numbers on device. |

Order matters: M1 before M2 (tools tested against real data), M4 last before
packaging because it depends on the working renderer and library.

---

## 9. Risks

| Risk | Mitigation |
| --- | --- |
| Anti-aliased line art + naive fill leaks | Region-first fill; freeform only outside regions, with gap-closing. |
| Tauri mobile limits (no multi-window, no orientation plugin) | Full-screen route + manifest landscape lock; decided up front. |
| Catalog fetch fails at startup | Cache-first render, conditional GET, bundled starter pack on first run. |
| "Offline" promise vs repo growth | Auto-prefetch newest-first with a 200 MB cap, cellular skip, foreground-only, per-card state + "Download all"/"free up space". |
| Repo grows large / slow grid | Manifest on CDN, lazy thumbs, windowed list, incremental paging. |
| Malicious or broken template files | Extension + `PK` magic + zip path checks + size caps + validating parser. |
| GitHub API rate limits | Never crawl the API on the hot path; manifest is a static file. |
| Canvas perf on low-end Android | Dirty-rect redraw, OffscreenCanvas, DPR cap 2, no React per pointermove. |
| Palm rejection | Once pen input is seen, ignore touch-drag within ~200ms; pen strokes win. |
| APK can't be built in this environment | README SDK/NDK steps; verify in browser + unit tests here, real device at M5. |

---

## 10. Still open

- Catalog branch is `master` (changed from the originally assumed `main`).
- Browse currently always shows templates you've already started, with a small
  "started" dot. Say if you'd rather hide them.
- A GitHub Action that runs `npm run catalog` on pushes to `templates/` is not
  added yet; for now the manifest is regenerated and committed locally.
- Thumbnails are committed SVG previews rather than CI-rendered PNGs, so the
  build needs no image toolchain.
