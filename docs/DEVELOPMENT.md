# How Screentone works

Paths are relative to `source/`. In the code and in saved settings, the Lighten tool is still called `scrape`, and the layer is "Tone C". Both are kept so that existing notes keep working.

| Area | Files |
|---|---|
| Panel, toolbar, opening and closing | `native-note/index.js`, `toolbar.js` |
| Tone options, samples, settings | `native-note/ToolMenu.js`, `Sample.js`, `guides.js`, `android/ToneCache.java` |
| Pen input | `native-note/Surface.js`, `android/ToneInput.java` |
| State: batches, queue, undo, errors | `native-note/controller.js` |
| Geometry: clipping, patterns, fades, lighten, erase | `native-note/patterns.js`, `stroke/dots.js` |
| Line width and pen pressure | `stroke/hand.js`, `native-note/android/ToneHand.java` |
| Picture shown until Note has painted the page | `native-note/android/ToneFill.java`, `TonePicture.java`, `ToneDots.java`, `TonePaper.java` |
| Painting strokes the way Note does | `native-note/android/TonePen.java` |
| Reading and writing the page | `stroke/page.js`, `native-note/android/ToneStrokes.java`, `ToneNote.java` |
| Packaging | `build.cjs`, `native-note/android/build.sh` |

`native-note/android/sdk` holds small stand-ins used only to compile. The real SDK classes come from the plugin host. `native-note/patterns-1.6.0.cjs` is the old line generator, kept so that tests can make strokes in the old format.

## From pen lift to saved stroke

1. When the pen lifts, `ToneFill` (Java) works out the strokes of the loop and paints them at once. JavaScript works out the same strokes in page coordinates for saving. Both must agree: if you change a formula in one, change the other and run `node native-note/check-hand.cjs`.
2. Edits are batched. A save starts about 480 ms after the last loop.
3. The note is saved and the file is compared with what the last save left (inode, size, time). If nothing changed, the known stroke numbers are still right and the page need not be read again.
4. Java builds the strokes and hands them to Note, up to 2,048 strokes or about 60,000 numbers per call. The first call also carries all deletions.
5. The result is checked. New strokes take the lowest free numbers, so the plugin knows them in advance and checks the last one. In doubt it reads the whole page.
6. Note exports the page, and that picture replaces the temporary one.

If a Java call fails, the plugin stops using that route until it restarts and finishes through the plugin SDK, which takes several calls per stroke.

Slow calls (read, write, save, export) run on their own thread, `ToneStrokes`. The SDK calls Note from React Native's native modules thread, which also carries every change to the interface, so a slow call there would freeze the toolbar. Send new slow calls through `ask()` in `stroke/page.js`.

## Where the time goes

Every dot and line is an ordinary pen stroke that Note stores by itself. Measured on a Nomad (firmware Chauvet.E103.2612031001), in seconds until saved:

| Page with about 7,000 dots | 1.3.0 | 1.4.1 and later |
|---|---|---|
| Fill 7,138 dots on an empty page | 112 | 20 |
| Add about 200 dots | 7.4 to 7.8 | 3.0 |
| Lighten one stroke | 15.6 | 2.6 |
| Open until the pen works | 7.0 to 7.7 | 1.9 to 2.4 |

Version 1.3.0 made several SDK calls per stroke. Since 1.4.1 the 7,138 dots go to Note in four calls. Those four calls take 14.4 of the 20 seconds and building the strokes takes about 3. The device was also recording its screen during these tests. Without that, 7,247 dots were written in 14.5 seconds.

Inside Note, one insert costs roughly **0.1 s, plus 1.3 ms for each new stroke, plus 0.085 ms for each stroke already on the page**. Reading 7,100 strokes takes about 5 seconds.

So the remaining cost is mostly Note's own work per stroke. Ideas that would help:

- fewer strokes for the same tone, for example several dots in one stroke, as long as Lighten and Erase can still take single dots away
- a cheaper way to insert strokes than `HostCommonAPI`
- less work per stroke while building them

If you have one, please open an issue.

## How Note paints strokes

Worked out from pages exported by a Nomad. `TonePen` follows these rules, and on a page with 30 tones (2,628,288 pixels) 362 pixels differ, none by more than 32 of 255 gray levels.

1. Each pixel is split into 4 × 4 cells that are either covered or not. Neighbouring strokes of the same pen share the cells, and a later stroke replaces the color. The pixel is the mean of its 16 cells, rounded down.
2. Points are converted to pen units and then to cells. With `r(v) = floor(v + 0.5)`, a page of W × H pixels and a pen area of 11,864 × 15,819 units, the column is `r((11864 − r((W − 1 − X) · 11864 / (W − 1))) · (4W − 1) / 11864)` and the row is `r(r(Y · 15819 / (H − 1)) · (4H − 1) / 15819)`. For the Manta, 16,224 × 21,632 is taken from the SDK documentation and has not been measured.
3. Between two points Note walks cell by cell (Bresenham) and stamps a disc on the first cell and then on every fifth. The count runs on through the points of a stroke.
4. A disc of size D starts at cell `c − floor(D / 2)` and covers every cell within D / 2 of its center.
5. Pen 10 has an even width: `D = r(4T) + 1` for a thickness of T pixels.
6. Pen 1 follows pressure: `D = 4n + 1`. For a segment, s is the mean pressure of its two ends, rounded down. The level L starts at `floor(s / 10)`, rises only when `s ≥ 10L + 25` and falls only when `s ≤ 10L − 15`. Then `n = r(N · F)` with `N = floor(T + 3.5)` and `F = 0.5441 · ln(L + 1.27) − 1.8329`, held between 0.25 and 1, and n is at least 2. A stroke thickens at once but thins by only one cell for every 8 cells walked.
7. When the next stroke uses the other pen, Note blends the cells into the page and starts with empty ones. Where strokes of two pens overlap, the paper left is therefore the product of both.

A light stroke is thus much wider than thickness times pressure. `nib()`, `finer()` and `pressureFor()` in `stroke/hand.js` turn the rules around: they start from the wanted width and choose pen, thickness and pressure. With Noise, 270 samples are at most 1.6 percentage points off the chosen density.

The pages that Note painted are in `native-note/note-page.png` and `note-pens.png`, and the `.json` files beside them list the fills that made them. If a new firmware paints differently, make the same fills again, export the page and compare.

## Saved data

Each stroke carries a tag in `userData` that starts with `toneC/1/`. Rules that keep old notes working:

- Do not change the prefix, the plugin ID, the plugin key or the layer name.
- A stroke that no longer matches its tag, for example after stretching it with the Lasso, is left alone as ordinary ink.
- Lines from 1.7.0 on end their tag with `k<number>`. Lines without it are read, cut and painted with the old formulas (1.6.0 and earlier).
- Never touch strokes or pictures that the plugin did not make.

## Traps in Note's API

- An insert silently skips strokes that are no longer in the element cache. Always check the count afterwards, and do not call `clearElementCache()` in between.
- `removeTrail` empties a stroke's coordinates. Read all strokes first, then remove them.
- Use the insert that takes a `ReadableArray`. The one that takes a `List<Element>` failed on the tested firmware.
- Deleting with the wrong layer does nothing, yet Note reports success with the value false.
- While a note is open, its file grows with every save. Note compacts it on closing.

## Known limits

- Not tested on a Manta.
- Dots at 35 % and 0.65 mm come out near 31 %, and up to 36 % in three vertical bands of the page.
- Slanted Waves run together in places from 67 % on.
- Undo goes back one step.
- After tapping Done while Note is still reading the page, opening Screentone again at once shows a blank page for about 6 seconds.
