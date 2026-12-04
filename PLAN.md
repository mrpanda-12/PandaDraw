# pandadraw — project plan

A coloring / drawing app for Android. You pick a template (line art with named,
fillable regions), paint it with a pen, eraser and fill bucket, and your
creations live in a personal library next to a browsable, searchable catalog of
everything available.

Current repo state: Tauri 2 + React 19 + TypeScript + Vite starter, named
`pandadraw`; `src-tauri/src/lib.rs` already has the `mobile_entry_point`
attribute, so the Android target is reachable without re-scaffolding.

**Locked decisions (from Q&A):**
- Editor is a full-screen screen, not an OS window. Whole app is landscape.
- Templates come from a remote catalog, not bundled in the APK.
- Layout targets phone landscape first, scales up to tablets.
- Fill uses region-aware hit-testing as the primary path (see §4 for why that's
  the fastest and cleanest option, not a compromise).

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

- **Searchable**: text filter over title, tags and author. Debounced ~150ms,
  client-side over the cached catalog, so it stays instant offline.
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
- Tag chips above the grid are derived from the catalog, plus **New** (added in
  the last 7 days) and **All**.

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

## 3. The file format (PDW)

Working name **PDW** — a zip container (like DOCX/EPUB) with XML plus raster
assets. Zip because freeform fill and pattern work needs raster layers, while
one file per document stays portable and inspectable.

```
my-artwork.pdw
├── document.xml      # canvas size, regions, outline, palette, patterns
├── fills.xml         # region → color/pattern  (vector, editable)
├── paint/layer-0.png # optional raster: freeform fills + baked strokes
├── strokes.xml       # optional: vector pen/eraser strokes
├── assets/           # embedded images/patterns, if any
└── thumb.png         # 256px preview for cards
```

`kind="template"` ships without fills; a saved creation is the same document
plus fills/layers. One renderer, one code path.

### `document.xml` (v0.1)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<drawable version="0.1" kind="template"
          id="cat-nap" title="Napping Cat"
          width="1600" height="1000" viewBox="0 0 1600 1000">

  <metadata author="pandadraw" tags="animal,cat" licence="CC-BY" />

  <palette>
    <color id="fur"    value="#f2b544" />
    <color id="shadow" value="#c98a1f" />
  </palette>

  <patterns>
    <pattern id="stripes" kind="stripes" a="#f2b544" b="#8a5a12"
             scale="18" angle="35" />
    <pattern id="dots"    kind="dots"    a="#ffffff" b="#333333" scale="14" />
  </patterns>

  <regions>
    <!-- source order = paint order; all painted below the outline -->
    <region id="body" name="Body" fillable="true" default="fur">
      <path d="M 220 700 C … Z" />
    </region>
    <region id="eye-l" name="Left eye" fillable="true" max-fills="1">
      <path d="M … Z" />
    </region>
    <!-- locked decoration: never tappable, painted above regions -->
    <region id="whiskers" fillable="false">
      <path d="M …" />
    </region>
  </regions>

  <outline stroke="#1b1b1b" width="6" linecap="round" linejoin="round">
    <path d="M …" />   <!-- line art, always drawn last (on top) -->
  </outline>
</drawable>
```

**The "special tag" is the region role:**

- `region fillable="true"` → a tappable, fillable object. Hit-testing is
  `isPointInPath` on its `Path2D`, so a tap can never leak across the outline.
- `region fillable="false"` → locked art (details, shading) between fills and
  outline.
- `outline` → pure line art, topmost, never fillable.

Optional region attributes: `name` (fill history + accessibility), `default`
(palette id), `max-fills`, `hint` (suggested palette for guided mode).

### `fills.xml` / `strokes.xml`

```xml
<fills version="0.1">
  <fill region="body"  kind="pattern" pattern="stripes" />
  <fill region="eye-l" kind="solid"   color="#2b2b2b" />
</fills>

<strokes version="0.1">
  <stroke tool="pen"    color="#ff0044" width="6"  points="10,10 12,14 18,19" />
  <stroke tool="eraser"                 width="24" points="…" />
</strokes>
```

Eraser strokes are recorded, not destructive: replay with
`globalCompositeOperation = "destination-out"`. Undo/redo is replay, and files
stay editable.

### Format rules

- Unknown elements/attributes ignored (forward compatible); `version` is the
  only breaking gate, with a `migrate()` chain.
- Coordinates in `viewBox` units → crisp at any screen size. That's the "like
  SVG" part that matters.
- Validator rejects: duplicate/missing ids, unparsable paths, zero size, paths
  outside the viewBox by more than a margin, zip without `document.xml`.
- **Safety** (files come from the internet): cap compressed size (8 MB) and
  entry count, reject absolute/`..` paths inside the zip, never execute
  anything from a template, XML parser with DTDs/entities disabled.
- Code lives in `src/format/` (parse, serialize, validate, hit-test helpers) so
  a CLI or CI job can produce/verify templates with the same code.

---

## 4. Rendering & fill (the decision)

You asked for the best/most optimized approach, so: **region-aware fill is
primary, pixel flood fill is the fallback.** Region-first isn't the easy option
— it's the one that produces no leaks, no halos, and costs a handful of
`isPointInPath` calls per tap instead of a full-canvas pixel scan.

1. **Region fill (primary, default).** Tap → viewBox coords → iterate fillable
   regions top-down → `isPointInPath` → set the fill. Instant, leak-proof,
   zoom-independent, free undo, works with patterns. Covers ~95% of use.
2. **Freeform fallback.** Tap lands in no region (background, or an old
   template without regions) → scanline flood fill on the raster layer with
   tolerance ~32, alpha threshold, and 1px gap-closing (dilate the line mask
   once) so anti-aliased outlines don't bleed. Stored as a PNG patch.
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

`CanvasPattern` built from a generated offscreen tile, so a pattern scales and
rotates with the fill and looks identical under the pen. v1 generators:

- `stripes` (two colors + optional third, scale, angle)
- `dots` / `polka` (two colors, scale, radius, row offset)
- `checks` (two colors, scale)
- `crosshatch` (scale, density)

~10 precolored presets ship with the app; the pattern editor exposes the `a`/`b`
swatches (plus angle/scale where meaningful) so any preset can be recolored.
Patterns apply to region fills and pen strokes alike.

---

## 5. Catalog: GitHub, synced at startup

### Source of truth: a manifest, not the API crawl

The templates repo carries a generated `catalog.json` at its root:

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
      "file": "templates/animals/cat-nap.pdw",
      "thumb": "thumbs/cat-nap.png",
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
1000 templates costs the same as one with 3. A GitHub Action in the templates
repo regenerates it on every push and fails if a `.pdw` doesn't validate.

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

Every entry is filtered to `.pdw` (case-insensitive) by **path suffix** before
it is shown or downloaded. Anything else — `.svg`, `.png`, `.json`, `.zip`,
directories, editor backups like `foo.pdw~` — is ignored silently at the catalog
level and counted in a debug log. Belt and braces on download:

1. URL must end in `.pdw` (reject redirects to anything else).
2. First 4 bytes must be `PK\x03\x04` (a real zip).
3. `document.xml` must exist and pass the validator.
4. Size/entry-count caps from §3.

A file that fails any check is skipped with a toast, not a crash.

### Download + cache

- Template bodies are fetched on demand (tap a card), not all at startup.
- Stored in `templates/remote/<id>.pdw`, keyed by catalog `id` + `updatedAt`;
  a newer `updatedAt` replaces the cached copy.
- Creating from a template copies the document into `library/<uuid>/`, so
  catalog updates never mutate existing art.

### Repo configuration

Pinned in `src/config.ts`:

```ts
export const CATALOG = {
  owner: "…", repo: "…", branch: "main",
  manifestPath: "catalog.json",
  templatesRoot: "templates",
};
```

One constant, overridable later by a settings screen. If the manifest is
missing, a degraded path lists `templates/` via the contents API, filters
`.pdw`, and sorts alphabetically (no dates) — shown with a "limited" chip and
documented as a fallback, not the plan.

### "Newest"

Catalog order is `createdAt` desc, tie-broken by `updatedAt`. Anything under 7
days gets a **New** badge and the **New** filter chip. If you'd rather "newest"
mean recently *updated* files, that's a one-line sort change — see the question
below.

---

## 6. App architecture

```
src/
├── app/
│   ├── router.tsx           # hash router: library | browse | editor/:id
│   ├── App.tsx              # shell, landscape, safe areas, theme
│   └── screens/{LibraryScreen,BrowseScreen,EditorScreen,PreviewSheet}.tsx
├── format/                  # PDW types, parse, serialize, validate, migrate, hit-test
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
│   └── download.ts          # on-demand .pdw fetch + verify + cache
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

```
<app data>/pandadraw/
├── library/<uuid>/artwork.pdw
├── library/index.json          # id, title, templateId, updatedAt, thumb
├── cache/catalog.json          # last good manifest (+ etag, fetchedAt)
├── cache/thumbs/<id>.png       # catalog thumbnails, LRU
├── templates/remote/<id>.pdw   # downloaded templates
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
| M3 | Library | Save/load PDW, thumbnails, grid, rename/delete, autosave, PNG export, bundled starter pack. |
| M4 | Browse + GitHub sync | Manifest schema + generator Action (in the templates repo), startup conditional fetch, offline cache, search/filter, virtualised grid, preview sheet, on-demand download with format verification. |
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
| Repo grows large / slow grid | Manifest on CDN, lazy thumbs, windowed list, incremental paging. |
| Malicious or broken template files | Extension + `PK` magic + zip path checks + size caps + validating parser. |
| GitHub API rate limits | Never crawl the API on the hot path; manifest is a static file. |
| Canvas perf on low-end Android | Dirty-rect redraw, OffscreenCanvas, DPR cap 2, no React per pointermove. |
| Palm rejection | Once pen input is seen, ignore touch-drag within ~200ms; pen strokes win. |
| APK can't be built in this environment | README SDK/NDK steps; verify in browser + unit tests here, real device at M5. |

---

## 10. Still open

- Which GitHub repo hosts the templates (owner/repo/branch, and whether it's the
  same repo as the app).
- "Newest" = recently added vs recently updated (defaulting to added).
- Whether Browse should hide templates the user already started, or always show
  them (currently: always show, with a "started" dot).
