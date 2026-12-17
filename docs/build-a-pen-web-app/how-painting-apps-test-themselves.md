---
description: >-
  How established painting and vector apps test themselves, and what the guide
  borrows - answers checked by putting them back in, both sides of every
  threshold, tiny moves, what must disappear, races ma
---

# How painting apps test themselves

> **Read alongside this page:** [Verifying](7-verifying.md), which runs the guide's checks, and [Testing with real input](testing-with-real-input.md), which covers what scripted input cannot reach.

Each check in this guide states something that must be true, and the guide's references pass all of them. In stage 5 they all passed, and then a real pen found four bugs in minutes ([devnotes #103](https://github.com/TheSevenPens/devnotes/issues/103)). So in December 2026, two agents read the test code of the apps and libraries closest to this guide: lib2geom (Inkscape's geometry library), Inkscape, Skia, Krita, Paper.js, perfect-freehand, Synfig, Pencil2D and OpenToonz for vector strokes ([devnotes #106](https://github.com/TheSevenPens/devnotes/issues/106)), and libmypaint, MyPaint, GIMP, GEGL, Chromium, tldraw, Excalidraw and others for everything else ([devnotes #107](https://github.com/TheSevenPens/devnotes/issues/107)).

Their methods, applied to the guide's own references, found seven bugs that every existing check had missed, and one wrong statement in the guide:

* **vectors:** lines traced over each other counted as crossing hundreds of times; a crossing at a closed shape's seam counted twice; arc length off by up to 1% near a cusp; a tap with the pen raised an error;
* **documents:** an edit made while autosave was writing was never saved; a document saved during an autosave was offered back at the next start;
* **undo:** a step that failed part-way left the document half undone;
* **the guide** said script-made pointer events cannot carry coalesced or predicted points. They can, if the test provides them.

This page explains the methods, in the order to learn them. Each one names the check in the guide that uses it, so you can read a worked example in the references.

## Why checks miss bugs

A check fails only if three things are true:

1. its **input** can provoke the bug;
2. it **looks at** the place the bug shows;
3. it **could fail** at all.

Most missed bugs miss one of these. The test strokes were too tidy, so the input never provoked the bug ([Testing with real input](testing-with-real-input.md)). The check looked at what should appear, not at what should have gone. Or the check compared a result with itself, and could not fail. The methods below each close one of these gaps.

## Trust the answer, not a stored number

**Put the answer back in.** If a function says two curves cross at positions _a_ and _b_, evaluate both curves there: the two points must be the same point. This is better than comparing with numbers stored when the test was written, which are only as good as whoever wrote them down. lib2geom checks every crossing it reports this way, and also checks the count, because a crossing reported twice still lies on both curves (vectors check VE13).

**Work it out a second, simpler way.** Skia checks its fast path operations against slow pixel regions. Paper.js checks its arc length against a brute-force sum of two million tiny chords. The simple way is too slow for the app and too simple to be wrong in the same way (VS11).

**Try every case, when there are few enough.** Two bytes make only 65,536 pairs. Skia tries all of them for its byte multiply, and requires the results to be **exact at 0 and 255**, even where it allows an error of one elsewhere. A quick `(x × y) >> 8` gives 254 for 255 × 255, so full-strength paint dims a little at every pass (compositing check BM5). Every premultiplied color and alpha pair is only 32,896 cases (documents check OR10).

**Random input with a known answer.** Random input finds cases nobody thought of, but then what is the right answer? Build the input so that the answer is certain. lib2geom draws 10,000 random curves that can each cross a diagonal line only once, then requires exactly one crossing, on the line (VE14). Always use a **fixed seed**, and on failure print the seed and the input, so the failure can be run again and turned into a check.

## Test the edges

**Both sides of every threshold.** For each tolerance or limit, test a case just inside it and one just outside: an end 0.49 and 0.51 pixels from a line, an eraser whose edge lands exactly on a line and one a millionth further (VE15). This is how `<` written for `<=` is found. lib2geom has a test on each side of every tolerance it uses.

**Tiny moves.** Run a case again with its input moved by a millionth of a pixel, or a thousandth. The result should not change, or should change by no more than the move. A case at exactly (100, 50) can pass while the same case at (100, 50.000001) fails. Paper.js runs every boolean operation in its tests with tiny moves. It keeps a count per case and fails only if a case gets _worse_, so a hard algorithm can improve step by step (VE16). The overlap bug on [page 18](vectors/18-vector-erasers.md#lines-that-run-along-each-other-do-not-cross) was found this way.

**Move it across a tile.** An app that works in 64-pixel tiles can do something different at a tile's edge. MyPaint fills the same shape at several offsets, including negative ones, moves each result back, and compares every pixel. Move by one pixel less than a tile, by exactly a tile, and by both (selections check FL5).

**Check the first step, not only the round trip.** Flipping a picture twice gives it back even when each flip is one pixel off, because the two errors cancel. Krita checks the first flip against the picture with its pixels reversed by index (TR5). Similarly, Skia converts an image twice and requires the second result to equal the first: the first conversion may lose something, later ones must not (OR10).

## Test what must disappear

Most checks look for what should appear. Some bugs leave something behind instead:

* **Predicted points.** The browser can send points where it expects the pen to go next. They may be drawn ahead as a hint, but must never become paint, and must be gone when the stroke ends. Send predictions that are deliberately **wrong**, far off the line: a prediction near the real path can be painted by mistake and look right (live input check I14).
* **Cancelled strokes.** After a cancel, check the layer, the stroke buffer, the overlay, the recording and the undo history, and that the next stroke is unaffected. Krita's stroke tests check the cancelled result separately from the finished one.
* **A step that fails.** If an undo step throws part-way, the document must be exactly as before, the failure reported, and the older history still reachable (architecture check AR5, after Excalidraw).

## Make races happen every time

Saving, autosave and loading run while the artist keeps working, so their bugs depend on timing: they happen now and then, never in a test. **Do not wait and hope.** Give the code a store whose write waits on a promise the test controls. Start the write, do the thing that races with it (edit, save, close), then release the write, and check what was written and in what order. tldraw tests its local storage this way, with no timers (documents check SV5). For anything that depends on elapsed time, such as smoothing or a stabiliser's catch-up, use a clock the test advances, so the same steps give the same result whether they arrive one by one or in a batch (brushes check DY2 does this for speed).

## Make sure it does not break

**"Must not break" is a check of its own.** Feed long runs of random operations, including sizes no artist would choose, and require only that nothing throws, every number stays finite, and no operation changes its input (an operation that changes its input corrupts undo). Skia strokes at widths from below zero to the largest float, and checks only that it finishes (VS9).

**A cheap way to find NaN.** `JSON.stringify` writes `NaN` and `Infinity` as `null`. perfect-freehand turns each result into JSON and searches it for `null`, which finds a bad number anywhere in the output. (Where `null` is a normal value, walk the object and test each number with `Number.isFinite` instead.)

**Check that a random test tries everything.** perfect-freehand's random options include `simulatePressure: rng() > -0.5`, which is always true, so the real-pressure branch is never tried. Count how often each operation and option was used, and fail if one never was (VS9).

## Files: keep the past

**Keep old files for good.** Save a document with today's version, keep it in the tests, and never change it. Every later version must open it and draw the same picture. Inkscape keeps one file from each release; Synfig makes its reference images with a pinned old release, not with the code under test, so they cannot drift with it (vectors check VS12).

**Reopen, then check three things separately:** the editable state (layers, settings, masks), the picture, and the bytes. A flattened picture can look right while a hidden layer, a lock or a blend mode was lost. Krita's file tests check layer count, locks and collapsed groups after reopening, not just the image.

## Keep the checks honest

* **Prove each check can fail.** The guide's `check-faults.mjs` scripts put known mistakes back, one at a time, and expect the named check to fail. Skia goes further inside one test: its byte-multiply test also grades known-bad approximations and requires them to fail.
* **A check that passes on doing nothing is no check.** A fill that fills nothing never leaks. MyPaint's gap-closing test first shows that an ordinary fill _does_ leak through the gap. Check that something happened as well as that nothing went wrong.
* **Did it look at anything?** A crossing check that found no strokes passes. PenDynamicsPaint's framework check confirms it examined more than ten types. Report counts in the check's detail: strokes, crossings, pixels compared.
* **Every bug becomes a numbered check, with its exact input.** Skia stores failing cases as exact float bits; Paper.js notes "the exact values matter here". A case rounded to two decimals may not fail any more. Name the check for what broke.
* **Known failures stay in the list.** Skia marks a case "expected to fail" and still runs it; Inkscape keeps disabled tests with the reason. A known failure that starts passing is worth a look too.
* **Tolerances per test, with a reason.** One global tolerance is either too loose for exact operations or too tight for text and resampling. Inkscape sets each rendering test's allowed difference separately.

### Reading an image difference

When two pictures differ, report more than "not equal" or one score:

* the **largest difference** per channel, in the stored units (bytes, or 0..1);
* **alpha separately**, because a color score can hide broken coverage, and a color difference under alpha 0 does not matter;
* **how many pixels** differ, and the **first one**, with its coordinates;
* for anti-aliased edges, whether the differences form a **block** or are single pixels along an edge (Skia counts only differing 2 × 2 blocks).

## What each project is worth reading for

| Project             | What to borrow                                                                                                                                              | Report                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| lib2geom            | Answers put back in; random input with known answers; both sides of every tolerance                                                                         | [#106](https://github.com/TheSevenPens/devnotes/issues/106) |
| Paper.js            | Tiny moves with a ratchet; width kept through every edit; brute-force arc length                                                                            | #106                                                        |
| Skia                | Independent oracles; every byte pair, with known-bad code that must fail; repeated conversion; exact failing inputs                                         | #106, #107                                                  |
| Krita               | Every orientation of Connect, both orders; first flip against index reversal; cancelled results checked separately                                          | #106, #107                                                  |
| Inkscape            | Distances measured both ways; one file per release, kept for good; per-test tolerances                                                                      | #106                                                        |
| perfect-freehand    | Recorded strokes as test data; NaN found through JSON; a random test that skipped branches                                                                  | #106                                                        |
| MyPaint             | Fill moved across tile boundaries; leak shown before gap closing is tested                                                                                  | [#107](https://github.com/TheSevenPens/devnotes/issues/107) |
| tldraw              | Save races made to happen with a held promise                                                                                                               | #107                                                        |
| Excalidraw          | Undo that fails; which actions clear redo                                                                                                                   | #107                                                        |
| Chromium            | Coalesced and predicted events, and their lifetimes                                                                                                         | #107                                                        |
| OpenToonz, Tahoma2D | No automated tests at all: volunteers try each build. In this kind of software the pen is the test that matters; checks keep what it found from coming back | #106                                                        |
