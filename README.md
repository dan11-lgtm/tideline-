# Tideline

Fishing forecast for SEQ and Northern NSW (Rainbow Beach to Point Plomer, plus the stocked SEQ dams).
It ranks spot × species × time windows over the next 7 days, explains each score, and suggests baits, lures and rigs.

**App:** https://dan11-lgtm.github.io/tideline-/ (open in Safari or Chrome, then Share → Add to Home Screen)
**Android APK:** [Tideline.apk](Tideline.apk) (fully offline after the first forecast download)

## What goes into the score

| Factor | Weight | Source |
|---|---|---|
| Tide stage and flow | 24% | MSQ official predictions where reachable; otherwise Open-Meteo sea level + MSQ 2026 tidal-plane offsets |
| Season (runs, spawning) | 22% | Species table (`src/data.part.js`) |
| Light (dawn/dusk/night) | 16% | Sun position, computed on the phone |
| Water temperature | 14% | Open-Meteo sea-surface temp (dams: 72 h air-temp proxy) |
| Pressure trend | 10% | Open-Meteo, 3 h and 24 h change |
| Wind | 8% | Open-Meteo |
| Moon / solunar | 6% | Computed on the phone (weak evidence, kept light) |

Factors are combined as a weighted geometric mean, so one poor factor pulls an hour down.
Closed seasons score zero and are hidden. Spots inside green or sanctuary zones are not ranked.
Rock and beach spots get a swell safety rating, and "no-go" windows are dropped.
After 30 logged catches of a species, your own tide pattern is blended in.

## Layout

- `index.html`, `sw.js`, `manifest.webmanifest`, `icon-*.png`: the published app (GitHub Pages serves the repo root)
- `src/`: the three source parts. `sh build.sh` splices them into `index.html` (a plain text splice, no bundler)
- `android/`: Java WebView shell. It serves the same `index.html` on `https://appassets.androidplatform.net` and handles the GPS prompt, the photo picker, the back button and share-to-export. `android/build-apk.sh` builds it without the Android SDK
- `tools/`: zipalign, signer and the D8 patcher used by the APK build
- `test/`: `node test/engine.test.js` (known-answer checks) and `test/ui_test.py` (Playwright with mocked forecasts)

## Updating rules

Size, bag and closed-season data were checked on 3 Dec 2026 (`RULES_DATE` in `src/data.part.js`).
Entries marked `v:false` could not be confirmed from the official pages, and the app flags them.

## Data

Open-Meteo (CC BY 4.0, non-commercial). MSQ tidal planes and tide predictions (CC BY 4.0).
Queensland and NSW marine park zone services. These are not for navigation: the zoning plans set the legal boundaries.
