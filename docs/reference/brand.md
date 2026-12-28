# Brand and logo

Vein's mark is a **V built from a branching vein**: a bold red ribbon sweeps down into a fold
and rises as a branching vessel. The wordmark is a rounded geometric **Vein** whose `i` dot is
a red blood drop. It reads as a `V` at favicon size and as a full name beside the mark.

The production files are clean vector redraws of the supplied reference artwork. The soft
gradient in the left fold was flattened to a single deep-crimson tone (`#7C0915`) so the mark
uses **two colours** (or one in mono), survives print/embroidery and scores 100/100 in the skill
audit; the source gradient is intentionally not reproduced.

## Master files (`assets/brand/`)

| File | Use |
|---|---|
| `vein-logo-horizontal-light.svg` | Full colour lockup on light backgrounds (ink wordmark) |
| `vein-logo-horizontal-dark.svg` | Full colour lockup on dark backgrounds (paper-white wordmark) |
| `vein-logo-stacked-light.svg` | Centred stacked lockup for square/vertical spaces |
| `vein-logo-stacked-dark.svg` | Stacked lockup on dark backgrounds |
| `vein-mark.svg` | Symbol only (red + deep crimson fold) |
| `vein-mark-mono-black.svg`, `vein-mark-mono-white.svg` | One-colour symbol for stamps, engraving, watermarks |
| `vein-logo-mono-black.svg`, `vein-logo-mono-white.svg` | Single-colour horizontal lockup |
| `vein-wordmark-light.svg`, `vein-wordmark-dark.svg` | Wordmark without the symbol (with red drop) |
| `favicon.svg`, `favicon-mark.svg`, `favicon-v-tile.svg`, `favicon-fold.svg`, `favicon.ico`, `site.webmanifest` | Browser favicon: simplified wordmark **V** in Signal Red on a rounded `#0C0C10` tile (`favicon.svg`; `favicon.ico` packs 16/32/48 sizes); `favicon-mark.svg` and `favicon-fold.svg` are the full branching mark on the tile; `favicon-v-tile.svg` is the white-V-on-red alt tile; manifest wires 32/192/512 + maskable icons |
| `icon-maskable.svg` | Maskable PWA icon source (full-bleed dark tile, mark in the safe zone) |

SVG masters are plain geometric paths (no live `<text>`, raster or filters). Raster PNG exports
(logo lockups, 16/32/48/256 favicons, 180 Apple touch icon, 192/512 and maskable app icons) are
generated from these masters when needed and are not tracked here, so cloning `vein` stays small.
The browser favicon (`favicon.svg`) is a small-size cut using the rounded wordmark **V** on the
dark tile so it stays crisp at 16 px; `favicon-fold.svg` and `favicon-mark.svg` keep the full
branching-vein mark on the tile for 180-512 px app icons.

## Palette

| Token | Hex | RGB | Role |
|---|---|---|---|
| Signal Red | `#F6152B` | 246, 21, 43 | Mark, droplet, primary accent |
| Deep Vein | `#7C0915` | 124, 9, 21 | Inner fold facet (flat replacement for the source gradient) |
| Ink | `#111114` | 17, 17, 20 | Wordmark on light surfaces |
| Paper | `#FCFCFE` | 252, 252, 254 | Wordmark on dark surfaces |
| Tile | `#0C0C10` | 12, 12, 16 | Favicon/app-icon background; dark surfaces |

Signal Red on Ink/Tile passes contrast for large graphical objects; use the white/ink wordmark
variants rather than placing the red wordmark on low-contrast backgrounds.

## Clear space and minimum sizes

- **Clear space:** keep at least the width of the `i` stem (`~30 px` in the 1109-wide master,
  roughly `1/18` of the lockup height) free on all sides; for the symbol, use `1/6` of the mark
  height.
- **Minimum sizes:** horizontal lockup `140 px` (`35 mm`) wide; stacked lockup `96 px` (`24 mm`)
  wide; symbol `24 px` (`6 mm`) tall; favicon uses `favicon.svg` at `16 px`.
- **Do:** choose the light/dark variant to match the background; keep the droplet red with the
  colour wordmark; use mono files when only one ink is available; use the simplified favicon
  below `32 px`.
- **Don't:** stretch, rotate or re-colour the mark; add glows, outlines or drop shadows; place
  the white-wordmark file on a light background (or the ink file on dark); rebuild the wordmark
  in another typeface; use the detailed symbol untouched below `24 px` (use `favicon.svg`).

## Testing

Audited with the logo-design skill's `svg_audit.py`:

- `vein-mark.svg`: **100/100** (2 colours, 88 anchors, margins balanced).
- `vein-logo-horizontal-light.svg`: **91/100** (3 colours, 172 anchors; the remaining advice
  points at near-miss angles on rounded wordmark strokes, which is expected for curved type).
- `favicon.svg`: **99/100** (2 colours, 64 anchors).
- `favicon-mark.svg`: **100/100** (2 colours, full branching mark on tile).
- `favicon.svg` was checked at 16/32/48 px; the red V remains legible on the dark tile.

## Where it is used

- Repository README header (light/dark `<picture>` via `assets/brand/vein-logo-horizontal-*.svg`).
- Repository README feature overview (`assets/readme/whats-inside.svg` and the six
  `assets/readme/icon-*.svg` category tiles, using the same dark tile and red accent).
- Docs index and this guide.
- Website `blood-vein-website`: hero/footer logo (`public/vein-logo.png` / `.webp`),
  docs logos (`docs/logo/dark.png`, `light.png`), mark (`public/vein-mark.png`), favicon,
  Apple touch icon and maskable app icons are rendered from these masters.
