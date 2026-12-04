# Templates

This folder is the app's whole online catalog. The app fetches only these files:

- `catalog.json` — the manifest, generated; do not edit by hand.
- `<category>/<id>.pdt` — one PandaDraw Template per drawing.
- `thumbs/<id>.svg` — line-art preview used by the Browse cards.

## The `.pdt` format

A `.pdt` (PandaDraw Template) is a zip archive with a single `document.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<pdt version="1">
  <canvas width="1200" height="800" background="#ffffff" />
  <region id="sky" name="Sky" fillable="true" d="M 0 0 H 1200 V 600 H 0 Z" />
  <region id="window" fillable="false" d="M 580 380 a 20 20 0 1 0 40 0 a 20 20 0 1 0 -40 0 Z" />
  <outline d="M 0 600 H 1200" stroke="#334155" width="6" />
</pdt>
```

- `canvas` — document size (64–4096 px) and background colour.
- `region` — a closed region the fill bucket can paint, in paint order.
  `fillable="false"` marks detail the bucket must refuse (eyes, highlights).
- `outline` — line art, always drawn above paint.

The app exports finished artwork as PNG or JPEG; `.pdt` is never written by hand.

## Adding a template

1. Create `templates/sources/<id>/` with `meta.json` and `document.xml`.
2. Run `npm run catalog`.
3. Commit `templates/sources/…`, the generated `.pdt`, the preview and
   `catalog.json` together.

`meta.json`:

```json
{
  "id": "panda-face",
  "title": "Panda Face",
  "titleDe": "Panda-Gesicht",
  "category": "animals",
  "tags": ["animals", "easy"],
  "createdAt": "2026-12-04T08:30:00Z"
}
```

The id must match the folder name. `createdAt` drives the 48-hour **NEW**
badge, so set it to the date the template is first published. Tags come from
the app's fixed tag list (`animals`, `space`, `nature`, `food`, `people`,
`fantasy`, `vehicles`, `holidays`, `mandala`, `easy`, `detailed`).

The build fails and writes nothing when a source is invalid, so the catalog can
never point at a template the app cannot open. Generated files whose source was
deleted are removed on the next run.
